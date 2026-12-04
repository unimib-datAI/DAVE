// Saves the entities the LLM NER fallback found (ner.ts) on the documents
// themselves, as an ordinary `entities_` annotation set, so they are not only
// graph data:
//  - the document view shows them (annotations + clusters, like hand-made ones),
//  - the collection's facets and type colours include them,
//  - Elasticsearch gets the mentions (faceted search filters on them),
//  - the next graph build reads them as annotations and needs no NER at all.
//
// Only documents with NO entity annotation are touched (never overwrites or
// mixes with existing NER/linking results), and anonymized documents are
// skipped (their entities would have to be encrypted, which only the upload
// pipeline does).

import { dbConnect } from '../db/connection';
import { AnnotationModel } from '../db/models/Annotation';
import { AnnotationSetModel } from '../db/models/AnnotationSet';
import { DocumentModel } from '../db/models/Document';
import { annotationSetScope } from '../documentsBackend/documentController';
import { CollectionController } from '../documentsBackend/collectionController';
import { addAnnotationsToDocumentEs } from '../elasticAdmin';
import type { NerEntity } from './ner';
import { normalizeName } from './openie';
import { containsWord } from './text';

export const ENTITY_SET = 'entities_';

export type BuiltAnnotations = {
  annotations: {
    id: number;
    type: string;
    start: number;
    end: number;
    features: Record<string, any>;
  }[];
  clusters: { id: number; title: string; type: string; mentions: { id: number; mention: string }[] }[];
};

/**
 * Every occurrence of the entities in the full document text (whole word,
 * case-insensitive, the same rule the graph uses), as annotations plus one
 * cluster per entity. Overlaps are resolved in favour of the longer name
 * ("Banca d'Italia" over "Italia"). Pure: no database.
 */
export function buildEntityAnnotations(text: string, entities: NerEntity[]): BuiltAnnotations {
  const lower = text.toLowerCase();
  // One entity per normalized name; the first type the LLM gave wins.
  const byName = new Map<string, NerEntity>();
  for (const e of entities) {
    const k = normalizeName(e.name);
    if (k && !byName.has(k)) byName.set(k, e);
  }
  // Longest names first, so they claim their span before shorter ones.
  const sorted = Array.from(byName.values()).sort((a, b) => b.name.length - a.name.length);
  const taken = new Uint8Array(text.length);
  const spans: { start: number; end: number; entity: NerEntity }[] = [];
  for (const e of sorted) {
    const needle = e.name.toLowerCase();
    let i = lower.indexOf(needle);
    while (i !== -1) {
      const end = i + needle.length;
      // Whole word: reuse containsWord on the local window around the match.
      const window = lower.slice(Math.max(0, i - 1), Math.min(lower.length, end + 1));
      const free = !taken.subarray(i, end).some((x) => x === 1);
      if (free && containsWord(window, needle)) {
        taken.fill(1, i, end);
        spans.push({ start: i, end, entity: e });
      }
      i = lower.indexOf(needle, i + 1);
    }
  }
  spans.sort((a, b) => a.start - b.start);

  const clusters: BuiltAnnotations['clusters'] = [];
  const clusterOf = new Map<NerEntity, number>();
  const annotations: BuiltAnnotations['annotations'] = spans.map((s, idx) => {
    const id = idx + 1;
    let cid = clusterOf.get(s.entity);
    if (cid === undefined) {
      cid = clusters.length + 1;
      clusterOf.set(s.entity, cid);
      clusters.push({ id: cid, title: s.entity.name, type: s.entity.type, mentions: [] });
    }
    const mention = text.slice(s.start, s.end);
    clusters[cid - 1].mentions.push({ id, mention });
    return {
      id,
      type: s.entity.type,
      start: s.start,
      end: s.end,
      features: {
        mention,
        cluster: cid,
        title: s.entity.name,
        url: '',
        is_nil: true,
        additional_candidates: [],
        // `source` marks where the annotation came from (no NER service ran).
        ner: { source: 'llm' },
        linking: { is_nil: true },
      },
    };
  });
  return { annotations, clusters };
}

/**
 * Stores the LLM entities of one document. Returns the number of annotations
 * written (0 when the document was skipped). Facets, type colours and
 * Elasticsearch are updated best-effort: a failure there is logged and does
 * not undo the annotations.
 */
export async function storeDocumentEntities(
  collectionId: string,
  docId: string,
  text: string,
  entities: NerEntity[]
): Promise<number> {
  await dbConnect();
  const doc: any = await DocumentModel.findOne({ id: docId, collectionId }).lean();
  if (!doc) return 0;
  if (doc.features?.anonymized) return 0;

  // Never touch a document that already has entity annotations.
  const scope = await annotationSetScope(docId, collectionId, { forWrite: true });
  const sets: any[] = await AnnotationSetModel.find({ ...scope, name: ENTITY_SET }).lean();
  if (sets.length > 0) {
    const existing = await AnnotationModel.countDocuments({
      annotationSetId: { $in: sets.map((s) => s._id) },
    });
    if (existing > 0) return 0;
  }

  const { annotations, clusters } = buildEntityAnnotations(text, entities);
  if (annotations.length === 0) return 0;

  // Reuse an empty `entities_` set if there is one, else create it.
  let setId = sets[0]?._id;
  if (setId) {
    await AnnotationSetModel.updateOne({ _id: setId }, { $set: { next_annid: annotations.length + 1 } });
  } else {
    const created = await new AnnotationSetModel({
      name: ENTITY_SET,
      docId,
      collectionId,
      next_annid: annotations.length + 1,
    }).save();
    setId = created._id;
  }
  await AnnotationModel.insertMany(annotations.map((a) => ({ ...a, annotationSetId: setId })));
  await DocumentModel.updateOne(
    { id: docId, collectionId },
    { $set: { [`features.clusters.${ENTITY_SET}`]: clusters } }
  );

  // Same id_ER scheme as a manual save (runSave in server/routers/document.ts)
  // and the upload pipeline: unlinked -> `${docId}_${mention}`, so facet
  // clicks find these mentions in Elasticsearch.
  const idER = (a: { features: Record<string, any> }) => `${docId}_${a.features.mention}`;
  const titles = new Map(clusters.map((c) => [c.id, c.title]));

  // Facets: one entry per (type, display name, id_ER).
  try {
    const toAdd: Record<string, any[]> = {};
    const seen = new Set<string>();
    for (const a of annotations) {
      const title = titles.get(a.features.cluster)!;
      const k = `${a.type}|${idER(a)}|${title.toLowerCase()}`;
      if (seen.has(k)) continue;
      seen.add(k);
      (toAdd[a.type] ??= []).push({
        id_ER: idER(a),
        doc_id: docId,
        display_name: title,
        is_linked: false,
        metadata: {},
      });
    }
    await CollectionController.updateCache({ toAdd }, collectionId);
    await CollectionController.ensureTypeColors(collectionId, Object.keys(toAdd));
  } catch (error) {
    console.warn(`[hippoRag] facets not updated for LLM entities of ${docId}`, error);
  }

  const index = process.env.ELASTIC_INDEX;
  if (index) {
    try {
      await addAnnotationsToDocumentEs(
        index,
        docId,
        annotations.map((a) => ({
          id: a.id,
          id_ER: idER(a),
          start: a.start,
          end: a.end,
          type: a.type,
          mention: a.features.mention,
          is_linked: false,
          anonymize: false,
          display_name: titles.get(a.features.cluster),
        })),
        collectionId
      );
    } catch (error) {
      console.warn(`[hippoRag] Elasticsearch not updated for LLM entities of ${docId}`, error);
    }
  }
  return annotations.length;
}
