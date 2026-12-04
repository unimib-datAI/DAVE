// Pure text helpers for RAG chunking and retrieval (no dependencies, so the
// unit tests in lib/tests can import them): chunk offsets at indexing time
// (documentIndexer.ts) and query/span handling at search time
// (vectorSearch.ts).

// Character offsets of each chunk in `text`. The splitter returns chunks in
// order, as (whitespace-trimmed) substrings of the text, each starting after
// the previous one's start; a chunk that can't be found gets no offsets.
export function locateChunks(
  text: string,
  chunks: string[]
): ({ start: number; end: number } | null)[] {
  let cursor = 0;
  return chunks.map((chunk) => {
    const start = text.indexOf(chunk, cursor);
    if (start < 0) return null;
    cursor = start + 1;
    return { start, end: start + chunk.length };
  });
}

// The query without the words of `title`, so what is left is the question
// itself ("Consider the X Agreement between A and B; what is the governing
// law?" -> "Consider the between and; what is the governing law?").
// Words in any script (a RegExp object: the `u` flag isn't allowed in
// literals at the project's ES5 target).
const WORD = () => new RegExp('[\\p{L}\\p{N}]+', 'gu');

export function countWords(text: string): number {
  return (text.match(WORD()) ?? []).length;
}

export function stripTitleTerms(query: string, title: string): string {
  const titleWords = new Set(
    (title.toLowerCase().match(WORD()) ?? []).filter((w) => w.length > 1)
  );
  return query
    .replace(WORD(), (word) => (titleWords.has(word.toLowerCase()) ? '' : word))
    .replace(/\s+/g, ' ')
    .trim();
}

/** The distinct words of `text` (lowercased, 2+ characters), in order. */
export function distinctWords(text: string): string[] {
  return Array.from(
    new Set((text.toLowerCase().match(WORD()) ?? []).filter((w) => w.length > 1))
  );
}

/**
 * The words that identify a document rather than ask something about it:
 * those found in at most `maxRatio` of the collection's `total` documents
 * (at least in one). "HPIL", "GINARES" are rare; "governing", "law" are not.
 */
export function rareTerms(
  docFreqs: Map<string, number>,
  total: number,
  maxRatio: number
): string[] {
  const limit = Math.max(1, Math.floor(total * maxRatio));
  return Array.from(docFreqs)
    .filter(([, df]) => df > 0 && df <= limit)
    .map(([word]) => word);
}

const SENTENCE_END = /[.!?;:]["'”’)\]]?(?=\s)|\n/g;

// Start of the widened span: the first sentence start within `margin`
// characters before `start` (else a word start, else `start` itself).
export function widenStart(text: string, start: number, margin: number): number {
  if (margin <= 0 || start === 0) return start;
  const lo = Math.max(0, start - margin);
  if (lo === 0) return 0;
  const window = text.slice(lo, start);
  SENTENCE_END.lastIndex = 0;
  const match = SENTENCE_END.exec(window);
  if (match) {
    let cut = lo + match.index + match[0].length;
    while (cut < start && /\s/.test(text[cut])) cut++;
    return cut;
  }
  const space = window.search(/\s/);
  return space >= 0 ? lo + space + 1 : start;
}

// End of the widened span: the last sentence end within `margin` characters
// after `end` (else a word end, else `end` itself).
export function widenEnd(text: string, end: number, margin: number): number {
  if (margin <= 0 || end >= text.length) return end;
  const hi = Math.min(text.length, end + margin);
  if (hi === text.length) return hi;
  const window = text.slice(end, hi);
  let cut = -1;
  SENTENCE_END.lastIndex = 0;
  for (let m = SENTENCE_END.exec(window); m; m = SENTENCE_END.exec(window)) {
    cut = m.index + m[0].length;
  }
  if (cut > 0) return end + cut;
  const space = window.search(/\s\S*$/);
  return space > 0 ? end + space : end;
}

// Merges spans that overlap or touch (at most one character apart), in text
// order; a merged span keeps the sources of every span it absorbed.
export function mergeSpans<T>(
  spans: { start: number; end: number; sources: T[] }[]
): { start: number; end: number; sources: T[] }[] {
  const merged: { start: number; end: number; sources: T[] }[] = [];
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const last = merged[merged.length - 1];
    if (last && span.start <= last.end + 1) {
      last.end = Math.max(last.end, span.end);
      last.sources.push(...span.sources);
    } else {
      merged.push({ ...span, sources: [...span.sources] });
    }
  }
  return merged;
}

