// Whole documents for the multi-agent answer (FullDocumentReader step in
// lib/multiAgent.ts).
//
// Some questions can't be answered from a few retrieved passages: a summary,
// an exhaustive list, or "does the contract contain X?" (absence can only be
// told from the whole text). For those the agent reads the target documents
// in full, split into numbered sections so citations keep working:
// - a document that fits the budget goes in whole;
// - a longer one is read in windows (one small LLM call each, in parallel),
//   and only the sections relevant to the question are kept, verbatim.
//
// Dependency-free apart from node's crypto: the LLM and Elasticsearch calls
// come in as callbacks, so the logic is unit-testable.

import { createHash } from 'crypto';

export type Section = { start: number; end: number; text: string };

export type FullDocChunk = {
  id: string;
  distance: number;
  text: string;
  text_anonymized: string;
  metadata: { doc_id: string; chunk_size: number; start: number; end: number };
};

export type FullDocBudget = {
  /** Largest document that goes in whole; also the cap on what a long document keeps. */
  docChars: number;
  sectionChars: number;
  windowChars: number;
  concurrency: number;
};

/**
 * Splits `text` into consecutive sections of about `size` characters, cut at
 * a paragraph break, else a sentence end, else a space in the second half of
 * each section. The sections cover the whole text without overlapping.
 */
export function splitSections(text: string, size: number): Section[] {
  const sections: Section[] = [];
  const target = Math.max(size, 200);
  let pos = 0;
  while (pos < text.length) {
    let end = Math.min(pos + target, text.length);
    if (end < text.length) {
      const window = text.slice(pos + Math.floor(target / 2), end);
      const base = pos + Math.floor(target / 2);
      const para = window.lastIndexOf('\n\n');
      const sentence = Math.max(
        window.lastIndexOf('. '),
        window.lastIndexOf('.\n'),
        window.lastIndexOf('; '),
        window.lastIndexOf('? '),
        window.lastIndexOf('! ')
      );
      const space = window.lastIndexOf(' ');
      if (para >= 0) end = base + para + 2;
      else if (sentence >= 0) end = base + sentence + 2;
      else if (space >= 0) end = base + space + 1;
    }
    const slice = text.slice(pos, end);
    if (slice.trim()) sections.push({ start: pos, end, text: slice });
    pos = end;
  }
  return sections;
}

/** Consecutive sections grouped into windows of about `windowChars` characters. */
export function groupWindows<T extends { text: string }>(items: T[], windowChars: number): T[][] {
  const windows: T[][] = [];
  let current: T[] = [];
  let used = 0;
  for (const item of items) {
    if (current.length && used + item.text.length > windowChars) {
      windows.push(current);
      current = [];
      used = 0;
    }
    current.push(item);
    used += item.text.length;
  }
  if (current.length) windows.push(current);
  return windows;
}

/**
 * The sections to keep within `budget` characters: the chosen ones, those
 * overlapping retrieved chunks first, then in document order; returned in
 * document order.
 */
export function pickWithinBudget(
  sections: Section[],
  chosen: Set<number>,
  overlapping: Set<number>,
  budget: number
): number[] {
  const wanted = Array.from(chosen).filter((i) => i >= 0 && i < sections.length);
  wanted.sort((a, b) => {
    const pa = overlapping.has(a) ? 0 : 1;
    const pb = overlapping.has(b) ? 0 : 1;
    return pa - pb || a - b;
  });
  const kept: number[] = [];
  let used = 0;
  for (const i of wanted) {
    const len = sections[i].text.length;
    if (used + len > budget && kept.length) continue;
    kept.push(i);
    used += len;
  }
  return kept.sort((a, b) => a - b);
}

/** Indexes of the sections a retrieved chunk falls in (by offsets, else by its text). */
export function overlappingSections(
  sections: Section[],
  retrieved: { text: string; metadata?: { start?: number; end?: number } }[]
): Set<number> {
  const out = new Set<number>();
  for (const chunk of retrieved) {
    const { start, end } = chunk.metadata ?? {};
    if (typeof start === 'number' && typeof end === 'number') {
      sections.forEach((s, i) => {
        if (start < s.end && end > s.start) out.add(i);
      });
      continue;
    }
    const probe = chunk.text.trim().slice(0, 120);
    if (!probe) continue;
    sections.forEach((s, i) => {
      if (s.text.includes(probe)) out.add(i);
    });
  }
  return out;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>) {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

export type FullDocRead = {
  chunks: FullDocChunk[];
  /** 'whole': every section; 'extract': the relevant sections of a long document. */
  mode: 'whole' | 'extract';
  sections: number;
  windows: number;
  chars: number;
};

/**
 * Reads one document for the question. `selectSections` gets one window's
 * sections (numbered 1..n) and returns the relevant numbers; it may throw.
 * Returns null when nothing usable comes out (the caller keeps the retrieved
 * chunks).
 */
export async function readFullDocument(params: {
  docId: string;
  text: string;
  /** Anonymized text; when it differs from `text`, sections are cut from it by proportion. */
  anonymized?: string;
  retrieved: { text: string; metadata?: { start?: number; end?: number } }[];
  budget: FullDocBudget & { remaining: number };
  selectSections: (window: string[]) => Promise<number[]>;
}): Promise<FullDocRead | null> {
  const { docId, text, retrieved, budget, selectSections } = params;
  if (!text.trim()) return null;
  const limit = Math.min(budget.docChars, budget.remaining);
  if (limit <= 0) return null;

  const sections = splitSections(text, budget.sectionChars);
  let keep: number[];
  let mode: FullDocRead['mode'];
  let windows = 0;

  if (text.length <= limit) {
    keep = sections.map((_, i) => i);
    mode = 'whole';
  } else {
    mode = 'extract';
    const indexed = sections.map((s, i) => ({ ...s, i }));
    const groups = groupWindows(indexed, budget.windowChars);
    windows = groups.length;
    const overlapping = overlappingSections(sections, retrieved);
    const chosen = new Set<number>();
    await mapLimit(groups, budget.concurrency, async (group) => {
      try {
        const picked = await selectSections(group.map((s) => s.text));
        for (const n of picked) {
          const item = group[n - 1];
          if (item) chosen.add(item.i);
        }
      } catch {
        // the window couldn't be read: keep what retrieval found in it
        group.forEach((s) => overlapping.has(s.i) && chosen.add(s.i));
      }
    });
    overlapping.forEach((i) => chosen.add(i));
    keep = pickWithinBudget(sections, chosen, overlapping, limit);
    if (!keep.length) return null;
  }

  const anonymized = params.anonymized ?? text;
  const plain = anonymized === text;
  const scale = text.length ? anonymized.length / text.length : 1;
  const chunks = keep.map((i) => {
    const s = sections[i];
    // An anonymized document's sections show its anonymized text, cut at the
    // same relative position, never the de-anonymized one.
    const anon = plain
      ? s.text
      : anonymized.slice(Math.round(s.start * scale), Math.round(s.end * scale));
    return {
      id: `${docId}_${createHash('sha256').update(s.text, 'utf-8').digest('hex')}`,
      distance: 0,
      text: s.text,
      text_anonymized: anon,
      metadata: { doc_id: docId, chunk_size: s.text.length, start: s.start, end: s.end },
    };
  });
  return {
    chunks,
    mode,
    sections: sections.length,
    windows,
    chars: chunks.reduce((a, c) => a + c.text.length, 0),
  };
}
