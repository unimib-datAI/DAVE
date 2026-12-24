import { useCallback, useMemo } from 'react';
import { useAtom } from 'jotai';
import { FacetedQueryHit, FacetedQueryOutput } from '@/server/routers/search';
import { selectedFiltersAtom } from '@/utils/atoms';
import { useDeanonymizedFacetNames } from './useDeanonymizedFacetNames';
import { buildFacetMappings, normalizeCachedFacets } from './facetUtils';

type UseFacetFiltersParams = {
  liveFacets?: FacetedQueryOutput['facets'];
  facetsCache?: unknown;
};

export const useFacetFilters = ({
  liveFacets,
  facetsCache,
}: UseFacetFiltersParams) => {
  const [selectedFilters, setSelectedFiltersRaw] = useAtom(selectedFiltersAtom);

  // Selected filters store the raw (possibly anonymized) display name; the
  // real name is resolved at render time only, so switching back to the
  // anonymized view never leaves real names behind in chips/highlights.
  const resolveFacetName = useDeanonymizedFacetNames(
    useMemo(
      () => (selectedFilters || []).map((f) => f?.display_name),
      [selectedFilters]
    )
  );

  const normalizedCachedFacets = useMemo(
    () => normalizeCachedFacets(facetsCache),
    [facetsCache]
  );

  const { filterIdToDisplayName, filterIdToDocIds } = useMemo(
    () => buildFacetMappings(liveFacets, facetsCache),
    [liveFacets, facetsCache]
  );

  const selectedFilterIds = useMemo(
    () => (selectedFilters || []).map((filter) => filter.id_ER),
    [selectedFilters]
  );

  // Returns the display names of every selected filter that matches a given
  // hit - via the facets-cache `doc_ids` mapping first, then falling back to
  // any real `annotations` on the ES hit (older documents / other pipelines).
  const matchedFilterNamesForHit = useMemo(() => {
    const validFilters = (selectedFilters || []).filter(
      (f) => f && f.id_ER && f.id_ER.trim() !== ''
    );
    const normalized = validFilters.map((f) => ({
      id: f.id_ER.toLowerCase().trim(),
      name: (f.display_name || '').toLowerCase().trim(),
      display:
        resolveFacetName(f.display_name || filterIdToDisplayName[f.id_ER]) ||
        f.id_ER,
    }));

    return (hit: FacetedQueryHit): string[] => {
      if (validFilters.length === 0) return [];
      const hitId = String(hit.id);
      const names = new Set<string>();

      normalized.forEach((filter) => {
        if (filterIdToDocIds[filter.id]?.has(hitId)) {
          names.add(filter.display);
        }
      });

      if (Array.isArray(hit.annotations)) {
        hit.annotations.forEach((ann) => {
          const annId = (ann.id_ER || '').toLowerCase().trim();
          const annName = (ann.display_name || '').toLowerCase().trim();
          const match = normalized.find(
            (n) => (n.id && n.id === annId) || (n.name && n.name === annName)
          );
          if (match)
            names.add(resolveFacetName(ann.display_name) || match.display);
        });
      }

      return Array.from(names);
    };
  }, [
    selectedFilters,
    filterIdToDocIds,
    filterIdToDisplayName,
    resolveFacetName,
  ]);

  // Wrapper to ensure we never set empty filters. Accepts an array of `id_ER` strings
  // and stores objects of shape `{ id_ER, display_name }` in the atom, where
  // `display_name` is the RAW stored name (a vault key for anonymized
  // entities) - see resolveFacetName. `names` (from FacetFilter) covers ids
  // this page's facet data doesn't include, e.g. loaded via "show more".
  const setSelectedFilters = useCallback(
    (filters: string[], names?: Record<string, string>) => {
      const validFilters = filters.filter((f) => f && f.trim() !== '');
      const unique = Array.from(new Set(validFilters));
      const previousNames = new Map(
        (selectedFilters || []).map((f) => [f.id_ER, f.display_name])
      );
      const mapped = unique.map((id) => ({
        id_ER: id,
        display_name:
          names?.[id] ||
          previousNames.get(id) ||
          filterIdToDisplayName[id] ||
          '',
      }));
      setSelectedFiltersRaw(mapped);
    },
    [selectedFilters, filterIdToDisplayName, setSelectedFiltersRaw]
  );

  return {
    selectedFilters,
    selectedFilterIds,
    setSelectedFilters,
    resolveFacetName,
    normalizedCachedFacets,
    matchedFilterNamesForHit,
  };
};
