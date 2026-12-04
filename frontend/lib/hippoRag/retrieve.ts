// HippoRAG retrieval: given a question, return the passages of a collection
// that best answer it, using the graph built by build.ts.
//
//   question -> facts -> seed entities -> Personalized PageRank -> passages
//
//   1. The question is embedded and compared with the embedded FACTS ("Mario
//      Rossi is CEO of Acme"), scores min-max normalized over all facts
//      (HippoRAG 2's query-to-triple linking).
//   1b. Recognition memory (HippoRAG 2): an LLM keeps only the top facts that
//      are relevant to the question (recognition.ts). Their entities are the
//      "cue" nodes where the walk starts. If no fact is left, the search falls
//      back to plain dense passage retrieval, like HippoRAG 2.
//   2. Passages also get a small starting weight from plain embedding
//      similarity, so a question that matches no fact still retrieves
//      something sensible (it degrades to ordinary dense retrieval).
//   3. Personalized PageRank (ppr.ts) spreads that weight over the
//      entity/passage graph. Passages are ranked by the weight they end up
//      with: ones tied to several of the question's entities rank highest, even
//      if no single passage looks similar to the question - this is what
//      helps with questions needing several documents.
//
// Returns null when the collection has no finished graph.

import { dbConnect } from '../db/connection';
import {
  HippoEdgeModel,
  HippoFactModel,
  HippoGraphStatusModel,
  HippoNodeModel,
} from '../db/models/HippoGraph';
import { embedMain } from '../embedClient';
import { hippoConfig } from './config';
import { personalizedPageRank, PprEdge } from './ppr';
import { recognizeFacts } from './recognition';
import { dot, normalizeVec } from './vec';

// A graph loaded from MongoDB into the compact form the walk needs: every node
// gets an integer index (its position in `keys`/`nodes`), edges refer to
// indexes, and embeddings are pre-normalized so similarity is a dot product.
type LoadedGraph = {
  /** When the build finished; changes on every rebuild (cache invalidation). */
  builtAt: number;
  /** Node keys, by index. */
  keys: string[];
  /** Node key -> index. */
  index: Map<string, number>;
  /** Node documents, by index (label, text, docId...). */
  nodes: any[];
  /** All edges, as index pairs, ready for personalizedPageRank. */
  edges: PprEdge[];
  /** Indexes of the passage nodes, and their normalized embeddings (same order). */
  passageIdx: number[];
  passageVecs: Float32Array[];
  /** Every extracted fact: its two entities (indexes), text and normalized embedding. */
  facts: { subject: number; object: number; text: string; vec: Float32Array }[];
  // number of passages each entity appears in (an entity that appears
  // everywhere is a weak clue, see hippoSearch)
  entityPassages: Float64Array;
};

// Loaded graphs, one per collection, kept in memory so a query does not
// re-read the whole graph from MongoDB. Entries are replaced when the build
// timestamp changes (see loadGraph).
const cache = new Map<string, LoadedGraph>();

/**
 * Loads a collection's finished graph (null if it has none), from the
 * in-memory cache when it is still current.
 */

async function loadGraph(collectionId: string): Promise<LoadedGraph | null> {
  await dbConnect();
  const status: any = await HippoGraphStatusModel.findOne({ collectionId }).lean();
  // Only a fully built graph is searchable (not one being built or failed).
  if (!status || status.state !== 'done') return null;
  const builtAt = new Date(status.finishedAt ?? 0).getTime();
  const cached = cache.get(collectionId);
  if (cached && cached.builtAt === builtAt) return cached;

  // Embeddings are excluded by default in the models, so ask for them here.

  const [nodes, edges, facts] = await Promise.all([
    HippoNodeModel.find({ collectionId }).select('+embedding').lean(),
    HippoEdgeModel.find({ collectionId }).lean(),
    HippoFactModel.find({ collectionId }).select('+embedding').lean(),
  ]);

  // Give every node an integer index and translate edges (which store node
  // keys) into index pairs.
  const keys = nodes.map((n: any) => n.key);
  const index = new Map(keys.map((k, i) => [k, i]));
  const pprEdges: PprEdge[] = [];
  const entityPassages = new Float64Array(keys.length);
  for (const e of edges as any[]) {
    const a = index.get(e.source);
    const b = index.get(e.target);
    if (a === undefined || b === undefined) continue; // edge to a missing node
    pprEdges.push({ a, b, w: e.weight });
    // `contains` edges go passage -> entity: count passages per entity.
    if (e.kind === 'contains') entityPassages[b]++;
  }
  // Passage embeddings, normalized once so scoring is a dot product.
  const passageIdx: number[] = [];
  const passageVecs: Float32Array[] = [];
  nodes.forEach((n: any, i) => {
    if (n.kind === 'passage' && n.embedding?.length) {
      passageIdx.push(i);
      passageVecs.push(normalizeVec(n.embedding));
    }
  });
  // Facts, with their two entities as indexes; drop any that point to a
  // missing node or have no embedding.
  const factList = (facts as any[])
    .map((f) => ({
      subject: index.get(f.subject) ?? -1,
      object: index.get(f.object) ?? -1,
      text: f.text as string,
      vec: normalizeVec(f.embedding ?? []),
    }))
    .filter((f) => f.subject >= 0 && f.object >= 0 && f.vec.length > 0);

  const graph: LoadedGraph = {
    builtAt,
    keys,
    index,
    nodes,
    edges: pprEdges,
    passageIdx,
    passageVecs,
    facts: factList,
    entityPassages,
  };
  cache.set(collectionId, graph);
  return graph;
}

