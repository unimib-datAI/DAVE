// OpenIE step of HippoRAG: extract (subject, predicate, object) triples from
// passages with the configured OpenAI-compatible LLM.
//
// HippoRAG 2 runs an LLM NER pass first and then asks for triples over those
// entities. DAVE usually already has the entities (NER + linking annotations),
// so that pass is skipped; only a collection with no annotations at all gets
// the LLM NER pass (ner.ts). Either way the model is handed the entities found
// in each passage and may only relate those.
//
// Built for speed on a local model (decode time dominates):
//  - reasoning is switched off for these calls,
//  - the answer is compact: one `P2|1|works for|3` line per triple, entities
//    referenced by their number in the list instead of repeating names,
//  - several consecutive passages share one call (HIPPO_OPENIE_BATCH),
//  - the static instructions are the system message so servers with prefix
//    caching reuse them across calls.

import { createHash } from 'crypto';
import { hippoConfig } from './config';
import { hippoComplete } from './llmCall';

/**
 * An entity the LLM may use in a relation. `key` is the graph node key,
 * `label` the name shown to the model, `surfaces` every spelling found in the
 * documents (kept for matching, not sent to the model).
 */
export type OpenIeEntity = { key: string; label: string; surfaces: string[] };
/** One extracted relation: subject --predicate--> object. */
export type Triple = {
  subject: OpenIeEntity;
  predicate: string;
  object: OpenIeEntity;
};
/** A passage to analyse, with the entities it mentions (>= 2 to be useful). */
export type OpenIePassage = {
  key: string;
  text: string;
  entities: OpenIeEntity[];
};
/** What one LLM call returns, plus how long it took (for the progress panel). */
export type BatchResult = {
  /** Triples per passage key (every passage of the batch has an entry). */
  triples: Map<string, Triple[]>;
  latencyMs: number;
  completionTokens: number;
};

/**
 * Version of the prompt and answer format. It is part of every passage hash
 * (passageHash), so bumping it invalidates all cached extractions and the next
 * build redoes them. Change it whenever the prompt or parsing changes in a way
 * that could alter the results.
 */
// v3: v2 cached answers that a reasoning model had cut off (empty content) as
// "no relations"; bumping discards those so they are extracted again.
export const PROMPT_VERSION = 'v3-compact';

/**
 * Canonical form of an entity name, used to decide whether two unlinked
 * mentions are the same entity: lower-case, collapsed whitespace, no
 * surrounding quotes or punctuation. "  \"ACME,  Inc.\" " and "acme, inc" match.
 */
