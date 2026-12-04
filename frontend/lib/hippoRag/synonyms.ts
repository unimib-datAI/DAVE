// Synonym edges: links between entities that are probably the same thing
// written differently ("Acme Corp" / "Acme Corporation", "M. Rossi" / "Mario
// Rossi"), so a fact about one is reachable from the other.
//
// Embedding similarity ALONE is not enough and was a real problem: short
// names embed close together whatever they mean, so every number, case number
// or legal citation ("449 U.S. 866, 101 S.Ct. 199") looked like a synonym of
// hundreds of others - one entity ended up with 214 "similar name" links. A
// pair now has to pass ALL of these:
//   1. same entity type (a person is not a synonym of an organisation);
//   2. neither name is mostly digits (a number only equals itself, and equal
//      strings are already one node);
//   3. embedding similarity >= threshold;
//   4. the names also look alike as text (shared words, or a small edit
//      distance) - this is what rejects unrelated names that merely embed alike;
// and each entity keeps at most `maxPerEntity` synonym edges (its best ones),
// so no entity can become a hub through this step.
//
// Pure functions: no database, easy to unit test.

import { dot, normalizeVec } from './vec';

export type SynonymCandidate = { key: string; label: string; type?: string };
export type SynonymEdge = { source: string; target: string; weight: number };
export type SynonymOptions = {
  /** Minimum embedding cosine similarity. */
  threshold: number;
  /** Max synonym edges per entity (best similarity first). */
  maxPerEntity: number;
};

// Regexes built with RegExp() because the `u` flag literal is rejected by the
// project's (ES5) type-check target; the runtime supports it.
const ACCENTS = new RegExp('[\\u0300-\\u036f]', 'g');
const NON_WORD = new RegExp('[^\\p{L}\\p{N}\\s]', 'gu');
const LETTER = new RegExp('\\p{L}', 'gu');
const DIGIT = new RegExp('\\p{N}', 'gu');

function words(name: string): string[] {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(ACCENTS, '')
    .replace(NON_WORD, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/** True for names that are mostly digits: numbers, case numbers, citations. */
export function isNumericLike(name: string): boolean {
  const digits = (name.match(DIGIT) ?? []).length;
  const letters = (name.match(LETTER) ?? []).length;
  return digits > 0 && digits >= letters;
}

// Edit distance between two strings (classic dynamic programming, two rows).
function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Do two names look alike as TEXT? True if they share most of their words, if
 * one is contained in the other ("Rossi" in "Mario Rossi", "Acme" in "Acme
 * Corporation"), or if they differ by a few characters (typo, punctuation).
 */
export function namesLookAlike(a: string, b: string): boolean {
  const wa = words(a);
  const wb = words(b);
  if (wa.length === 0 || wb.length === 0) return false;
  // Numbers inside the names must be identical: "October 27, 1995" and
  // "October 20, 1995", or a citation "... at 1005" and "... at 1006", are
  // different things even though they read almost the same.
  const na = wa.filter((w) => /\d/.test(w)).sort().join(' ');
  const nb = wb.filter((w) => /\d/.test(w)).sort().join(' ');
  if (na !== nb) return false;
  const sa = new Set(wa);
  const sb = new Set(wb);
  let inter = 0;
  sa.forEach((w) => sb.has(w) && inter++);
  const union = sa.size + sb.size - inter;
  if (inter > 0 && inter / union >= 0.5) return true; // shared words
  const [small, large] = sa.size <= sb.size ? [sa, sb] : [sb, sa];
  // one name's words all appear in the other (ignore tiny words like "di")
  const meaningful = Array.from(small).filter((w) => w.length >= 3);
  if (meaningful.length > 0 && meaningful.every((w) => large.has(w))) return true;
  // small typo / punctuation difference on the whole name
  const ja = wa.join(' ');
  const jb = wb.join(' ');
  const longest = Math.max(ja.length, jb.length);
  return longest >= 5 && 1 - levenshtein(ja, jb) / longest >= 0.85;
}

/**
 * Finds synonym edges. `vectors[i]` is the embedding of `entities[i]`.
 * Cost: one dot product per pair of same-type, non-numeric entities, then the
 * cheap text check only for pairs that already pass the embedding threshold.
 */
export function findSynonymEdges(
  entities: SynonymCandidate[],
  vectors: number[][],
  { threshold, maxPerEntity }: SynonymOptions
): SynonymEdge[] {
  // Group candidate indexes by type: only same-type pairs are compared, which
  // also cuts the quadratic cost. Numeric-looking names are left out entirely.
  const byType = new Map<string, number[]>();
  entities.forEach((e, i) => {
    if (isNumericLike(e.label)) return;
    const type = e.type ?? '';
    const list = byType.get(type);
    if (list) list.push(i);
    else byType.set(type, [i]);
  });

  const unit = new Map<number, Float32Array>();
  const candidates: { a: number; b: number; sim: number }[] = [];
  byType.forEach((idx) => {
    for (const i of idx) unit.set(i, normalizeVec(vectors[i]));
    for (let x = 0; x < idx.length; x++) {
      for (let y = x + 1; y < idx.length; y++) {
        const sim = dot(unit.get(idx[x])!, unit.get(idx[y])!);
        if (sim < threshold) continue;
        if (!namesLookAlike(entities[idx[x]].label, entities[idx[y]].label)) continue;
        candidates.push({ a: idx[x], b: idx[y], sim });
      }
    }
  });

  // Best pairs first; accept a pair only while both entities still have room.
  candidates.sort((p, q) => q.sim - p.sim);
  const used = new Map<number, number>();
  const edges: SynonymEdge[] = [];
  for (const c of candidates) {
    if ((used.get(c.a) ?? 0) >= maxPerEntity || (used.get(c.b) ?? 0) >= maxPerEntity) continue;
    used.set(c.a, (used.get(c.a) ?? 0) + 1);
    used.set(c.b, (used.get(c.b) ?? 0) + 1);
    edges.push({ source: entities[c.a].key, target: entities[c.b].key, weight: c.sim });
  }
  return edges;
}
