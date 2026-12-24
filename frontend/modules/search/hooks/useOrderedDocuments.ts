import { useEffect, useMemo } from 'react';
import { useAtom } from 'jotai';
import { InfiniteData } from 'react-query';
import { FacetedQueryHit, FacetedQueryOutput } from '@/server/routers/search';
import { SelectedFilter, filteredDocumentIdsAtom } from '@/utils/atoms';

type UseOrderedDocumentsParams = {
  data?: InfiniteData<FacetedQueryOutput>;
  facetedDocuments: FacetedQueryHit[];
  selectedFilters: SelectedFilter[];
  matchedFilterNamesForHit: (hit: FacetedQueryHit) => string[];
};

export const useOrderedDocuments = ({
  data,
  facetedDocuments,
  selectedFilters,
  matchedFilterNamesForHit,
}: UseOrderedDocumentsParams) => {
  const [, setFilteredDocumentIds] = useAtom(filteredDocumentIdsAtom);

  const reorderedDocuments = useMemo<FacetedQueryHit[]>(() => {
    // Merge backend hits with any documents fetched via facets, deduplicating
    // by id and preferring backend hit ordering.
    const backendHits = data ? data.pages.flatMap((page) => page.hits) : [];
    const facetFetchedHits = facetedDocuments || [];

    const seen = new Set<string>();
    const merged: FacetedQueryHit[] = [];
    const addUnique = (hit: FacetedQueryHit) => {
      const id = String(hit.id);
      if (!seen.has(id)) {
        merged.push(hit);
        seen.add(id);
      }
    };

    backendHits.forEach(addUnique);
    facetFetchedHits.forEach(addUnique);

    const validFilters = selectedFilters.filter(
      (filter) => filter && filter.id_ER && filter.id_ER.trim() !== ''
    );
    if (validFilters.length === 0) return merged;

    const matches: FacetedQueryHit[] = [];
    const nonMatches: FacetedQueryHit[] = [];
    merged.forEach((hit) => {
      if (matchedFilterNamesForHit(hit).length > 0) matches.push(hit);
      else nonMatches.push(hit);
    });
    return [...matches, ...nonMatches];
  }, [data, selectedFilters, facetedDocuments, matchedFilterNamesForHit]);

  // Keep filteredDocumentIdsAtom in sync so other consumers (e.g. the chat's
  // "use current search results" toggle) can scope RAG retrieval to exactly
  // the documents currently matching the applied facet filters. When no
  // filter is applied, expose every currently loaded document instead.
  useEffect(() => {
    const validFilters = selectedFilters.filter(
      (filter) => filter && filter.id_ER && filter.id_ER.trim() !== ''
    );
    const ids =
      validFilters.length === 0
        ? reorderedDocuments.map((hit) => String(hit.id))
        : reorderedDocuments
            .filter((hit) => matchedFilterNamesForHit(hit).length > 0)
            .map((hit) => String(hit.id));
    setFilteredDocumentIds(ids);
  }, [
    reorderedDocuments,
    selectedFilters,
    matchedFilterNamesForHit,
    setFilteredDocumentIds,
  ]);

  return reorderedDocuments;
};
