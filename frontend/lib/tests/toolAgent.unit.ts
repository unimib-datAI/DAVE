// Unit tests of the tool agent's pure helpers (lib/toolAgentUtils.ts): literal
// phrase search, JSON actions, document scope and the evidence numbering.
// Run with `npm run test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  Evidence,
  findPhraseSpans,
  literalPhraseRegex,
  parseToolAction,
  scopeIds,
} from '../toolAgentUtils';

const chunk = (id: string, text: string, start?: number, end?: number) => ({
  id,
  distance: 0,
  text,
  metadata: { doc_id: 'd', chunk_size: text.length, start, end },
});

describe('literalPhraseRegex', () => {
  it('matches literally, case-insensitive, any whitespace between words', () => {
    const re = literalPhraseRegex('Governing  law')!;
    assert.ok(re.test('This agreement: GOVERNING\nLAW. It is'));
  });

  it('escapes regex characters', () => {
    const re = literalPhraseRegex('$1.000 (net)')!;
    assert.ok(re.test('a fee of $1.000 (net) per year'));
    assert.ok(!literalPhraseRegex('$1.000 (net)')!.test('a fee of $1x000 net per year'));
  });

  it('returns null for an empty phrase', () => {
    assert.equal(literalPhraseRegex('   '), null);
  });
});

describe('findPhraseSpans', () => {
  const text =
    'Intro sentence here. The governing law is Italy. Other text follows. More filler. Governing law again here.';

  it('returns sentence-bounded spans around each occurrence', () => {
    const spans = findPhraseSpans(text, 'governing law', 20, 10);
    assert.equal(spans.length, 2);
    assert.ok(text.slice(spans[0].start, spans[0].end).includes('The governing law is Italy.'));
  });

  it('folds occurrences inside an earlier span', () => {
    const spans = findPhraseSpans(text, 'governing law', 500, 10);
    assert.equal(spans.length, 1);
    assert.deepEqual(spans[0], { start: 0, end: text.length });
  });

  it('caps the number of spans', () => {
    assert.equal(findPhraseSpans('x a x a x a x', 'x', 0, 2).length, 2);
  });

  it('finds nothing in empty text', () => {
    assert.deepEqual(findPhraseSpans('', 'x', 10, 5), []);
  });
});

describe('parseToolAction', () => {
  const TOOLS = ['search', 'grep', 'answer'];

  it('reads a JSON action, also inside text', () => {
    assert.deepEqual(parseToolAction('Sure: {"tool": "grep", "args": {"phrase": "HPIL"}}', TOOLS), {
      tool: 'grep',
      args: { phrase: 'HPIL' },
    });
  });

  it('rejects unknown tools and non-actions', () => {
    assert.equal(parseToolAction('{"tool": "rm", "args": {}}', TOOLS), null);
    assert.equal(parseToolAction('The answer is 42.', TOOLS), null);
  });

  it('defaults missing args to {}', () => {
    assert.deepEqual(parseToolAction('{"tool": "answer"}', TOOLS), { tool: 'answer', args: {} });
  });
});

describe('scopeIds', () => {
  it('uses the chat filter when the agent names no document', () => {
    assert.equal(scopeIds(undefined), undefined);
    assert.deepEqual(scopeIds([], ['a']), ['a']);
  });

  it('keeps only documents inside the chat filter', () => {
    assert.deepEqual(scopeIds(['a', 'x'], ['a', 'b']), ['a']);
    assert.deepEqual(scopeIds(['x'], ['a']), []);
  });

  it('accepts a single id as a string', () => {
    assert.deepEqual(scopeIds(' a ', undefined), ['a']);
  });
});

describe('Evidence', () => {
  it('numbers passages in order and keeps numbers stable', () => {
    const ev = new Evidence();
    assert.equal(ev.add('d1', 'Doc 1', chunk('c1', 'one')), 1);
    assert.equal(ev.add('d2', 'Doc 2', chunk('c2', 'two')), 2);
    assert.equal(ev.add('d1', 'Doc 1', chunk('c3', 'three')), 3);
    assert.equal(ev.add('d1', 'Doc 1', chunk('c1', 'one')), 1);
    assert.equal(ev.size, 3);
    assert.deepEqual(ev.docs.map((d) => d.id), ['d1', 'd2']);
    assert.equal(ev.chunkIndexMap.c3, 3);
    assert.equal(ev.chunkMap.c2, 'two');
  });

  it('gives a passage inside a registered one that passage number', () => {
    const ev = new Evidence();
    ev.add('d', 'D', chunk('big', 'x'.repeat(100), 0, 100));
    assert.equal(ev.add('d', 'D', chunk('small', 'x'.repeat(10), 20, 30)), 1);
    assert.equal(ev.size, 1);
    assert.equal(ev.add('d', 'D', chunk('out', 'x'.repeat(10), 95, 105)), 2);
  });

  it('marks documents read whole', () => {
    const ev = new Evidence();
    ev.add('d', 'D', chunk('c', 'x'));
    ev.markComplete('d');
    assert.equal(ev.docs[0].full_docs, true);
  });
});