// ── merging retrieved chunks ─────────────────────────────────────────────

export type SpanChunk = {
  id: string;
  text: string;
  text_anonymized?: string;
  metadata?: { start?: number; end?: number; chunk_size?: number; [key: string]: any };
};

const hasSpan = (c: SpanChunk) =>
  typeof c.metadata?.start === 'number' &&
  typeof c.metadata?.end === 'number' &&
  c.metadata.end - c.metadata.start === c.text.length;

/**
 * Merges one document's chunks that cover the same text. Several searches
 * (the agents' rewritten queries) return differently widened spans of the
 * same passage, and a plain id check keeps all of them, repeating the text.
 * - Chunks with offsets (metadata.start/end): a chunk inside another is
 *   dropped; overlapping chunks are joined into one (only when their texts
 *   agree on the overlap). The joined chunk gets `makeId(text)`.
 * - Other chunks: dropped when their text is inside another kept chunk.
 * Chunks come out in the order of their first part in the input.
 */
export function mergeOverlappingChunks<C extends SpanChunk>(
  chunks: C[],
  makeId: (text: string) => string
): C[] {
  type Group = {
    first: number;
    start: number;
    end: number;
    text: string;
    members: { chunk: C; index: number }[];
  };
  const order = new Map(chunks.map((c, i) => [c, i]));
  const positioned = chunks.filter(hasSpan).sort((a, b) => a.metadata!.start! - b.metadata!.start!);
  const groups: Group[] = [];
  for (const chunk of positioned) {
    const start = chunk.metadata!.start!;
    const end = chunk.metadata!.end!;
    const index = order.get(chunk)!;
    const group = groups.find((g) => start >= g.start && start <= g.end);
    if (group) {
      const offset = start - group.start;
      if (end <= group.end) {
        if (group.text.slice(offset, offset + chunk.text.length) === chunk.text) {
          group.members.push({ chunk, index });
          group.first = Math.min(group.first, index);
          continue;
        }
      } else {
        const overlap = group.end - start;
        if (group.text.slice(offset) === chunk.text.slice(0, overlap)) {
          group.text += chunk.text.slice(overlap);
          group.end = end;
          group.members.push({ chunk, index });
          group.first = Math.min(group.first, index);
          continue;
        }
      }
    }
    groups.push({ first: index, start, end, text: chunk.text, members: [{ chunk, index }] });
  }

  const out: { chunk: C; first: number }[] = groups.map((g) => {
    if (g.members.length === 1) return { chunk: g.members[0].chunk, first: g.first };
    const byStart = g.members.map((m) => m.chunk).sort((a, b) => a.metadata!.start! - b.metadata!.start!);
    const base = g.members.reduce((a, b) => (a.index <= b.index ? a : b)).chunk;
    // Nothing anonymized (each anonymized text is its text): the merged text is
    // safe to show; otherwise keep the parts' own anonymized texts.
    const plain = byStart.every((c) => c.text_anonymized === undefined || c.text_anonymized === c.text);
    const anonymized = plain
      ? g.text
      : Array.from(new Set(byStart.map((c) => c.text_anonymized ?? ''))).join('\n…\n');
    const merged = {
      ...base,
      id: makeId(g.text),
      text: g.text,
      ...(base.text_anonymized !== undefined || !plain ? { text_anonymized: anonymized } : {}),
      metadata: { ...base.metadata, start: g.start, end: g.end, chunk_size: g.text.length },
    } as C;
    return { chunk: merged, first: g.first };
  });

  const kept = out.map((o) => o.chunk.text);
  const seen = new Set<string>();
  chunks.forEach((chunk, index) => {
    if (hasSpan(chunk)) return;
    if (seen.has(chunk.text) || kept.some((t) => t !== chunk.text && t.includes(chunk.text))) return;
    seen.add(chunk.text);
    kept.push(chunk.text);
    out.push({ chunk, first: index });
  });
  return out.sort((a, b) => a.first - b.first).map((o) => o.chunk);
}

