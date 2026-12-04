import type { ContentNode } from './types';

// A block ends at the first line break after MIN_CHUNK characters. A paragraph
// with no line break is cut at the first whitespace after MAX_CHUNK.
const MIN_CHUNK = 300;
const MAX_CHUNK = 1500;

/**
 * Offsets (in characters) at which the text is cut into blocks. They depend on
 * the text only: if annotations moved them, annotating would move line breaks
 * and shift the document under the user.
 */
export const getChunkBoundaries = (chars: string[]) => {
  const boundaries: number[] = [];
  let start = 0;
  chars.forEach((char, index) => {
    const length = index + 1 - start;
    if (
      (char === '\n' && length >= MIN_CHUNK) ||
      (length >= MAX_CHUNK && /\s/.test(char))
    ) {
      start = index + 1;
      boundaries.push(start);
    }
  });
  return boundaries;
};

/**
 * Group text and entity nodes into blocks, splitting text nodes at the block
 * boundaries. Entities are never split: a boundary falling inside one is
 * applied right after it.
 */
export const chunkContentNodes = <N extends ContentNode<any>>(
  nodes: N[],
  boundaries: number[]
) => {
  const chunks: N[][] = [];
  let current: N[] = [];
  let next = 0;

  const closeAt = (offset: number) => {
    if (next >= boundaries.length || offset < boundaries[next]) return;
    while (next < boundaries.length && boundaries[next] <= offset) next++;
    if (current.length > 0) chunks.push(current);
    current = [];
  };

  for (const node of nodes) {
    if (node.type !== 'text') {
      closeAt(node.start);
      current.push(node);
      closeAt(node.end);
      continue;
    }

    const chars = Array.from(node.text);
    let from = 0;
    while (from < chars.length) {
      const start = node.start + from;
      closeAt(start);
      const boundary = boundaries[next];
      const to =
        boundary === undefined
          ? chars.length
          : Math.min(chars.length, boundary - node.start);
      current.push({
        ...node,
        key: `${node.key}-${start}`,
        text: chars.slice(from, to).join(''),
        start,
        end: node.start + to,
      } as N);
      from = to;
    }
  }

  if (current.length > 0) chunks.push(current);
  return chunks;
};
