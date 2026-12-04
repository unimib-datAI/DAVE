// Builds the HippoRAG graph of one collection.
//
// What the graph is: two kinds of nodes - ENTITIES (people, organisations...
// DAVE already extracted) and PASSAGES (document chunks) - joined by weighted
// edges. Retrieval (retrieve.ts) later walks this graph with Personalized
// PageRank, so passages linked through shared entities surface together.
//
// Stages, in order (the same names the UI shows, see HippoBuildStage):
//
//   1. loading   - for each document, read its passages and entities:
//        passages  = the chunks already indexed in Elasticsearch (text and
//                    embedding are reused; if a document is missing from the
//                    index it is chunked and embedded here as a fallback)
//        entities  = the `entities_` annotations DAVE already extracted
//                    (linked entities merge across documents by their
//                    knowledge-base URL, unlinked ones by normalized text)
//   1b. ner      - ONLY if the collection has no entity annotations at all: the
//                  LLM finds the entities of each passage (see ner.ts), which
//                  then go through the same matching as annotations.
//   2. openie    - an LLM finds (subject, predicate, object) relations between
//                  the entities of each passage (see openie.ts). Results are
//                  cached per passage so rebuilds only redo what changed.
//   3. cleanup   - redundant facts are merged, then the LLM reads each relation
//                  next to its source passage and drops the ones the passage
//                  does not really state ("Defendant is Court").
//   4. embedding - entity names and fact sentences are embedded, so a query
//                  can later be matched against them.
//   5. linking   - build the edges: fact (entity-entity), contains
//                  (passage-entity) and synonym (near-identical entities).
//   6. saving    - the new nodes/edges/facts replace the previous graph.
//
// The build runs in the Next.js server process in the background (startBuild
// returns immediately). Progress is written to the HippoGraphStatus row after
// every step so the UI can poll it - that row is also the build's heartbeat.

import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { dbConnect } from '../db/connection';
import {
  HippoBuildStage,
  HippoEdgeModel,
  HippoFactModel,
  HippoGraphStatusModel,
  HippoNodeModel,
  HippoCleanupCacheModel,
  HippoOpenIeCacheModel,
  HippoNerCacheModel,
  IHippoEdge,
  IHippoFact,
  IHippoNode,
} from '../db/models/HippoGraph';
import { CollectionController } from '../documentsBackend/collectionController';
import { DocumentController } from '../documentsBackend/documentController';
import { decryptFieldIfEncrypted } from '../crypto/fieldEncryption';
import { getElasticClient } from '../elasticClient';
import { embedMain } from '../embedClient';
import { hippoConfig } from './config';
import { hippoComplete } from './llmCall';
import { pool } from './pool';
import { cleanFacts, CleanupDeps } from './cleanup';
import { mergeFacts, RawFact } from './dedupe';
import {
  extractTriplesBatch,
  normalizeName,
  OpenIeEntity,
  OpenIePassage,
  passageHash,
  Triple,
} from './openie';
import { extractEntitiesBatch, nerHash, type NerEntity } from './ner';
import { storeDocumentEntities } from './storeEntities';
import { findSynonymEdges } from './synonyms';
import { containsWord, HAS_LETTER } from './text';

export { containsWord };

// Collections being built by THIS process. Prevents two concurrent builds of
// the same collection (they would overwrite each other) and lets the status
// query tell a live build from one whose process died.
//
// Kept on `global` so it survives Next.js dev hot reloads, which re-evaluate
// this module: otherwise a build still running in the old module instance
// would look dead (and a second one could be started).
declare global {
  // eslint-disable-next-line no-var
  var __hippoRunning: Set<string> | undefined;
}
const running: Set<string> = (global.__hippoRunning ??= new Set<string>());

// How often a running build writes a heartbeat to its status row. If the
// process dies the heartbeats stop, and the status query reports the build as
// interrupted once they have been missing for `hippoConfig.staleMs`.
const HEARTBEAT_MS = Math.max(1000, Math.min(10_000, hippoConfig.staleMs / 3));

export function isBuilding(collectionId: string) {
  return running.has(collectionId);
}

// An entity as found in one document: the OpenIE view (key, label, surface
// forms) plus the annotation type (PER, ORG...) and whether it is linked to a
// knowledge base.
type DocEntity = OpenIeEntity & { type: string; linked: boolean };
// A chunk of text before it becomes a graph node. `embedding` is missing for
// chunks that did not come from Elasticsearch.
type RawPassage = { text: string; embedding?: number[] };

// Writes (upserts) fields of the collection's status row. Called constantly
// during a build; each write also refreshes `updatedAt`, which is the
// heartbeat used to detect a dead build.
async function setStatus(collectionId: string, patch: Record<string, any>) {
  await HippoGraphStatusModel.updateOne(
    { collectionId },
    { $set: patch },
    { upsert: true }
  );
}

// Embeds many texts with the main embedding model, a batch at a time (one huge
// request would time out). `onProgress` is called after each batch with the
// number of texts embedded so far, so the UI can show a moving bar.
async function embedAll(
  texts: string[],
  onProgress?: (done: number) => Promise<void> | void,
  signal?: AbortSignal
): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += hippoConfig.embedBatch) {
    if (signal?.aborted) throw new BuildCancelled();
    out.push(...(await embedMain(texts.slice(i, i + hippoConfig.embedBatch))));
    await onProgress?.(out.length);
  }
  return out;
}

