// LLM pruning of bad relations, run between relation extraction and embedding.
//
// A local LLM extracting relations produces nonsense now and then:
//
//     Defendant — is → Court
//     Defendant — is motion of → Court
//     Defendant — is required by → Court
//
// There are no hand-written rules here about what a bad relation looks like.
// Every relation is shown to the LLM next to the passage it was extracted from,
// and the LLM decides whether the passage really states it. Vague or empty
// predicates, roles mixed up with each other, invented or reversed relations -
// the model judges all of that the way a person reading the passage would.
//
// Details that keep it cheap and safe:
//  - facts that came from the same passage are judged together, so the passage
//    is sent once per call and the answer is one short token per fact;
//  - a fact supported by several passages is only dropped if it fails on two of
//    them (it gets a second chance on its next passage);
//  - conservative on failure: if the LLM call fails or its answer cannot be
//    read, the fact is KEPT. Losing a good fact is worse than keeping a bad one;
//  - verdicts are cached (see CleanupDeps), so a rebuild only judges facts it
//    has not seen before.
//
// The LLM and the cache are injected through `deps`, which keeps this module
// free of database and network code and easy to unit test.

import { createHash } from 'crypto';
import { hippoConfig } from './config';
import { MergedFact } from './dedupe';
import { pool } from './pool';

/** What the check needs to know about the graph being built. */
export type CleanupContext = {
  /** Text of a passage by key (undefined if unknown). */
  passageText: (passageKey: string) => string | undefined;
};

/** Services the check runs on (the real ones are wired in build.ts). */
export type CleanupDeps = {
  /** One LLM call: system prompt + user prompt -> the raw answer text. */
  ask: (system: string, user: string, maxTokens: number, signal?: AbortSignal) => Promise<string>;
  /** Cached verdicts for these hashes (a missing hash = never judged). */
  loadCache: (hashes: string[]) => Promise<Map<string, boolean>>;
  /** Remember new verdicts. */
  saveCache: (entries: [string, boolean][]) => Promise<void>;
};

export type CleanupStats = {
  /** Facts removed. */
  dropped: number;
  llmCalls: number;
  /** Calls that failed (their facts were kept). */
  llmFailures: number;
};

/**
 * Version of the prompt below. It is part of every cache key, so changing the
 * prompt (and bumping this) makes the facts be judged again.
 */
export const CLEANUP_VERSION = 'c2';

const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');
const factLine = (f: MergedFact) => `${f.subjectLabel} — ${f.predicate} → ${f.objectLabel}`;

const VERIFY_SYSTEM =
  'You check relations that were extracted automatically from a passage.\n' +
  'A relation "A — predicate → B" is correct (Y) only if the passage clearly states that ' +
  'A, as the subject, and B, as the object, are connected in that way, and the relation ' +
  'tells something meaningful.\n' +
  'Answer N if: the passage does not say it; the predicate is vague or empty ' +
  '(such as just "is" or "has"); A and B are mixed up, or are generic roles (like ' +
  '"Defendant" and "Court") that the passage does not really connect this way; or the ' +
  'direction is reversed.\n' +
  'Example. Passage: "The Court denied the motion filed by the defendant." ' +
  'Relations: 1. Court — denied the motion of → Defendant  2. Defendant — is → Court. ' +
  'Answer: 1:Y 2:N\n' +
  'Answer with one line per relation, nothing else: <number>:Y or <number>:N';

// A passage is cut to this many characters in the prompt (chunks are ~500).
const MAX_PASSAGE_CHARS = 1500;

// Matches "12:Y", "12. n", "12) Y", "- 12: Y" ...
const VERDICT_RE = /^\s*[-*]?\s*(\d+)\s*[:.)-]\s*([A-Za-z]+)/;

/**
 * Reads the model's answer ("1:Y", "2:N"...) into number -> verdict (true =
 * relation correct). Lines that do not look like an answer are ignored: models
 * sometimes add prose or code fences.
 */
export function parseVerdicts(raw: string): Map<number, boolean> {
  const out = new Map<number, boolean>();
  for (const line of raw.split(/\r?\n/)) {
    const m = VERDICT_RE.exec(line);
    if (!m) continue;
    const word = m[2].toUpperCase();
    if (word.startsWith('Y')) out.set(Number(m[1]), true);
    else if (word.startsWith('N')) out.set(Number(m[1]), false);
  }
  return out;
}

