import { useForm } from '@/hooks';
import { useContext, useInfiniteQuery, useQuery } from '@/utils/trpc';
import { useSession, getSession } from 'next-auth/react';
import { Plus } from 'lucide-react';
import { useRouter } from 'next/router';
import { useEffect, useMemo, useState } from 'react';
import { useInView } from 'react-intersection-observer';
import { Button, Spinner } from '@heroui/react';
import { DocumentList } from '@/modules/search/documents/DocumentList';
import { FilterChip } from '@/components/FilterChip';
import { UploadDocumentsModal } from '@/components/UploadDocumentsModal';
import { uploadModalOpenAtom } from '@/atoms/upload';
import { Searchbar } from '@/modules/search/shared/Searchbar';
import { LLMButton } from '@/modules/search/chat/LLMButton';
import { useAtom } from 'jotai';
import {
  facetsDocumentsAtom,
  selectedFiltersAtom,
  globalAnonymizationAtom,
  filteredDocumentIdsAtom,
} from '@/utils/atoms';
import { useDeanonymizedFacetNames } from '@/modules/search/facets/useDeanonymizedFacetNames';
import { ToolbarLayout } from '@/components/ToolbarLayout';
import { activeCollectionAtom, collectionsAtom } from '@/atoms/collection';
import { GetServerSideProps } from 'next';
import { useText } from '@/components/TranslationProvider';
import { loadLocale } from '@/translation';
import { FacetedQueryHit } from '@/server/routers/search';
import DocumentsSidePanel from '@/modules/search/documents/sidepanel/DocumentsSidePanel';
import { Facets } from '@/modules/search/facets/Facets';

const getFacetsFromUrl = (
  facets: Record<string, string | string[] | undefined>
) => {
  return Object.keys(facets).reduce(
    (acc, key) => {
      const [type, k] = key.split('_');
      const value = facets[key];

      const arrayToMutate =
        type === 'annotation' ? acc.annotations : acc.metadata;

      if (Array.isArray(value)) {
        const values = value.map((v) => ({ type: k, value: v }));
        arrayToMutate.push(...values);
      } else if (value) {
        arrayToMutate.push({ type: k, value });
      }

      return acc;
    },
    {
      annotations: [] as { type: string; value: string }[],
      metadata: [] as { type: string; value: string }[],
    }
  );
};

