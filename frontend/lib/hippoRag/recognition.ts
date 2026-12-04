// HippoRAG 2 "recognition memory": after the question is matched against the
// embedded facts (query-to-triple), an LLM looks at the top facts and keeps
// only those that actually help answer the question. Embedding similarity
// alone often ranks a fact high because it shares words with the question
// while being irrelevant; such a fact would seed the PageRank on the wrong
// entities. If the LLM keeps nothing, retrieval falls back to plain dense
// passage retrieval (as in HippoRAG 2), see retrieve.ts.
//
// Light: reasoning off, temperature 0, the answer is just the fact numbers.
// Conservative: if the call fails or the answer is unreadable, all facts are
// kept (the search then behaves as without the filter).

import { hippoConfig } from './config';
import { hippoComplete } from './llmCall';

const SYSTEM_PROMPT =
  'You select facts for answering a question.\n' +
  'You get a question and a numbered list of facts (subject, relation, object) from a ' +
  'knowledge graph. Keep only the facts that are relevant to answering the question: ' +
  'facts about the entities, events or relations the question asks about, including ' +
  'facts needed for an intermediate step. Drop facts that only share words with it.\n' +
  'Answer with the numbers of the facts to keep, comma-separated, nothing else ' +
  '(example: 1, 3). If none is relevant, answer NONE.';

/**
 * Parses the answer into 0-based indexes of the facts to keep. Returns null
 * when the answer is unreadable (the caller then keeps every fact), and an
 * empty array for an explicit NONE.
 */
export function parseKeptFacts(raw: string, count: number): number[] | null {
  const text = raw.trim();
  if (/^\W*none\W*$/i.test(text)) return [];
  const nums = text.match(/\d+/g);
  if (!nums) return null;
  const kept = Array.from(new Set(nums.map(Number)))
    .filter((n) => n >= 1 && n <= count)
    .map((n) => n - 1);
  return kept.length > 0 ? kept.sort((a, b) => a - b) : null;
}

/** Indexes (into `facts`) of the facts the LLM keeps for this question. */
export async function recognizeFacts(question: string, facts: string[]): Promise<number[]> {
  const all = facts.map((_, i) => i);
  if (facts.length === 0) return all;
  try {
    const user =
      `Question: ${question.trim()}\n\nFacts:\n` +
      facts.map((f, i) => `${i + 1}. ${f}`).join('\n');
    const answer = await hippoComplete(SYSTEM_PROMPT, user, 32 + hippoConfig.reasoningTokens);
    return parseKeptFacts(answer.content, facts.length) ?? all;
  } catch (error) {
    console.warn('[hippoRag] recognition memory failed, keeping all facts', error);
    return all;
  }
}
