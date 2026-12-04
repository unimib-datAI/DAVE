// Unit tests of the HippoRAG LLM NER fallback (lib/hippoRag/ner.ts), of how
// its entities become document annotations (storeEntities.ts) and of the
// recognition-memory answer parser (recognition.ts).
// Run with `npm run test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseEntityLines } from '../hippoRag/ner';
import { parseKeptFacts } from '../hippoRag/recognition';
import { buildEntityAnnotations } from '../hippoRag/storeEntities';

describe('parseEntityLines', () => {
  const passages = [
    { key: 'a', text: 'Mario Rossi works for Acme S.p.A. in Milano.' },
    { key: 'b', text: 'The Rossini theatre opened in 1990.' },
  ];

  it('reads compact lines and maps them to passages', () => {
    const out = parseEntityLines(
      'P1|PER|Mario Rossi\nP1|ORG|Acme S.p.A.\nP1|LOC|Milano\nP2|ORG|Rossini theatre',
      passages
    );
    assert.deepEqual(out.get('a'), [
      { name: 'Mario Rossi', type: 'PER' },
      { name: 'Acme S.p.A', type: 'ORG' },
      { name: 'Milano', type: 'LOC' },
    ]);
    assert.deepEqual(out.get('b'), [{ name: 'Rossini theatre', type: 'ORG' }]);
  });

  it('drops invented names, partial-word matches, bad passages and duplicates', () => {
    const out = parseEntityLines(
      [
        'P1|PER|Luigi Bianchi', // not in the passage
        'P2|PER|Rossi', // only inside "Rossini"
        'P3|PER|Mario Rossi', // no passage 3
        'P1|PER|mario rossi',
        'P1|PER|Mario Rossi', // duplicate (case-insensitive)
        'Here are the entities:',
        'P2|DATE|1990', // no letter
      ].join('\n'),
      passages
    );
    assert.deepEqual(out.get('a'), [{ name: 'mario rossi', type: 'PER' }]);
    assert.deepEqual(out.get('b'), []);
  });

  it('maps unknown types to MISC and tolerates bullets and quotes', () => {
    const out = parseEntityLines('- P1|COMPANY|"Acme S.p.A."', passages);
    assert.deepEqual(out.get('a'), [{ name: 'Acme S.p.A', type: 'MISC' }]);
  });
});

describe('buildEntityAnnotations', () => {
  it('annotates every whole-word occurrence, longest name first', () => {
    const text = "Banca d'Italia met Italia Corp. Later banca d'Italia left. Italiano is a word.";
    const { annotations, clusters } = buildEntityAnnotations(text, [
      { name: 'Italia', type: 'LOC' },
      { name: "Banca d'Italia", type: 'ORG' },
    ]);
    assert.deepEqual(
      annotations.map((a) => [text.slice(a.start, a.end), a.type, a.id]),
      [
        ["Banca d'Italia", 'ORG', 1],
        ['Italia', 'LOC', 2],
        ["banca d'Italia", 'ORG', 3],
      ]
    );
    assert.equal(clusters.length, 2);
    const org = clusters.find((c) => c.type === 'ORG')!;
    assert.deepEqual(org.mentions.map((m) => m.id), [1, 3]);
    assert.equal(annotations[0].features.cluster, org.id);
    assert.equal(annotations[0].features.linking.is_nil, true);
  });

  it('merges the same name given twice', () => {
    const { clusters } = buildEntityAnnotations('Acme and ACME', [
      { name: 'Acme', type: 'ORG' },
      { name: 'ACME', type: 'ORG' },
    ]);
    assert.equal(clusters.length, 1);
    assert.equal(clusters[0].mentions.length, 2);
  });
});

describe('parseKeptFacts', () => {
  it('reads numbers, ignores out-of-range ones', () => {
    assert.deepEqual(parseKeptFacts('3, 1, 9', 5), [0, 2]);
  });
  it('NONE keeps nothing; garbage is unreadable (null)', () => {
    assert.deepEqual(parseKeptFacts('NONE', 5), []);
    assert.equal(parseKeptFacts('I cannot tell', 5), null);
  });
});
