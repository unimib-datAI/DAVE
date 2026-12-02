// Unit tests of the RAG chunk/span helpers (lib/chunkSpans.ts).
// Run with `npm run test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  countWords,
  distinctWords,
  locateChunks,
  mergeOverlappingChunks,
  namePhrases,
  mergeSpans,
  previewForQuery,
  rareTerms,
  stripTitleTerms,
  widenEnd,
  widenStart,
} from '../chunkSpans';

describe('locateChunks', () => {
  it('finds overlapping chunks in order', () => {
    const text = 'abc def ghi def jkl';
    const chunks = ['abc def', 'def ghi', 'ghi def', 'def jkl'];
    assert.deepEqual(locateChunks(text, chunks), [
      { start: 0, end: 7 },
      { start: 4, end: 11 },
      { start: 8, end: 15 },
      { start: 12, end: 19 },
    ]);
  });

  it('gives no offsets to a chunk that is not in the text', () => {
    assert.deepEqual(locateChunks('one two', ['one', 'three', 'two']), [
      { start: 0, end: 3 },
      null,
      { start: 4, end: 7 },
    ]);
  });
});

describe('stripTitleTerms', () => {
  it('leaves the question once the document name is removed', () => {
    const query =
      'Consider the Manufacturing, Design, and Marketing Agreement between Zounds Hearing, Inc. and InnerScope Hearing Technologies, Inc.; What is the governing law for this contract?';
    const title =
      'Zounds Hearing Inc InnerScope Hearing Technologies Manufacturing Design and Marketing Agreement';
    const stripped = stripTitleTerms(query, title);
    assert.match(stripped, /What is the governing law for this contract\?$/);
    assert.doesNotMatch(stripped, /Zounds|InnerScope|Manufacturing/);
  });

  it('handles accented words', () => {
    assert.equal(stripTitleTerms('Qual è la città?', 'città'), 'Qual è la ?');
    assert.equal(countWords('Qual è la città?'), 4);
  });
});

describe('widenStart / widenEnd', () => {
  const text = 'First sentence here. Second one starts. Chunk text sits here. Then more. End';

  it('widens to sentence boundaries within the margin', () => {
    const start = text.indexOf('Chunk');
    const end = start + 'Chunk text sits here.'.length;
    assert.equal(text.slice(widenStart(text, start, 25), end), 'Second one starts. Chunk text sits here.');
    assert.equal(text.slice(start, widenEnd(text, end, 12)), 'Chunk text sits here. Then more.');
  });

  it('runs to the text edges when they are within the margin', () => {
    assert.equal(widenStart(text, 5, 100), 0);
    assert.equal(widenEnd(text, text.length - 5, 100), text.length);
  });

  it('does nothing with a zero margin', () => {
    assert.equal(widenStart(text, 30, 0), 30);
    assert.equal(widenEnd(text, 30, 0), 30);
  });
});

describe('mergeSpans', () => {
  it('merges overlapping and touching spans and keeps their sources', () => {
    const merged = mergeSpans([
      { start: 50, end: 60, sources: ['c'] },
      { start: 0, end: 10, sources: ['a'] },
      { start: 8, end: 20, sources: ['b'] },
      { start: 21, end: 25, sources: ['d'] },
    ]);
    assert.deepEqual(merged, [
      { start: 0, end: 25, sources: ['a', 'b', 'd'] },
      { start: 50, end: 60, sources: ['c'] },
    ]);
  });
});

