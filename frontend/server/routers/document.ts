import { moveMentions } from '@/lib/clusterMoves';
import { z } from 'zod';
import {
  UploadFileFeed,
  uploadFeeds,
  cancelledUploadJobIds,
} from '@/lib/upload/feeds';
import { createRouter } from '../context';
import { TRPCError } from '@trpc/server';
import fetchJson from '@/lib/fetchJson';
import { Annotation } from '@/lib/ner/core/types';
import fs from 'fs';
import path from 'path';
import base from '@/components/TranslationProvider/translations/base';
import { indexDocument } from '@/lib/documentIndexer';
import { ServiceModel, serviceDTO } from '@/lib/db/models/Service';
import { ConfigurationModel, configurationDTO } from '@/lib/db/models/Configuration';
import {
  DocumentController,
  annotationSetScope,
} from '@/lib/documentsBackend/documentController';
import { dbConnect } from '@/lib/db/connection';
import { getRequestUser } from '@/lib/documentsBackend/keycloakAuth';
import {
  requirePermission,
  PermissionDeniedError,
} from '@/lib/documentsBackend/permission';
import { DocumentModel } from '@/lib/db/models/Document';
import { AnnotationSetModel } from '@/lib/db/models/AnnotationSet';
import { AnnotationModel } from '@/lib/db/models/Annotation';
import { CollectionController } from '@/lib/documentsBackend/collectionController';
import {
  deleteElasticDocument,
  addAnnotationsToDocumentEs,
} from '@/lib/elasticAdmin';
import {
  encode,
  isAnonymizedAnnotation,
  makeDecryptionRequest,
  makeBatchDecryptionRequest,
} from '@/lib/documentsBackend/anonymization';
import { UploadJobController } from '@/lib/documentsBackend/uploadJobController';
import {
  refreshKeycloakToken,
  isAccessTokenStale,
} from '@/lib/documentsBackend/keycloakRefresh';

export type Document = {
  _id: string;
  id: number;
  name: string;
  preview: string;
  text: string;
  collectionId: string;
  features: {
    clusters: {
      [key: string]: Cluster[];
    };
    anonymized?: boolean;
  };
  annotation_sets: {
    [key: string]: AnnotationSet<EntityAnnotation>;
    // entities: AnnotationSet<EntityAnnotation>;
    // Sections?: AnnotationSet<SectionAnnotation>;
    // sentences: AnnotationSet;
  };
};

export type Cluster = {
  id: number;
  title: string;
  type: string;
  mentions: { id: number; mention: string }[];
};

export type AnnotationSet<P = []> = {
  _id?: string;
  name: string;
  next_annid: number;
  annotations: P[];
};

export type Candidate = {
  id: number;
  indexer: number;
  score: number;
  raw_score: number;
  norm_score: number;
  title: string;
  url: string;
  wikipedia_id?: string;
};

export type AdditionalAnnotationProps = {
  mention: string;
  cluster: number;
  title: string;
  url: string;
  is_nil: boolean;
  review_time?: number;
  additional_candidates: Candidate[];
  ner: {
    source: string;
    spacy_model: string;
    type: string;
    score: number;
  };
  linking: {
    source: string;
    is_nil: boolean;
    nil_score: number;
    top_candidate: Candidate;
    candidates: Candidate[];
  };
  types?: string[];
};

export type EntityAnnotation = Annotation<AdditionalAnnotationProps>;
export type SectionAnnotation = Annotation;

const TRANSIENT_ERROR_MARKERS = [
  'fetch failed',
  'aborted',
  'econnreset',
  'econnrefused',
  'etimedout',
  'socket hang up',
  'connectionerror',
  'timeouterror',
  'bad gateway',
  'service unavailable',
  'gateway timeout',
];
const TRANSIENT_MAX_ATTEMPTS = 3;
const TRANSIENT_BACKOFF_MS = 2000;

/**
 * Node's fetch reports every network failure as a bare "fetch failed"; the
 * actual reason (ECONNREFUSED, socket closed, ...) is on `error.cause`.
 */
function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const cause = (error as any)?.cause;
  const causeText = cause ? cause.code || cause.message || String(cause) : '';
  return causeText && causeText !== message
    ? `${message} (${causeText})`
    : message;
}

function isTransientError(error: unknown): boolean {
  const text = `${(error as any)?.name ?? ''} ${describeError(error)}`.toLowerCase();
  return TRANSIENT_ERROR_MARKERS.some((marker) => text.includes(marker));
}

/**
 * Runs one step of the upload pipeline, retrying it with backoff when it
 * fails for a transient reason (a downstream service dropping the
 * connection or timing out under load). The error finally thrown names the
 * step, so a failed upload-job file shows which call failed.
 */
async function withTransientRetry<T>(
  step: string,
  fn: (attempt: number) => Promise<T>
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (error) {
      if (error instanceof PermissionDeniedError) throw error;
      if (attempt >= TRANSIENT_MAX_ATTEMPTS || !isTransientError(error)) {
        throw new Error(`${step}: ${describeError(error)}`);
      }
      console.warn(
        `${step} failed (attempt ${attempt}/${TRANSIENT_MAX_ATTEMPTS}), retrying:`,
        describeError(error)
      );
      await new Promise((resolve) =>
        setTimeout(resolve, TRANSIENT_BACKOFF_MS * 2 ** (attempt - 1))
      );
    }
  }
}

/**
 * Indexes a freshly-inserted document, retrying transient failures. A failed
 * attempt may still have written to Elasticsearch (e.g. the response timed
 * out), so a retry first removes this collection's copy.
 */
async function indexCreatedDocumentWithRetry(doc: any, token: string) {
  const elasticIndex = process.env.ELASTIC_INDEX;
  await withTransientRetry(
    `indexing (embeddings at ${process.env.API_INDEXER}, Elasticsearch)`,
    async (attempt) => {
      if (attempt > 1 && elasticIndex && doc?.id) {
        // Best-effort: if this cleanup fails too, let the indexing attempt
        // below report the actual problem.
        await deleteElasticDocument(
          elasticIndex,
          String(doc.id),
          doc.collectionId
        ).catch(() => undefined);
      }
      await indexCreatedDocument(doc, token);
    }
  );
}

/**
 * Indexes a just-created document into Elasticsearch (chunking + embedding +
 * write - see lib/documentIndexer.ts). This used to be a side effect of the
 * `documents` backend's own POST /document route (which called qavectorizer
 * directly); it's now driven from here so qavectorizer only needs to serve
 * embeddings.
 *
 * `doc` is the record returned by `documents` backend's create endpoint -
 * its `text` field already reflects anonymization, matching what the old
 * qavectorizer payload used. The de-anonymized text is fetched separately
 * via the existing deanonymized-read endpoint rather than reimplemented
 * here, since that's an existing, already-relied-upon capability.
 */
async function indexCreatedDocument(doc: any, token: string) {
  const elasticIndex = process.env.ELASTIC_INDEX;
  if (!elasticIndex || !doc?.id) return;

  // `doc` is the bare Document record (no annotation sets), and its id is
  // a content hash shared with other collections' copies - re-read this
  // collection's copy with its annotation sets.
  const fullDocument = await DocumentController.getFullDocById(
    String(doc.id),
    true,
    false,
    false,
    false,
    doc.collectionId
  );

  let textDeanonymized: string | undefined;
  try {
    const deanonymized = await DocumentController.getFullDocById(
      String(doc.id),
      true,
      false,
      true,
      true,
      doc.collectionId
    );
    textDeanonymized = deanonymized?.text;
  } catch (error) {
    console.warn(
      'Failed to fetch de-anonymized text, indexing with original text',
      error
    );
  }

  await indexDocument(elasticIndex, {
    id: String(fullDocument.id),
    text: fullDocument.text,
    collectionId: fullDocument.collectionId,
    annotationSets: fullDocument.annotation_sets,
    preview: fullDocument.preview,
    name: fullDocument.name,
    features: fullDocument.features,
    offsetType: fullDocument.offset_type,
    textDeanonymized,
  });
}

/**
 * Faithful port of the old `documents` backend's `POST /document` route:
 * optionally anonymizes the payload, inserts the document (plus its
 * annotation sets/annotations), then recomputes the collection's facets
 * cache from the freshly-inserted document's `entities_` annotation set.
 * Shared by `runCreateDocument` and `runAnnotateAndUpload` - both used to
 * call this same Express route over HTTP.
 */
