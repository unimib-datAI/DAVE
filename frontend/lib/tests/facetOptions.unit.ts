// Unit tests of facet option shaping and selection
// (modules/search/facets/facetOptionUtils.ts).
// Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildSelectedFilterSet,
  filterAndSortFacetOptions,
  groupFacetOptions,
  isFacetOptionSelected,
  normalizeFacetChild,
  toggleFacetOptionSelection,
} from '../../modules/search/facets/facetOptionUtils';

const makeOption = (overrides: Record<string, unknown> & { key: string }) => ({
  ids_ER: [overrides.key],
  doc_ids: [],
  display_name: overrides.key,
  is_linked: false,
  doc_count: 0,
  rawNames: {},
  ...overrides,
});

describe('normalizeFacetChild', () => {
  it('wraps scalar ids/doc_ids and derives a missing key', () => {
    assert.deepEqual(
      normalizeFacetChild({
        ids_ER: 'er-1',
        doc_ids: 'doc-1',
        display_name: 'Alice',
      }),
      {
        key: 'er-1',
        ids_ER: ['er-1'],
        doc_ids: ['doc-1'],
        display_name: 'Alice',
        is_linked: false,
        doc_count: 0,
      }
    );
  });
});

describe('groupFacetOptions', () => {
  it('merges children with the same resolved name', () => {
    const resolved: Record<string, string> = {
      'vault:a': 'Alice',
      'vault:b': 'Alice',
    };
    const resolveName = (name?: string | null) =>
      (name && resolved[name]) || name || '';
    const children = [
      {
        key: 'vault:a',
        ids_ER: ['vault:a'],
        doc_ids: ['d1'],
        display_name: 'vault:a',
        is_linked: false,
        doc_count: 2,
      },
      {
        key: 'vault:b',
        ids_ER: ['vault:b'],
        doc_ids: ['d2', 'd1'],
        display_name: 'vault:b',
        is_linked: true,
        doc_count: 1,
      },
    ].map(normalizeFacetChild);

    const [option] = groupFacetOptions(children, resolveName);

    assert.equal(option.display_name, 'Alice');
    assert.deepEqual(option.ids_ER, ['vault:a', 'vault:b']);
    assert.deepEqual(option.doc_ids, ['d1', 'd2']);
    assert.equal(option.doc_count, 3);
    assert.equal(option.is_linked, true);
    assert.deepEqual(option.rawNames, {
      'vault:a': 'vault:a',
      'vault:b': 'vault:b',
    });
  });
});

describe('filterAndSortFacetOptions', () => {
  const options = [
    makeOption({ key: 'bob', display_name: 'Bob' }),
    makeOption({ key: 'anon', display_name: '[ANONYMOUS PERSONA]' }),
    makeOption({ key: 'alice', display_name: 'Alice' }),
  ];

  it('sorts by name and drops anonymous personas', () => {
    assert.deepEqual(
      filterAndSortFacetOptions(options, '').map((option) => option.key),
      ['alice', 'bob']
    );
  });

  it('filters by search query case-insensitively', () => {
    assert.deepEqual(
      filterAndSortFacetOptions(options, 'BO').map((option) => option.key),
      ['bob']
    );
  });
});

describe('facet option selection', () => {
  const option = makeOption({
    key: 'K-1',
    ids_ER: ['K-1', 'k-2'],
    display_name: 'Name',
  });

  it('matches the key or any ids_ER case-insensitively', () => {
    assert.equal(
      isFacetOptionSelected(buildSelectedFilterSet([' k-2 ']), option),
      true
    );
    assert.equal(
      isFacetOptionSelected(buildSelectedFilterSet(['other']), option),
      false
    );
  });

  it('adds original-case ids and dedupes', () => {
    assert.deepEqual(toggleFacetOptionSelection(['Other'], option, true), [
      'Other',
      'K-1',
      'k-2',
    ]);
    assert.deepEqual(toggleFacetOptionSelection(['K-1'], option, true), [
      'K-1',
      'k-2',
    ]);
  });

  it('removes every matching id case-insensitively', () => {
    assert.deepEqual(
      toggleFacetOptionSelection(['other', 'K-1', 'k-2'], option, false),
      ['other']
    );
  });

  it('falls back to the normalized key when it is not in ids_ER', () => {
    const unlisted = makeOption({ key: 'Key-X', ids_ER: ['id-y'] });
    assert.deepEqual(toggleFacetOptionSelection([], unlisted, true), [
      'key-x',
      'id-y',
    ]);
  });
});
