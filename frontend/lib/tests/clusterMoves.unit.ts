// Unit tests of "Edit clusters" (lib/clusterMoves.ts).
// Run with `npm run test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getClusterMoves, moveMentions } from '../clusterMoves';

const clusters = () => ({
  source: { id: 1, mentions: [{ id: 10 }, { id: 11 }] },
  destination: { id: 2, mentions: [{ id: 20 }, { id: 21 }] },
});
const ids = (c: { mentions: { id: number }[] }) =>
  c.mentions.map((m) => m.id).sort();

describe('cluster moves', () => {
  it('moves mentions in both directions', () => {
    const { source, destination } = clusters();
    const moves = getClusterMoves(source, destination, [11, 20], [10, 21]);
    assert.deepEqual(moves, { toDestination: [10], toSource: [20] });
    moveMentions(source, destination, moves.toDestination, moves.toSource);
    assert.deepEqual(ids(source), [11, 20]);
    assert.deepEqual(ids(destination), [10, 21]);
  });

  it('ignores a mention dragged away and back', () => {
    const { source, destination } = clusters();
    assert.deepEqual(getClusterMoves(source, destination, [11, 10], [20, 21]), {
      toDestination: [],
      toSource: [],
    });
  });
});