async function insertDocumentAndUpdateFacetsCache(
  rawBody: Record<string, any>,
  token: string
) {
  const user = await getRequestUser(token);
  await requirePermission(user, 'collections', 'update');

  const { toAnonymize, anonymizeTypes, collectionId } = rawBody;
  const body = toAnonymize ? await encode(rawBody, anonymizeTypes) : rawBody;

  const doc = await DocumentController.insertFullDocument(body);

  // Scoped by collection: the id is a content hash, so without it this
  // could read another collection's copy (e.g. the plaintext original of a
  // just-anonymized upload) and slice its text with this copy's offsets.
  const fullDocument = await DocumentController.getFullDocById(
    String(doc.id),
    true,
    false,
    false,
    false,
    doc.collectionId
  );

  // Give any entity type new to this collection a persistent color.
  try {
    const types: string[] = [];
    for (const [name, annSet] of Object.entries<any>(
      fullDocument.annotation_sets || {}
    )) {
      if (!name.startsWith('entities')) continue;
      for (const ann of annSet.annotations || []) {
        if (typeof ann.type === 'string') types.push(ann.type);
      }
    }
    if (collectionId && types.length > 0) {
      await CollectionController.ensureTypeColors(collectionId, types);
    }
  } catch (e) {
    console.error('Failed to assign type colors for collection', collectionId, e);
  }

  // Always update facets cache for the collection when a document is
  // created. This ensures batch uploads update the cache for every document.
  const cachePayload: Record<string, any[]> = {};
  try {
    const entities = fullDocument.annotation_sets?.['entities_']?.annotations;
    if (entities) {
      for (const entity of entities) {
        const mention = fullDocument.text.substring(entity.start, entity.end);
        const annObject: Record<string, any> = {
          mention,
          start: entity['start'],
          end: entity['end'],
          id: entity['id'],
          type: entity['type'],
          doc_id: fullDocument.id,
        };
        const linking = entity.features?.linking;
        if (linking && linking.is_nil === false) {
          annObject['display_name'] = entity.features?.title || mention;
          annObject['is_linked'] = true;
          annObject['id_ER'] = linking?.top_candidate?.url || '';
        } else {
          annObject['display_name'] = entity.originalKey || mention;
          annObject['is_linked'] = false;
          annObject['id_ER'] = `${fullDocument.id}_${mention}`;
        }
        if (entity['type'] in cachePayload) {
          cachePayload[entity['type']].push(annObject);
        } else {
          cachePayload[entity['type']] = [annObject];
        }
      }
    }
  } catch (e) {
    console.error('Error in computing caching facets', e);
  }

  try {
    await CollectionController.updateCache(
      { toAdd: cachePayload },
      collectionId
    );
  } catch (e) {
    console.error(
      'Error updating facets cache for collection',
      collectionId,
      e
    );
  }

  return doc;
}

/**
 * Deletes one copy of a document (Mongo rows, annotations, facet cache and
 * Elasticsearch). `docId` is a content hash other collections may share, so
 * `collectionId` says which copy. Also used by knowledge-service sync.
 */
export async function runDeleteDocument(docId: string, collectionId?: string) {
  try {
    await dbConnect();
    const elasticIndex = process.env.ELASTIC_INDEX;

    // Resolve the scope before deleting: annotationSetScope counts the
    // copies sharing this id, which includes the one being deleted.
    const target: any = await DocumentModel.findOne(
      collectionId ? { id: docId, collectionId } : { id: docId }
    ).lean();
    if (!target) return null;
    const annotationSets = await AnnotationSetModel.find(
      await annotationSetScope(docId, target.collectionId, { forWrite: true })
    );
    const deletedDoc: any = await DocumentModel.findOneAndDelete({ _id: target._id });
    const annSetIds = annotationSets.map((annSet) => annSet._id);
    await AnnotationModel.deleteMany({ annotationSetId: { $in: annSetIds } });
    await AnnotationSetModel.deleteMany({ _id: { $in: annSetIds } });
    if (deletedDoc?.collectionId && deletedDoc?.id) {
      await CollectionController.deleteCacheForDoc(
        deletedDoc.id,
        deletedDoc.collectionId
      );
    }
    if (elasticIndex) {
      try {
        await deleteElasticDocument(elasticIndex, docId, target.collectionId);
      } catch (error: any) {
        console.error(
          `Error deleting document from Elasticsearch: ${error.message}`
        );
      }
    }
    return deletedDoc;
  } catch (error: any) {
    throw new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: `Failed to delete document: ${
        error instanceof Error ? error.message : String(error)
      }`,
    });
  }
}

/**
 * Uploads a single pre-annotated JSON document. Extracted from the
 * `createDocument` mutation so it can also be called from the background
 * upload-job processing loop (see `createUploadJob` below).
 */
export async function runCreateDocument(input: {
  document: {
    /** Stable id; omit to use the content hash. */
    id?: string;
    text: string;
    annotation_sets: Record<string, any>;
    preview?: string;
    name?: string;
    features?: Record<string, any>;
    offset_type?: string;
  };
  collectionId: string;
  token?: string;
  toAnonymize: boolean;
  anonymizeTypes?: string[];
}) {
  const { document, collectionId, token, toAnonymize, anonymizeTypes } = input;
  const tokenForApi = token ?? '';

  try {
    const result = await insertDocumentAndUpdateFacetsCache(
      { ...document, collectionId, toAnonymize, anonymizeTypes },
      tokenForApi
    );

    await indexCreatedDocumentWithRetry(result, tokenForApi);

    return result;
  } catch (error) {
    console.error('Error creating document:', error);
    if (error instanceof PermissionDeniedError) {
      throw new TRPCError({ code: 'FORBIDDEN', message: error.message });
    }
    throw new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: `Failed to create document: ${
        error instanceof Error ? error.message : String(error)
      }`,
    });
  }
}

/**
 * Runs the full annotation pipeline (NER/NEL/indexer/etc, as configured) over
 * raw text and uploads the resulting document. Extracted from the
 * `annotateAndUpload` mutation so it can also be called from the background
 * upload-job processing loop (see `createUploadJob` below).
 */
export async function runAnnotateAndUpload(input: {
  text: string;
  collectionId: string;
  name?: string;
  token?: string;
  configurationId?: string;
  toAnonymize: boolean;
  anonymizeTypes?: string[];
}) {
  const {
    text,
    name,
    collectionId,
    token,
    configurationId,
    toAnonymize,
    anonymizeTypes,
  } = input;

  const tokenForApi = token ?? '';

  // Fetch configuration from database - either specified or active
  let selectedServices: Record<string, any> | undefined;
  try {
    let configToUse: any;
    const user = await getRequestUser(tokenForApi);
    await dbConnect();

    if (configurationId) {
      const allConfigs = await ConfigurationModel.find({
        userId: user.sub,
      }).lean();
      configToUse = allConfigs.find(
        (c: any) => String(c._id) === configurationId
      );
    } else {
      configToUse = await ConfigurationModel.findOne({
        userId: user.sub,
        isActive: true,
      }).lean();
    }

    if (configToUse) {
      // New format: steps array takes priority over legacy services map
      if (Array.isArray(configToUse.steps) && configToUse.steps.length > 0) {
        selectedServices = configToUse.steps;
      } else if (configToUse.services) {
        // Legacy: convert MongoDB Map to plain object
        if (configToUse.services instanceof Map) {
          const legacyObj: Record<string, any> = {};
          configToUse.services.forEach((value: any, key: string) => {
            legacyObj[key] = value;
          });
          selectedServices = legacyObj;
        } else {
          selectedServices = configToUse.services;
        }
      }
    }
  } catch (error: any) {
    selectedServices = undefined;
  }

  // Resolve the ordered list of pipeline steps to execute.
  // New format: configToUse.steps  (array of { name, uri, serviceType? })
  // Legacy fallback: configToUse.services  (slot-name -> service map)
  let pipelineSteps: Array<{
    name: string;
    uri: string;
    serviceType?: string;
  }> = [];

  if (selectedServices) {
    const raw = selectedServices as any;
    if (Array.isArray(raw)) {
      // New format: already an array of steps
      pipelineSteps = (raw as any[]).filter(
        (s: any) => s && typeof s.uri === 'string' && s.uri.trim()
      );
    } else if (typeof raw === 'object') {
      // Legacy slot-map format: convert to ordered steps using canonical slot order
      const LEGACY_SLOTS = [
        'NER',
        'NEL',
        'INDEXER',
        'NILPREDICTION',
        'CLUSTERING',
        'CONSOLIDATION',
      ];
      const defaultUriForSlot: Record<string, string> = {
        NER:
          process.env.ANNOTATION_SPACYNER_URL ||
          'http://spacyner:80/api/spacyner',
        NEL:
          process.env.ANNOTATION_BLINK_URL ||
          'http://biencoder:80/api/blink/biencoder/mention/doc',
        INDEXER:
          process.env.ANNOTATION_INDEXER_URL ||
          'http://indexer:80/api/indexer/search/doc',
        NILPREDICTION:
          process.env.ANNOTATION_NILPREDICTION_URL ||
          'http://nilpredictor:80/api/nilprediction/doc',
        CLUSTERING:
          process.env.ANNOTATION_NILCLUSTER_URL ||
          'http://clustering:80/api/clustering',
        CONSOLIDATION:
          process.env.ANNOTATION_CONSOLIDATION_URL ||
          'http://consolidation:80/api/consolidation',
      };
      for (const slot of LEGACY_SLOTS) {
        const entry = raw[slot];
        if (!entry) continue;
        const uri = (entry.uri || '').trim() || defaultUriForSlot[slot];
        if (uri) {
          pipelineSteps.push({
            name: entry.name || slot,
            uri,
            serviceType: slot,
          });
        }
      }
    }
  }

  // If no steps configured, fall through to upload without annotation

  try {
    // Create initial gatenlp Document
    let gdoc: any = {
      text: text,
      features: {},
      offset_type: 'p',
      annotation_sets: {},
    };

    // Execute each pipeline step sequentially
    for (let i = 0; i < pipelineSteps.length; i++) {
      const step = pipelineSteps[i];
      const stepInput = gdoc;
      gdoc = await withTransientRetry(
        `pipeline step "${step.name}" (${step.uri})`,
        () =>
          fetchJson<any, any>(step.uri, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: stepInput,
            timeout: 300000, // 5 minutes per step
          })
      );
    }

    // Clean up encoding features from linking (artifact of some pipeline steps)
    if (gdoc.annotation_sets && gdoc.annotation_sets.entities_) {
      const entities = gdoc.annotation_sets.entities_.annotations || [];
      for (const ann of entities) {
        if (ann.features?.linking?.encoding) {
          delete ann.features.linking.encoding;
        }
      }
    }

    // Upload the annotated document
    const documentToUpload = {
      ...gdoc,
      name: name || 'Untitled Document',
      preview: text.substring(0, 200) + (text.length > 200 ? '...' : ''),
      collectionId,
    };

    const result = await insertDocumentAndUpdateFacetsCache(
      { ...documentToUpload, toAnonymize, anonymizeTypes },
      tokenForApi
    );

    await indexCreatedDocumentWithRetry(result, tokenForApi);

    return result;
  } catch (error) {
    console.error('Error in annotateAndUpload:', error);
    if (error instanceof PermissionDeniedError) {
      throw new TRPCError({ code: 'FORBIDDEN', message: error.message });
    }
    throw new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: `Failed to annotate and upload document: ${
        error instanceof Error ? error.message : String(error)
      }`,
    });
  }
}