/**
 * Chunks of a document as indexed in Elasticsearch, or null if absent.
 *
 * Reusing them keeps the graph aligned with normal search (same chunk
 * boundaries) and avoids re-embedding every passage. Chunk text may be
 * encrypted at rest, hence the decrypt.
 */
async function chunksFromElastic(
  docId: string,
  collectionId: string
): Promise<RawPassage[] | null> {
  const index = process.env.ELASTIC_INDEX;
  if (!index) return null;
  try {
    const res: any = await getElasticClient().search({
      index,
      size: 1,
      _source: ['chunks.vectors.text', 'chunks.vectors.predicted_value'],
      query: {
        bool: {
          filter: [
            { term: { id: docId } },
            { term: { 'collectionId.keyword': collectionId } },
          ],
        },
      },
    } as any);
    const hit = res.hits?.hits?.[0];
    const chunks = hit?._source?.chunks;
    if (!Array.isArray(chunks) || chunks.length === 0) return null;
    return chunks.map((c: any) => ({
      text: decryptFieldIfEncrypted(c.vectors?.text ?? ''),
      embedding: c.vectors?.predicted_value,
    }));
  } catch (error) {
    console.warn(`[hippoRag] could not read chunks of ${docId} from Elasticsearch`, error);
    return null;
  }
}

/**
 * Entities of a document, one per graph node key.
 *
 * Reads the document's `entities_` annotation set (NER + entity linking done
 * at upload). The node key decides which mentions are "the same entity":
 *  - linked mention   -> `e:<knowledge-base url>`: "Mario Rossi" and
 *    "M. Rossi" linked to the same page become ONE node, across documents;
 *  - unlinked mention -> `e:<normalized text>`: only identical strings merge.
 * Every distinct spelling met is kept in `surfaces`, used later to find the
 * entity inside passage text.
 */
export function docEntities(fullDoc: any): DocEntity[] {
  const text: string = fullDoc.text ?? '';
  const annotations = fullDoc.annotation_sets?.entities_?.annotations ?? [];
  const byKey = new Map<string, DocEntity>();
  for (const ann of annotations) {
    const mention = text.slice(ann.start, ann.end).trim();
    if (!mention) continue;
    // Optional exclusions, all off by default (HIPPO_EXCLUDED_ENTITY_TYPES,
    // HIPPO_MIN_MENTION_LENGTH, HIPPO_SKIP_NUMERIC_MENTIONS).
    if (hippoConfig.excludedEntityTypes.has(String(ann.type ?? '').toUpperCase())) continue;
    if (mention.length < hippoConfig.minMentionLength) continue;
    if (hippoConfig.skipNumericMentions && !HAS_LETTER.test(mention)) continue;
    const linking = ann.features?.linking;
    const linked = Boolean(
      linking && linking.is_nil !== true && linking.top_candidate?.url
    );
    const label = linked ? String(ann.features?.title || mention) : mention;
    const key = linked
      ? `e:${linking.top_candidate.url}`
      : `e:${normalizeName(mention)}`;
    if (key === 'e:') continue;
    const existing = byKey.get(key);
    if (existing) {
      if (!existing.surfaces.includes(mention)) existing.surfaces.push(mention);
    } else {
      byKey.set(key, {
        key,
        label,
        type: String(ann.type ?? ''),
        linked,
        surfaces: [mention],
      });
    }
  }
  return Array.from(byKey.values());
}

/**
 * Entities mentioned in a passage (case-insensitive, whole-word match).
 *
 * Annotations carry character offsets into the whole document, not into
 * chunks, so the match is done on text instead.
 */
function entitiesInPassage(passage: string, entities: DocEntity[]): DocEntity[] {
  const lower = passage.toLowerCase();
  return entities.filter((e) =>
    e.surfaces.some((s) => containsWord(lower, s.toLowerCase()))
  );
}

// Inserts rows in chunks of `size`; one giant insertMany can exceed MongoDB's
// message size limit on a big graph. `ordered: false` lets a bad row be skipped.
async function insertMany<T>(model: any, rows: T[], size = 500) {
  for (let i = 0; i < rows.length; i += size) {
    await model.insertMany(rows.slice(i, i + size), { ordered: false });
  }
}

/** Thrown inside a build when the user pressed Stop. */
export class BuildCancelled extends Error {
  constructor() {
    super('The build was stopped');
    this.name = 'BuildCancelled';
  }
}

// One AbortController per running build, on `global` for the same reason as
// `running` above (it must survive Next.js dev hot reloads). Aborting it makes
// the build stop at its next check and cancels LLM requests already in flight.
declare global {
  // eslint-disable-next-line no-var
  var __hippoControllers: Map<string, AbortController> | undefined;
}
const controllers: Map<string, AbortController> = (global.__hippoControllers ??= new Map());

