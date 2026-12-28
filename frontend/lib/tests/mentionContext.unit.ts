// Unit tests of mention context extraction (utils/mentionContext.ts).
// Run with `npm run test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getMentionContext } from '../../utils/mentionContext';

const contextOf = (
  text: string,
  mention: string,
  options?: { maxBefore?: number; maxAfter?: number }
) => {
  const start = text.indexOf(mention);
  return getMentionContext(text, start, start + mention.length, options);
};

describe('getMentionContext', () => {
  it('returns the whole sentence around the mention', () => {
    const text =
      'First sentence here. The court ruled in favor of Smith yesterday. Last sentence.';
    const result = contextOf(text, 'Smith');
    assert.equal(
      result.context,
      'The court ruled in favor of Smith yesterday.'
    );
    assert.equal(
      result.context.slice(result.mentionStart, result.mentionEnd),
      'Smith'
    );
  });

  it('does not break on legal abbreviations or citations', () => {
    const text =
      'The agency reversed decisions. It cited United States ex rel. Accardi v. Shaughnessy, 347 U.S. 260, 74 S.Ct. 499 (1954). It then moved on.';
    const result = contextOf(text, 'Accardi');
    assert.equal(
      result.context,
      'It cited United States ex rel. Accardi v. Shaughnessy, 347 U.S. 260, 74 S.Ct. 499 (1954).'
    );
  });

  it('stops at paragraph newlines', () => {
    const text =
      'Previous paragraph ends here.\nThe mention Paris is in this paragraph line.\nNext paragraph starts.';
    const result = contextOf(text, 'Paris');
    assert.equal(
      result.context,
      'The mention Paris is in this paragraph line.'
    );
  });

  it('clips long context to maxBefore/maxAfter on word boundaries with ellipses', () => {
    const words = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ');
    const text = `${words} target ${words}`;
    const result = contextOf(text, 'target');
    assert.ok(result.context.startsWith('...'));
    assert.ok(result.context.endsWith('...'));
    const before = result.context.slice(3, result.mentionStart);
    const after = result.context.slice(result.mentionEnd, -3);
    assert.ok(before.length <= 120);
    assert.ok(after.length <= 120);
    assert.ok(!before.startsWith('ord'));
    assert.ok(!after.endsWith('wor'));
    assert.equal(
      result.context.slice(result.mentionStart, result.mentionEnd),
      'target'
    );
  });

  it('does not add ellipses at the start or end of the text', () => {
    const text = 'This mentions Rome right at the end.';
    const result = contextOf(text, 'Rome');
    assert.equal(result.context, text);
    assert.equal(
      result.context.slice(result.mentionStart, result.mentionEnd),
      'Rome'
    );
  });
});