describe('mergeOverlappingChunks', () => {
  const text = 'Alpha beta gamma. Delta epsilon zeta. Eta theta iota. Kappa lambda mu.';
  const span = (id: string, start: number, end: number) => ({
    id,
    text: text.slice(start, end),
    metadata: { start, end, chunk_size: end - start },
  });
  const makeId = (t: string) => `id:${t.length}`;

  it('joins overlapping spans and drops contained ones', () => {
    const a = span('a', 18, 52); // Delta … iota.
    const b = span('b', 0, 37); // Alpha … zeta.
    const c = span('c', 23, 36); // inside both
    const merged = mergeOverlappingChunks([a, b, c], makeId);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].text, text.slice(0, 52));
    assert.deepEqual([merged[0].metadata!.start, merged[0].metadata!.end], [0, 52]);
    assert.equal(merged[0].id, makeId(text.slice(0, 52)));
  });

  it('keeps separate spans apart, in input order', () => {
    const far = span('far', 53, text.length);
    const near = span('near', 0, 17);
    assert.deepEqual(
      mergeOverlappingChunks([far, near], makeId).map((c) => c.id),
      ['far', 'near']
    );
  });

  it('drops a chunk without offsets that repeats part of another', () => {
    const a = span('a', 0, 37);
    const loose = { id: 'loose', text: 'Delta epsilon', metadata: {} };
    const other = { id: 'other', text: 'Something else', metadata: {} };
    assert.deepEqual(
      mergeOverlappingChunks([a, loose, other], makeId).map((c) => c.id),
      ['a', 'other']
    );
  });

  it('never puts de-anonymized text into text_anonymized', () => {
    const a = { ...span('a', 0, 37), text_anonymized: 'Alpha [PER] gamma. Delta epsilon zeta.' };
    const b = { ...span('b', 18, 52), text_anonymized: 'Delta epsilon zeta. Eta [PER] iota.' };
    const [merged] = mergeOverlappingChunks([a, b], makeId);
    assert.equal(merged.text, text.slice(0, 52));
    assert.equal(merged.text_anonymized, `${a.text_anonymized}\n…\n${b.text_anonymized}`);
  });
});

describe('previewForQuery', () => {
  const clause =
    '12.4 NO THIRD PARTY BENEFICIARIES. The parties agree that there shall be no third party beneficiaries. ' +
    '12.5 ASSIGNMENT. Neither party will assign this Agreement without consent. ' +
    '12.6 GOVERNING LAWS. This Agreement shall be governed by the laws of the State of Colorado. ' +
    '12.7 DISPUTE RESOLUTION PROCESS. Disputes shall be resolved in Denver by arbitration.';

  it('keeps the sentences that match the question', () => {
    const preview = previewForQuery(clause, 'What is the governing law for this contract?', 200);
    assert.match(preview, /^12\.4 NO THIRD PARTY BENEFICIARIES\./);
    assert.match(preview, /GOVERNING LAWS/);
    assert.match(preview, /State of Colorado/);
    assert.doesNotMatch(preview, /ASSIGNMENT/);
    assert.ok(preview.length <= 200);
  });

  it('returns short texts whole', () => {
    assert.equal(previewForQuery('Short text.', 'anything', 100), 'Short text.');
  });
});

describe('distinctWords / rareTerms', () => {
  it('keeps the words that name a document, not the question', () => {
    const query =
      'Consider the Cooperation Agreement between HPIL ENERGYTECH Inc. and GINARES GROUP AG; What is the governing law for this contract?';
    const words = distinctWords(query);
    assert.ok(words.includes('hpil') && words.includes('governing'));
    assert.equal(words.filter((w) => w === 'the').length, 1);
    // document frequencies in a 500-document collection
    const df = new Map(words.map((w) => [w, 300]));
    df.set('hpil', 2).set('energytech', 1).set('ginares', 1).set('group', 9).set('cooperation', 25);
    const rare = rareTerms(df, 500, 0.02);
    assert.deepEqual(rare.sort(), ['energytech', 'ginares', 'group', 'hpil']);
    const stripped = stripTitleTerms(query, rare.join(' '));
    assert.match(stripped, /What is the governing law for this contract\?$/);
    assert.doesNotMatch(stripped, /HPIL|GINARES/);
  });

  it('allows words in one document in small collections, never absent ones', () => {
    assert.deepEqual(
      rareTerms(new Map([['tesla', 1], ['paese', 4], ['missing', 0]]), 20, 0.02),
      ['tesla']
    );
  });
});

describe('namePhrases', () => {
  it('extracts the multi-word names of a document reference', () => {
    assert.deepEqual(
      namePhrases(
        'Outsourcing Agreement for Electronic Data Processing Services between Virtual Item Processing Systems, Inc. and Brokers National Life Assurance Company'
      ),
      [
        'Outsourcing Agreement',
        'Electronic Data Processing Services',
        'Virtual Item Processing Systems',
        'Brokers National Life Assurance Company',
      ]
    );
  });

  it('keeps single words with inner capitals or digits, drops plain capitalized words', () => {
    assert.deepEqual(namePhrases('the NDA between CopAcc and Mentors about TAT-14'), ['NDA', 'CopAcc', 'TAT-14']);
  });

  it('ends a name at punctuation and lower-case words', () => {
    assert.deepEqual(namePhrases('Oxbow Carbon & Minerals LLC and Global Energy, Inc.'), [
      'Oxbow Carbon & Minerals LLC',
      'Global Energy',
    ]);
  });
});
