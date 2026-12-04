// Finding the document a user names by its title (findNamedDocument,
// lib/vectorSearch.ts). Two documents with similar names and text ("US v
// Nichols", "US v Nichols_2") score too close in a text search for either to
// stand out, but only one of them is called exactly what the user wrote.
//
// Dependency-free so it is unit-testable (lib/tests/documentTitles.unit.ts).

// Words around a name that are not part of it ("the X document", "il caso X").
const FILLER = new Set([
  'the', 'a', 'an', 'in', 'doc', 'document', 'file', 'case',
  'il', 'lo', 'la', 'nel', 'nella', 'documento', 'caso',
]);

// Built from strings: the TypeScript target rejects the `u` flag in literals.
const DIACRITICS = new RegExp('\\p{M}', 'gu');
const NOT_A_WORD = new RegExp('[^\\p{L}\\p{N}]+', 'u');

/** A title or reference in comparable form: its words, without filler at either end. */
export function titleKey(text: string): string {
  const words = text
    .normalize('NFKD')
    .replace(DIACRITICS, '')
    .toLowerCase()
    .replace(/\.(pdf|txt|json|docx?)$/, '')
    .replace(/[.'’]/g, '') // "U.S. v. Nichols" = "US v Nichols"
    .split(NOT_A_WORD)
    .filter(Boolean)
    .map((w) => (w === 'vs' || w === 'versus' ? 'v' : w));
  let start = 0;
  let end = words.length;
  while (start < end && FILLER.has(words[start])) start++;
  while (end > start && FILLER.has(words[end - 1])) end--;
  return words.slice(start, end).join(' ');
}

/**
 * The one candidate whose title is exactly what `reference` says, or null when
 * none or several different documents have that title.
 */
export function pickExactTitle<T extends { id: string; title: string }>(
  reference: string,
  candidates: T[]
): T | null {
  const key = titleKey(reference);
  if (!key) return null;
  const matches = candidates.filter((c) => titleKey(c.title) === key);
  if (!matches.length) return null;
  return matches.every((m) => m.id === matches[0].id) ? matches[0] : null;
}

/**
 * The different documents whose title has every word of `reference`
 * ("Nichols": "US v Nichols", "Nichols v Reno"...). Empty for a description by
 * content ("the agreement between HPIL and GINARES"), which titles don't spell out.
 */
export function titleCandidates<T extends { id: string; title: string }>(
  reference: string,
  candidates: T[]
): T[] {
  const words = titleKey(reference).split(' ').filter(Boolean);
  if (!words.length) return [];
  const byId = new Map<string, T>();
  for (const c of candidates) {
    const title = new Set(titleKey(c.title).split(' '));
    if (!byId.has(c.id) && words.every((w) => title.has(w))) byId.set(c.id, c);
  }
  return Array.from(byId.values()).sort((a, b) => a.title.localeCompare(b.title));
}

// Candidates listed in the question below.
const MAX_LISTED = 10;

/** The reply asking which of several documents the user means (Italian unless 'en'). */
export function whichDocumentReply(
  reference: string,
  titles: string[],
  language: string | undefined
): string {
  const en = language === 'en';
  const list = titles
    .slice(0, MAX_LISTED)
    .map((t) => `- ${t}`)
    .join('\n');
  const more = titles.length - MAX_LISTED;
  const rest = more > 0 ? (en ? `\n- …and ${more} more` : `\n- …e altri ${more}`) : '';
  return en
    ? `Several documents match "${reference}". Which one do you mean?\n\n${list}${rest}\n\nReply with its full name. If two have the same name, open the one you want and ask from its page. If you meant all of them, say so.`
    : `Più documenti corrispondono a "${reference}". A quale ti riferisci?\n\n${list}${rest}\n\nRispondi con il nome completo. Se due hanno lo stesso nome, apri quello che ti interessa e chiedi dalla sua pagina. Se intendevi tutti, dillo.`;
}
