// LLM NER fallback of the graph build.
//
// Normally the graph's entities are the `entities_` annotations DAVE already
// extracted, and no NER runs here. A collection can have none, though (NER was
// off at upload, or the documents were imported without annotations). Without
// entities OpenIE has nothing to relate and the graph would be passages only,
// so in that case the build asks the LLM to find the entities first
// (build.ts, stage `ner`).
//
// Kept light, like openie.ts (decode time dominates):
//  - reasoning off, temperature 0, streamed (hippoComplete);
//  - compact answer: one `P1|PER|Mario Rossi` line per entity, nothing else;
//  - several passages per call (HIPPO_NER_BATCH, up to HIPPO_OPENIE_MAX_CHARS);
//  - a short, closed list of types, and a cap per passage;
//  - every name must appear verbatim (whole word) in its passage, so the model
//    cannot invent entities and the build can match them like annotations;
//  - results are cached per passage (hippoNerCache), so rebuilds and resumed
//    builds only call the LLM for new or changed passages.

import { createHash } from 'crypto';
import { hippoConfig } from './config';
import { hippoComplete } from './llmCall';
import { containsWord, HAS_LETTER } from './text';

/** An entity the LLM found in a passage: its name as written, and its type. */
export type NerEntity = { name: string; type: string };
export type NerPassage = { key: string; text: string };
export type NerBatchResult = {
  /** Entities per passage key (every passage of the batch has an entry). */
  entities: Map<string, NerEntity[]>;
  latencyMs: number;
  completionTokens: number;
};

/** Bump when the prompt or parsing changes: invalidates the NER cache. */
export const NER_PROMPT_VERSION = 'ner-v1';

/** The types the model may use; anything else becomes MISC. */
export const NER_TYPES = ['PER', 'ORG', 'LOC', 'MISC'] as const;

/** Fingerprint of a passage's NER input (prompt version + text). */
export function nerHash(text: string): string {
  return createHash('sha1').update(NER_PROMPT_VERSION).update('\n').update(text).digest('hex');
}

// Static, so servers with prefix caching (llama.cpp, vLLM) reuse it.
const SYSTEM_PROMPT =
  'You find named entities for a knowledge graph.\n' +
  'You get one or more passages ([P1], [P2], ...). For each passage list the specific ' +
  'named entities it mentions: people (PER), organisations, companies, courts and ' +
  'institutions (ORG), places (LOC), and other proper names such as laws, products ' +
  'or events (MISC).\n' +
  'Skip pronouns, generic nouns ("the company", "the court"), dates and numbers.\n' +
  'Copy each name exactly as written in the passage. List each entity once per passage.\n' +
  'Answer with one line per entity, nothing else, in the form:\n' +
  'P<passage number>|<PER, ORG, LOC or MISC>|<name>\n' +
  'Example: P1|PER|Mario Rossi\n' +
  'If a passage has no entity, write nothing for it.';

function buildUserPrompt(passages: NerPassage[]): string {
  return passages.map((p, i) => `[P${i + 1}]\n${p.text.trim()}`).join('\n\n');
}

/**
 * Parses the model's answer. Tolerant like parseTripleLines: lines that are
 * not well-formed are ignored, and so is any name that does not occur as a
 * whole word in its passage (invented, paraphrased or translated names).
 */
export function parseEntityLines(raw: string, passages: NerPassage[]): Map<string, NerEntity[]> {
  const out = new Map<string, NerEntity[]>(passages.map((p) => [p.key, []]));
  const lower = passages.map((p) => p.text.toLowerCase());
  const seen = passages.map(() => new Set<string>());
  const lineRe = /^[\s\-*>`]*P(\d+)\s*\|\s*([A-Za-z]+)\s*\|\s*(.+?)[\s`]*$/i;

  for (const line of raw.split(/\r?\n/)) {
    const m = lineRe.exec(line);
    if (!m) continue;
    const pi = Number(m[1]) - 1;
    const passage = passages[pi];
    if (!passage) continue;
    // Strip quotes and a trailing period the model may add.
    const name = m[3]
      .trim()
      .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
      .replace(/\.$/, '')
      .trim();
    if (name.length < 2 || name.length > 80 || !HAS_LETTER.test(name)) continue;
    if (!containsWord(lower[pi], name.toLowerCase())) continue;
    const id = name.toLowerCase();
    if (seen[pi].has(id)) continue;
    seen[pi].add(id);
    const upper = m[2].toUpperCase();
    const type = (NER_TYPES as readonly string[]).includes(upper) ? upper : 'MISC';
    const list = out.get(passage.key)!;
    if (list.length < hippoConfig.maxEntitiesPerPassage) list.push({ name, type });
  }
  return out;
}

/**
 * One LLM call over a batch of passages. Throws if the call fails, or if the
 * answer was cut off before any entity (a reasoning model that used up the
 * budget), so those passages stay uncached and are retried next build.
 */
export async function extractEntitiesBatch(
  passages: NerPassage[],
  signal?: AbortSignal
): Promise<NerBatchResult> {
  const started = Date.now();
  const answer = await hippoComplete(
    SYSTEM_PROMPT,
    buildUserPrompt(passages),
    Math.round(hippoConfig.nerMaxTokens * passages.length) + 64 + hippoConfig.reasoningTokens,
    signal
  );
  const entities = parseEntityLines(answer.content, passages);
  let found = 0;
  entities.forEach((list) => (found += list.length));
  if (answer.finishReason === 'length' && found === 0) {
    throw new Error(
      'The LLM answer was cut off by max_tokens before any entity ' +
        '(raise HIPPO_REASONING_TOKENS for reasoning models)'
    );
  }
  return { entities, latencyMs: Date.now() - started, completionTokens: answer.completionTokens };
}
