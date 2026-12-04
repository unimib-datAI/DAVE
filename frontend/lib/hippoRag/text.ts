// Small text helpers shared by the graph build (build.ts) and the LLM NER
// fallback (ner.ts). No imports, so they can be unit-tested without a DB.

// Unicode-aware regexes, built with RegExp() because the `u` flag literal is
// rejected by the project's (ES5) type-check target; the runtime supports it.
export const HAS_LETTER = new RegExp('\\p{L}', 'u');
const WORD_CHAR = new RegExp('[\\p{L}\\p{N}_]', 'u');
// Is the character part of a word (letter, digit or underscore)?
const isWordChar = (ch: string | undefined) => !!ch && WORD_CHAR.test(ch);

/**
 * Does `needle` occur in `text` as a WHOLE word/phrase? Both must already be
 * lower-case. "rossi" matches in "Mario Rossi said" but not in "Rossini", and
 * "2423" does not match inside "12423" - a plain substring test would, which
 * is what used to create absurd hubs.
 */
export function containsWord(text: string, needle: string): boolean {
  if (!needle) return false;
  let i = text.indexOf(needle);
  while (i !== -1) {
    const end = i + needle.length;
    if (!isWordChar(text[i - 1]) && !isWordChar(text[end])) return true;
    i = text.indexOf(needle, i + 1);
  }
  return false;
}