// One fact to judge against one passage.
type Job = { fact: number; passageKey: string; hash: string };

/**
 * Judges every fact with the LLM and returns the ones that were found wrong.
 *
 * A fact is judged against its first supporting passage; if the model says no
 * and the fact has a second supporting passage, it gets a second chance there.
 * Facts whose passage text is unavailable are kept.
 */
export async function cleanFacts(
  facts: MergedFact[],
  ctx: CleanupContext,
  deps: CleanupDeps,
  onProgress?: (done: number, total: number) => Promise<void> | void,
  signal?: AbortSignal
): Promise<{ kept: MergedFact[]; stats: CleanupStats }> {
  const stats: CleanupStats = { dropped: 0, llmCalls: 0, llmFailures: 0 };
  if (!hippoConfig.verifyFacts || facts.length === 0) return { kept: facts, stats };

  const dropped = new Set<number>();
  const total = facts.length;
  let done = 0;
  // Facts still to judge (all of them at first, then only the ones rejected).
  let pending: number[] = facts.map((_, i) => i);

  for (let attempt = 0; attempt < 2 && pending.length > 0; attempt++) {
    // The jobs of this attempt: each pending fact against its attempt-th passage.
    const jobs: Job[] = [];
    for (const i of pending) {
      const key = facts[i].passageKeys[attempt];
      const text = key ? ctx.passageText(key) : undefined;
      if (!key || !text) {
        // Nothing (more) to check it against. On the first attempt that means
        // "no text available": keep. On the second it means the first passage
        // already rejected it and there is no other: drop.
        if (attempt === 0) done++;
        else dropped.add(i);
        continue;
      }
      jobs.push({
        fact: i,
        passageKey: key,
        hash: sha1(`${CLEANUP_VERSION}|${factLine(facts[i]).toLowerCase()}|${text}`),
      });
    }

    // Verdicts from earlier builds need no LLM call.
    const cached = await deps.loadCache(jobs.map((j) => j.hash));
    const verdict = new Map<number, boolean>(); // fact index -> passage states it
    const todo: Job[] = [];
    for (const j of jobs) {
      const hit = cached.get(j.hash);
      if (hit === undefined) todo.push(j);
      else verdict.set(j.fact, hit);
    }
    if (attempt === 0) done += verdict.size;

    // Group by passage (a passage is sent once per call), then cut into batches.
    const byPassage = new Map<string, Job[]>();
    for (const j of todo) {
      const list = byPassage.get(j.passageKey);
      if (list) list.push(j);
      else byPassage.set(j.passageKey, [j]);
    }
    const batches: Job[][] = [];
    byPassage.forEach((list) => {
      for (let i = 0; i < list.length; i += hippoConfig.verifyBatch) {
        batches.push(list.slice(i, i + hippoConfig.verifyBatch));
      }
    });

    await pool(batches, hippoConfig.llmConcurrency, async (batch) => {
      try {
        const passage = (ctx.passageText(batch[0].passageKey) ?? '').slice(0, MAX_PASSAGE_CHARS);
        const lines = batch.map((j, i) => `${i + 1}. ${factLine(facts[j.fact])}`).join('\n');
        const raw = await deps.ask(
          VERIFY_SYSTEM,
          `Passage:\n"""\n${passage}\n"""\n\nRelations:\n${lines}`,
          batch.length * 6 + 16 + hippoConfig.reasoningTokens,
          signal
        );
        stats.llmCalls++;
        const answers = parseVerdicts(raw);
        const fresh: [string, boolean][] = [];
        batch.forEach((j, i) => {
          const ok = answers.get(i + 1);
          if (ok === undefined) return; // unreadable answer: keep the fact
          verdict.set(j.fact, ok);
          fresh.push([j.hash, ok]);
        });
        await deps.saveCache(fresh);
      } catch {
        stats.llmFailures++; // keep every fact of this batch
      }
      if (attempt === 0) {
        done += batch.length;
        await onProgress?.(Math.min(done, total), total);
      }
    }, signal);

    // The rejected facts get a second chance on their next passage; on the
    // last attempt a rejection is final.
    const rejected = jobs.filter((j) => verdict.get(j.fact) === false).map((j) => j.fact);
    if (attempt === 1) rejected.forEach((i) => dropped.add(i));
    pending = rejected;
  }

  stats.dropped = dropped.size;
  await onProgress?.(total, total);
  return { kept: facts.filter((_, i) => !dropped.has(i)), stats };
}