// The status a stopped build leaves behind. If there was a finished graph
// before this build, it is still intact (the old graph is only replaced in the
// last, uncancellable step), so go back to showing it; otherwise mark the
// build `cancelled`.
async function settleCancelled(collectionId: string, prev: any) {
  if (prev?.state === 'done') {
    await setStatus(collectionId, {
      state: 'done',
      stage: null,
      done: 0,
      total: 0,
      error: null,
      finishedAt: prev.finishedAt,
      stats: prev.stats,
    });
  } else {
    await setStatus(collectionId, {
      state: 'cancelled',
      stage: null,
      done: 0,
      total: 0,
      error: null,
      finishedAt: new Date(),
    });
  }
}

/**
 * Stops the build of a collection (the Stop button).
 *  - 'cancelling': a build is running in this process; it was told to stop and
 *    ends within moments (LLM requests in flight are cancelled).
 *  - 'reset':      the status said `running` but no build exists in this
 *    process (the server restarted): the status was just reset.
 *  - 'none':       nothing was running.
 * Work already saved (extraction and cleanup caches) is kept, so starting again
 * resumes quickly.
 */
export async function cancelBuild(collectionId: string): Promise<'cancelling' | 'reset' | 'none'> {
  const controller = controllers.get(collectionId);
  if (controller) {
    controller.abort();
    return 'cancelling';
  }
  await dbConnect();
  const row: any = await HippoGraphStatusModel.findOne({ collectionId }).lean();
  if (row?.state === 'running') {
    await settleCancelled(collectionId, null);
    return 'reset';
  }
  return 'none';
}

/**
 * Stage `ner`: the collection has no entity annotations, so the LLM finds the
 * entities of every passage (see ner.ts). Sets `p.entities` of each passage to
 * what the LLM found (as unlinked entities, keyed by normalized name like
 * unlinked annotations); the caller then widens the match to the whole
 * document and registers the nodes.
 *
 * Same shape as the OpenIE stage: cached per passage (hippoNerCache), cache
 * written after every call so an interrupted build resumes, consecutive
 * passages batched into one call, HIPPO_LLM_CONCURRENCY calls in parallel, a
 * failed batch only loses its passages (retried next build) and the build
 * aborts only if every batch failed.
 */
async function runLlmNer(
  collectionId: string,
  passages: { key: string; text: string; entities: DocEntity[] }[],
  counts: {
    calls: number;
    llmMs: number;
    tokens: number;
    failures: number;
    entities: number;
    nerReused: number;
  },
  stage: (s: HippoBuildStage, done?: number, total?: number) => Promise<void>,
  signal?: AbortSignal
): Promise<{ raw: Map<string, NerEntity[]>; failed: Set<string> }> {
  // What the LLM answered per passage (names as written), and the passages
  // whose call failed: the caller stores a document's entities only if none
  // of its passages failed.
  const raw = new Map<string, NerEntity[]>();
  const failed = new Set<string>();
  const toEntities = (found: NerEntity[]): DocEntity[] =>
    found
      .map((f) => ({
        key: `e:${normalizeName(f.name)}`,
        label: f.name,
        type: f.type,
        linked: false,
        surfaces: [f.name],
      }))
      .filter((e) => e.key !== 'e:');
  // Live counter: distinct entities found so far.
  const seenKeys = new Set<string>();
  const found = (list: DocEntity[]) => {
    list.forEach((e) => seenKeys.add(e.key));
    counts.entities = seenKeys.size;
  };

  const cached = new Map<string, any>();
  for (const row of await HippoNerCacheModel.find({ collectionId }).lean()) {
    cached.set((row as any).passageKey, row);
  }
  const hashes = new Map(passages.map((p) => [p.key, nerHash(p.text)]));
  const todo: typeof passages = [];
  let done = 0;
  for (const p of passages) {
    const hit = cached.get(p.key);
    if (hit && hit.hash === hashes.get(p.key)) {
      raw.set(p.key, hit.entities ?? []);
      p.entities = toEntities(hit.entities ?? []);
      found(p.entities);
      counts.nerReused++;
      done++;
    } else {
      todo.push(p);
    }
  }

  // Batch consecutive passages, limited by HIPPO_NER_BATCH and
  // HIPPO_OPENIE_MAX_CHARS. Unlike OpenIE there is nothing shared between
  // passages, so a batch may span documents.
  const batches: (typeof passages)[] = [];
  let current: typeof passages = [];
  let chars = 0;
  for (const p of todo) {
    if (
      current.length > 0 &&
      (current.length >= hippoConfig.nerBatch || chars + p.text.length > hippoConfig.openieMaxChars)
    ) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(p);
    chars += p.text.length;
  }
  if (current.length > 0) batches.push(current);

  let failures = 0;
  let lastReport = 0;
  await stage('ner', done, passages.length);
  await pool(batches, hippoConfig.llmConcurrency, async (batch) => {
    try {
      const result = await extractEntitiesBatch(
        batch.map((p) => ({ key: p.key, text: p.text })),
        signal
      );
      counts.calls++;
      counts.llmMs += result.latencyMs;
      counts.tokens += result.completionTokens;
      const ops: any[] = [];
      for (const p of batch) {
        const list = result.entities.get(p.key) ?? [];
        raw.set(p.key, list);
        p.entities = toEntities(list);
        found(p.entities);
        ops.push({
          updateOne: {
            filter: { collectionId, passageKey: p.key },
            update: { $set: { hash: hashes.get(p.key), entities: list } },
            upsert: true,
          },
        });
      }
      await HippoNerCacheModel.bulkWrite(ops, { ordered: false });
    } catch (error) {
      if (signal?.aborted) return;
      failures += batch.length;
      counts.failures += batch.length;
      batch.forEach((p) => failed.add(p.key));
      console.warn(`[hippoRag] NER failed for a batch starting at ${batch[0].key}`, error);
    }
    done += batch.length;
    const now = Date.now();
    if (now - lastReport > 700 || done >= passages.length) {
      lastReport = now;
      await stage('ner', Math.min(done, passages.length), passages.length);
    }
  }, signal);
  if (signal?.aborted) throw new BuildCancelled();
  if (todo.length > 0 && failures === todo.length) {
    throw new Error('Entity extraction (NER) failed for every passage - is the LLM reachable?');
  }

  // Forget cached entities of passages that no longer exist.
  const live = new Set(passages.map((p) => p.key));
  const stale = Array.from(cached.keys()).filter((k) => !live.has(k));
  if (stale.length > 0) {
    await HippoNerCacheModel.deleteMany({ collectionId, passageKey: { $in: stale } });
  }
  return { raw, failed };
}