/** A passage returned by a search. `score` is its PageRank mass (relative, not a probability to read). */
export type HippoPassage = {
  docId: string;
  docName: string;
  chunkIdx: number;
  text: string;
  score: number;
};

/** Everything a search returns; the facts and entities explain WHY these passages. */
export type HippoSearchResult = {
  /** Best passages first. */
  passages: HippoPassage[];
  /** Facts that cued the walk, best first. */
  facts: { text: string; score: number }[];
  /** Entities the PageRank started from. */
  seedEntities: string[];
};

/**
 * Searches a collection's graph.
 *
 * @param collectionId  collection to search
 * @param query         the user's question
 * @param topK          how many passages to return
 * @returns             the ranked passages with the facts/entities that cued
 *                      them, or null if the collection has no finished graph
 */
export async function hippoSearch(
  collectionId: string,
  query: string,
  topK = 10
): Promise<HippoSearchResult | null> {
  const graph = await loadGraph(collectionId);
  if (!graph) return null;

  // Embed the question (same model as the facts and passages).
  const [qRaw] = await embedMain([query]);
  const q = normalizeVec(qRaw);
  const n = graph.keys.length;
  // The walk's starting weights, one per node (all zero until filled below).
  const reset = new Float64Array(n);

  // 1. facts -> seed entities: keep the few facts most similar to the question.
  //    Scores are min-max normalized over all facts, as in HippoRAG 2.
  const rawFactScores = graph.facts.map((f) => dot(q, f.vec));
  const fLo = rawFactScores.length ? Math.min(...rawFactScores) : 0;
  const fHi = rawFactScores.length ? Math.max(...rawFactScores) : 0;
  const fSpan = fHi - fLo || 1;
  const topFacts = graph.facts
    .map((f, i) => ({ f, score: (rawFactScores[i] - fLo) / fSpan }))
    .sort((a, b) => b.score - a.score)
    .slice(0, hippoConfig.topFacts);
  // 1b. recognition memory: the LLM drops facts irrelevant to the question.
  const kept = hippoConfig.recognitionMemory
    ? await recognizeFacts(query, topFacts.map(({ f }) => f.text))
    : topFacts.map((_, i) => i);
  const scoredFacts = kept.map((i) => topFacts[i]);

  // Dense similarity of every passage to the question (used as the prior
  // below, and alone when no fact survived).
  const dense = graph.passageVecs.map((v) => dot(q, v));
  const toPassage = (idx: number, score: number): HippoPassage => {
    const node = graph.nodes[idx];
    return {
      docId: node.docId as string,
      docName: node.docName as string,
      chunkIdx: node.chunkIdx as number,
      text: node.text as string,
      score,
    };
  };
  // No relevant fact (or a graph without facts): HippoRAG 2 skips the graph
  // and returns dense passage retrieval.
  if (scoredFacts.length === 0) {
    return {
      passages: dense
        .map((score, i) => ({ idx: graph.passageIdx[i], score }))
        .sort((a, b) => b.score - a.score)
        .slice(0, topK)
        .map(({ idx, score }) => toPassage(idx, score)),
      facts: [],
      seedEntities: [],
    };
  }

  // Weight of each seed entity = how well its best fact matched, divided by
  // how many passages mention it.
  const entityWeight = new Map<number, number>();
  for (const { f, score } of scoredFacts) {
    for (const idx of [f.subject, f.object]) {
      // Entities spread over many passages are less specific cues.
      const w = Math.max(score, 0) / Math.max(graph.entityPassages[idx], 1);
      entityWeight.set(idx, Math.max(entityWeight.get(idx) ?? 0, w));
    }
  }
  // Normalize entity weights to sum to 1 (they become the main part of `reset`).
  let entitySum = 0;
  entityWeight.forEach((w) => (entitySum += w));
  entityWeight.forEach((w, idx) => {
    reset[idx] = entitySum > 0 ? w / entitySum : 0;
  });

  // 2. dense prior on passages: similarity to the question, rescaled to 0..1
  //    (min-max) and multiplied by a small weight so it nudges, not dominates.
  const lo = Math.min(...dense);
  const hi = Math.max(...dense);
  const span = hi - lo || 1;
  dense.forEach((s, i) => {
    reset[graph.passageIdx[i]] += ((s - lo) / span) * hippoConfig.passageNodeWeight;
  });

  // 3. walk: run PageRank from those starting weights and rank the passages
  //    by the score they receive.
  const rank = personalizedPageRank(n, graph.edges, reset, {
    damping: hippoConfig.damping,
  });
  const passages = graph.passageIdx
    .map((idx) => ({ idx, score: rank[idx] }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map(({ idx, score }) => toPassage(idx, score));

  // Return the matched facts and seed entities too: they show WHY these
  // passages were chosen, useful for debugging and for showing citations.
  return {
    passages,
    facts: scoredFacts.map(({ f, score }) => ({ text: f.text, score })),
    seedEntities: Array.from(entityWeight.keys()).map((i) => graph.nodes[i].label),
  };
}
