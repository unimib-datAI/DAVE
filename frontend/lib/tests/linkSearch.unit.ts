// Unit tests of the Wikipedia / Wikidata link search (lib/linkSearch.ts).
// Run with `npm run test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isUri, parseSearchReply, searchUrl } from '../linkSearch';

describe('link search', () => {
  it('tells links from text to search', () => {
    for (const uri of [
      'https://en.wikipedia.org/wiki/Rome',
      ' http://localhost:8000/x ',
      'www.example.org',
      'it.wikipedia.org/wiki/Roma',
      'urn:isbn:0451450523',
    ]) {
      assert.equal(isUri(uri), true, uri);
    }
    for (const text of ['', 'Rome', 'Mario Rossi', 'St.John', 'U.S.A.', 'http://']) {
      assert.equal(isUri(text), false, text);
    }
  });

  it('encodes the query and uses the language', () => {
    const url = new URL(searchUrl('wikipedia', 'a&b c', 'it'));
    assert.equal(url.host, 'it.wikipedia.org');
    assert.equal(url.searchParams.get('gsrsearch'), 'a&b c');
  });

  it('reads Wikipedia results in rank order', () => {
    const pages = [
      { index: 2, title: 'B', fullurl: 'https://b' },
      { index: 1, title: 'A', fullurl: 'https://a', description: 'first' },
    ];
    assert.deepEqual(parseSearchReply('wikipedia', { query: { pages } }), [
      { url: 'https://a', title: 'A', description: 'first' },
      { url: 'https://b', title: 'B', description: '' },
    ]);
    assert.deepEqual(parseSearchReply('wikipedia', {}), []);
  });

  it('reads Wikidata results and reports API errors', () => {
    assert.deepEqual(
      parseSearchReply('wikidata', { search: [{ id: 'Q220', label: 'Rome' }] }),
      [{ url: 'https://www.wikidata.org/wiki/Q220', title: 'Rome', description: '' }]
    );
    assert.throws(() => parseSearchReply('wikidata', { error: { info: 'bad' } }), /bad/);
  });
});