/**
 * Starts the build and returns immediately; throws if one is already running
 * for this collection in this process.
 */
export async function startBuild(collectionId: string): Promise<void> {
  if (running.has(collectionId)) throw new Error('A build is already running');
  running.add(collectionId);
  // What the collection showed before this build, to restore it on Stop.
  let prev: any = null;
  try {
    await dbConnect();
    prev = await HippoGraphStatusModel.findOne({ collectionId })
      .lean()
      .catch(() => null);
    // Mark the build as running before returning, so the client's first
    // status fetch after "Create graph" already sees `running` and keeps
    // polling (otherwise the progress panel never appears).
    await setStatus(collectionId, {
      state: 'running',
      stage: 'loading',
      done: 0,
      total: 0,
      error: null,
      counts: null,
      startedAt: new Date(),
      finishedAt: null,
    });
  } catch (error) {
    running.delete(collectionId);
    throw error;
  }
  const controller = new AbortController();
  controllers.set(collectionId, controller);
  // Keeps the status row fresh even during a long LLM call that reports no
  // progress, so only a genuinely dead build goes stale.
  const heartbeat = setInterval(() => {
    setStatus(collectionId, { heartbeatAt: new Date() }).catch(() => undefined);
  }, HEARTBEAT_MS);
  void (async () => {
    try {
      await buildHippoGraph(collectionId, controller.signal);
    } catch (error) {
      if (error instanceof BuildCancelled || controller.signal.aborted) {
        await settleCancelled(collectionId, prev).catch(() => undefined);
      } else {
        console.error(`[hippoRag] build of ${collectionId} failed`, error);
        await setStatus(collectionId, {
          state: 'error',
          error: error instanceof Error ? error.message : String(error),
          finishedAt: new Date(),
        }).catch(() => undefined);
      }
    } finally {
      clearInterval(heartbeat);
      running.delete(collectionId);
      controllers.delete(collectionId);
    }
  })();
}

/**
 * The whole build (see the stage list at the top of the file). Normally
 * started through startBuild(); exported so it can be run from a script.
 * Throws on a fatal problem (no passages, LLM unreachable); startBuild turns
 * that into an `error` status.
 */
