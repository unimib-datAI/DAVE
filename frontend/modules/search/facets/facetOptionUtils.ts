export type RawFacetChild = {
  key?: string;
  ids_ER?: string[] | string;
  doc_ids?: string[] | string;
  display_name?: string;
  displayName?: string;
  is_linked?: boolean;
  doc_count?: number;
};

export type NormalizedFacetChild = {
  key: string;
  ids_ER: string[];
  doc_ids: string[];
  display_name: string;
  is_linked: boolean;
  doc_count: number;
};

export type FacetOption = NormalizedFacetChild & {
  rawNames: Record<string, string>;
};

const toArray = (value: string[] | string | undefined): string[] =>
  Array.isArray(value) ? value : value ? [value] : [];

// facetsCacheSearch rows carry no `key` - derive it like the facetsCache
// query does, so every child has a stable identity for React keys,
// de-duplication and selection.
export const normalizeFacetChild = (
  child: RawFacetChild
): NormalizedFacetChild => {
  const ids_ER = toArray(child.ids_ER);
  const doc_ids = toArray(child.doc_ids);
  return {
    key:
      child.key || ids_ER[0] || child.display_name || child.displayName || '',
    ids_ER,
    doc_ids,
    display_name: child.display_name || child.displayName || '',
    is_linked: Boolean(child.is_linked),
    doc_count: child.doc_count ?? 0,
  };
};

// Group children by their resolved name (the real name when de-anonymizing:
// the same person is stored under a different vault token per mention) and
// merge their ids_ER / doc_ids. `rawNames` keeps each id's stored display name
// so selected filters can be labelled later without freezing the de-anonymized
// text into them.
export const groupFacetOptions = (
  children: NormalizedFacetChild[],
  resolveName: (displayName?: string | null) => string
): FacetOption[] => {
  const groups: Record<string, FacetOption> = {};
  children.forEach((child) => {
    const displayName = resolveName(child.display_name) || child.key;
    const groupKey = (displayName || '').toLowerCase();
    const rawNames: Record<string, string> = {};
    [child.key, ...child.ids_ER].forEach((id) => {
      if (id) rawNames[id] = child.display_name || '';
    });
    const existing = groups[groupKey];
    if (!existing) {
      groups[groupKey] = { ...child, display_name: displayName, rawNames };
      return;
    }
    existing.ids_ER = Array.from(
      new Set([...existing.ids_ER, ...child.ids_ER])
    );
    existing.doc_ids = Array.from(
      new Set([...existing.doc_ids, ...child.doc_ids])
    );
    existing.doc_count += child.doc_count;
    existing.is_linked = existing.is_linked || child.is_linked;
    existing.rawNames = { ...existing.rawNames, ...rawNames };
  });
  return Object.values(groups);
};

export const filterAndSortFacetOptions = (
  options: FacetOption[],
  searchQuery: string
): FacetOption[] => {
  const query = searchQuery.toLowerCase();
  return options
    .filter(
      (item) =>
        !query ||
        (item.display_name || item.key || '').toLowerCase().includes(query)
    )
    .filter((item) => item.display_name !== '[ANONYMOUS PERSONA]')
    .sort((a, b) =>
      (a.display_name || a.key || '').localeCompare(
        b.display_name || b.key || ''
      )
    );
};

const normalizeFilterValue = (value: string) => value.toLowerCase().trim();

export const buildSelectedFilterSet = (selectedFilters: string[]) =>
  new Set(selectedFilters.map(normalizeFilterValue).filter(Boolean));

export const isFacetOptionSelected = (
  selectedFilterSet: Set<string>,
  option: Pick<NormalizedFacetChild, 'key' | 'ids_ER'>
) =>
  [option.key, ...option.ids_ER].some((key) => {
    const normalizedKey = normalizeFilterValue(key);
    return normalizedKey !== '' && selectedFilterSet.has(normalizedKey);
  });

export const toggleFacetOptionSelection = (
  selectedFilters: string[],
  option: Pick<NormalizedFacetChild, 'key' | 'ids_ER'>,
  isChecked: boolean
): string[] => {
  const normalizedOptionKeys = [
    normalizeFilterValue(option.key || ''),
    ...(option.ids_ER || [])
      .filter((key) => key && key.trim() !== '')
      .map(normalizeFilterValue),
  ].filter((key) => key !== '');

  const updatedFilters = isChecked
    ? Array.from(
        new Set([
          ...selectedFilters,
          ...normalizedOptionKeys.map(
            (normalizedKey) =>
              (option.ids_ER || []).find(
                (key) => normalizeFilterValue(key) === normalizedKey
              ) || normalizedKey
          ),
        ])
      )
    : selectedFilters.filter(
        (selectedFilter) =>
          !normalizedOptionKeys.includes(normalizeFilterValue(selectedFilter))
      );

  return updatedFilters.filter((filter) => filter && filter.trim() !== '');
};
