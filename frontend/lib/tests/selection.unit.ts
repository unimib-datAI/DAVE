// Unit tests of manual annotation (lib/ner/core/selection.ts).
// Run with `npm run test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeSelection } from '../ner/core/selection';

const TEXT = 'The court  of Milan\n\nruled.';

describe('manual selection', () => {
  it('leaves surrounding whitespace out', () => {
    assert.deepEqual(normalizeSelection(TEXT, { start: 3, end: 11 }, []), {
      status: 'ok', start: 4, end: 9, text: 'court',
    });
  });

  it('does not annotate blank space', () => {
    assert.equal(normalizeSelection(TEXT, { start: 9, end: 11 }, []).status, 'blank');
    assert.equal(normalizeSelection(TEXT, { start: 19, end: 21 }, []).status, 'blank');
    assert.equal(normalizeSelection(TEXT, { start: 5, end: 5 }, []).status, 'blank');
  });

  it('refuses to overlap an annotation, but may touch it', () => {
    const court = [{ start: 4, end: 9 }];
    assert.equal(normalizeSelection(TEXT, { start: 0, end: 6 }, court).status, 'overlap');
    assert.equal(normalizeSelection(TEXT, { start: 9, end: 19 }, court).status, 'ok');
  });
});
