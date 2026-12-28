/**
 * Mention context extraction, shared by the document's entities pane and the
 * clusters-browser mention lists.
 *
 * Given the document text and a mention's [start, end) offsets, it returns a
 * snippet around the mention that tries to show its whole sentence:
 *  - Before: scans back up to `maxBefore` (default 120) characters for the last
 *    sentence boundary (a newline, or `.`/`!`/`?` followed by whitespace and a
 *    sentence start). For `.`, abbreviations and legal citations (`v.`,
 *    `ex rel.`, `U.S.`, `S.Ct.`, single-letter initials...) are not treated as
 *    sentence ends. If a boundary is found, the snippet starts there; else it
 *    clamps at `maxBefore`, moves to a word boundary and prefixes `...`.
 *  - After: scans forward up to `maxAfter` (default 120) characters for the
 *    first sentence boundary or newline. If found, the snippet ends there;
 *    else it clamps at `maxAfter`, backs up to a word boundary and appends `...`.
 *  - The mention itself is always kept whole. The returned mentionStart/End
 *    are its offsets inside the snippet (including the `...` prefix), so
 *    callers can highlight it directly.
 */
const ELLIPSES = '...';
const DEFAULT_MAX_BEFORE = 120;
const DEFAULT_MAX_AFTER = 120;

const ABBREVIATIONS = new Set([
  'v',
  'vs',
  'rel',
  'ex',
  'al',
  'etc',
  'no',
  'nos',
  'mr',
  'mrs',
  'ms',
  'dr',
  'st',
  'ct',
  'cir',
  'supp',
  'sec',
  'art',
  'pp',
  'ed',
  'eds',
  'inc',
  'ltd',
  'co',
  'corp',
  'cert',
  'aff',
  'rev',
  'app',
  'dist',
  'dept',
  'univ',
  'jan',
  'feb',
  'mar',
  'apr',
  'jun',
  'jul',
  'aug',
  'sep',
  'sept',
  'oct',
  'nov',
  'dec',
  'fig',
  'figs',
  'vol',
  'vols',
  'para',
  'ch',
  'cf',
  'id',
  'ibid',
  'op',
  'cit',
]);

const CLOSING_CHARS = `"')]}”’`;
const OPENING_CHARS = `"'([{“‘`;

type MentionContextOptions = {
  maxBefore?: number;
  maxAfter?: number;
};

type ContextBounds = {
  start: number;
  truncated: boolean;
};

const isAbbreviation = (token: string) => {
  if (/^[A-Za-z]\.$/.test(token)) {
    return true;
  }
  const bare = token.endsWith('.') ? token.slice(0, -1) : token;
  if (ABBREVIATIONS.has(bare.toLowerCase())) {
    return true;
  }
  // Dotted/initialed abbreviations: U.S., S.Ct., L.Ed., F.3d
  return (
    bare.includes('.') &&
    bare.split('.').some((part) => /^[A-Za-z]$/.test(part))
  );
};

/**
 * End position (exclusive) of a sentence ending at `index`, if the
 * punctuation there actually ends a sentence.
 */
const getSentenceBoundaryEnd = (text: string, index: number): number | null => {
  const char = text[index];
  if (char !== '.' && char !== '!' && char !== '?') {
    return null;
  }

  let after = index + 1;
  while (after < text.length && CLOSING_CHARS.includes(text[after])) {
    after++;
  }
  if (after < text.length && !/\s/.test(text[after])) {
    return null;
  }

  let next = after;
  while (next < text.length && /\s/.test(text[next])) {
    next++;
  }
  if (next >= text.length) {
    return after;
  }

  if (char === '.') {
    let nextContent = next;
    while (
      nextContent < text.length &&
      OPENING_CHARS.includes(text[nextContent])
    ) {
      nextContent++;
    }
    if (nextContent >= text.length || !/[A-Z0-9]/.test(text[nextContent])) {
      return null;
    }

    let tokenStart = index;
    while (tokenStart > 0 && !/[\s([{"'“‘]/.test(text[tokenStart - 1])) {
      tokenStart--;
    }
    const token = text.slice(tokenStart, index + 1);
    if (isAbbreviation(token)) {
      return null;
    }
  }

  return after;
};

const findContextStart = (
  text: string,
  mentionStart: number,
  maxBefore: number
): ContextBounds => {
  const minStart = Math.max(0, mentionStart - maxBefore);
  let naturalBoundary = -1;

  for (let i = minStart; i < mentionStart; i++) {
    if (text[i] === '\n') {
      naturalBoundary = i + 1;
      continue;
    }
    const boundaryEnd = getSentenceBoundaryEnd(text, i);
    if (boundaryEnd !== null && boundaryEnd <= mentionStart) {
      naturalBoundary = boundaryEnd;
      i = boundaryEnd - 1;
    }
  }

  if (naturalBoundary !== -1) {
    let start = naturalBoundary;
    while (start < mentionStart && /\s/.test(text[start])) {
      start++;
    }
    return { start, truncated: false };
  }

  let start = minStart;
  if (start > 0) {
    // Do not start in the middle of a word
    while (
      start < mentionStart &&
      !/\s/.test(text[start]) &&
      !/[\s([{"'“‘]/.test(text[start - 1])
    ) {
      start++;
    }
    while (start < mentionStart && /\s/.test(text[start])) {
      start++;
    }
    return { start, truncated: true };
  }
  return { start, truncated: false };
};

const findContextEnd = (
  text: string,
  mentionEnd: number,
  maxAfter: number
): ContextBounds => {
  const maxEnd = Math.min(text.length, mentionEnd + maxAfter);

  for (let i = mentionEnd; i < maxEnd; i++) {
    if (text[i] === '\n') {
      return { start: i, truncated: false };
    }
    const boundaryEnd = getSentenceBoundaryEnd(text, i);
    if (boundaryEnd !== null) {
      if (boundaryEnd <= maxEnd) {
        return { start: boundaryEnd, truncated: false };
      }
      break;
    }
  }

  if (maxEnd >= text.length) {
    return { start: text.length, truncated: false };
  }

  let end = maxEnd;
  // Do not end in the middle of a word
  while (end > mentionEnd && !/\s/.test(text[end])) {
    end--;
  }
  while (end > mentionEnd && /\s/.test(text[end - 1])) {
    end--;
  }
  return { start: end, truncated: true };
};

/**
 * Context snippet around a mention: the mention's sentence, clipped to at most
 * `maxBefore` / `maxAfter` characters with word boundaries and ellipses.
 * The mention itself is always included in full.
 */
export function getMentionContext(
  text: string,
  mentionStart: number,
  mentionEnd: number,
  options: MentionContextOptions = {}
) {
  const maxBefore = options.maxBefore ?? DEFAULT_MAX_BEFORE;
  const maxAfter = options.maxAfter ?? DEFAULT_MAX_AFTER;
  const safeStart = Math.max(0, Math.min(mentionStart, text.length));
  const safeEnd = Math.max(safeStart, Math.min(mentionEnd, text.length));

  const startBounds = findContextStart(text, safeStart, maxBefore);
  const endBounds = findContextEnd(text, safeEnd, maxAfter);

  let end = endBounds.start;
  while (end > safeEnd && /\s/.test(text[end - 1])) {
    end--;
  }

  const prefix = startBounds.truncated ? ELLIPSES : '';
  const suffix = endBounds.truncated ? ELLIPSES : '';
  const context = prefix + text.slice(startBounds.start, end) + suffix;

  return {
    context,
    mentionStart: prefix.length + safeStart - startBounds.start,
    mentionEnd: prefix.length + safeEnd - startBounds.start,
  };
}