/**
 * jobIds requested for cancellation. The upload-job processing loop (see
 * `createUploadJob` below) is a fire-and-forget async task running inside
 * this same Next.js server process — there's no separate worker to signal,
 * so cancellation is a simple in-memory flag the loop checks between files.
 * A cancelled job stops before starting its next file; the file already in
 * flight is allowed to finish since none of the processing helpers support
 * mid-flight abort.
 */
// cancelledUploadJobIds, uploadFeeds and UploadFileFeed live in lib/upload/feeds.ts,
// shared with the raw file upload route (pages/api/upload/file.ts).

/**
 * Upload jobs run on this Next.js server process, a bounded number at a
 * time. Each job walks its files sequentially, so this is also the number
 * of documents being annotated/embedded/indexed at once - running every
 * submitted job at the same time swamps the annotation and embedding
 * services. Jobs beyond the limit stay 'pending' until a slot frees up.
 */
const UPLOAD_JOB_CONCURRENCY = Math.max(
  1,
  Number(process.env.UPLOAD_JOB_CONCURRENCY) || 2
);
/**
 * Files of a single upload job processed in parallel. Each file costs a few
 * seconds of mostly waiting on other services (embeddings, Elasticsearch,
 * MongoDB), so overlapping them speeds up large batches; lower it if those
 * services start timing out.
 */
const UPLOAD_FILE_CONCURRENCY = Math.max(
  1,
  Number(process.env.UPLOAD_FILE_CONCURRENCY) || 4
);
const queuedUploadJobs: Array<() => Promise<void>> = [];
let runningUploadJobs = 0;

function drainUploadJobQueue() {
  while (
    runningUploadJobs < UPLOAD_JOB_CONCURRENCY &&
    queuedUploadJobs.length > 0
  ) {
    const run = queuedUploadJobs.shift()!;
    runningUploadJobs += 1;
    run()
      .catch((error) => console.error('Upload job crashed:', error))
      .finally(() => {
        runningUploadJobs -= 1;
        drainUploadJobQueue();
      });
  }
}

function enqueueUploadJob(run: () => Promise<void>) {
  queuedUploadJobs.push(run);
  drainUploadJobQueue();
}

/**
 * Best-effort progress updates sent to the durable UploadJob record in the
 * backend. Failures here are logged but never thrown: a missed progress
 * update should not abort the underlying document processing.
 */
async function patchUploadJobStatus(
  jobId: string,
  token: string,
  body: { status?: string; error?: string }
) {
  try {
    if (body.error) {
      await UploadJobController.setError(jobId, body.error);
    } else if (body.status) {
      await UploadJobController.updateStatus(jobId, body.status);
    }
  } catch (error) {
    console.error('Failed to patch upload job status', jobId, error);
  }
}

async function patchUploadJobFile(
  jobId: string,
  fileId: string,
  token: string,
  body: {
    status?: string;
    progress?: number;
    error?: string;
    documentId?: string;
  }
) {
  try {
    await UploadJobController.updateFile(jobId, fileId, body);
  } catch (error) {
    console.error('Failed to patch upload job file', jobId, fileId, error);
  }
}

//TODO: modificare chiamata per cercare il doc in locale
const getDocumentById = async (
  id: number,
  deAnonimize?: boolean,
  collectionId?: string
): Promise<Document> => {
  try {
    const document = await DocumentController.getFullDocById(
      String(id),
      true,
      false,
      deAnonimize ?? false,
      true, // lightFeatures: only return fields needed by the frontend
      collectionId
    );
    return document;
  } catch (err) {
    console.error('Failed to load document', id, err);
    throw new TRPCError({
      code: 'NOT_FOUND',
      message: `Document with id '${id}' not found.`,
    });
  }
};

export type GetDocumentsDoc = {
  _id: string;
  id: number;
  name: string;
  preview: string;
};

export type GetPaginatedDocuments = {
  docs: GetDocumentsDoc[];
  totalDocs: number;
  limit: number;
  totalPages: number;
  page: number;
  pagingCounter: number;
  hasPrevPage: boolean;
  hasNextPage: boolean;
  prevPage: number | null;
  nextPage: number | null;
};

const getDocuments = async (
  cursor: number,
  limit: number,
  q?: string
): Promise<GetPaginatedDocuments> => {
  return DocumentController.findAll(q, limit, cursor);
};
/**
 * Move mentions between two clusters of a document
 * @param id Document ID
 * @param entities mentions moved from the source to the destination cluster
 * @param entitiesToSource mentions moved the other way
 * @param collectionId which copy of the document, if it is in several collections
 */
const moveEntitiesToCluster = async ({
  id,
  entities,
  entitiesToSource,
  annotationSet,
  sourceCluster,
  destinationCluster,
  collectionId,
  deAnonimize,
  token,
}: {
  id: string;
  entities: number[];
  entitiesToSource: number[];
  annotationSet: string;
  sourceCluster: number;
  destinationCluster: number;
  collectionId?: string;
  deAnonimize: boolean;
  token?: string;
}) => {
  const user = await getRequestUser(token);
  await requirePermission(user, 'document', 'update');

  if (sourceCluster === destinationCluster) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Source and destination cluster must differ.',
    });
  }

  // Full document, cluster centers included: all of it is saved back
  const doc: any = await DocumentController.getFullDocById(
    id,
    false,
    true,
    false,
    false,
    collectionId
  );

  const clusters: any[] = doc.features?.clusters?.[annotationSet] ?? [];
  const source = clusters.find((c) => c.id === sourceCluster);
  const destination = clusters.find((c) => c.id === destinationCluster);
  const annotations: any[] = doc.annotation_sets[annotationSet]?.annotations;

  if (!source || !destination || !annotations) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Cluster not found.' });
  }

  moveMentions(source, destination, entities, entitiesToSource);

  // Moved annotations must reference their new cluster
  annotations.forEach((annotation) => {
    const target = entities.includes(annotation.id)
      ? destination
      : entitiesToSource.includes(annotation.id)
      ? source
      : null;
    if (target) {
      annotation.features.cluster = target.id;
      annotation.features.title = target.title;
    }
  });

  await runSave({
    docId: id,
    annotationSets: doc.annotation_sets,
    features: doc.features,
    collectionId: doc.collectionId,
    token,
    elasticIndex: process.env.ELASTIC_INDEX,
  });

  return getDocumentById(id as any, deAnonimize, doc.collectionId);
};

