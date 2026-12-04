// HippoRAG tuning knobs. Every value has a sensible default and can be
// overridden with an environment variable (names in the quotes below), so the
// graph can be tuned per deployment without a code change. They are grouped by
// where they act: LLM relation extraction, graph building, retrieval.
//
// The values are read once when the server starts.

// Reads a numeric env var; empty, missing or non-numeric values fall back to
// the default instead of becoming NaN.
function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const v = Number(raw);
  return Number.isFinite(v) ? v : fallback;
}

export const hippoConfig = {
  // ---- relation extraction (OpenIE, the slow LLM stage) ------------------

  /**
   * LLM calls running at the same time. Set it to the number of parallel
   * slots of your LLM server (llama.cpp `--parallel`, vLLM `--max-num-seqs`):
   * more than that only queues, fewer leaves the GPU idle.
   */
  llmConcurrency: Math.max(1, Math.floor(num('HIPPO_LLM_CONCURRENCY', 8))),
  /** Max entities listed to the LLM for one passage (shorter prompt and answer). */
  maxEntitiesPerPassage: num('HIPPO_MAX_ENTITIES_PER_PASSAGE', 15),
  /** Consecutive passages of a document sent to the LLM in one call (1 = off). */
  openieBatch: Math.max(1, Math.floor(num('HIPPO_OPENIE_BATCH', 3))),
  /** Max characters of passage text in one LLM call. */
  openieMaxChars: num('HIPPO_OPENIE_MAX_CHARS', 3000),
  /** Output token budget per passage in a call (scaled by the batch size). */
  openieMaxTokens: num('HIPPO_OPENIE_MAX_TOKENS', 200),
  /**
   * Extra output tokens per LLM call (OpenIE and cleanup) for models that
   * reason before answering even when asked not to: their reasoning counts
   * against max_tokens, and without this slack it uses up the whole budget and
   * the answer comes back empty. Unused tokens cost nothing.
   */
  reasoningTokens: num('HIPPO_REASONING_TOKENS', 4096),
  /** Max relations kept per passage, a guard against a rambling model. */
  maxTriplesPerPassage: num('HIPPO_MAX_TRIPLES_PER_PASSAGE', 12),

  // ---- LLM NER fallback (see ner.ts) ----------------------------------------

  /**
   * When the collection has no `entities_` annotations at all, find the
   * entities with the LLM before relation extraction. `auto` (default) does
   * that; `off` builds a graph of passages only.
   */
  llmNer: (process.env.HIPPO_LLM_NER ?? 'auto').trim().toLowerCase() === 'off' ? 'off' : 'auto',
  /** Passages per NER call (they also share the HIPPO_OPENIE_MAX_CHARS limit). */
  nerBatch: Math.max(1, Math.floor(num('HIPPO_NER_BATCH', 4))),
  /** Output token budget per passage in a NER call (scaled by the batch size). */
  nerMaxTokens: num('HIPPO_NER_MAX_TOKENS', 150),
  /**
   * Save the entities the LLM found on the documents as `entities_`
   * annotations (document view, facets, search; the next build reuses them).
   * On by default; HIPPO_NER_STORE=false keeps them in the graph only.
   */
  nerStore: process.env.HIPPO_NER_STORE !== 'false',

  // ---- LLM pruning of bad relations (see cleanup.ts) ------------------------

  /**
   * Have the LLM check every relation against the passage it came from and
   * drop the ones the passage does not really state. On by default; set
   * HIPPO_VERIFY_FACTS=false to skip it (faster, but nonsense relations stay).
   */
  verifyFacts: process.env.HIPPO_VERIFY_FACTS !== 'false',
  /** Relations judged per LLM call (they share one passage). */
  verifyBatch: Math.max(1, Math.floor(num('HIPPO_VERIFY_BATCH', 8))),

  // ---- graph building ----------------------------------------------------

  /**
   * Annotation types that are NOT turned into graph entities. Empty by
   * default: every annotated entity gets a node. Comma-separated and
   * case-insensitive, e.g. `DATE,CARDINAL` to keep dates and numbers out.
   */
  excludedEntityTypes: new Set(
    (process.env.HIPPO_EXCLUDED_ENTITY_TYPES ?? '')
      .split(',')
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean)
  ),
  /** Mentions shorter than this are ignored (default 1 = keep all). */
  minMentionLength: num('HIPPO_MIN_MENTION_LENGTH', 1),
  /** Ignore mentions that contain no letter at all (bare numbers). Off by default. */
  skipNumericMentions: process.env.HIPPO_SKIP_NUMERIC_MENTIONS === 'true',

  /**
   * Minimum embedding similarity for a synonym edge. Necessary but not
   * sufficient: the names must also have the same type and look alike as text
   * (see synonyms.ts). 0.85 linked unrelated numbers and citations.
   */
  synonymThreshold: num('HIPPO_SYNONYM_THRESHOLD', 0.9),
  /** Max synonym edges per entity (its best matches): no entity becomes a hub through this. */
  synonymMaxPerEntity: Math.max(1, Math.floor(num('HIPPO_SYNONYM_MAX_PER_ENTITY', 3))),
  /** Synonym edges are skipped above this many entities (O(n^2) scan). */
  synonymMaxEntities: num('HIPPO_SYNONYM_MAX_ENTITIES', 5000),
  /** Texts per embedding request. */
  embedBatch: num('HIPPO_EMBED_BATCH', 64),

  // ---- retrieval (see retrieve.ts) ----------------------------------------

  /** Facts matched to the query whose entities seed the PageRank. */
  topFacts: num('HIPPO_TOP_FACTS', 5),
  /**
   * HippoRAG 2 recognition memory: an LLM keeps only the top facts that are
   * relevant to the question (see recognition.ts). On by default; it costs
   * one short LLM call per search. HIPPO_RECOGNITION_MEMORY=false skips it.
   */
  recognitionMemory: process.env.HIPPO_RECOGNITION_MEMORY !== 'false',
  /**
   * "Standard + Graph RAG" chat mode: graph passages added to the standard
   * retrieval results (those already found by standard retrieval are not
   * repeated, so the added count can be lower).
   */
  chatTopK: num('HIPPO_CHAT_TOP_K', 5),
  /** "GraphRAG only" chat mode: passages retrieved, all from the graph. */
  chatOnlyTopK: num('HIPPO_CHAT_ONLY_TOP_K', 10),
  /**
   * PageRank damping: the chance of following an edge instead of jumping
   * back to the query's seeds. Lower = stays closer to the seeds
   * (HippoRAG 2 uses 0.5).
   */
  damping: num('HIPPO_DAMPING', 0.5),
  /**
   * How much the plain embedding similarity of passages counts as a starting
   * point next to the entities matched from facts (HippoRAG 2 uses 0.05).
   */
  passageNodeWeight: num('HIPPO_PASSAGE_NODE_WEIGHT', 0.05),

  // ---- misc ----------------------------------------------------------------

  /**
   * A build marked `running` whose heartbeat (written every few seconds while
   * it runs) has been silent for this long is reported as interrupted, e.g.
   * because the server or container was stopped mid-build.
   */
  staleMs: num('HIPPO_STALE_MS', 45_000),
};
