// Unit tests of the document view blocks (lib/ner/core/chunk.ts).
// Run with `npm run test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chunkContentNodes, getChunkBoundaries } from '../ner/core/chunk';

const TEXT = Array.from(
  { length: 40 },
  (_, i) => `Paragraph ${i} ` + 'word '.repeat(i % 7 === 0 ? 400 : 30)
).join('\n');

const textNode = (start: number, end: number): any => ({
  type: 'text', key: start, start, end, text: TEXT.slice(start, end),
});
const entity = (start: number, end: number): any => ({
  ...textNode(start, end), type: 'entity', annotation: { id: start },
});
const nodesFor = (spans: [number, number][]) => {
  const nodes: any[] = [];
  let cursor = 0;
  for (const [start, end] of spans) {
    nodes.push(textNode(cursor, start), entity(start, end));
    cursor = end;
  }
  nodes.push(textNode(cursor, TEXT.length));
  return nodes;
};

const boundaries = getChunkBoundaries(Array.from(TEXT));
const blocks = (spans: [number, number][]) =>
  chunkContentNodes(nodesFor(spans), boundaries).map((chunk) =>
    chunk.map((n: any) => n.text).join('')
  );

describe('document blocks', () => {
  it('keeps the whole text', () => {
    assert.equal(blocks([]).join(''), TEXT);
    assert.ok(blocks([]).length > 5);
  });

  it('does not move when annotations are added', () => {
    const spans = Array.from(
      { length: 60 },
      (_, i): [number, number] => [i * 50 + 1, i * 50 + 4]
    ).filter(([start, end]) => !boundaries.some((b) => b > start && b < end));
    assert.ok(spans.length > 50);
    assert.deepEqual(blocks(spans), blocks([]));
  });

  it('never splits an entity', () => {
    const cut = boundaries[2];
    const chunks = chunkContentNodes(nodesFor([[cut - 3, cut + 3]]), boundaries);
    const entities = chunks.flat().filter((n: any) => n.type === 'entity');
    assert.equal(entities.length, 1);
    assert.equal(chunks.flat().map((n: any) => n.text).join(''), TEXT);
  });
});
