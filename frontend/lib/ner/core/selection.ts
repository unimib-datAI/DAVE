type Span = { start: number; end: number };

/**
 * Turn what the user dragged over into an annotation: surrounding whitespace is
 * left out, a selection of only whitespace is nothing to annotate, and one
 * crossing an existing annotation cannot be shown (annotations cannot overlap)
 */
export const normalizeSelection = (
  text: string,
  selection: Span,
  annotations: Span[]
) => {
  let start = Math.max(0, selection.start);
  let end = Math.min(text.length, selection.end);
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;

  if (start >= end) return { status: 'blank' as const };
  if (annotations.some((ann) => ann.start < end && ann.end > start)) {
    return { status: 'overlap' as const };
  }
  return { status: 'ok' as const, start, end, text: text.slice(start, end) };
};