const Search = () => {
  const router = useRouter();
  const utils = useContext();
  const t = useText('search');
  const [facetedDocuments, setFacetedDocuments] = useAtom(facetsDocumentsAtom);
  const [selectedFilters, setSelectedFiltersRaw] = useAtom(selectedFiltersAtom);
  const [, setFilteredDocumentIds] = useAtom(filteredDocumentIdsAtom);
  // Selected filters store the raw (possibly anonymized) display name; the
  // real name is resolved at render time only, so switching back to the
  // anonymized view never leaves real names behind in chips/highlights.
  const resolveFacetName = useDeanonymizedFacetNames(
    useMemo(
      () => (selectedFilters || []).map((f) => f?.display_name),
      [selectedFilters]
    )
  );
  const [seelctedFiltersDetails, setSelectedFiltersDetails] = useState([]);
  const [activeCollection] = useAtom(activeCollectionAtom);
  const [collections] = useAtom(collectionsAtom);
  const [, setUploadModalOpen] = useAtom(uploadModalOpenAtom);
  const [isAnonymized] = useAtom(globalAnonymizationAtom);
  // Wrapper to ensure we never set empty filters. (Defined below after we build
  // `filterIdToDisplayName` so we can populate `display_name`.)
  const { text, ...facetsFilters } = router.query;
  const facets = useMemo(
    () => getFacetsFromUrl(facetsFilters),
    [facetsFilters]
  );
  const { register, onSubmit, setValue } = useForm({
    text: '',
  });

  useEffect(() => {
    if (!router.isReady) return;

    if (text) {
      setValue({
        text: text as string,
      });
    }
  }, [router.query]);

  const searchQueryInput = {
    text: (text as string) || '',
    ...facets,
    limit: 20,
    collectionId:
      activeCollection && activeCollection.id ? activeCollection.id : 'N/A',
    isAnonymized,
  };
  const searchQueryKey = ['search.facetedSearch', searchQueryInput] as [
    'search.facetedSearch',
    typeof searchQueryInput
  ];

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

  const handleDocumentDeleted = (document: FacetedQueryHit) => {
    const isSameDocument = (hit: any) =>
      String(hit._id) === String(document._id) ||
      String(hit.id) === String(document.id);

    utils.setQueryData(searchQueryKey, (oldData: any) =>
      oldData
        ? {
            ...oldData,
            pages: oldData.pages.map((page: any) => ({
              ...page,
              hits: (page.hits ?? []).filter(
                (hit: any) => !isSameDocument(hit)
              ),
            })),
          }
        : oldData
    );
    setFacetedDocuments((previous) =>
      (previous ?? []).filter((hit: any) => !isSameDocument(hit))
    );
    refetch();
    utils.invalidateQueries(['collection.getAll']);
    utils.invalidateQueries(['collection.facetsCachePaginated']);
  };

  const totalHits = data?.pages?.[0]?.pagination?.total_hits ?? 0;
  const searchText = typeof text === 'string' ? text.trim() : '';
  const activeCollectionDocumentCount =
    collections.find((collection) => collection.id === activeCollection?.id)
      ?.documentCount ?? activeCollection?.documentCount;

  // Fetch facets cache for active collection via tRPC
  const { data: session } = useSession();
  const token = (session as any)?.accessToken;
  const { data: facetsCache, isLoading: isFacetsLoading } = useQuery(
    [
      'collection.facetsCachePaginated',
      {
        id: activeCollection && activeCollection.id ? activeCollection.id : '',
        page: 1,
        limit: 20,
        token,
      },
    ],
    {
      enabled: !!(activeCollection && activeCollection.id),
      // staleTime: Infinity means this never goes stale (and thus never
      // refetches) on its own - the only way it updates is an explicit
      // trpcContext.invalidateQueries(['collection.facetsCachePaginated'])
      // call (see ToolbarContent.tsx's save handler). refetchOnMount is
      // intentionally left at its default (true) so that once invalidated,
      // navigating back to this page actually picks up the fresh data -
      // refetchOnMount: false would otherwise keep serving the stale cache
      // even after invalidation.
      staleTime: Infinity,
      refetchOnWindowFocus: false,
    }
  );

  // Normalize cached facets - extract facets array from paginated response
  const normalizedCachedFacets = useMemo(
    () =>
      facetsCache?.facets &&
      Array.isArray(facetsCache.facets) &&
      facetsCache.facets.length > 0
        ? { annotations: facetsCache.facets, metadata: [] }
        : undefined,
    [facetsCache]
  );

  const selectedFilterIds = useMemo(
    () => (selectedFilters || []).map((filter) => filter.id_ER),
    [selectedFilters]
  );

  const loadedDocIds = useMemo(
    () =>
      data
        ? data.pages.flatMap((page) =>
            page.hits.map((hit: any) => String(hit.id))
          )
        : [],
    [data]
  );

  // The results column is now its own scroll container (see resultsScrollEl
  // below) rather than the whole page scrolling as one document - the
  // infinite-scroll sentinel must be observed relative to THAT container
  // (`root`), not the browser viewport (the default), otherwise it never
  // intersects since the results column's own scrolling no longer moves the
  // viewport at all. `resultsScrollEl` is set via a callback ref so this
  // updates (and useInView re-subscribes) once the DOM node actually mounts.
  const [resultsScrollEl, setResultsScrollEl] = useState<HTMLDivElement | null>(
    null
  );
  const { ref, inView } = useInView({
    threshold: 0,
    root: resultsScrollEl,
  });

  useEffect(() => {
    if (inView) {
      fetchNextPage();
    }
  }, [inView]);
  useEffect(() => {
    if (data) {
      const newFacetedDocuments = data.pages.flatMap((page) => page.hits);
      // Merge new hits with previously loaded facet-fetched documents, preserving already-loaded items
      setFacetedDocuments((prev = []) => {
        const seen = new Set<string>(prev.map((d: any) => String(d.id)));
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
    }
  }, [data]);

  // Reset facetedDocuments when the search text or active collection changes
  useEffect(() => {
    setFacetedDocuments([]);
  }, [text, activeCollection?.id]);
  // Log facetedDocuments whenever it changes (helps debug merges from facet fetches)
  useEffect(() => {}, [facetedDocuments]);

  // Build id_ER to display_name map from facets (prefer cache when available)
  const filterIdToDisplayName = useMemo(() => {
    const map: Record<string, string> = {};

    const addFromGroups = (groups: any[]) => {
      (groups || []).forEach((group: any) => {
        (group.children || []).forEach((child: any) => {
          (child.ids_ER || []).forEach((id: string) => {
            if (!map[id]) {
              map[id] =
                child.display_name || child.displayName || child.key || '';
            }
          });
        });
      });
    };

    // Live search-result facets are the source of the ids a user actually
    // clicks in FacetFilter, so they take priority.
    if (data?.pages?.[0]?.facets?.annotations) {
      addFromGroups(data.pages[0].facets.annotations);
    }

    // Fall back to the collection-level facets cache. Its paginated endpoint
    // returns `{ facets: [...] }`, not `{ annotations: [...] }`.
    if (facetsCache?.facets) {
      addFromGroups(facetsCache.facets);
    } else if (Array.isArray(facetsCache)) {
      addFromGroups(facetsCache);
    }

    return map;
  }, [facetsCache, data]);

  // Map every facet `id_ER` (and its grouped aliases) to the set of document
  // ids that carry that facet. The faceted-search backend indexes documents
  // into Elasticsearch with an empty top-level `annotations` array (entity data
  // lives in `features.clusters`, which the indexer drops), so a result hit
  // has nothing to match a clicked facet against. The facets-cache response,
  // however, already carries `doc_ids` per facet child - use that as the
  // source of truth for "which document matched which filter".
  const filterIdToDocIds = useMemo(() => {
    const map: Record<string, Set<string>> = {};

    const addFromGroups = (groups: any[]) => {
      (groups || []).forEach((group: any) => {
        (group.children || []).forEach((child: any) => {
          const docIds = (child.doc_ids || []).map((d: any) => String(d));
          if (docIds.length === 0) return;
          const ids =
            child.ids_ER && child.ids_ER.length > 0
              ? child.ids_ER
              : [child.key];
          ids.forEach((rawId: string) => {
            if (!rawId) return;
            const id = rawId.toLowerCase().trim();
            if (!map[id]) map[id] = new Set<string>();
            docIds.forEach((d: string) => map[id].add(d));
          });
        });
      });
    };

    if (data?.pages?.[0]?.facets?.annotations) {
      addFromGroups(data.pages[0].facets.annotations);
    }
    if (facetsCache?.facets) {
      addFromGroups(facetsCache.facets);
    } else if (Array.isArray(facetsCache)) {
      addFromGroups(facetsCache);
    }

    return map;
  }, [facetsCache, data]);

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

    return (hit: any): string[] => {
      if (validFilters.length === 0) return [];
      const hitId = String(hit.id);
      const names = new Set<string>();

      validFilters.forEach((_f, i) => {
        if (filterIdToDocIds[normalized[i].id]?.has(hitId)) {
          names.add(normalized[i].display);
        }
      });

      if (Array.isArray(hit.annotations)) {
        hit.annotations.forEach((ann: any) => {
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
  const setSelectedFilters = (
    filters: string[],
    names?: Record<string, string>
  ) => {
    const validFilters = filters.filter((f) => f && f.trim() !== '');
    const unique = Array.from(new Set(validFilters));
    const previousNames = new Map(
      (selectedFilters || []).map((f) => [f.id_ER, f.display_name])
    );
    const mapped = unique.map((id) => ({
      id_ER: id,
      display_name:
        names?.[id] || previousNames.get(id) || filterIdToDisplayName[id] || '',
    }));
    setSelectedFiltersRaw(mapped);
  };

  // Reorder documents based on selectedFilters
  const reorderedDocuments = useMemo(() => {
    // Merge backend hits with any documents fetched via facets (facetedDocuments)
    const backendHits = data ? data.pages.flatMap((page) => page.hits) : [];
    const facetFetchedHits = facetedDocuments || [];

    // Debug: log ids from backendHits and facetedDocuments to detect mismatches/duplicates
    try {
      const backendIds = backendHits.map((h: any) => String(h.id));
      const facetIds = facetFetchedHits.map((h: any) => String(h.id));
    } catch (e) {}

    // Merge and deduplicate by _id (prefer backendHits ordering)
    const seen = new Set<string>();
    const merged: any[] = [];

    backendHits.forEach((h: any) => {
      const id = String(h.id);
      if (!seen.has(id)) {
        merged.push(h);
        seen.add(id);
      }
    });

    facetFetchedHits.forEach((h: any) => {
      const id = String(h.id);
      if (!seen.has(id)) {
        merged.push(h);
        seen.add(id);
      }
    });

    const allHits = merged;

    // Clean up selectedFilters to remove empty or whitespace-only entries
    const validFilters = selectedFilters.filter(
      (filter) => filter && filter.id_ER && filter.id_ER.trim() !== ''
    );
    if (validFilters.length === 0) return allHits;

    const matches = allHits.filter(
      (hit) => matchedFilterNamesForHit(hit).length > 0
    );
    const nonMatches = allHits.filter(
      (hit) => matchedFilterNamesForHit(hit).length === 0
    );
    return [...matches, ...nonMatches];
  }, [data, selectedFilters, facetedDocuments, matchedFilterNamesForHit]);

  // Keep filteredDocumentIdsAtom in sync so other consumers (e.g. the chat's
  // "use current search results" toggle) can scope RAG retrieval to exactly
  // the documents currently matching the applied facet filters, without
  // duplicating the facet -> document-id matching logic themselves. When no
  // filter is applied, expose every currently loaded document instead.
  useEffect(() => {
    const validFilters = selectedFilters.filter(
      (filter) => filter && filter.id_ER && filter.id_ER.trim() !== ''
    );
    const ids =
      validFilters.length === 0
        ? reorderedDocuments.map((hit: any) => String(hit.id))
        : reorderedDocuments
            .filter((hit: any) => matchedFilterNamesForHit(hit).length > 0)
            .map((hit: any) => String(hit.id));
    setFilteredDocumentIds(ids);
  }, [reorderedDocuments, selectedFilters, matchedFilterNamesForHit]);

  const handleSubmit = ({ text }: { text: string }) => {
    setSelectedFilters([]);
    const url = {
      pathname: router.pathname,
      query: { text },
    };
    router.push(url, undefined, { shallow: true });
  };

  return (
    <ToolbarLayout>
      <div className="h-[calc(100vh-var(--toolbar-height))] overflow-hidden">
        <DocumentsSidePanel
          panels={{
            filters: (
              <Facets
                facets={normalizedCachedFacets}
                selectedFilters={selectedFilterIds}
                setSelectedFilters={setSelectedFilters}
                loadedDocIds={loadedDocIds}
                isLoading={isFacetsLoading}
              />
            ),
          }}
        >
          <main className="mx-auto flex h-full w-full max-w-7xl flex-col overflow-hidden px-6 py-10">
            <h1 className="flex shrink-0 items-baseline gap-2 text-2xl font-semibold text-foreground">
              {t('documents')}
              {activeCollectionDocumentCount != null && (
                <span className="font-semibold text-muted-foreground">
                  ({activeCollectionDocumentCount})
                </span>
              )}
            </h1>

            <div className="mt-4 flex shrink-0 items-center gap-3">
              <form
                id="search-form"
                onSubmit={onSubmit(handleSubmit)}
                className="min-w-0 flex-1"
              >
                <Searchbar
                  id="searchbar"
                  {...register('text')}
                  loading={isFetching}
                />
              </form>
              <Button
                color="primary"
                radius="sm"
                className="h-10 min-w-0 px-4 text-sm font-medium"
                startContent={<Plus size={16} aria-hidden="true" />}
                onPress={() => setUploadModalOpen(true)}
              >
                {t('addDocuments')}
              </Button>
            </div>

            <div className="mt-8 flex min-h-0 flex-1 flex-col overflow-hidden">
              {selectedFilters && selectedFilters.length > 0 && (
                <div
                  id="selected-filters"
                  className="mb-4 flex shrink-0 flex-row flex-wrap gap-2"
                >
                  {Object.entries(
                    (selectedFilters || []).reduce((acc: any, f: any) => {
                      const name = resolveFacetName(f && f.display_name) || '';
                      if (!acc[name]) acc[name] = [];
                      acc[name].push(f.id_ER);
                      return acc;
                    }, {})
                  ).map(([displayName, ids]) => (
                    <FilterChip
                      key={String(displayName) + (ids as string[]).join('-')}
                      value={displayName}
                      handleClear={() =>
                        setSelectedFilters(
                          (selectedFilters || [])
                            .filter(
                              (filter) =>
                                !(ids as string[]).includes(filter.id_ER)
                            )
                            .map((f) => f.id_ER)
                        )
                      }
                    />
                  ))}
                </div>
              )}
              {searchText && data && (
                <p className="mb-4 shrink-0 text-sm text-muted-foreground">
                  {t('resultsFor', { count: totalHits, query: searchText })}
                </p>
              )}
              <div className="min-h-0 flex-1 overflow-hidden">
                {!data ? (
                  <div className="flex justify-center py-10">
                    <Spinner size="lg" />
                  </div>
                ) : reorderedDocuments.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    {t('noDocuments')}
                  </p>
                ) : (
                  <div
                    ref={setResultsScrollEl}
                    className="h-full overflow-y-auto overscroll-contain"
                  >
                    <DocumentList
                      documents={reorderedDocuments}
                      onDocumentDeleted={handleDocumentDeleted}
                      getMatchedFilterNames={matchedFilterNamesForHit}
                    />
                    {hasNextPage && (
                      <div ref={ref} className="flex justify-center py-6">
                        {isFetching && <Spinner size="sm" />}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </main>
        </DocumentsSidePanel>
      </div>
      <UploadDocumentsModal
        collectionId={activeCollection?.id}
        doneUploading={refetch}
      />
      <LLMButton />
    </ToolbarLayout>
  );
};

// Protect this page - require authentication
export const getServerSideProps: GetServerSideProps = async (context) => {
  if (process.env.USE_AUTH !== 'false') {
    const session = await getSession(context);

    if (!session) {
      return {
        redirect: {
          destination: '/sign-in',
          permanent: false,
        },
      };
    }
  }

  const localeObj = await loadLocale(process.env.LOCALE, 'eng');

  return {
    props: {
      locale: localeObj,
    },
  };
};

export default Search;
