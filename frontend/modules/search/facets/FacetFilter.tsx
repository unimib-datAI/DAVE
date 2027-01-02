import { Facet } from '@/server/routers/search';
import { ChevronDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useText } from '@/components/TranslationProvider';
import { cn } from '@/lib/utils';
import { useDeanonymizedFacetNames } from './useDeanonymizedFacetNames';
import {
  buildSelectedFilterSet,
  filterAndSortFacetOptions,
  groupFacetOptions,
  isFacetOptionSelected,
  normalizeFacetChild,
  toggleFacetOptionSelection,
  type FacetOption,
} from './facetOptionUtils';
import { FacetFilterOption } from './FacetFilterOption';
import { useFacetDocumentLoader } from './useFacetDocumentLoader';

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
  const [isExpanded, setIsExpanded] = useState(false);
  const { ensureDocumentsLoaded } = useFacetDocumentLoader(loadedDocIds);

  const loadedChildren = useMemo(
    () => facet.children.map(normalizeFacetChild),
    [facet.children]
  );

  const resolveName = useDeanonymizedFacetNames(
    useMemo(
      () => loadedChildren.map((child) => child.display_name),
      [loadedChildren]
    )
  );

  const groupedOptions = useMemo(
    () => groupFacetOptions(loadedChildren, resolveName),
    [loadedChildren, resolveName]
  );

  const matchingChildren = useMemo(
    () => filterAndSortFacetOptions(groupedOptions, searchQuery),
    [groupedOptions, searchQuery]
  );

  const selectedFilterSet = useMemo(
    () => buildSelectedFilterSet(selectedFilters),
    [selectedFilters]
  );

  const firstChildren = matchingChildren.slice(0, VISIBLE_STEP);
  const hasMore = matchingChildren.length > VISIBLE_STEP;
  const visibleChildren = isExpanded ? matchingChildren : firstChildren;

  const handleChecked = (checked: boolean, option: FacetOption) => {
    if (checked && option.doc_ids.length > 0) {
      void ensureDocumentsLoaded(option.doc_ids.map(String));
    }
    onFilterChange(
      filterType,
      toggleFacetOptionSelection(selectedFilters, option, checked),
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
        className="flex w-full cursor-pointer items-center gap-2 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          {visibleChildren.map((option, index) => (
            <FacetFilterOption
              key={option.key}
              facetKey={facet.key}
              filterType={filterType}
              option={option}
              isSelected={isFacetOptionSelected(selectedFilterSet, option)}
              onSelectedChange={(isSelected) =>
                handleChecked(isSelected, option)
              }
              tooltipId={index}
            />
          ))}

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
