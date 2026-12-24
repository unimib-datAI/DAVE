import { useMemo } from 'react';
import { FilterChip } from '@/components/FilterChip';
import { SelectedFilter } from '@/utils/atoms';

type SelectedFilterChipsProps = {
  selectedFilters: SelectedFilter[];
  resolveFacetName: (name?: string | null) => string;
  onClearFilters: (ids: string[]) => void;
};

export const SelectedFilterChips = ({
  selectedFilters,
  resolveFacetName,
  onClearFilters,
}: SelectedFilterChipsProps) => {
  const groupedFilters = useMemo(
    () =>
      Object.entries(
        (selectedFilters || []).reduce<Record<string, string[]>>(
          (acc, filter) => {
            const name = resolveFacetName(filter && filter.display_name) || '';
            if (!acc[name]) acc[name] = [];
            acc[name].push(filter.id_ER);
            return acc;
          },
          {}
        )
      ),
    [selectedFilters, resolveFacetName]
  );

  if (!selectedFilters || selectedFilters.length === 0) return null;

  return (
    <div
      id="selected-filters"
      className="mb-4 flex shrink-0 flex-row flex-wrap gap-2"
    >
      {groupedFilters.map(([displayName, ids]) => (
        <FilterChip
          key={String(displayName) + ids.join('-')}
          value={displayName}
          handleClear={() => onClearFilters(ids)}
        />
      ))}
    </div>
  );
};
