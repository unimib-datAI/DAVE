// Unit tests of promoteSubQueryHits (lib/agentUtils.ts), used by the multi-agent
// pipeline to keep every sub-query's best documents in the context.
// Run with `npm run test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { promoteSubQueryHits } from '../agentUtils';

type Doc = { id: string };

const doc = (id: string): Doc => ({ id });
const ids = (docs: Doc[]) => docs.map((d) => d.id);

describe('promoteSubQueryHits', () => {
  it('puts each sub-list best documents first, taking the lists in turn', () => {
    const fused = ['a1', 'a2', 'a3', 'x', 'b1', 'b2'].map(doc);
    const subLists = [['a1', 'a2', 'a3'].map(doc), ['b1', 'b2'].map(doc)];
    assert.deepEqual(ids(promoteSubQueryHits(fused, subLists)), ['a1', 'b1', 'a2', 'b2', 'a3', 'x']);
  });

  it('skips documents already promoted and documents not in the fused list', () => {
    const fused = ['a', 'b', 'c'].map(doc);
    const subLists = [['a', 'b'].map(doc), ['a', 'zz', 'c'].map(doc)];
    assert.deepEqual(ids(promoteSubQueryHits(fused, subLists, 1)), ['a', 'c', 'b']);
  });

  it('returns the fused order when there are no sub-lists', () => {
    const fused = ['a', 'b'].map(doc);
    assert.deepEqual(ids(promoteSubQueryHits(fused, [])), ['a', 'b']);
  });
});
