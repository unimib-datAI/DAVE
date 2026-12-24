import { Facet } from '@/server/routers/search';
import { Checkbox } from '@/components/Checkbox';
import { ChevronDown, Link } from 'lucide-react';
import { useSession } from 'next-auth/react';
import { useMemo, useState } from 'react';
import { useAtom } from 'jotai';
import { facetsDocumentsAtom } from '@/utils/atoms';
import { useMutation } from '@/utils/trpc';
import { useText } from '@/components/TranslationProvider';
import { cn } from '@/lib/utils';
import { useDeanonymizedFacetNames } from './useDeanonymizedFacetNames';

// facetsCacheSearch rows carry no `key` - derive it like the facetsCache
// query does, so every child has a stable identity for React keys,
// de-duplication and selection.
const normalizeChild = (child: any) => {
  const ids_ER = Array.isArray(child.ids_ER)
    ? child.ids_ER
    : child.ids_ER
    ? [child.ids_ER]
    : [];
  const doc_ids = Array.isArray(child.doc_ids)
    ? child.doc_ids
    : child.doc_ids
    ? [child.doc_ids]
    : [];
  return {
    ...child,
    ids_ER,
    doc_ids,
    key: child.key || ids_ER[0] || child.display_name || '',
  };
};
const childIdentity = (child: any) => `${child.key}\u0000${child.display_name}`;

// Items shown per facet at first.
const VISIBLE_STEP = 5;

type FacetFilterProps = {
  facet: Facet;
  filterType: string;
  isOpen: boolean;
  onToggle: () => void;
  searchQuery: string;
  // `names` maps the ids being added to their raw display name.
  onFilterChange: (
    filterType: string,
    updatedFilters: string[],
    names?: Record<string, string>
  ) => void;
  selectedFilters: string[];
  loadedDocIds?: string[];
};