const mergeClusters = async (
  docId: string,
  collectionId: string,
  keepClusterId: number,
  mergeAwayClusterId: number,
  token?: string
) => {
  const user = await getRequestUser(token);
  await requirePermission(user, 'document', 'update');

  if (keepClusterId === mergeAwayClusterId) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Cannot merge a cluster with itself.',
    });
  }

  const doc = (await DocumentController.getFullDocById(
    docId,
    false,
    true,
    false,
    false,
    collectionId
  )) as Document;

  const clusters = doc.features.clusters['entities_'];
  const annotations = doc.annotation_sets['entities_'].annotations;

  if (!clusters || !annotations) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Clusters not found.' });
  }

  // Find the clusters to be merged in the document
  const keepCluster = clusters.find((c) => c.id === keepClusterId);
  const mergeAwayClusterIndex = clusters.findIndex(
    (c) => c.id === mergeAwayClusterId
  );
  const mergeAwayCluster = clusters[mergeAwayClusterIndex];

  if (!keepCluster || !mergeAwayCluster) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Cluster not found.' });
  }

  // Add mentions of the cluster to be deleted to the cluster
  // that is kept
  keepCluster.mentions.push(...mergeAwayCluster.mentions);

  // Update the cluster id of the annotations that referenced the
  // cluster that is being merged away. Also update the names
  annotations.forEach((annotation) => {
    if (annotation.features.cluster === mergeAwayClusterId) {
      annotation.features.cluster = keepClusterId;
      annotation.features.title = keepCluster.title;
    }
  });

  // Remove the merged away cluster from the document
  clusters.splice(mergeAwayClusterIndex, 1);

  await runSave({
    docId,
    annotationSets: doc.annotation_sets,
    features: doc.features,
    collectionId,
    token,
    elasticIndex: process.env.ELASTIC_INDEX,
  });

  return { success: true };
};

// Ported from save.js's anonymizeMention() helper
const anonymizeMentionForEs = (mention: string) => {
  if (!mention) return '';
  return mention
    .split(' ')
    .map((word) =>
      word.length > 0 ? word[0] + '*'.repeat(word.length - 1) : ''
    )
    .join(' ');
};

/**
 * Ported from the documents backend's POST /save route: saves annotation
 * sets (+ optional features), diffs old vs. new annotations to keep the
 * collection's facets cache in sync, and - if an elasticIndex is given -
 * pushes the updated entity mentions into Elasticsearch.
 */
async function runSave({
  docId,
  annotationSets,
  features,
  collectionId,
  elasticIndex,
  token,
}: {
  docId: string;
  annotationSets: Record<string, any>;
  features?: { clusters?: Record<string, any[]> };
  collectionId: string;
  elasticIndex?: string;
  token?: string;
}) {
  const user = await getRequestUser(token);
  await requirePermission(user, 'document', 'update');

  // Fetch existing document/annotations (best-effort) before we overwrite them.
  // Scoped by collectionId since `docId` (a content hash) is not guaranteed
  // unique across collections - the same source file uploaded into two
  // collections produces two Document records sharing the same id.
  let existingDoc: any = null;
  try {
    existingDoc = await DocumentController.findOne(docId, null, collectionId);
  } catch (e) {
    existingDoc = null;
  }

  // Update annotation sets in MongoDB
  const resUpdate = await DocumentController.updateEntitiesAnnotationSet(
    docId,
    annotationSets,
    collectionId
  );

  // Update facets cache entries for the collection based on saved annotations
  try {
    const fullDoc: any = await DocumentController.findOne(
      docId,
      null,
      collectionId
    );
    if (collectionId) {
      const toAdd: Record<string, any[]> = {};
      const toDelete: Record<string, any[]> = {};

      const buildEntry = (ann: any, docIdForEntry: string) => {
        const mention = ann.features?.mention || '';
        const display_name = ann.features?.title || ann.originalKey || mention;
        const linking = ann.features?.linking;
        const is_linked = !!(linking && linking.is_nil === false);
        const id_ER = is_linked
          ? linking?.top_candidate?.url || ''
          : `${docIdForEntry}_${mention}`;
        return {
          start: ann.start,
          end: ann.end,
          id: ann.id,
          type: ann.type,
          doc_id: docIdForEntry,
          display_name,
          is_linked,
          id_ER,
        };
      };

      // Build old map
      const oldMaps: Record<string, Map<string, any>> = {};
      if (existingDoc && existingDoc.annotation_sets) {
        for (const oldSet of existingDoc.annotation_sets) {
          for (const ann of oldSet.annotations || []) {
            const entry = buildEntry(ann, existingDoc.id);
            const facetType = entry.type || 'unknown';
            oldMaps[facetType] = oldMaps[facetType] || new Map();
            const key = `${entry.id_ER}||${String(
              entry.display_name || ''
            ).toLowerCase()}`;
            oldMaps[facetType].set(key, entry);
          }
        }
      }

      // Build new map and toAdd (deduplicating by key)
      const newMaps: Record<string, Map<string, any>> = {};
      for (const annSet of resUpdate || []) {
        for (const ann of (annSet as any).annotations || []) {
          const entry = buildEntry(ann, fullDoc.id);
          const facetType = entry.type || 'unknown';
          newMaps[facetType] = newMaps[facetType] || new Map();
          const key = `${entry.id_ER}||${String(
            entry.display_name || ''
          ).toLowerCase()}`;
          if (!newMaps[facetType].has(key)) {
            newMaps[facetType].set(key, entry);
            toAdd[facetType] = toAdd[facetType] || [];
            toAdd[facetType].push({
              id_ER: entry.id_ER,
              doc_id: entry.doc_id,
              display_name: entry.display_name,
              is_linked: entry.is_linked,
              metadata: {},
            });
          }
        }
      }

      // Compute toDelete: items in oldMaps not present in newMaps
      for (const [facetType, map] of Object.entries(oldMaps)) {
        for (const [key, oldEntry] of Array.from(map.entries())) {
          const existsInNew = newMaps[facetType]?.has(key);
          if (!existsInNew) {
            toDelete[facetType] = toDelete[facetType] || [];
            toDelete[facetType].push({
              id_ER: oldEntry.id_ER,
              doc_id: oldEntry.doc_id,
              displayName: oldEntry.display_name,
            });
          }
        }
      }

      const cachePayload: Record<string, any> = {};
      if (Object.keys(toAdd).length) cachePayload.toAdd = toAdd;
      if (Object.keys(toDelete).length) cachePayload.toDelete = toDelete;

      if (Object.keys(cachePayload).length > 0) {
        try {
          await CollectionController.updateCache(cachePayload, collectionId);
        } catch (e) {
          console.error(
            'Failed to update facets cache for collection',
            collectionId,
            e
          );
        }
      }
    }
  } catch (e) {
    console.error('Error computing/updating facets cache after save:', e);
  }

  // Update features if provided
  let featuresUpdateResult: any = null;
  if (features !== undefined) {
    featuresUpdateResult = await DocumentController.updateDocumentFeatures(
      docId,
      features,
      collectionId
    );
  }

  // Update Elasticsearch index if elasticIndex is provided
  if (elasticIndex) {
    try {
      // Get the updated document with clusters from features
      // Use the features that were just saved, or fetch from DB if not provided
      let clustersToUse = features?.clusters;
      // Which entities are anonymized follows the user's choice at upload
      // (features.anonymized / anonymizeTypes), never a fixed list of types.
      let docFeatures: any = features;

      if (!clustersToUse || (features as any)?.anonymized === undefined) {
        const doc: any = await DocumentController.findOne(
          docId,
          null,
          collectionId
        );
        clustersToUse ??= doc.features?.clusters;
        docFeatures = { ...(doc.features ?? {}), ...(features ?? {}) };
      }

      if (clustersToUse) {
        // Find the entities annotation set name - use "entities_"
        const entitiesAnnotationSetName = Object.keys(annotationSets).find(
          (name) => name === 'entities_'
        );

        if (
          entitiesAnnotationSetName &&
          (clustersToUse as any)[entitiesAnnotationSetName]
        ) {
          const clusters = (clustersToUse as any)[entitiesAnnotationSetName];

          // Get the annotations from the annotation set
          const annotations =
            annotationSets[entitiesAnnotationSetName]?.annotations || [];

          // Transform individual annotations to Elasticsearch format. `id_ER`
          // must use the same scheme as the facets cache (buildEntry() above
          // and every bulk-imported document already in Elasticsearch):
          // the cluster's real URL when linked, otherwise a
          // `${docId}_${mention}` synthetic id - NOT the local cluster id
          // number. Facet clicks filter search results by id_ER, so using a
          // different scheme here silently made saved/edited annotations
          // unfindable via their own facet even though the facet itself
          // displayed correctly (the facet-cache write and this ES write are
          // separate code paths that must agree on id_ER).
          const mentions = annotations
            .map((annotation: any) => {
              const clusterId = annotation.features?.cluster;
              if (!clusterId) return null;

              const cluster = clusters.find((c: any) => c.id === clusterId);
              const type = annotation.type || 'unknown';
              const mention = annotation.features?.mention || '';
              const shouldAnonymize = isAnonymizedAnnotation(annotation, docFeatures);
              const isLinked = cluster ? Boolean(cluster.url) : false;
              const id_ER = isLinked ? cluster.url : `${docId}_${mention}`;
              return {
                id: annotation.id,
                id_ER,
                start: annotation.start || 0,
                end: annotation.end || 0,
                type,
                mention,
                is_linked: isLinked,
                anonymize: shouldAnonymize,
                display_name: cluster?.title
                  ? shouldAnonymize
                    ? anonymizeMentionForEs(cluster.title)
                    : cluster.title
                  : shouldAnonymize
                  ? anonymizeMentionForEs(mention)
                  : mention,
              };
            })
            .filter((m: any) => m !== null);

          // Update Elasticsearch directly (in-process, no HTTP hop needed)
          await addAnnotationsToDocumentEs(
            elasticIndex,
            String(docId),
            mentions,
            collectionId
          );
        } else {
        }
      } else {
      }
    } catch (error: any) {
      console.error('Error updating Elasticsearch annotations:', error.message);
      // Don't fail the entire request if Elasticsearch update fails
    }
  }

  return {
    annotationSets: resUpdate,
    features: featuresUpdateResult ? featuresUpdateResult.features : undefined,
    success: true,
  };
}

