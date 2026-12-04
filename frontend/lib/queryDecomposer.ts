// Sub-query decomposition for RAG retrieval.
//
// A question that compares or links several documents ("did the Yardbarker
// article on X and the Sporting News article on Y ...?") is retrieved badly
// by a single search: the best match for one side fills every slot. Here the
// configured LLM splits it into one self-contained query per document or
// fact; each runs through the normal search and the result slots are shared
// out round-robin, so every part of the question gets context.
//
// Opt-in for plain search: `decompose: true` on tRPC `search.mostSimilarDocuments`
// and on POST /api/chroma/collection/[collectionName]/query. The multi-agent
// pipeline (lib/multiAgent.ts) always asks, and the LLM decides whether to split.

import { z } from 'zod';
import { AgentLLM } from './agentCore';
import { getLlmConfig } from './llmConfig';
import { search, VectorSearchParams, VectorSearchResult } from './vectorSearch';

const MAX_SUB_QUERIES = 3;
const DECOMPOSE_MAX_TOKENS = 1500;

const SubQueriesSchema = z.object({
  queries: z.array(z.string()).catch([]),
});

const SYSTEM_PROMPT = `You prepare search queries for a document retrieval system.
Given a user question, decide whether answering it needs information from more than one document or about more than one separate fact (comparisons, "both", "and also", questions naming several sources, articles, contracts, people or dates).

- If it does, return up to ${MAX_SUB_QUERIES} short, self-contained search queries, one per document or fact. Each query must repeat the names, sources, titles and dates it refers to, since it is searched on its own.
- If it does not (a single fact from a single document), return an empty list.
- Write each query in the language of the question. Do not answer the question.

Reply with JSON only: {"queries": ["...", "..."]}`;

/**
 * Up to MAX_SUB_QUERIES sub-queries for `query`; [] when it needs none or the LLM is unavailable.
 * `llm` defaults to the configured LLM (getLlmConfig); the multi-agent pipeline passes its own.
 */
export async function decomposeQuery(query: string, llm?: AgentLLM): Promise<string[]> {
  try {
    if (!llm) {
      const cfg = await getLlmConfig();
      if (!cfg.baseURL || !cfg.model) return [];
      llm = new AgentLLM(cfg.baseURL, cfg.apiKey, cfg.model, 'QueryDecomposer');
    }
    const { queries } = await llm.askJSON({
      agent: 'Decompose',
      system: SYSTEM_PROMPT,
      user: query,
      schema: SubQueriesSchema,
      fallback: { queries: [] },
      maxTokens: DECOMPOSE_MAX_TOKENS,
      temperature: 0,
      escalateOnLength: true,
    });
    const seen = new Set([query.trim().toLowerCase()]);
    return queries
      .map((q) => q.trim())
      .filter((q) => {
        const key = q.toLowerCase();
        if (!q || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, MAX_SUB_QUERIES);
  } catch (error) {
    console.warn('[queryDecomposer] Decomposition failed, searching the question alone', error);
    return [];
  }
}

type RankedChunk = { result: VectorSearchResult; chunk: VectorSearchResult['chunks'][number] };

/**
 * Searches the question and its sub-queries, then fills `topK` chunk slots
 * taking the next best chunk of each query in turn. Chunks already taken (or
 * contained in a taken chunk of the same document) are skipped. Falls back to
 * a plain search when there is nothing to decompose.
 */
export async function searchDecomposed(
  params: VectorSearchParams
): Promise<VectorSearchResult[]> {
  const subQueries = await decomposeQuery(params.query);
  if (subQueries.length === 0) return search(params);

  const queries = [params.query, ...subQueries];
  console.log(`[queryDecomposer] ${queries.length} queries:`, queries);
  const resultLists = await Promise.all(
    queries.map((query, i) =>
      search({ ...params, query }).catch((error) => {
        // The question's own search must work; a failed sub-query is skipped
        if (i === 0) throw error;
        console.warn(`[queryDecomposer] Sub-query failed: "${query}"`, error);
        return [] as VectorSearchResult[];
      })
    )
  );
  // Whole documents (the "riassumi"/"estrai" path) aren't chunk-ranked: keep
  // the question's own result.
  if (resultLists[0].some((r) => r.full_docs)) return resultLists[0];

  const limit = Math.max(
    Math.floor(params.topK || Number(process.env.RAG_TOP_K) || 10),
    1
  );
  // Each query's chunks in its own order (documents by best chunk).
  const queues: RankedChunk[][] = resultLists.map((results) =>
    results.flatMap((result) => result.chunks.map((chunk) => ({ result, chunk })))
  );

  const merged = new Map<string, VectorSearchResult>();
  let taken = 0;
  const take = ({ result, chunk }: RankedChunk): boolean => {
    const docId = String(result.doc.id);
    const entry = merged.get(docId);
    if (entry) {
      const covered = entry.chunks.some(
        (c) => c.id === chunk.id || c.text.includes(chunk.text)
      );
      if (covered) return false;
      // A wider span of text already taken replaces it
      const inner = entry.chunks.findIndex((c) => chunk.text.includes(c.text));
      if (inner >= 0) {
        entry.chunks[inner] = chunk;
        return false;
      }
      entry.chunks.push(chunk);
    } else {
      merged.set(docId, { doc: result.doc, chunks: [chunk], full_docs: false });
    }
    return true;
  };

  while (taken < limit && queues.some((q) => q.length > 0)) {
    for (const queue of queues) {
      if (taken >= limit) break;
      while (queue.length > 0) {
        if (take(queue.shift()!)) {
          taken++;
          break;
        }
      }
    }
  }
  return Array.from(merged.values());
}
