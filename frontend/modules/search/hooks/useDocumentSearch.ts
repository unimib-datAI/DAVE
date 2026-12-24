import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAtom } from 'jotai';
import { InfiniteData } from 'react-query';
import { useInView } from 'react-intersection-observer';
import { useContext, useInfiniteQuery } from '@/utils/trpc';
import { facetsDocumentsAtom } from '@/utils/atoms';
import { FacetedQueryHit, FacetedQueryOutput } from '@/server/routers/search';
import { FacetUrlFilters } from '@/modules/search/facets/facetUtils';

type UseDocumentSearchParams = {
  text: string | string[] | undefined;
  facets: FacetUrlFilters;
  collectionId: string;
  activeCollectionId?: string;
  isAnonymized: boolean;
};

export const useDocumentSearch = ({
  text,
  facets,
  collectionId,
  activeCollectionId,
  isAnonymized,
}: UseDocumentSearchParams) => {
  const utils = useContext();
  const [facetedDocuments, setFacetedDocuments] = useAtom(facetsDocumentsAtom);

  const searchQueryInput = useMemo(
    () => ({
      text: typeof text === 'string' ? text : '',
      ...facets,
      limit: 20,
      collectionId,
      isAnonymized,
    }),
    [text, facets, collectionId, isAnonymized]
  );
  const searchQueryKey = useMemo(
    () =>
      ['search.facetedSearch', searchQueryInput] as [
        'search.facetedSearch',
        typeof searchQueryInput
      ],
    [searchQueryInput]
  );

  const { data, hasNextPage, fetchNextPage, isFetching, refetch } =
    useInfiniteQuery(searchQueryKey, {
      staleTime: Infinity,
      getNextPageParam: (lastPage) =>
        lastPage.pagination.current_page < lastPage.pagination.total_pages
          ? lastPage.pagination.current_page + 1
          : undefined,
      getPreviousPageParam: (firstPage) =>
        firstPage.pagination.current_page > 1
          ? firstPage.pagination.current_page - 1
          : undefined,
      keepPreviousData: true,
    });

  const handleDocumentDeleted = useCallback(
    (document: FacetedQueryHit) => {
      const isSameDocument = (hit: FacetedQueryHit) =>
        String(hit._id) === String(document._id) ||
        String(hit.id) === String(document.id);

      // tRPC's setQueryData is typed with the single-page output even though
      // useInfiniteQuery stores InfiniteData in the cache.
      const setCachedSearchData = utils.setQueryData as unknown as (
        key: typeof searchQueryKey,
        updater: (
          oldData: InfiniteData<FacetedQueryOutput> | undefined
        ) => InfiniteData<FacetedQueryOutput> | undefined
      ) => void;
      setCachedSearchData(searchQueryKey, (oldData) =>
        oldData
          ? {
              ...oldData,
              pages: oldData.pages.map((page) => ({
                ...page,
                hits: (page.hits ?? []).filter((hit) => !isSameDocument(hit)),
              })),
            }
          : oldData
      );
      setFacetedDocuments((previous) =>
        (previous ?? []).filter((hit) => !isSameDocument(hit))
      );
      refetch();
      utils.invalidateQueries(['collection.getAll']);
      utils.invalidateQueries(['collection.facetsCachePaginated']);
    },
    [searchQueryKey, utils, setFacetedDocuments, refetch]
  );

  const totalHits = data?.pages?.[0]?.pagination?.total_hits ?? 0;

  const loadedDocIds = useMemo(
    () =>
      data
        ? data.pages.flatMap((page) => page.hits.map((hit) => String(hit.id)))
        : [],
    [data]
  );

  // The results column is its own scroll container, so the infinite-scroll
  // sentinel must be observed relative to THAT container (`root`) rather than
  // the viewport. The callback ref updates `root` once the node mounts.
  const [resultsScrollEl, setResultsScrollEl] = useState<HTMLDivElement | null>(
    null
  );
  const { ref: loadMoreRef, inView } = useInView({
    threshold: 0,
    root: resultsScrollEl,
  });

  useEffect(() => {
    if (inView) fetchNextPage();
  }, [inView, fetchNextPage]);

  useEffect(() => {
    if (!data) return;
    const newFacetedDocuments = data.pages.flatMap((page) => page.hits);
    // Merge new hits with previously loaded facet-fetched documents, preserving already-loaded items
    setFacetedDocuments((prev = []) => {
      const seen = new Set<string>(prev.map((d) => String(d.id)));
      const merged = [...prev];
      for (const doc of newFacetedDocuments) {
        const id = String(doc.id);
        if (!seen.has(id)) {
          merged.push(doc);
          seen.add(id);
        }
      }
      return merged;
    });
  }, [data, setFacetedDocuments]);

  // Reset facetedDocuments when the search text or active collection changes
  useEffect(() => {
    setFacetedDocuments([]);
  }, [text, activeCollectionId, setFacetedDocuments]);

  return {
    data,
    totalHits,
    hasNextPage,
    isFetching,
    refetch,
    loadedDocIds,
    handleDocumentDeleted,
    facetedDocuments,
    setResultsScrollEl,
    loadMoreRef,
  };
};
