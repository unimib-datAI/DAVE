// Unit tests of annotation links (lib/linkCandidates.ts).
// Run with `npm run test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addCandidate, toggleLink } from '../linkCandidates';

const a = { url: 'https://a', title: 'A' };
const b = { url: 'https://b', title: 'B' };

describe('annotation links', () => {
  it('chooses one link at a time and can remove it', () => {
    assert.deepEqual(toggleLink(a, b, 'text'), b);
    assert.deepEqual(toggleLink(b, b, 'text'), { url: '', title: 'text' });
  });

  it('lists a new candidate first, once per URL', () => {
    assert.deepEqual(addCandidate([a], b), [b, a]);
    const renamed = { url: a.url, title: 'A2' };
    assert.deepEqual(addCandidate([b, a], renamed), [renamed, b]);
  });
});
