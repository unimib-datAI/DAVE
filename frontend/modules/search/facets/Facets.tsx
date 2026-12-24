import { useForm } from '@/hooks';
import { FacetedQueryOutput } from '@/server/routers/search';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { FacetFilter } from './FacetFilter';
import { useText } from '@/components/TranslationProvider';
import { useAtom } from 'jotai';
import { useDeanonymizedFacetNames } from './useDeanonymizedFacetNames';
import { activeCollectionAtom } from '@/atoms/collection';
import { Spinner } from '@heroui/react';

// Convert incoming facets (either cache array or live facets object)
// into a simple list of groups the UI can render.
const toGroupedFacets = (facetsInput: any) => {
  if (!facetsInput) return [] as any[];

  // Paginated/cache endpoints (e.g. collection.facetsCachePaginated) return
  // `{ facets: [...], pagination }`. Unwrap before falling through to the
  // array/annotations handling below.
  if (!Array.isArray(facetsInput) && Array.isArray(facetsInput.facets)) {
    return toGroupedFacets(facetsInput.facets);
  }

  // If the cache returns an array of grouped facets, use it directly
  if (Array.isArray(facetsInput)) {
    return (facetsInput as any[]).map((group) => ({
      filterType: 'annotation',
      key: group.key || group.name || '',
      n_children: (group.children || []).length,
      children: (group.children || []).map((child: any) => ({
        display_name: child.display_name || child.displayName || '',
        ids_ER: Array.isArray(child.ids_ER)
          ? child.ids_ER
          : child.ids_ER
          ? [child.ids_ER]
          : [],
        doc_ids: Array.isArray(child.doc_ids)
          ? child.doc_ids
          : child.doc_ids
          ? [child.doc_ids]
          : [],
        is_linked: !!child.is_linked,
        key: child.key || child.id || '',
      })),
    }));
  }

  // Fallback: if given the live facets object, map annotations as-is
  if (facetsInput && facetsInput.annotations) {
    return (facetsInput.annotations || []).map((f: any) => ({
      filterType: 'annotation',
      key: f.key,
      n_children: (f.children || []).length,
      children: (f.children || []).map((c: any) => ({
        display_name: c.display_name || c.displayName || '',
        ids_ER: Array.isArray(c.ids_ER) ? c.ids_ER : c.ids_ER ? [c.ids_ER] : [],
        doc_ids: Array.isArray(c.doc_ids)
          ? c.doc_ids
          : c.doc_ids
          ? [c.doc_ids]
          : [],
        is_linked: !!c.is_linked,
        key: c.key || c.id || '',
      })),
    }));
  }

  return [] as any[];
};

type FacetsProps = {
  facets: FacetedQueryOutput['facets'] | undefined;
  selectedFilters: string[];
  // `names` maps newly selected ids to their raw (possibly anonymized)
  // display name, for ids the page's own facet data may not include.
  setSelectedFilters: (
    filters: string[],
    names?: Record<string, string>
  ) => void;
  // list of currently loaded backend hit ids (mongo_id/_id/id) to avoid re-fetching
  loadedDocIds?: string[];
  isLoading?: boolean;
};

const categoryId = (filterType: string, key: string) => `${filterType}:${key}`;