export const normalizeName = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\s ]+/g, ' ')
    .replace(/^[\s"'“”‘’(\[]+|[\s"'“”‘’.,;:)\]]+$/g, '')
    .trim();

/**
 * Fingerprint of everything that determines a passage's extraction result:
 * the prompt version, the passage text and WHICH entities it has (order
 * ignored). Same fingerprint = the LLM would answer the same, so the cached
 * result can be reused; any difference means the passage must be redone.
 */
export function passageHash(text: string, entities: OpenIeEntity[]): string {
  return createHash('sha1')
    .update(PROMPT_VERSION)
    .update('\n')
    .update(text)
    .update('\n')
    .update(entities.map((e) => e.key).sort().join('\n'))
    .digest('hex');
}

// The fixed instructions, sent as the system message. They never change between
// calls, which lets servers with prefix caching (llama.cpp, vLLM) process them
// once. The answer format is deliberately terse - one `P1|2|predicate|5` line
// per relation, entities referenced by number - because generating tokens is
// the slow part: repeating full entity names would cost 3-4x more.
const SYSTEM_PROMPT =
  'You extract relations for a knowledge graph.\n' +
  'You get a numbered list of entities and one or more passages ([P1], [P2], ...). ' +
  'Each passage says which entities (by number) it mentions.\n' +
  'List the factual relations stated in a passage between two of ITS entities. ' +
  'The predicate is a short phrase (1-5 words) taken from or faithful to the passage. ' +
  'Do not invent facts and do not use entities that are not listed for that passage.\n' +
  'Answer with one line per relation, nothing else, in the form:\n' +
  'P<passage number>|<subject number>|<predicate>|<object number>\n' +
  'Example: P1|2|is the CEO of|5\n' +
  'If a passage has no relation, write nothing for it.';

// The variable part of the prompt: the numbered entity list (the union over all
// passages of the batch) followed by the passages, each tagged [P1], [P2]... and
// listing, by number, the entities IT mentions. Restricting each passage to its
// own entities stops the model from relating entities across unrelated passages.
function buildUserPrompt(passages: OpenIePassage[], union: OpenIeEntity[]): string {
  const index = new Map(union.map((e, i) => [e.key, i + 1]));
  const list = union.map((e, i) => `${i + 1}. ${e.label}`).join('\n');
  const blocks = passages
    .map(
      (p, i) =>
        `[P${i + 1}] entities: ${p.entities.map((e) => index.get(e.key)).join(', ')}\n` +
        p.text.trim()
    )
    .join('\n\n');
  return `Entities:\n${list}\n\nPassages:\n${blocks}`;
}

/**
 * Parses the model's answer into triples per passage. Tolerant: ignores any line that is not a
 * well-formed triple (prose, code fences, a last line cut by max_tokens...)
 * and any triple naming an entity the passage doesn't have.
 */
export function parseTripleLines(
  raw: string,
  passages: OpenIePassage[],
  union: OpenIeEntity[]
): Map<string, Triple[]> {
  // Every passage gets an entry, even if the model found nothing for it.
  const out = new Map<string, Triple[]>(passages.map((p) => [p.key, []]));
  const seen = new Set<string>(); // drops exact duplicate relations
  // Which entities each passage is allowed to use (as set by the prompt).
  const allowed = passages.map((p) => new Set(p.entities.map((e) => e.key)));
  // One line: P<passage>|<subject no.>|<predicate>|<object no.>. Also accepts a
  // leading bullet/backtick and a trailing period, which models often add.
  const lineRe = /^[\s\-*>`]*P(\d+)\s*\|\s*(\d+)\s*\|\s*(.+?)\s*\|\s*(\d+)[\s`.]*$/i;

  for (const line of raw.split(/\r?\n/)) {
    const m = lineRe.exec(line);
    if (!m) continue;
    // Numbers in the answer are 1-based; convert to array indexes.
    const pi = Number(m[1]) - 1;
    const subject = union[Number(m[2]) - 1];
    const object = union[Number(m[4]) - 1];
    const passage = passages[pi];
    // Reject unknown passage/entity numbers and self-relations (A -> A).
    if (!passage || !subject || !object || subject.key === object.key) continue;
    // Reject relations using an entity that passage does not actually mention.
    if (!allowed[pi].has(subject.key) || !allowed[pi].has(object.key)) continue;
    const predicate = m[3].trim().slice(0, 80);
    if (!predicate) continue;
    const id = `${pi}|${subject.key}|${predicate.toLowerCase()}|${object.key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const list = out.get(passage.key)!;
    if (list.length < hippoConfig.maxTriplesPerPassage) {
      list.push({ subject, predicate, object });
    }
  }
  return out;
}

/**
 * One LLM call over a batch of passages (the unit of work of the OpenIE stage).
 * Throws if the call itself fails (network error, server error): the caller
 * treats that as a failed batch. An answer the model got wrong only yields
 * fewer triples, it does not throw.
 */
export async function extractTriplesBatch(
  passages: OpenIePassage[],
  signal?: AbortSignal
): Promise<BatchResult> {
  // The numbered entity list: every distinct entity across the batch. The
  // model's numbers refer to positions in this list (see parseTripleLines).
  const union: OpenIeEntity[] = [];
  const seenKeys = new Set<string>();
  for (const p of passages) {
    for (const e of p.entities) {
      if (!seenKeys.has(e.key)) {
        seenKeys.add(e.key);
        union.push(e);
      }
    }
  }

  const started = Date.now();
  // Streamed (see llmCall.ts) so slow reasoning models are not cut by proxies.
  const answer = await hippoComplete(
    SYSTEM_PROMPT,
    buildUserPrompt(passages, union),
    // Budget scales with the batch; +64 is slack so the last line is not cut,
    // plus room for models that reason anyway (see hippoConfig.reasoningTokens).
    Math.round(hippoConfig.openieMaxTokens * passages.length) + 64 + hippoConfig.reasoningTokens,
    signal
  );
  const triples = parseTripleLines(answer.content, passages, union);

  // Cut off by max_tokens before writing any usable line (typically a model
  // that spent the budget reasoning): this is a failed call, not "no
  // relations". Throwing keeps the passages out of the cache, so the next
  // build retries them instead of reusing an empty result forever.
  let found = 0;
  triples.forEach((list) => (found += list.length));
  if (answer.finishReason === 'length' && found === 0) {
    throw new Error(
      'The LLM answer was cut off by max_tokens before any relation ' +
        '(raise HIPPO_REASONING_TOKENS for reasoning models)'
    );
  }

  return {
    triples,
    latencyMs: Date.now() - started,
    completionTokens: answer.completionTokens,
  };
}
