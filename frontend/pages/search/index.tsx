import { useClickOutside, useForm } from '@/hooks';
import { useInfiniteQuery, useQuery } from '@/utils/trpc';
import { useSession, getSession } from 'next-auth/react';
import {
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  SearchIcon,
} from 'lucide-react';
import { useRouter } from 'next/router';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useInView } from 'react-intersection-observer';
import { Button } from '@/components';
import { ActiveFiltersList } from '@/modules/search/ActiveFilters';
import { Facets } from '@/modules/search/Facets';
import { DocumentHit } from '@/modules/search/DocumentHit';
import { LLMSearch } from '@/modules/search/LLMSearch';
import { Searchbar } from '@/modules/search/Searchbar';
import LoadingOverlay from '@/modules/review/LoadingOverlay';
import Link from 'next/link';
import { useAtom } from 'jotai';
import {
  facetsDocumentsAtom,
  selectedFiltersAtom,
  globalAnonymizationAtom,
  filteredDocumentIdsAtom,
  searchNarrowedAtom,
} from '@/utils/atoms';
import { useDeanonymizedFacetNames } from '@/modules/search/useDeanonymizedFacetNames';
import { ToolbarLayout } from '@/components/ToolbarLayout';
import { activeCollectionAtom } from '@/atoms/collection';
import { GetServerSideProps } from 'next';
import { useText } from '@/components/TranslationProvider';
import FilterChip from '@/components/FilterChip';
import { loadLocale } from '@/translation';

const variants = {
  isFetching: { opacity: 0.5 },
  isNotFetching: { opacity: 1 },
};