const FacetFilter = ({
  facet,
  filterType,
  isOpen,
  onToggle,
  searchQuery,
  onFilterChange,
  selectedFilters,
  loadedDocIds,
}: FacetFilterProps) => {
  const t = useText('search');
  const { data: session } = useSession();
  const [facetedDocuments, setFacetedDocuments] = useAtom(facetsDocumentsAtom);
  const [isExpanded, setIsExpanded] = useState(false);
  const getDocsByIdsMutation = useMutation(['document.fetchFacetDocuments']);

  const loadedChildren = useMemo(
    () => facet.children.map(normalizeChild),
    [facet.children]
  );

  const resolveName = useDeanonymizedFacetNames(
    useMemo(
      () => loadedChildren.map((child) => child.display_name),
      [loadedChildren]
    )
  );

  // Group children by their resolved name (the real name when
  // de-anonymizing: the same person is stored under a different vault token
  // per mention) and merge their ids_ER / doc_ids. `rawNames` keeps each
  // id's stored display name so selected filters can be labelled later
  // without freezing the de-anonymized text into them.
  const groupedArray = useMemo(() => {
    const groups: Record<string, any> = {};
    loadedChildren.forEach((child) => {
      const displayName = resolveName(child.display_name) || child.key;
      const groupKey = (displayName || '').toLowerCase();
      const rawNames: Record<string, string> = {};
      [child.key, ...child.ids_ER].forEach((id: string) => {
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
      existing.doc_count = (existing.doc_count || 0) + (child.doc_count || 0);
      existing.is_linked = existing.is_linked || child.is_linked;
      existing.rawNames = { ...existing.rawNames, ...rawNames };
    });
    return Object.values(groups);
  }, [loadedChildren, resolveName]);

  const matchingChildren = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return (
      groupedArray
        .filter(
          (item) =>
            !q ||
            (item.display_name || item.key || '').toLowerCase().includes(q)
        )
        // Filter out anonymous personas
        .filter((item) => item.display_name !== '[ANONYMOUS PERSONA]')
        .sort((a, b) =>
          (a.display_name || a.key || '').localeCompare(
            b.display_name || b.key || ''
          )
        )
    );
  }, [groupedArray, searchQuery]);

  const firstChildren = matchingChildren.slice(0, VISIBLE_STEP);
  const hasMore = matchingChildren.length > VISIBLE_STEP;
  const visibleChildren = isExpanded ? matchingChildren : firstChildren;

  const handleChecked = (
    checked: boolean,
    key: string,
    keys: string[],
    option: any
  ) => {
    // If checking, and option provides doc_ids, ensure missing docs are fetched
    (async () => {
      if (
        checked &&
        (option as any).doc_ids &&
        (option as any).doc_ids.length > 0
      ) {
        try {
          const docIds = (option as any).doc_ids.map((d: any) => String(d));
          const missingDocIds = docIds.filter(
            (docId: string) => !loadedDocIds?.includes(docId)
          );
          const existingDocs = facetedDocuments || [];
          const existingIds = new Set(
            existingDocs.map((d: any) => String(d.id))
          );
          // include currently loaded backend hit ids so we don't re-fetch docs already in results
          (loadedDocIds || []).forEach((id) => existingIds.add(String(id)));
          const missing = docIds.filter((id: string) => !existingIds.has(id));
          if (missingDocIds.length > 0) {
            // fetch missing via tRPC
            // include session token when available so backend keycloak accepts the request
            const token = (session as any)?.accessToken;
            const result = await getDocsByIdsMutation.mutateAsync({
              ids: missingDocIds,
              token,
            });
            if (result && Array.isArray(result) && result.length > 0) {
              // merge into facetsDocumentsAtom using updater to avoid races/duplicates
              setFacetedDocuments((prev: any[]) => {
                const existingIds = new Set(prev.map((d: any) => String(d.id)));
                const toAdd: any[] = [];
                result.forEach((hit: any) => {
                  const hitId = String(hit.id);
                  if (!existingIds.has(hitId)) {
                    existingIds.add(hitId);
                    toAdd.push(hit);
                  }
                });
                const merged = [...prev, ...toAdd];
                return merged;
              });
            }
          }
        } catch (err) {
          console.error('Failed to fetch missing docs for facet:', err);
        }
      }
    })();
    // Normalize all keys to lowercase and filter out empty strings
    const normalizedKey = (key || '').toLowerCase().trim();
    const normalizedIds = (keys || [])
      .filter((k) => k && k.trim() !== '')
      .map((k) => k.toLowerCase().trim());

    // All possible keys for this option (normalized)
    const allOptionKeys = [normalizedKey, ...normalizedIds].filter(
      (k) => k && k.trim() !== ''
    );

    let updatedFilters: string[];

    if (checked) {
      // Add all option keys (use original case from keys array, or normalized key if not in keys)
      const keysToAdd = allOptionKeys.map((normalizedKey) => {
        // Try to find original case version in the keys array
        const originalKey = (keys || []).find(
          (k) => k.toLowerCase().trim() === normalizedKey
        );
        return originalKey || normalizedKey;
      });

      updatedFilters = Array.from(new Set([...selectedFilters, ...keysToAdd]));
    } else {
      // Remove all related keys (case-insensitive comparison)
      updatedFilters = selectedFilters.filter((selectedFilter) => {
        const normalizedSelectedFilter = selectedFilter.toLowerCase().trim();
        return !allOptionKeys.includes(normalizedSelectedFilter);
      });
    }

    // Filter out any empty strings
    const cleanedFilters = updatedFilters.filter((f) => f && f.trim() !== '');
    onFilterChange(
      filterType,
      cleanedFilters,
      checked ? option.rawNames : undefined
    );
  };

  return (
    <div id={`facet-${facet.key}`} className="flex flex-col gap-2">
      <button
        id={`facet-${facet.key}-header`}
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className="flex w-full cursor-pointer items-center gap-2 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span
          id={`facet-${facet.key}-title`}
          className="capitalize text-sm font-semibold text-foreground"
        >
          {t('byFacet', { facet: facet.key })}
        </span>
        <span
          id={`facet-${facet.key}-count`}
          className="text-sm font-medium text-muted-foreground"
        >{`(${facet.n_children})`}</span>
        <span className="mx-1 h-px flex-1 bg-border" aria-hidden="true" />
        <ChevronDown
          size={18}
          strokeWidth={1.75}
          aria-hidden="true"
          className={cn(
            'shrink-0 text-muted-foreground transition-transform',
            isOpen && 'rotate-180'
          )}
        />
      </button>

      {isOpen && (
        <div className="flex flex-col gap-1 pl-2 pr-2 pt-1">
          {visibleChildren.map((option) => {
            return (
              <Checkbox
                id={`facet-${facet.key}-option-${option.key}`}
                key={option.key}
                isSelected={
                  (option.key &&
                    selectedFilters.some(
                      (f) =>
                        f.toLowerCase().trim() ===
                        option.key.toLowerCase().trim()
                    )) ||
                  option.ids_ER.some(
                    (id: string) =>
                      id &&
                      id.trim() !== '' &&
                      selectedFilters.some(
                        (f) =>
                          f.toLowerCase().trim() === id.toLowerCase().trim()
                      )
                  )
                }
                value={option.display_name}
                onValueChange={(isSelected) => {
                  handleChecked(isSelected, option.key, option.ids_ER, option);
                }}
                size="sm"
                classNames={{
                  base: 'm-0 w-full max-w-none p-0',
                  label: 'min-w-0 flex-1',
                }}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    id={`facet-${facet.key}-option-label-${option.key}`}
                    className="truncate text-sm font-normal text-foreground"
                  >
                    {filterType === 'annotation'
                      ? option.display_name || option.key
                      : option.key}
                  </span>
                  {option.is_linked && (
                    <Link
                      size={16}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="shrink-0 text-foreground"
                    />
                  )}
                </div>
              </Checkbox>
            );
          })}

          {hasMore ? (
            <button
              id={`facet-${facet.key}-show-more`}
              type="button"
              onClick={() => setIsExpanded((expanded) => !expanded)}
              className="mt-1 w-fit cursor-pointer border-none bg-transparent p-0 text-sm font-semibold text-foreground underline underline-offset-2"
            >
              {isExpanded ? t('loadLess') : t('loadMore')}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
};

export { FacetFilter };