// ── query-focused previews ───────────────────────────────────────────────

// Function words that match almost every sentence (English and Italian).
const PREVIEW_STOPWORDS = new Set(
  (
    'the and for are was were with from that this these those what which who whom whose when where why how ' +
    'does did has have had not but any all can may shall will its their there into about between consider ' +
    'della delle degli dello dei del nel nella nelle negli con per che chi cosa quale quali quando dove come ' +
    'sono era una uno gli le la il lo di da in su tra fra non questo questa quello quella'
  ).split(' ')
);

/**
 * At most `maxChars` of `text` for a reader deciding whether it answers
 * `query`: the opening, then the sentences sharing the most words with the
 * query, in text order, joined with " … ". A short text is returned whole.
 */
// Splits at sentence punctuation followed by whitespace (so "12.4" stays whole) and at line breaks.
function splitSentences(text: string): string[] {
  const out: string[] = [];
  const re = /[.!?;:]+(?=\s)|\n+/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    out.push(text.slice(last, m.index + m[0].length));
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return out.map((s) => s.trim()).filter(Boolean);
}

// Crude stemming: words compared by their first 6 letters ("governing" / "governed").
const stem = (word: string) => (word.length > 6 ? word.slice(0, 6) : word);

export function previewForQuery(text: string, query: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const terms = new Set(
    (query.toLowerCase().match(WORD()) ?? [])
      .filter((w) => w.length >= 3 && !PREVIEW_STOPWORDS.has(w))
      .map(stem)
  );
  const sentences = splitSentences(text);
  if (sentences.length === 0) return text.slice(0, maxChars);

  const head = sentences[0].length > 160 ? `${sentences[0].slice(0, 160)}…` : sentences[0];
  let budget = maxChars - head.length;
  const scored = sentences
    .slice(1)
    .map((s, i) => {
      const words = new Set((s.toLowerCase().match(WORD()) ?? []).map(stem));
      let score = 0;
      terms.forEach((t) => {
        if (words.has(t)) score++;
      });
      return { s, i: i + 1, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i);
  const picked: { s: string; i: number }[] = [];
  for (const x of scored) {
    if (x.s.length + 3 > budget) continue;
    picked.push(x);
    budget -= x.s.length + 3;
  }
  if (picked.length === 0) return text.slice(0, maxChars - 1).trimEnd() + '…';
  picked.sort((a, b) => a.i - b.i);
  return [head, ...picked.map((p) => p.s)].join(' … ');
}

// The names written in a document reference: runs of two or more capitalized
// words ("Brokers National Life Assurance Company", "Deutsche Telekom AG"),
// and single words with inner capitals or digits ("CopAcc", "TAT-14").
// Lower-case words and punctuation end a name. Used to find the document a
// question names when none of its single words is rare (vectorSearch.ts).
export function namePhrases(text: string, max = 8): string[] {
  const tokens = text.replace(/[,;:()"“”]/g, ' , ').split(/\s+/).filter(Boolean);
  const names: string[] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length >= 2 || (current.length === 1 && /[A-Z\d]/.test(current[0].slice(1)))) {
      names.push(current.join(' '));
    }
    current = [];
  };
  for (const token of tokens) {
    if (/^[A-Z0-9&]/.test(token)) current.push(token);
    else flush();
  }
  flush();
  return Array.from(new Set(names)).slice(0, max);
}