const Facets = ({
  facets,
  selectedFilters,
  setSelectedFilters,
  loadedDocIds,
  isLoading,
}: FacetsProps) => {
  const t = useText('search');
  const { register, value } = useForm({
    filter: '',
  });

  const [collection] = useAtom(activeCollectionAtom);
  const searchQuery = value.filter.trim().toLowerCase();

  const [openCategories, setOpenCategories] = useState<Set<string>>(
    () => new Set()
  );

  const allFacets = useMemo(() => toGroupedFacets(facets), [facets]);

  // Decrypt anonymized facet names as they load (not only when the toggle
  // flips - facets often arrive after it).
  const facetDisplayNames = useMemo(
    () =>
      allFacets.flatMap((group: any) =>
        (group.children || []).map((child: any) => child.display_name)
      ),
    [allFacets]
  );
  const resolveFacetName = useDeanonymizedFacetNames(facetDisplayNames);

  // Apply collection typesOrder when no text filter is active
  const orderedFacets = useMemo(() => {
    const typesOrder = (collection?.config as any)?.typesOrder as
      | string[]
      | undefined;
    if (!typesOrder || typesOrder.length === 0 || searchQuery !== '') {
      return allFacets;
    }
    const orderMap = new Map(typesOrder.map((t, i) => [t.toLowerCase(), i]));
    return [...allFacets].sort((a, b) => {
      const ai = orderMap.get((a.key || '').toLowerCase()) ?? Infinity;
      const bi = orderMap.get((b.key || '').toLowerCase()) ?? Infinity;
      return (ai as number) - (bi as number);
    });
  }, [allFacets, collection?.config, searchQuery]);

  const visibleFacets = useMemo(() => {
    const hiddenTypes = collection?.config?.typesToHide || [];
    return orderedFacets.filter((group: any) => {
      if (hiddenTypes.includes(group.key)) return false;
      if (!searchQuery) return true;
      return (group.children || []).some((child: any) => {
        const name = (
          resolveFacetName(child.display_name) ||
          child.key ||
          ''
        ).toLowerCase();
        return (
          name.includes(searchQuery) ||
          (child.key || '').toLowerCase().includes(searchQuery)
        );
      });
    });
  }, [
    orderedFacets,
    collection?.config?.typesToHide,
    searchQuery,
    resolveFacetName,
  ]);

  const visibleCategoryIds = visibleFacets
    .map((facet: any) => categoryId(facet.filterType, facet.key))
    .join('\u0000');

  // Searching opens every matching category by default; clearing the search
  // closes them again.
  useEffect(() => {
    setOpenCategories(
      searchQuery
        ? new Set(visibleCategoryIds.split('\u0000').filter(Boolean))
        : new Set()
    );
  }, [searchQuery, visibleCategoryIds]);

  const toggleCategory = (id: string) => {
    setOpenCategories((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const collapseAll = () => setOpenCategories(new Set());

  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="flex flex-col gap-8 px-8 py-6">
          <div className="flex flex-col gap-4">
            <h2 className="text-2xl font-semibold text-foreground">
              {t('filtersTitle')}
            </h2>
            <div className="flex h-10 w-full items-center gap-2 rounded-lg bg-secondary px-3 focus-within:ring-2 focus-within:ring-primary">
              <Search
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id="facet-search-input"
                type="search"
                className="h-full w-full bg-transparent p-0 text-sm text-foreground outline-none placeholder:text-muted-foreground"
                spellCheck="false"
                placeholder={t('searchFilter')}
                {...register('filter')}
              />
            </div>
            <div className="flex flex-row items-center gap-2 text-sm">
              <button
                type="button"
                onClick={() => setSelectedFilters([])}
                className="cursor-pointer border-none bg-transparent p-0 font-semibold text-foreground underline underline-offset-2"
              >
                {t('removeAll')}
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={collapseAll}
                className="cursor-pointer border-none bg-transparent p-0 font-semibold text-foreground underline underline-offset-2"
              >
                {t('collapseAll')}
              </button>
            </div>
          </div>

          {isLoading && allFacets.length === 0 ? (
            <div className="flex justify-center py-6">
              <Spinner size="sm" />
            </div>
          ) : visibleFacets.length === 0 ? (
            <div className="text-sm text-muted-foreground">
              {t('noMatchingFilters')}
            </div>
          ) : (
            <div className="flex flex-col gap-8">
              {visibleFacets.map((facet: any) => {
                const { filterType, ...facetData } = facet;
                const id = categoryId(filterType, facetData.key);
                return (
                  <FacetFilter
                    key={`${facetData.key}-${filterType}`}
                    facet={facetData as any}
                    filterType={filterType}
                    isOpen={openCategories.has(id)}
                    onToggle={() => toggleCategory(id)}
                    searchQuery={searchQuery}
                    selectedFilters={selectedFilters}
                    onFilterChange={(filterType, updatedFilters, names) => {
                      // Filter out empty or whitespace-only strings before setting
                      const cleanedFilters = updatedFilters.filter(
                        (filter) => filter && filter.trim() !== ''
                      );
                      // Remove duplicates while preserving order
                      const uniqueFilters = Array.from(new Set(cleanedFilters));
                      setSelectedFilters(uniqueFilters, names);
                    }}
                    loadedDocIds={loadedDocIds}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export { Facets };
