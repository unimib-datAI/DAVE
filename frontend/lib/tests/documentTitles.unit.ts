// Unit tests of the named-document title match (lib/documentTitles.ts).
// Run with `npm run test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { pickExactTitle, titleCandidates, whichDocumentReply } from '../documentTitles';

const DOCS = [
  { id: 'a', title: 'US v Nichols' },
  { id: 'b', title: 'US v Nichols 2' },
  { id: 'c', title: 'Nichols v Reno' },
];
const pick = (reference: string) => pickExactTitle(reference, DOCS)?.id ?? null;

describe('pickExactTitle', () => {
  it('tells apart documents with similar names', () => {
    assert.equal(pick('us v nichols'), 'a');
    assert.equal(pick('US v Nichols_2'), 'b');
  });
  it('ignores punctuation, "vs" and words around the name', () => {
    assert.equal(pick('the U.S. v. Nichols document'), 'a');
    assert.equal(pick('us vs nichols doc'), 'a');
    assert.equal(pick('US v Nichols.json'), 'a');
  });
  it('decides nothing for a partial or different name', () => {
    assert.equal(pick('Nichols'), null);
    assert.equal(pick('the Nichols appeal'), null);
    assert.equal(pick(''), null);
  });
  it('decides nothing when different documents share the title', () => {
    const twins = [...DOCS, { id: 'd', title: 'US v. Nichols' }];
    assert.equal(pickExactTitle('us v nichols', twins), null);
  });
  it('counts copies of one document once', () => {
    assert.equal(pickExactTitle('us v nichols', [DOCS[0], DOCS[0]])?.id, 'a');
  });
});

describe('titleCandidates', () => {
  const titles = (reference: string) => titleCandidates(reference, DOCS).map((d) => d.title);
  it('lists every document whose title has the words of an ambiguous name', () => {
    assert.deepEqual(titles('the Nichols case'), ['Nichols v Reno', 'US v Nichols', 'US v Nichols 2']);
  });
  it('is empty for a description the titles do not spell out', () => {
    assert.deepEqual(titles('the agreement between HPIL and GINARES'), []);
    assert.deepEqual(titles('the document'), []);
  });
});

describe('whichDocumentReply', () => {
  it('lists the titles in the question language, shortening long lists', () => {
    const many = Array.from({ length: 12 }, (_, i) => `Doc ${i}`);
    assert.match(whichDocumentReply('Doc', many, 'en'), /Which one[\s\S]*- Doc 9\n- …and 2 more/);
    assert.match(whichDocumentReply('Nichols', ['US v Nichols'], 'it'), /A quale ti riferisci/);
  });
});