/**
 * Ported from the documents backend's POST /document/by-ids route: fetches
 * each doc via getFullDocById and flattens its annotation sets into a single
 * annotations array, enriching each with display_name/is_linked/id_ER.
 */
async function fetchDocumentsByIdsEnriched(
  ids: string[],
  deAnonimize: boolean
) {
  const results = await Promise.allSettled(
    ids.map(async (id) => {
      const doc: any = await DocumentController.getFullDocById(
        id,
        true,
        false,
        deAnonimize === true,
        true // lightFeatures: only return fields needed by the frontend
      );

      // Collect annotations from all annotation sets and ensure id_ER/display_name are present
      const annotations: any[] = [];
      if (doc && doc.annotation_sets) {
        Object.values(doc.annotation_sets).forEach((set: any) => {
          if (Array.isArray(set.annotations)) {
            set.annotations.forEach((entity: any) => {
              const ann = { ...entity };
              try {
                const mention = (doc.text || '').substring(
                  entity.start,
                  entity.end
                );
                const linking = entity.features?.linking;
                if (linking && linking.is_nil === false) {
                  ann.display_name = entity.features?.title || mention;
                  ann.is_linked = true;
                  ann.id_ER = linking?.top_candidate?.url || '';
                } else {
                  ann.display_name = mention;
                  ann.is_linked = false;
                  ann.id_ER = `${doc.id}_${mention}`;
                }
              } catch (e) {
                // fallback: leave ann as-is
              }
              annotations.push(ann);
            });
          }
        });
      }

      return {
        _id: doc._id || String(doc.id),
        id: doc.id,
        // always provide a canonical mongo_id so frontend can dedupe reliably
        mongo_id: doc._id || String(doc.id),
        text: doc.preview || doc.text || '',
        name: doc.name || '',
        annotations,
      };
    })
  );

  return results
    .filter((r) => r.status === 'fulfilled')
    .map((r: any) => r.value);
}

