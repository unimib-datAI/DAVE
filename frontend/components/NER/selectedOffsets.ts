/**
 * Offsets in the document of a selection, wherever the drag started and ended:
 * every piece of document text carries its offset in `data-text-start`
 */
export const getSelectedOffsets = (container: HTMLElement, range: Range) => {
  let start: number | null = null;
  let end = 0;

  container.querySelectorAll<HTMLElement>('[data-text-start]').forEach((span) => {
    const node = span.firstChild;
    if (!node || node.nodeType !== Node.TEXT_NODE) return;
    const length = node.textContent?.length ?? 0;
    // entirely before or after the selection
    if (range.comparePoint(node, length) < 0 || range.comparePoint(node, 0) > 0) {
      return;
    }
    const from = range.startContainer === node ? range.startOffset : 0;
    const to = range.endContainer === node ? range.endOffset : length;
    if (to <= from) return;

    const offset = Number(span.dataset.textStart);
    start ??= offset + from;
    end = offset + to;
  });

  return start === null ? null : { start: start as number, end };
};