export async function buildHippoGraph(
  collectionId: string,
  signal?: AbortSignal
): Promise<void> {
  await dbConnect();
  // Stop button: abort the build here, at the next check.
  const checkCancelled = () => {
    if (signal?.aborted) throw new BuildCancelled();
  };
  // After this point the old graph is being replaced; stopping now would leave
  // a half-written graph, so cancellation is ignored.
  let committed = false;
  // Live numbers shown in the progress panel; saved with every status update.
  const counts = {
    entities: 0,
    facts: 0,
    failures: 0,
    // passages answered from the previous build's cache (no LLM call)
    reused: 0,
    // LLM calls made so far, their total time and output tokens
    calls: 0,
    llmMs: 0,
    tokens: 0,
    // relations the LLM removed in the cleanup stage
    cleaned: 0,
    // the collection had no entity annotations, so the LLM found them (ner)
    llmNer: false,
    // passages whose NER result came from the cache (no LLM call)
    nerReused: 0,
    // documents whose LLM entities were saved as `entities_` annotations
    nerStored: 0,
  };
  // Report progress: current stage plus `done` of `total` steps within it.
  const stage = async (s: HippoBuildStage, done = 0, total = 0) => {
    if (!committed) checkCancelled(); // every progress report is a cancel point
    await setStatus(collectionId, { stage: s, done, total, counts });
  };

  await setStatus(collectionId, {
    state: 'running',
    stage: 'loading',
    done: 0,
    total: 0,
    error: null,
    counts,
    startedAt: new Date(),
    finishedAt: null,
  });

  // ---- 1. loading: passages and entities --------------------------------
  const docInfos: any[] =
    (await CollectionController.getCollectionDocumentInfo(collectionId)) ?? [];
  await stage('loading', 0, docInfos.length);

  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: Number(process.env.RAG_CHUNK_SIZE) || 1000,
    chunkOverlap: Number(process.env.RAG_CHUNK_OVERLAP) || 150,
  });

  // A passage while building: the chunk, where it came from, its embedding and
  // the entities it mentions. `hash` (set later) identifies its content for the
  // OpenIE cache.
  type PassageRec = {
    key: string;
    docId: string;
    docName: string;
    chunkIdx: number;
    text: string;
    embedding: number[];
    entities: DocEntity[];
    hash?: string;
  };
  const passages: PassageRec[] = [];
  // One node per distinct entity across the whole collection, by node key.
  const entityNodes = new Map<string, IHippoNode>();
  // Full text of each document (for storing LLM entities as annotations) and
  // how many documents carry any entity annotation (0 -> LLM NER).
  const docTexts = new Map<string, string>();
  let annotatedDocs = 0;
  // Registers the entities of a passage as nodes (the first time each is
  // seen) and remembers every document that mentions them.
  const registerEntities = (p: PassageRec) => {
    for (const e of p.entities) {
      const node = entityNodes.get(e.key);
      if (node) {
        if (!node.docIds!.includes(p.docId)) node.docIds!.push(p.docId);
        // A linked label (KB title) beats a raw mention.
        if (e.linked && !node.linked) {
          node.label = e.label;
          node.linked = true;
        }
      } else {
        entityNodes.set(e.key, {
          collectionId,
          key: e.key,
          kind: 'entity',
          label: e.label,
          entityType: e.type,
          linked: e.linked,
          docIds: [p.docId],
        });
      }
    }
  };

  let loaded = 0;
  for (const info of docInfos) {
    const docId = String(info.id);
    try {
      const fullDoc = await DocumentController.getFullDocById(
        docId, false, false, false, false, collectionId
      );
      const entities = docEntities(fullDoc);
      docTexts.set(docId, fullDoc.text ?? '');
      if ((fullDoc.annotation_sets?.entities_?.annotations?.length ?? 0) > 0) annotatedDocs++;
      // Prefer the indexed chunks; otherwise split the text ourselves with the
      // same chunk size/overlap as the indexer.
      let raw = await chunksFromElastic(docId, collectionId);
      if (!raw) {
        const texts = await splitter.splitText(fullDoc.text ?? '');
        raw = texts.map((text) => ({ text }));
      }
      // Embed only the chunks that came without an embedding.
      const missing = raw.map((c, i) => (c.embedding ? -1 : i)).filter((i) => i >= 0);
      if (missing.length > 0) {
        const embs = await embedAll(missing.map((i) => raw![i].text), undefined, signal);
        missing.forEach((i, j) => (raw![i].embedding = embs[j]));
      }

      raw.forEach((chunk, chunkIdx) => {
        if (!chunk.text.trim()) return; // empty chunk: nothing to index
        // Cap per passage to keep LLM prompts short (HIPPO_MAX_ENTITIES_PER_PASSAGE).
        const inChunk = entitiesInPassage(chunk.text, entities).slice(
          0,
          hippoConfig.maxEntitiesPerPassage
        );
        const rec: PassageRec = {
          key: `p:${docId}:${chunkIdx}`,
          docId,
          docName: String(info.name ?? docId),
          chunkIdx,
          text: chunk.text,
          embedding: chunk.embedding!,
          entities: inChunk,
        };
        passages.push(rec);
        registerEntities(rec);
      });
    } catch (error) {
      // One broken document must not abort the whole collection.
      console.warn(`[hippoRag] skipping document ${docId}`, error);
    }
    counts.entities = entityNodes.size;
    await stage('loading', ++loaded, docInfos.length);
  }

  if (passages.length === 0) {
    throw new Error('The collection has no indexed passages to build a graph from');
  }

  // ---- 1b. ner: LLM entities, only when the collection has none ----------
  // "None" = no document has a single entity annotation. A collection whose
  // annotations exist but are all excluded (HIPPO_EXCLUDED_ENTITY_TYPES...)
  // is left alone: that is a configuration choice, not missing data.
  if (annotatedDocs === 0 && hippoConfig.llmNer !== 'off') {
    counts.llmNer = true;
    const ner = await runLlmNer(collectionId, passages, counts, stage, signal);

    // Store the entities on the documents (storeEntities.ts), so
    // they show up in the document view, facets and search, and the next
    // build reads them as annotations. A document is stored only when NER
    // succeeded on all its passages; otherwise the next build (which still
    // sees no annotations for it) retries the failed passages first.
    if (hippoConfig.nerStore) {
      const perDoc = new Map<string, { entities: NerEntity[]; complete: boolean }>();
      for (const p of passages) {
        const d = perDoc.get(p.docId) ?? { entities: [], complete: true };
        perDoc.set(p.docId, d);
        if (ner.failed.has(p.key)) d.complete = false;
        d.entities.push(...(ner.raw.get(p.key) ?? []));
      }
      for (const [docId, d] of Array.from(perDoc.entries())) {
        checkCancelled();
        if (!d.complete || d.entities.length === 0) continue;
        try {
          const n = await storeDocumentEntities(collectionId, docId, docTexts.get(docId) ?? '', d.entities);
          if (n > 0) counts.nerStored++;
        } catch (error) {
          console.warn(`[hippoRag] could not store the LLM entities of ${docId}`, error);
        }
      }
    }

    // A name found in one chunk is matched in every chunk of its document,
    // exactly like an annotation (whole word, case-insensitive), so chunks
    // where the model missed it are still linked.
    const byDoc = new Map<string, DocEntity[]>();
    for (const p of passages) {
      const list = byDoc.get(p.docId) ?? [];
      byDoc.set(p.docId, list);
      for (const e of p.entities) {
        const same = list.find((x) => x.key === e.key);
        if (!same) list.push({ ...e, surfaces: [...e.surfaces] });
        else e.surfaces.forEach((s) => same.surfaces.includes(s) || same.surfaces.push(s));
      }
    }
    for (const p of passages) {
      p.entities = entitiesInPassage(p.text, byDoc.get(p.docId) ?? []).slice(
        0,
        hippoConfig.maxEntitiesPerPassage
      );
      registerEntities(p);
    }
    counts.entities = entityNodes.size;
    await stage('ner', passages.length, passages.length);
  }

  // ---- 2. openie: relations between the entities of each passage --------
  // A "fact" is one extracted relation (subject, predicate, object). The raw
  // facts are only collected here; they are de-duplicated and turned into fact
  // rows and edges once all passages are done (see mergeFacts below).
  const rawFacts: RawFact[] = [];
  // Records one relation. Called both for fresh LLM results and for results
  // reused from the cache, so both paths produce identical graph data.
  const addFact = (
    passageKey: string,
    subject: { key: string; label: string },
    predicate: string,
    object: { key: string; label: string }
  ) => {
    rawFacts.push({
      subject: subject.key,
      object: object.key,
      subjectLabel: subject.label,
      objectLabel: object.label,
      predicate,
      passageKey,
    });
    counts.facts++; // live counter (raw, before de-duplication)
  };

  const withPairs = passages.filter((p) => p.entities.length >= 2);
  withPairs.forEach((p) => (p.hash = passageHash(p.text, p.entities)));

  // Reuse step. Split the passages into those whose cached result is still
  // valid (same text, same entities, same prompt version -> same hash) and
  // those that need the LLM (`todo`). This is what makes a rebuild after
  // adding a few documents cheap, and lets an interrupted build resume.
  const cached = new Map<string, any>();
  for (const row of await HippoOpenIeCacheModel.find({ collectionId }).lean()) {
    cached.set((row as any).passageKey, row);
  }
  const todo: PassageRec[] = [];
  for (const p of withPairs) {
    const hit = cached.get(p.key);
    if (hit && hit.hash === p.hash) {
      for (const t of hit.triples as any[]) {
        const s = entityNodes.get(t.subject);
        const o = entityNodes.get(t.object);
        if (!s || !o) continue; // an entity no longer exists: skip the stale fact
        addFact(p.key, { key: s.key, label: s.label }, t.predicate, { key: o.key, label: o.label });
      }
      counts.reused++;
    } else {
      todo.push(p);
    }
  }

  // Group `todo` into LLM calls. Consecutive passages of ONE document share a
  // call (cheaper than one call each), limited by HIPPO_OPENIE_BATCH passages
  // and HIPPO_OPENIE_MAX_CHARS characters so prompts stay small.
  const batches: PassageRec[][] = [];
  let current: PassageRec[] = [];
  let currentChars = 0;
  for (const p of todo) {
    const sameDoc = current.length > 0 && current[0].docId === p.docId;
    if (
      current.length > 0 &&
      (!sameDoc ||
        current.length >= hippoConfig.openieBatch ||
        currentChars + p.text.length > hippoConfig.openieMaxChars)
    ) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(p);
    currentChars += p.text.length;
  }
  if (current.length > 0) batches.push(current);

  // Progress counts passages (not calls); reused ones count as done at once.
  let openieDone = counts.reused;
  let openieFailures = 0;
  let lastReport = 0; // throttle for status writes (see below)
  await stage('openie', openieDone, withPairs.length);
  // Run the batches `llmConcurrency` at a time. A failed batch is counted and
  // skipped (its passages simply get no facts and are retried next build, since
  // they are not cached); the build only aborts if EVERY batch failed.
  await pool(batches, hippoConfig.llmConcurrency, async (batch) => {
    try {
      const input: OpenIePassage[] = batch.map((p) => ({
        key: p.key,
        text: p.text,
        entities: p.entities,
      }));
      const result = await extractTriplesBatch(input, signal);
      counts.calls++;
      counts.llmMs += result.latencyMs;
      counts.tokens += result.completionTokens;
      // Turn the answer into facts, and prepare the cache writes: every passage
      // of the batch is cached, even with zero facts ("processed, nothing found").
      const cacheOps: any[] = [];
      for (const p of batch) {
        const triples: Triple[] = result.triples.get(p.key) ?? [];
        for (const t of triples) addFact(p.key, t.subject, t.predicate, t.object);
        cacheOps.push({
          updateOne: {
            filter: { collectionId, passageKey: p.key },
            update: {
              $set: {
                hash: p.hash,
                triples: triples.map((t) => ({
                  subject: t.subject.key,
                  subjectLabel: t.subject.label,
                  object: t.object.key,
                  objectLabel: t.object.label,
                  predicate: t.predicate,
                })),
              },
            },
            upsert: true,
          },
        });
      }
      // Saved right away, not at the end: if the build dies later, a rerun
      // resumes from here instead of paying for these LLM calls again.
      await HippoOpenIeCacheModel.bulkWrite(cacheOps, { ordered: false });
    } catch (error) {
      // A request cancelled by the Stop button is not a failure.
      if (signal?.aborted) return;
      openieFailures += batch.length;
      counts.failures += batch.length;
      console.warn(`[hippoRag] OpenIE failed for a batch starting at ${batch[0].key}`, error);
    }
    openieDone += batch.length;
    // Update the status at most every 0.7 s (and at the end): with several
    // batches finishing per second, a write per batch would just load the DB.
    const now = Date.now();
    if (now - lastReport > 700 || openieDone >= withPairs.length) {
      lastReport = now;
      await stage('openie', Math.min(openieDone, withPairs.length), withPairs.length);
    }
  }, signal);
  checkCancelled();
  if (todo.length > 0 && openieFailures === todo.length) {
    throw new Error('Relation extraction failed for every passage - is the LLM reachable?');
  }
  // Housekeeping: forget cached results of passages that no longer exist
  // (deleted documents, different chunking).
  const liveKeys = new Set(withPairs.map((p) => p.key));
  const stale = Array.from(cached.keys()).filter((k) => !liveKeys.has(k));
  if (stale.length > 0) {
    await HippoOpenIeCacheModel.deleteMany({ collectionId, passageKey: { $in: stale } });
  }

  // ---- 2b. de-duplicate the facts ----------------------------------------
  // The same relation shows up in many passages (overlapping chunks, repeated
  // statements) and in different wordings. Collapse them into one fact that
  // remembers all its passages: fewer facts to embed, no near-copies crowding
  // a query's top facts, and the edge weight still reflects how many passages
  // support the connection (see dedupe.ts).
  const deduped = mergeFacts(rawFacts);

  // ---- 2c. cleanup: the LLM prunes bad relations ------------------------------
  // Facts like "Defendant — is → Court" are removed here, before they cost an
  // embedding or become edges. No hand-written rules: the LLM reads each
  // relation next to its source passage and decides whether the passage really
  // states it (see cleanup.ts).
  const passageText = new Map(passages.map((p) => [p.key, p.text]));
  const cleanupDeps: CleanupDeps = {
    // One short, deterministic LLM call with reasoning off, streamed so a
    // slow reasoning model is not cut by a proxy (see llmCall.ts).
    ask: async (system, user, maxTokens, askSignal) =>
      (await hippoComplete(system, user, maxTokens, askSignal)).content,
    // Verdicts already given in an earlier build (same fact + same passage).
    loadCache: async (hashes) => {
      const out = new Map<string, boolean>();
      for (let i = 0; i < hashes.length; i += 1000) {
        const rows: any[] = await HippoCleanupCacheModel.find({
          collectionId,
          hash: { $in: hashes.slice(i, i + 1000) },
        }).lean();
        rows.forEach((r) => out.set(r.hash, r.value));
      }
      return out;
    },
    saveCache: async (entries) => {
      if (entries.length === 0) return;
      await HippoCleanupCacheModel.bulkWrite(
        entries.map(([hash, value]) => ({
          updateOne: {
            filter: { collectionId, hash },
            update: { $set: { value } },
            upsert: true,
          },
        })),
        { ordered: false }
      );
    },
  };
  await stage('cleanup', 0, deduped.length);
  const cleaned = await cleanFacts(
    deduped,
    { passageText: (key) => passageText.get(key) },
    cleanupDeps,
    (done, total) => stage('cleanup', done, total),
    signal
  );
  checkCancelled();
  counts.cleaned = cleaned.stats.dropped;
  const merged = cleaned.kept;
  const factRows: IHippoFact[] = merged.map((m) => ({
    collectionId,
    subject: m.subject,
    object: m.object,
    subjectLabel: m.subjectLabel,
    objectLabel: m.objectLabel,
    predicate: m.predicate,
    passageKey: m.passageKeys[0],
    passageKeys: m.passageKeys,
    support: m.passageKeys.length,
    variants: m.variants,
    text: `${m.subjectLabel} ${m.predicate} ${m.objectLabel}`,
  }));
  // One undirected fact edge per entity pair; weight = total support, so a
  // relation stated in 10 passages weighs more than one stated once.
  const factEdges = new Map<string, IHippoEdge>();
  for (const m of merged) {
    // Sorted pair: A->B and B->A share the edge.
    const [x, y] = [m.subject, m.object].sort();
    const id = `${x}|${y}`;
    const edge = factEdges.get(id);
    if (edge) {
      edge.weight += m.passageKeys.length;
      if (!edge.predicates!.includes(m.predicate)) edge.predicates!.push(m.predicate);
    } else {
      factEdges.set(id, {
        collectionId,
        source: x,
        target: y,
        kind: 'fact',
        weight: m.passageKeys.length,
        predicates: [m.predicate],
      });
    }
  }
  counts.facts = factRows.length; // now the de-duplicated number

  // ---- 3. embedding ------------------------------------------------------
  // Entity names are embedded for synonym detection; fact sentences so a query
  // can be matched against them at retrieval time. Passages already have
  // embeddings (from the index).
  const entityList = Array.from(entityNodes.values());
  const embedTotal = entityList.length + factRows.length;
  await stage('embedding', 0, embedTotal);
  // Progress covers both lists as one bar: entities first, then facts.
  const entityEmb = await embedAll(entityList.map((e) => e.label), (d) =>
    stage('embedding', d, embedTotal), signal
  );
  const factEmb = await embedAll(factRows.map((f) => f.text), (d) =>
    stage('embedding', entityList.length + d, embedTotal), signal
  );
  factRows.forEach((f, i) => (f.embedding = factEmb[i]));

  // ---- 4. linking: the three kinds of edges ------------------------------
  //   fact     entity - entity    from the LLM relations (built above)
  //   contains passage - entity   the passage mentions the entity
  //   synonym  entity - entity    names embed almost identically, weight =
  //                               cosine similarity ("Acme Corp" ~ "Acme")
  await stage('linking', 0, entityList.length);
  const edges: IHippoEdge[] = Array.from(factEdges.values()); // start with the fact edges
  for (const p of passages) {
    for (const e of p.entities) {
      edges.push({ collectionId, source: p.key, target: e.key, kind: 'contains', weight: 1 });
    }
  }
  // Synonym edges need an all-pairs comparison (n^2), so very large graphs skip
  // them. See synonyms.ts for the rules that keep them rare and meaningful: a
  // pair must have the same type, non-numeric names, a high embedding
  // similarity AND look alike as text, and each entity keeps at most a few.
  if (entityList.length > 1 && entityList.length <= hippoConfig.synonymMaxEntities) {
    const synonyms = findSynonymEdges(
      entityList.map((e) => ({ key: e.key, label: e.label, type: e.entityType })),
      entityEmb,
      {
        threshold: hippoConfig.synonymThreshold,
        maxPerEntity: hippoConfig.synonymMaxPerEntity,
      }
    );
    for (const sy of synonyms) {
      edges.push({ collectionId, source: sy.source, target: sy.target, kind: 'synonym', weight: sy.weight });
    }
  } else if (entityList.length > hippoConfig.synonymMaxEntities) {
    console.warn(
      `[hippoRag] ${entityList.length} entities: synonym edges skipped (HIPPO_SYNONYM_MAX_ENTITIES)`
    );
  }

  // ---- 5. saving: replace the previous graph -----------------------------
  // The old graph is deleted just before the new one is written, so searches
  // keep working with the old graph for the whole (long) build. A failure
  // between the delete and the inserts would leave an empty graph; the build
  // can then simply be run again (the OpenIE cache makes that quick).
  checkCancelled(); // last chance to stop: from here the old graph is replaced
  committed = true;
  await stage('saving', 0, 3);
  entityList.forEach((e, i) => (e.embedding = entityEmb[i]));
  // Passage nodes carry the text and embedding that retrieval returns/uses; the
  // label is just a short preview for the graph view.
  const passageNodes: IHippoNode[] = passages.map((p) => ({
    collectionId,
    key: p.key,
    kind: 'passage',
    label: p.text.slice(0, 80).replace(/\s+/g, ' '),
    docId: p.docId,
    docName: p.docName,
    chunkIdx: p.chunkIdx,
    text: p.text,
    embedding: p.embedding,
  }));

  await Promise.all([
    HippoNodeModel.deleteMany({ collectionId }),
    HippoEdgeModel.deleteMany({ collectionId }),
    HippoFactModel.deleteMany({ collectionId }),
  ]);
  await insertMany(HippoNodeModel, [...entityList, ...passageNodes]);
  await stage('saving', 1, 3);
  await insertMany(HippoEdgeModel, edges);
  await stage('saving', 2, 3);
  await insertMany(HippoFactModel, factRows);

  // Mark the build finished and store the totals shown on the collection page.
  await setStatus(collectionId, {
    state: 'done',
    stage: null,
    done: 0,
    total: 0,
    finishedAt: new Date(),
    stats: {
      documents: docInfos.length,
      passages: passageNodes.length,
      entities: entityList.length,
      facts: factRows.length,
      edges: edges.length,
    },
  });
}

/**
 * Removes a collection's graph, its build status and its OpenIE cache.
 * Not used by the build itself (a rebuild replaces the graph in place and
 * keeps the cache); collection deletion does the same cleanup inline in
 * CollectionController.delete.
 */
export async function deleteHippoGraph(collectionId: string) {
  await dbConnect();
  await Promise.all([
    HippoNodeModel.deleteMany({ collectionId }),
    HippoEdgeModel.deleteMany({ collectionId }),
    HippoFactModel.deleteMany({ collectionId }),
    HippoGraphStatusModel.deleteOne({ collectionId }),
    HippoOpenIeCacheModel.deleteMany({ collectionId }),
    HippoCleanupCacheModel.deleteMany({ collectionId }),
    HippoNerCacheModel.deleteMany({ collectionId }),
  ]);
}