export const documents = createRouter()
  .query('getDocument', {
    input: z.object({
      id: z.any(),
      deAnonimize: z.boolean().default(false),
      // Disambiguates between duplicate documents that share the same
      // content-hash id across different collections - pass the collection
      // the document is being opened from whenever it's known.
      collectionId: z.string().optional(),
    }),
    resolve: ({ input }) => {
      const { id, deAnonimize, collectionId } = input;
      return getDocumentById(id, deAnonimize, collectionId);
    },
  })
  .query('getDocuments', {
    input: z.object({
      ids: z.array(z.any()),
      deAnonimize: z.boolean().default(false),
      collectionId: z.string().optional(),
    }),
    resolve: async ({ input }) => {
      const { ids, deAnonimize, collectionId } = input;
      const docs: Document[] = await Promise.all(
        ids.map((id) => getDocumentById(id, deAnonimize, collectionId))
      );

      return docs;
    },
  })
  .query('inifniteDocuments', {
    input: z.object({
      q: z.string().nullish(),
      limit: z.number().min(1).max(100).nullish(),
      cursor: z.number().nullish(),
    }),
    resolve: ({ input }) => {
      const { q: qInput, cursor: cursorInput, limit: limitInput } = input;
      const q = qInput || '';
      const cursor = cursorInput || 1;
      const limit = limitInput || 20;

      return getDocuments(cursor, limit, q);
    },
  })
  // Services CRUD - ported from documents backend's Service model + routes
  .query('getServices', {
    input: z.object({
      token: z.string(),
    }),
    resolve: async () => {
      try {
        await dbConnect();
        return await ServiceModel.find({}).lean();
      } catch (error: any) {
        console.error('Failed to fetch services', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error.message || 'Failed to fetch services',
        });
      }
    },
  })
  .mutation('createService', {
    input: z.object({
      name: z.string(),
      uri: z.string(),
      serviceType: z.string(),
      description: z.string().optional(),
      token: z.string(),
    }),
    resolve: async ({ input }) => {
      const { token, ...body } = input;
      try {
        const user = await getRequestUser(token);
        await requirePermission(user, 'settings', 'pipeline');
        await dbConnect();
        const svc = serviceDTO(body);
        return await svc.save();
      } catch (error: any) {
        console.error('Failed to create service', error);
        if (error instanceof PermissionDeniedError) {
          throw new TRPCError({ code: 'FORBIDDEN', message: error.message });
        }
        // Mongo duplicate-key error (Service.name is unique)
        if (error.code === 11000) {
          throw new TRPCError({
            code: 'CONFLICT',
            message: 'Service with this name already exists',
          });
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error.message || 'Failed to create service',
        });
      }
    },
  })
  .mutation('updateService', {
    input: z.object({
      id: z.string(),
      name: z.string().optional(),
      uri: z.string().optional(),
      serviceType: z.string().optional(),
      description: z.string().optional(),
      disabled: z.boolean().optional(),
      token: z.string(),
    }),
    resolve: async ({ input }) => {
      const { token, id, ...update } = input;
      try {
        const user = await getRequestUser(token);
        await requirePermission(user, 'settings', 'pipeline');
        await dbConnect();
        const updated = await ServiceModel.findByIdAndUpdate(id, update, {
          new: true,
        });
        if (!updated) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Service not found',
          });
        }
        return updated;
      } catch (error: any) {
        if (error instanceof TRPCError) throw error;
        if (error instanceof PermissionDeniedError) {
          throw new TRPCError({ code: 'FORBIDDEN', message: error.message });
        }
        console.error('Failed to update service', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error.message || 'Failed to update service',
        });
      }
    },
  })
  .mutation('deleteService', {
    input: z.object({
      id: z.string(),
      token: z.string(),
    }),
    resolve: async ({ input }) => {
      const { id, token } = input;
      try {
        const user = await getRequestUser(token);
        await requirePermission(user, 'settings', 'pipeline');
        await dbConnect();
        const deleted = await ServiceModel.findByIdAndDelete(id);
        if (!deleted) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Service not found',
          });
        }
        return { message: 'deleted' };
      } catch (error: any) {
        if (error instanceof TRPCError) throw error;
        if (error instanceof PermissionDeniedError) {
          throw new TRPCError({ code: 'FORBIDDEN', message: error.message });
        }
        console.error('Failed to delete service', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error.message || 'Failed to delete service',
        });
      }
    },
  })
  // Configuration endpoints
  .query('getConfigurations', {
    input: z.object({
      token: z.string(),
    }),
    resolve: async ({ input }) => {
      try {
        const user = await getRequestUser(input.token);
        await dbConnect();
        return await ConfigurationModel.find({ userId: user.sub }).lean();
      } catch (error: any) {
        console.error('Failed to fetch configurations', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error.message || 'Failed to fetch configurations',
        });
      }
    },
  })
  .query('getActiveConfiguration', {
    input: z.object({
      token: z.string(),
    }),
    resolve: async ({ input }) => {
      try {
        const user = await getRequestUser(input.token);
        await dbConnect();
        const activeConfig = await ConfigurationModel.findOne({
          userId: user.sub,
          isActive: true,
        }).lean();
        // If no active configuration, return null instead of throwing
        // (mirrors the old backend's 404-means-null behavior on this query)
        return activeConfig || null;
      } catch (error: any) {
        console.error('Failed to fetch active configuration', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error.message || 'Failed to fetch active configuration',
        });
      }
    },
  })
  .mutation('createConfiguration', {
    input: z.object({
      name: z.string(),
      // steps: ordered array of pipeline steps (new format)
      steps: z.array(z.any()).optional(),
      // services: legacy slot-map kept for backward compat
      services: z.record(z.string(), z.any()).optional(),
      isActive: z.boolean().optional(),
      token: z.string(),
    }),
    resolve: async ({ input }) => {
      const { token, name, steps, services, isActive } = input;
      try {
        const user = await getRequestUser(token);
        await requirePermission(user, 'settings', 'pipeline');
        await dbConnect();

        // If this is set as active, deactivate all other configurations for this user
        if (isActive) {
          await ConfigurationModel.updateMany(
            { userId: user.sub, isActive: true },
            { $set: { isActive: false } }
          );
        }

        const config = configurationDTO({
          userId: user.sub,
          name,
          steps,
          services,
          isActive,
        });
        return await config.save();
      } catch (error: any) {
        console.error('Failed to create configuration', error);
        if (error instanceof PermissionDeniedError) {
          throw new TRPCError({ code: 'FORBIDDEN', message: error.message });
        }
        // Mongo duplicate-key error (userId+name is unique)
        if (error.code === 11000) {
          throw new TRPCError({
            code: 'CONFLICT',
            message: 'Configuration with this name already exists',
          });
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error.message || 'Failed to create configuration',
        });
      }
    },
  })
  .mutation('updateConfiguration', {
    input: z.object({
      id: z.string(),
      name: z.string().optional(),
      // steps: ordered array of pipeline steps (new format)
      steps: z.array(z.any()).optional(),
      // services: legacy slot-map kept for backward compat
      services: z.record(z.string(), z.any()).optional(),
      isActive: z.boolean().optional(),
      token: z.string(),
    }),
    resolve: async ({ input }) => {
      const { token, id, ...update } = input;
      try {
        const user = await getRequestUser(token);
        await requirePermission(user, 'settings', 'pipeline');
        await dbConnect();

        // Verify the configuration belongs to the user
        const existingConfig = await ConfigurationModel.findOne({
          _id: id,
          userId: user.sub,
        });
        if (!existingConfig) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Configuration not found',
          });
        }

        // If setting this as active, deactivate all other configurations
        if (update.isActive) {
          await ConfigurationModel.updateMany(
            { userId: user.sub, _id: { $ne: id }, isActive: true },
            { $set: { isActive: false } }
          );
        }

        return await ConfigurationModel.findByIdAndUpdate(id, update, {
          new: true,
        });
      } catch (error: any) {
        if (error instanceof TRPCError) throw error;
        if (error instanceof PermissionDeniedError) {
          throw new TRPCError({ code: 'FORBIDDEN', message: error.message });
        }
        console.error('Failed to update configuration', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error.message || 'Failed to update configuration',
        });
      }
    },
  })
  .mutation('deleteConfiguration', {
    input: z.object({
      id: z.string(),
      token: z.string(),
    }),
    resolve: async ({ input }) => {
      const { id, token } = input;
      try {
        const user = await getRequestUser(token);
        await requirePermission(user, 'settings', 'pipeline');
        await dbConnect();

        const deleted = await ConfigurationModel.findOneAndDelete({
          _id: id,
          userId: user.sub,
        });
        if (!deleted) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Configuration not found',
          });
        }
        return { message: 'deleted' };
      } catch (error: any) {
        if (error instanceof TRPCError) throw error;
        if (error instanceof PermissionDeniedError) {
          throw new TRPCError({ code: 'FORBIDDEN', message: error.message });
        }
        console.error('Failed to delete configuration', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error.message || 'Failed to delete configuration',
        });
      }
    },
  })
  .mutation('activateConfiguration', {
    input: z.object({
      id: z.string(),
      token: z.string(),
    }),
    resolve: async ({ input }) => {
      const { id, token } = input;
      try {
        const user = await getRequestUser(token);
        await requirePermission(user, 'settings', 'pipeline');
        await dbConnect();

        // Verify the configuration belongs to the user
        const existingConfig = await ConfigurationModel.findOne({
          _id: id,
          userId: user.sub,
        });
        if (!existingConfig) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Configuration not found',
          });
        }

        // Deactivate all other configurations for this user
        await ConfigurationModel.updateMany(
          { userId: user.sub, _id: { $ne: id } },
          { $set: { isActive: false } }
        );

        // Activate this configuration
        return await ConfigurationModel.findByIdAndUpdate(
          id,
          { $set: { isActive: true } },
          { new: true }
        );
      } catch (error: any) {
        if (error instanceof TRPCError) throw error;
        if (error instanceof PermissionDeniedError) {
          throw new TRPCError({ code: 'FORBIDDEN', message: error.message });
        }
        console.error('Failed to activate configuration', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error.message || 'Failed to activate configuration',
        });
      }
    },
  })
  .mutation('moveEntitiesToCluster', {
    input: z.object({
      id: z.string(),
      annotationSet: z.string(),
      entities: z.array(z.number()),
      entitiesToSource: z.array(z.number()).default([]),
      sourceCluster: z.number(),
      destinationCluster: z.number(),
      collectionId: z.string().optional(),
      deAnonimize: z.boolean().default(false),
      token: z.string().optional(),
    }),
    resolve: async ({ input }) => {
      try {
        return await moveEntitiesToCluster(input);
      } catch (error: any) {
        if (error instanceof PermissionDeniedError) {
          throw new TRPCError({ code: 'FORBIDDEN', message: error.message });
        }
        if (error instanceof TRPCError) throw error;
        console.error(error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: `Could not update the clusters of document '${input.id}'.`,
        });
      }
    },
  })
  .mutation('mergeClusters', {
    input: z.object({
      collectionId: z.string(),
      docId: z.string(),
      keepClusterId: z.number(),
      mergeAwayClusterId: z.number(),
      token: z.string().optional(),
    }),
    resolve: async ({ input }) => {
      const { collectionId, docId, keepClusterId, mergeAwayClusterId, token } =
        input;

      try {
        return await mergeClusters(
          docId,
          collectionId,
          keepClusterId,
          mergeAwayClusterId,
          token
        );
      } catch (error: any) {
        // Pass the error to the client if coming from the merge utility
        if (error instanceof TRPCError) throw error;
        if (error instanceof PermissionDeniedError) {
          throw new TRPCError({ code: 'FORBIDDEN', message: error.message });
        }
        console.error('Failed to merge clusters');
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Could not complete the merge',
        });
      }
    },
  })
  .mutation('deleteDocument', {
    // `docId` is a content hash that other collections' copies may share -
    // `collectionId` says which copy to delete.
    input: z.object({ docId: z.string(), collectionId: z.string().optional() }),
    resolve: async ({ input }) => runDeleteDocument(input.docId, input.collectionId),
  })
  .mutation('deleteAnnotationSet', {
    input: z.object({
      docId: z.string(),
      annotationSetId: z.string(),
    }),
    resolve: async ({ input }) => {
      const { annotationSetId } = input;
      await dbConnect();
      const result = await AnnotationSetModel.deleteOne({
        _id: annotationSetId,
      } as any);
      await AnnotationModel.deleteMany({ annotationSetId } as any);
      return result;
    },
  })
  .mutation('save', {
    input: z.object({
      collectionId: z.string(),
      docId: z.string(),
      token: z.string(),
      annotationSets: z.record(z.string(), z.any()),
      features: z
        .object({
          clusters: z.record(z.string(), z.array(z.any())).optional(),
        })
        .optional(),
    }),
    resolve: async ({ input }) => {
      const { docId, annotationSets, features, token, collectionId } = input;
      const elasticIndex = process.env.ELASTIC_INDEX;
      try {

        const result = await runSave({
          docId,
          annotationSets,
          features,
          collectionId,
          elasticIndex,
          token,
        });


        // runSave() returns { annotationSets, features, success } - the real
        // array of DB-persisted annotation sets (with server-assigned _ids
        // etc.) lives at result.annotationSets. This used to be checked with
        // `Array.isArray(result)`, which is never true (result is always an
        // object), so every save silently discarded the real server result
        // and echoed the client's own submitted data back instead.
        if (result && Array.isArray(result.annotationSets)) {
          return result.annotationSets;
        } else {
          console.warn(
            'runSave returned no annotationSets array, falling back to originally submitted data'
          );
          return Object.values(annotationSets);
        }
      } catch (error: any) {
        console.error('Error saving annotations:', error);

        if (error instanceof PermissionDeniedError) {
          throw new TRPCError({ code: 'FORBIDDEN', message: error.message });
        }

        // More detailed error message based on error type
        if (error instanceof DOMException && error.name === 'AbortError') {
          console.error('Save operation timed out after 30 seconds');
          throw new TRPCError({
            code: 'TIMEOUT',
            message: 'Save operation timed out. Please try again.',
          });
        } else {
          console.error('Failed to save annotations:', error);

          // Return original annotation sets instead of throwing an error
          // This prevents the client from getting into a bad state
          console.warn('Returning original annotation sets due to save error');
          return Object.values(annotationSets);
        }
      }
    },
  })
  .mutation('createDocument', {
    input: z.object({
      document: z.object({
        text: z.string(),
        annotation_sets: z.record(z.string(), z.any()),
        preview: z.string().optional(),
        name: z.string().optional(),
        features: z.record(z.string(), z.any()).optional(),
        offset_type: z.string().optional(),
      }),
      collectionId: z.string(),
      token: z.string().optional(),
      toAnonymize: z.boolean(),
      anonymizeTypes: z.array(z.string()).optional(),
    }),
    resolve: async ({ input }) => runCreateDocument(input),
  })
  .mutation('deanonymizeKey', {
    input: z.object({
      key: z.string(),
    }),
    resolve: async ({ input }) => {
      const { key } = input;

      try {
        const result = await makeDecryptionRequest(key);

        if (result.error) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: result.error,
          });
        }

        return { key: result.fieldToDecrypt, value: result.decryptedData };
      } catch (error) {
        console.error('Error deanonymizing key:', error);
        if (error instanceof TRPCError) {
          throw error;
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: `Failed to deanonymize key: ${
            error instanceof Error ? error.message : String(error)
          }`,
        });
      }
    },
  })
  .mutation('deanonymizeKeys', {
    input: z.object({
      keys: z.array(z.string()),
    }),
    resolve: async ({ input }) => {
      const { keys } = input;

      try {
        const batchResults = await makeBatchDecryptionRequest(keys);

        const deanonymized: Record<string, string> = {};
        for (const item of batchResults) {
          if (item && item.fieldToDecrypt) {
            deanonymized[item.fieldToDecrypt] = item.decryptedData ?? null;
          }
        }

        return deanonymized;
      } catch (error) {
        console.error('Error deanonymizing keys:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: `Failed to deanonymize keys: ${
            error instanceof Error ? error.message : String(error)
          }`,
        });
      }
    },
  })
  .query('getDocumentsByIds', {
    input: z.object({
      ids: z.array(z.string()),
      deAnonimize: z.boolean().optional(),
    }),
    resolve: async ({ input }) => {
      const { ids, deAnonimize } = input;
      try {
        const results = await Promise.allSettled(
          ids.map(async (id) => {
            // Fetch full document and transform into a search-like hit
            const doc: any = await DocumentController.getFullDocById(
              id,
              true,
              false,
              deAnonimize ?? false,
              true // lightFeatures: only return fields needed by the frontend
            );

            // Collect annotations from all annotation sets
            const annotations: EntityAnnotation[] = [];
            if (doc && doc.annotation_sets) {
              Object.values(doc.annotation_sets).forEach((set: any) => {
                if (Array.isArray(set.annotations)) {
                  annotations.push(...set.annotations);
                }
              });
            }

            // Map to FacetedQueryHit-like shape used in the frontend
            return {
              _id: doc._id || String(doc.id),
              id: doc.id,
              mongo_id: doc._id,
              text: doc.preview || doc.text || '',
              name: doc.name || '',
              annotations,
            };
          })
        );

        // Return only fulfilled results
        const hits = results
          .filter((r) => r.status === 'fulfilled')
          .map((r: any) => r.value);

        return hits;
      } catch (error: any) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error?.message || 'Failed to fetch documents by ids',
        });
      }
    },
  })
  .mutation('fetchFacetDocuments', {
    input: z.object({
      ids: z.array(z.string()),
      deAnonimize: z.boolean().optional(),
      token: z.string().optional(),
    }),
    resolve: async ({ input }) => {
      const { ids, deAnonimize, token } = input;
      // If auth is enabled but no token supplied, avoid calling backend and return empty
      if (
        (!token || typeof token !== 'string' || token.trim().length === 0) &&
        process.env.USE_AUTH !== 'false'
      ) {
        return [];
      }
      try {
        const result = await fetchDocumentsByIdsEnriched(ids, deAnonimize ?? false);
        return result || [];
      } catch (error: any) {
        // Log detailed error for debugging (including possible FetchError.data)
        try {
          console.error('[trpc.document.fetchFacetDocuments] error', error);
          if (error && typeof error === 'object') {
            // If fetchJson threw a FetchError with .data, log it
            // @ts-ignore
            if (error.data) {
              // @ts-ignore
              console.error(
                '[trpc.document.fetchFacetDocuments] response data:',
                error.data
              );
            }
            // log stack if available
            if (error.stack) console.error(error.stack);
          }
        } catch (e) {
          console.error('Failed to log fetchFacetDocuments error', e);
        }

        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message:
            (error && error.message) ||
            (error && typeof error === 'object' && JSON.stringify(error)) ||
            'Failed to fetch facet documents',
        });
      }
    },
  })
  .mutation('annotateAndUpload', {
    input: z.object({
      text: z.string(),
      collectionId: z.string(),
      name: z.string().optional(),
      token: z.string().optional(),
      configurationId: z.string().optional(),
      toAnonymize: z.boolean(),
      anonymizeTypes: z.array(z.string()).optional(),
    }),
    resolve: async ({ input }) => runAnnotateAndUpload(input),
  })
  .mutation('createUploadJob', {
    input: z.object({
      collectionId: z.string().min(1, 'A collection is required'),
      uploadType: z.enum(['json', 'txt']),
      // File contents sent inline (small uploads, scripts). The browser
      // sends none: it lists the names in `fileNames` and then uploads each
      // file's raw bytes to /api/upload/file (pages/api/upload/file.ts).
      files: z
        .array(z.object({ fileName: z.string(), content: z.string() }))
        .default([]),
      // Names of ALL the job's files, in sending order (defaults to `files`),
      // so the job lists every file from the start.
      fileNames: z.array(z.string()).optional(),
      token: z.string().optional(),
      refreshToken: z.string().optional(),
      configurationId: z.string().optional(),
      toAnonymize: z.boolean().optional(),
      anonymizeTypes: z.array(z.string()).optional(),
    }),
    resolve: async ({ input }) => {
      const {
        collectionId,
        uploadType,
        files: firstFiles,
        token,
        refreshToken,
        configurationId,
        toAnonymize,
        anonymizeTypes,
      } = input;
      // Mutable - refreshed in place as the (potentially long-running)
      // job below outlives the short-lived access token it started with.
      let tokenForApi = token ?? '';
      let refreshTokenForApi = refreshToken ?? '';

      // Refreshes `tokenForApi` when it's stale/near-expiry and a refresh
      // token is available. Best-effort: if refreshing fails (or no
      // refresh token was supplied), the caller proceeds with whatever
      // token it has and lets the downstream call fail normally.
      let tokenRefresh: Promise<void> | null = null;
      const ensureFreshToken = async () => {
        if (!refreshTokenForApi || !isAccessTokenStale(tokenForApi)) return;
        // Files of a job are processed in parallel; share one refresh (the
        // refresh token is single-use) instead of racing several.
        tokenRefresh ??= (async () => {
          try {
            const refreshed = await refreshKeycloakToken(refreshTokenForApi);
            tokenForApi = refreshed.accessToken;
            refreshTokenForApi = refreshed.refreshToken;
          } catch (error) {
            console.error(
              'Failed to refresh Keycloak access token for upload job:',
              error
            );
          } finally {
            tokenRefresh = null;
          }
        })();
        await tokenRefresh;
      };

      const allFileNames = input.fileNames ?? firstFiles.map((f) => f.fileName);
      if (allFileNames.length === 0) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'No files to upload' });
      }
      const totalFiles = allFileNames.length;

      let job: any;
      let feed: UploadFileFeed;
      try {
        const user = await getRequestUser(tokenForApi);
        await requirePermission(user, 'collections', 'update');
        feed = new UploadFileFeed(user.sub, totalFiles);
        job = await UploadJobController.create({
          userId: user.sub,
          collectionId,
          uploadType,
          fileNames: allFileNames,
          configuration: {
            configurationId,
            toAnonymize: toAnonymize ?? false,
            anonymizeTypes,
          },
        });
      } catch (error) {
        console.error('Failed to create upload job:', error);
        if (error instanceof PermissionDeniedError) {
          throw new TRPCError({ code: 'FORBIDDEN', message: error.message });
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: `Failed to create upload job: ${
            error instanceof Error ? error.message : String(error)
          }`,
        });
      }

      const jobId: string = job.jobId;
      const jobTag = `[upload ${jobId}]`;
      console.log(
        `${jobTag} queued: ${totalFiles} ${uploadType} file(s) for collection ${collectionId}` +
          ` (anonymize: ${toAnonymize ?? false}, ${queuedUploadJobs.length} job(s) ahead)` +
          (firstFiles.length < totalFiles ? `; ${firstFiles.length} received, the rest still uploading` : '')
      );
      // Job file entries are created in `allFileNames` order, and files arrive
      // in that order: file i is entry i (also right with duplicate names).
      const jobFileIds: string[] = (job.files || []).map((f: any) => f.fileId);
      feed.push(firstFiles);
      uploadFeeds.set(jobId, feed);

      // Fire-and-forget: this loop runs on the Next.js server (queued behind
      // other upload jobs, see `enqueueUploadJob`) after this resolver
      // returns. The server process (`next start`) is
      // persistent, so it is fully decoupled from the client connection —
      // closing the browser tab does not stop it. Every state change is
      // persisted to MongoDB via the upload-jobs API so any tab (or a fresh
      // one after a refresh) can pick up the current progress at any time.
      enqueueUploadJob(async () => {
        try {
          // Cancelled before processing even started (e.g. the user clicked
          // cancel while the job was still "pending") - leave the
          // already-set 'cancelled' status alone.
          if (cancelledUploadJobIds.has(jobId)) {
            console.log(`${jobTag} cancelled before it started`);
            return;
          }

          console.log(`${jobTag} started`);
          const jobStartedAt = Date.now();
          let completedCount = 0;
          let failedCount = 0;

          await patchUploadJobStatus(jobId, tokenForApi, {
            status: 'processing',
          });

          let anyFailed = false;
          let wasCancelled = false;
          for (let fileIndex = 0; fileIndex < totalFiles; fileIndex++) {
            if (cancelledUploadJobIds.has(jobId)) {
              wasCancelled = true;
              break;
            }
            // Waits if this file is still being sent by the browser.
            const file = await feed.next();
            if (cancelledUploadJobIds.has(jobId)) {
              wasCancelled = true;
              break;
            }
            if (!file) {
              // The browser stopped sending: the files that never arrived fail.
              console.error(
                `${jobTag}: ${totalFiles - fileIndex} file(s) never arrived, marking them failed`
              );
              for (let i = fileIndex; i < totalFiles; i++) {
                anyFailed = true;
                failedCount++;
                await patchUploadJobFile(jobId, jobFileIds[i], tokenForApi, {
                  status: 'failed',
                  error: 'The upload was interrupted before this file was sent',
                });
              }
              break;
            }
            const fileTag = `${jobTag} file ${fileIndex + 1}/${totalFiles} "${
              file.fileName
            }"`;
            const fileStartedAt = Date.now();

            const fileId = jobFileIds[fileIndex];
            if (!fileId) continue;

            await ensureFreshToken();

            await patchUploadJobFile(jobId, fileId, tokenForApi, {
              status: 'processing',
            });

            console.log(`${fileTag}: processing`);
            try {
              let doc: any;
              if (uploadType === 'json') {
                doc = await runCreateDocument({
                  document: JSON.parse(file.content),
                  collectionId,
                  token: tokenForApi,
                  toAnonymize: toAnonymize ?? false,
                  anonymizeTypes,
                });
              } else {
                doc = await runAnnotateAndUpload({
                  text: file.content,
                  collectionId,
                  name: file.fileName.replace(/\.txt$/i, ''),
                  token: tokenForApi,
                  configurationId,
                  toAnonymize: toAnonymize ?? false,
                  anonymizeTypes,
                });
              }

              await patchUploadJobFile(jobId, fileId, tokenForApi, {
                status: 'completed',
                progress: 100,
                documentId: String(doc?.id ?? doc?._id ?? ''),
              });
              completedCount++;
              console.log(
                `${fileTag}: done in ${Date.now() - fileStartedAt}ms (document ${String(
                  doc?.id ?? doc?._id ?? ''
                )})`
              );
            } catch (error) {
              anyFailed = true;
              failedCount++;
              console.error(
                `${fileTag}: failed after ${Date.now() - fileStartedAt}ms:`,
                error instanceof Error ? error.message : String(error)
              );
              await patchUploadJobFile(jobId, fileId, tokenForApi, {
                status: 'failed',
                error: error instanceof Error ? error.message : String(error),
              });
            }
          };
          const worker = async () => {
            while (nextFileIndex < files.length) {
              if (cancelledUploadJobIds.has(jobId)) {
                wasCancelled = true;
                return;
              }
              await processFile(nextFileIndex++);
            }
          };
          await Promise.all(
            Array.from(
              { length: Math.min(UPLOAD_FILE_CONCURRENCY, files.length) },
              worker
            )
          );

          // If cancelled, the 'cancelled' status was already set by
          // `cancelUploadJob` - don't overwrite it with completed/failed.
          if (!wasCancelled) {
            await patchUploadJobStatus(jobId, tokenForApi, {
              status: anyFailed ? 'completed_with_errors' : 'completed',
            });
          }
          console.log(
            `${jobTag} ${
              wasCancelled
                ? 'cancelled'
                : anyFailed
                ? 'finished with errors'
                : 'finished'
            } in ${((Date.now() - jobStartedAt) / 1000).toFixed(1)}s: ${completedCount} done, ${failedCount} failed, ${
              totalFiles - completedCount - failedCount
            } not processed`
          );
        } catch (error) {
          console.error('Upload job processing failed:', jobId, error);
          await patchUploadJobStatus(jobId, tokenForApi, {
            status: 'failed',
            error: error instanceof Error ? error.message : String(error),
          });
        } finally {
          cancelledUploadJobIds.delete(jobId);
          uploadFeeds.delete(jobId);
        }
      });

      return { jobId };
    },
  })

  .query('getUploadJob', {
    input: z.object({ jobId: z.string(), token: z.string().optional() }),
    resolve: async ({ input }) => {
      const user = await getRequestUser(input.token);
      const job: any = await UploadJobController.getByJobId(input.jobId);
      if (!job) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Job not found' });
      }
      if (job.userId !== user.sub) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
      }
      return job;
    },
  })
  .query('getRecentUploadJobs', {
    input: z.object({
      collectionId: z.string().optional(),
      token: z.string().optional(),
      limit: z.number().optional(),
    }),
    resolve: async ({ input }) => {
      const user = await getRequestUser(input.token);
      return UploadJobController.listRecent({
        userId: user.sub,
        collectionId: input.collectionId,
        limit: input.limit,
      });
    },
  })
  .mutation('dismissUploadJob', {
    input: z.object({ jobId: z.string(), token: z.string().optional() }),
    resolve: async ({ input }) => {
      const user = await getRequestUser(input.token);
      const deleted = await UploadJobController.remove(input.jobId, user.sub);
      if (!deleted) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Job not found' });
      }
      return { message: 'deleted' };
    },
  })
  .mutation('cancelUploadJob', {
    input: z.object({ jobId: z.string(), token: z.string().optional() }),
    resolve: async ({ input }) => {
      // Signal the background processing loop (see `createUploadJob`) to
      // stop before its next file, and mark the job cancelled right away so
      // the UI reflects it immediately.
      cancelledUploadJobIds.add(input.jobId);
      // A job still waiting for files from the browser stops waiting.
      uploadFeeds.get(input.jobId)?.close();
      try {
        const user = await getRequestUser(input.token);
        const existing: any = await UploadJobController.getByJobId(input.jobId);
        if (!existing) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Job not found' });
        }
        if (existing.userId !== user.sub) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
        }
        return await UploadJobController.updateStatus(input.jobId, 'cancelled');
      } catch (error) {
        if (error instanceof TRPCError) {
          throw error;
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: `Failed to cancel upload job: ${
            error instanceof Error ? error.message : String(error)
          }`,
        });
      }
    },
  });