// Below this width (px) of the area holding filters and results, the filter
// panel closes to leave room for the cards.
const FILTERS_MIN_WIDTH = 680;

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
  const t = useText('search');
  const [facetedDocuments, setFacetedDocuments] = useAtom(facetsDocumentsAtom);
  const [selectedFilters, setSelectedFiltersRaw] = useAtom(selectedFiltersAtom);
  const [, setFilteredDocumentIds] = useAtom(filteredDocumentIdsAtom);
  const [, setSearchNarrowed] = useAtom(searchNarrowedAtom);
  // Selected filters store the raw (possibly anonymized) display name; the
  // real name is resolved at render time only, so switching back to the
  // anonymized view never leaves real names behind in chips/highlights.
  const resolveFacetName = useDeanonymizedFacetNames(
    useMemo(() => (selectedFilters || []).map((f) => f?.display_name), [selectedFilters])
  );
  const [seelctedFiltersDetails, setSelectedFiltersDetails] = useState([]);
  const [activeCollection] = useAtom(activeCollectionAtom);
  const [isAnonymized] = useAtom(globalAnonymizationAtom);
  // Wrapper to ensure we never set empty filters. (Defined below after we build
  // `filterIdToDisplayName` so we can populate `display_name`.)
  const { text, ...facetsFilters } = router.query;
  const facets = useMemo(
    () => getFacetsFromUrl(facetsFilters),
    [facetsFilters]
  );
  // Plain values (stable between renders) for the chat's "narrowed search" flag.
  const searchText = typeof text === 'string' ? text : '';
  const urlFacetsApplied = facets.annotations.length > 0 || facets.metadata.length > 0;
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

  const { data, hasNextPage, fetchNextPage, isFetching } = useInfiniteQuery(
    [
      'search.facetedSearch',
      {
        text: (text as string) || '',
        ...facets,
        limit: 20,
        collectionId:
          activeCollection && activeCollection.id ? activeCollection.id : 'N/A',
        isAnonymized,
      },
    ],
    {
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
    }
  );

  // Fetch facets cache for active collection via tRPC
  const { data: session } = useSession();
  const token = (session as any)?.accessToken;
  const { data: facetsCache } = useQuery(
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
  const normalizedCachedFacets =
    facetsCache?.facets && Array.isArray(facetsCache.facets) && facetsCache.facets.length > 0
      ? { annotations: facetsCache.facets, metadata: [] }
      : undefined;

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
  // The filter panel is open by default. It closes when the page gets too
  // narrow (chat panel widened, small window) and reopens when there is room
  // again; in between, the toolbar button decides.
  const [searchMainEl, setSearchMainEl] = useState<HTMLDivElement | null>(null);
  const [isNarrow, setIsNarrow] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(true);
  useEffect(() => {
    if (!searchMainEl) return;
    const observer = new ResizeObserver(([entry]) =>
      setIsNarrow(entry.contentRect.width < FILTERS_MIN_WIDTH)
    );
    observer.observe(searchMainEl);
    return () => observer.disconnect();
  }, [searchMainEl]);
  useEffect(() => setFiltersOpen(!isNarrow), [isNarrow]);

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
  useEffect(() => {
  }, [facetedDocuments]);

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
        resolveFacetName(f.display_name || filterIdToDisplayName[f.id_ER]) || f.id_ER,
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
            (n) =>
              (n.id && n.id === annId) || (n.name && n.name === annName)
          );
          if (match) names.add(resolveFacetName(ann.display_name) || match.display);
        });
      }

      return Array.from(names);
    };
  }, [selectedFilters, filterIdToDocIds, filterIdToDisplayName, resolveFacetName]);

  // Wrapper to ensure we never set empty filters. Accepts an array of `id_ER` strings
  // and stores objects of shape `{ id_ER, display_name }` in the atom, where
  // `display_name` is the RAW stored name (a vault key for anonymized
  // entities) - see resolveFacetName. `names` (from FacetFilter) covers ids
  // this page's facet data doesn't include, e.g. loaded via "show more".
  const setSelectedFilters = (filters: string[], names?: Record<string, string>) => {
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

  const hasFacetFilters = (selectedFilters || []).length > 0 || urlFacetsApplied;

  // Unchecks every facet (the atom) and drops facet params from the URL. The
  // search text stays.
  const clearAllFilters = () => {
    setSelectedFiltersRaw([]);
    // documents fetched only because a facet was checked
    setFacetedDocuments([]);
    if (urlFacetsApplied) {
      router.push(
        { pathname: router.pathname, query: text ? { text } : {} },
        undefined,
        { shallow: true }
      );
    }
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
    // An actual search: text typed, or facet filters applied (in the page or the URL).
    setSearchNarrowed(searchText.trim() !== '' || validFilters.length > 0 || urlFacetsApplied);
  }, [reorderedDocuments, selectedFilters, matchedFilterNamesForHit, searchText, urlFacetsApplied]);

  // Leaving the search page: no search narrows the chat any more.
  useEffect(() => () => setSearchNarrowed(false), []);

  const handleSubmit = ({ text }: { text: string }) => {
    setSelectedFilters([]);
    const url = {
      pathname: router.pathname,
      query: { text },
    };
    router.push(url, undefined, { shallow: true });
  };

  return data ? (
    <ToolbarLayout>
      {/* overflow-hidden here: the page itself must never scroll as one
          document - the facets sidebar and the results column below each
          get their own independent overflow-y-auto region instead. Without
          this, there is no bounded scroll container for either column, so
          "scrolling the sidebar" actually just scrolls the whole page. */}
      {/* the screen below the toolbar, which the layout already leaves room
          for: h-screen pushed the bottom of both columns off the screen */}
      <div className="flex flex-col h-[calc(100vh-var(--toolbar-height))] overflow-hidden">
        <div className="flex flex-col py-6 mt-16 pl-24 pr-[max(1rem,calc(6rem-var(--chat-width,0px)))]">
          <form
            id="search-form"
            onSubmit={onSubmit(handleSubmit)}
            className="mb-4"
          >
            <Searchbar
              id="searchbar"
              {...register('text')}
              loading={isFetching}
            />
          </form>
          <div className="flex flex-row items-center gap-4">
            <h2 id="search-documents-heading" className="text-2xl font-bold">
              {t('documents')}
            </h2>
            <button
              id="toggle-filters"
              type="button"
              onClick={() => setFiltersOpen((open) => !open)}
              aria-expanded={filtersOpen}
              aria-controls="facets-container"
              className="flex flex-row items-center gap-2 rounded-md border border-solid border-slate-200 bg-white px-2 py-1 text-sm cursor-pointer hover:bg-slate-50"
            >
              {filtersOpen ? (
                <PanelLeftClose size={16} />
              ) : (
                <PanelLeftOpen size={16} />
              )}
              {filtersOpen ? t('hideFilters') : t('showFilters')}
            </button>
          </div>
        </div>
        <motion.div
          ref={setSearchMainEl}
          id="search-main"
          style={{ ...(isFetching && { pointerEvents: 'none' }) }}
          // the wide right margin gives way to the docked chat panel
          className="flex relative pl-24 pr-[max(1rem,calc(6rem-var(--chat-width,0px)))] flex-1 overflow-hidden"
          variants={variants}
          animate={isFetching ? 'isFetching' : 'isNotFetching'}
          transition={{ duration: 0.5 }}
        >
          {(facetsCache || (data && data.pages?.[0]?.facets)) && (
            <div id="facets-container" className={filtersOpen ? '' : 'hidden'}>
              <Facets
                facets={facetsCache || data.pages[0].facets}
                selectedFilters={(selectedFilters || [])
                  .filter((f) => f && f.id_ER && f.id_ER.trim() !== '')
                  .map((f) => f.id_ER)}
                // pass currently loaded backend hit ids so facets don't re-fetch documents already present
                loadedDocIds={
                  data
                    ? data.pages
                        .flatMap((p) => p.hits)
                        .map((h: any) => String(h.id))
                    : []
                }
                setSelectedFilters={(filters, names) => {
                  // Filter out empty strings or whitespace-only strings
                  const validFilters = filters.filter(
                    (f) => f && f.trim() !== ''
                  );
                  setSelectedFilters(validFilters, names);
                }}
                onClearAll={hasFacetFilters ? clearAllFilters : undefined}
              />
            </div>
          )}
          <div
            ref={setResultsScrollEl}
            // no top padding: the sticky header below would stop that far from
            // the top, with the cards showing through the gap
            className={`flex-grow flex flex-col gap-4 ${
              filtersOpen ? 'pl-6' : 'pl-0'
            } pr-2 pb-6 overflow-y-auto overscroll-contain h-full`}
            style={{ zIndex: 5 }}
          >
            {/* top-0, not top-16: this header sticks relative to the
                results column's own scroll container (see overflow-y-auto
                above), which no longer has a fixed navbar overlapping its
                internal top edge the way the old window-level scroll did. */}
            <div className="flex flex-col sticky top-0 bg-white pt-6 pb-2 z-10">
              <h4 id="results-count" className="text-lg font-semibold">
                {`${data.pages[0].pagination.total_hits} ${t('results')}`}
                {text &&
                  typeof text === 'string' &&
                  text.trim() !== '' &&
                  ` ${t('for')} "${text}"`}
              </h4>
              <div className="flex flex-row flex-wrap items-center gap-2 mt-2">
                {selectedFilters && selectedFilters.length > 0 && (
                  <div
                    id="selected-filters"
                    className="contents"
                  >
                    {
                      // Group selected filters by their display_name so chips with
                      // identical names are shown once. Clearing a grouped chip
                      // will remove all filters having that display_name.
                    }
                    {Object.entries(
                      (selectedFilters || []).reduce((acc: any, f: any) => {
                        // Group by the resolved name: one de-anonymized person
                        // spans many vault keys (one per mention).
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
                          // remove all filters in this chip
                          setSelectedFilters(
                            (selectedFilters || [])
                              .filter((filter) => !(ids as string[]).includes(filter.id_ER))
                              .map((f) => f.id_ER)
                          )
                        }
                      />
                    ))}
                  </div>
                )}
                {(normalizedCachedFacets || (data && data.pages[0].facets)) && (
                  <ActiveFiltersList
                    facets={normalizedCachedFacets || data.pages[0].facets}
                  />
                )}
                {hasFacetFilters && (
                  <button
                    id="results-clear-all"
                    type="button"
                    onClick={clearAllFilters}
                    className="text-xs border-none bg-transparent m-0 p-0 font-semibold underline cursor-pointer"
                  >
                    {t('clearAllFilters')}
                  </button>
                )}
              </div>
            </div>
            <div
              id="documents-grid"
              className="grid gap-x-8 gap-y-8 pt-4"
              style={{
                gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))',
              }}
            >
              {reorderedDocuments.map((hit) => {
                const matchedDisplayNames = matchedFilterNamesForHit(hit);
                return (
                  <DocumentHit
                    key={hit._id}
                    hit={hit}
                    highlight={matchedDisplayNames.length > 0}
                    matchedDisplayNames={matchedDisplayNames}
                    selectedFilters={(selectedFilters || []).map(
                      (f) => f.id_ER
                    )}
                    filterIdToDisplayName={filterIdToDisplayName}
                  />
                );
              })}
            </div>
            {hasNextPage && (
              <div ref={ref} id="load-more-container" className="w-full">
                <Button
                  id="load-more-btn"
                  loading={isFetching}
                  onClick={() => fetchNextPage()}
                  className="bg-slate-900 mx-auto"
                >
                  {t('loadMore')}
                </Button>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </ToolbarLayout>
  ) : (
    <LoadingOverlay show />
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
