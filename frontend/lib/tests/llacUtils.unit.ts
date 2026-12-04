// Unit tests of the LLAC chat mode's pure helpers (lib/llacUtils.ts).
// Run with `npm run test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildLlacSources,
  cleanPlan,
  formatTriples,
  llacAnswerText,
  passagesToDocuments,
  hasRegulationContext,
  selectKgIds,
} from '../llacUtils';

const sources = {
  default_folder: 'HQ',
  sources: [
    { kg_id: 'a', regulation: 'GDPR', folder: 'Full' },
    { kg_id: 'b', regulation: 'GDPR', folder: 'HQ' },
  ],
};

describe('selectKgIds', () => {
  it('uses the default folder unless one is given', () => {
    assert.deepEqual(selectKgIds(sources), ['b']);
    assert.deepEqual(selectKgIds(sources, 'Full'), ['a']);
  });
  it('rejects an unknown folder', () => {
    assert.throws(() => selectKgIds(sources, 'Nope'), /available: Full, HQ/);
  });
});

describe('buildLlacSources', () => {
  it('groups citations by article, numbers them and drops repeats', () => {
    const { docs, chunkMap, chunkIndexMap } = buildLlacSources(
      ['Data shall be accurate.', 'Other sentence.', 'data shall  be accurate.', ' '],
      [{ text: 'Data shall be accurate.', regulation: 'EU_AI_Act', article: 'Article 5' }]
    );
    assert.deepEqual(docs.map((d) => d.title), ['EU AI Act · Article 5', 'Regulation text']);
    assert.ok(docs.every((d) => d.external));
    assert.deepEqual(chunkIndexMap, { 'llac-1': 1, 'llac-2': 2 });
    assert.equal(chunkMap['llac-2'], 'Other sentence.');
  });
});

describe('formatTriples and llacAnswerText', () => {
  it('formats complete triples once', () => {
    const t = { subject: 's', predicate: 'p', object: 'o' };
    assert.deepEqual(formatTriples([t, t, { subject: 'x' }]), ['s → p → o']);
  });
  it('falls back to the error', () => {
    assert.equal(llacAnswerText({ error: 'boom' }), 'LLAC could not answer: boom');
    assert.equal(llacAnswerText({ answer: ' yes ' }), 'yes');
  });
});

describe('passagesToDocuments and regulationScopeNote', () => {
  const docs = passagesToDocuments(
    [
      { text: 'A', regulation: 'GDPR', article: 'Article 5' },
      { text: 'B', regulation: 'GDPR', article: 'Article 5' },
      { text: 'A', regulation: 'GDPR', article: 'Article 5' },
    ],
    (t) => t
  );
  it('makes one external document per article, without repeats', () => {
    assert.equal(docs.length, 1);
    assert.equal(docs[0].title, 'LLAC · GDPR · Article 5');
    assert.equal(docs[0].external, true);
    assert.deepEqual(docs[0].chunks.map((c) => c.id), ['llac:A', 'llac:B']);
  });
  it('recognises a context that holds regulation passages', () => {
    assert.ok(hasRegulationContext(`<document name="${docs[0].title}">`));
    assert.ok(!hasRegulationContext('<document name="contract">'));
  });
});

describe('regulation plan', () => {
  it('asks only the planned regulation, or the folder when unknown', () => {
    const data = {
      default_folder: 'HQ',
      sources: [
        { kg_id: 'g', regulation: 'GDPR', folder: 'HQ' },
        { kg_id: 'a', regulation: 'EU_AI_Act', folder: 'HQ' },
      ],
    };
    assert.deepEqual(selectKgIds(data, undefined, 'EU AI Act'), ['a']);
    assert.deepEqual(selectKgIds(data, undefined, 'Other'), ['g', 'a']);
  });
  it('drops repeats, caps and never returns no lookup', () => {
    const plan = cleanPlan({ queries: [{ query: 'a' }, { query: 'A' }, { query: ' ' }, { query: 'b' }, { query: 'c' }] }, 'f', 2);
    assert.deepEqual(plan.queries.map((q) => q.query), ['a', 'b']);
    assert.deepEqual(cleanPlan({}, 'f', 2).queries, [{ query: 'f', regulation: 'GDPR' }]);
  });
});
