import { Checkbox } from '@/components/Checkbox';
import type { FacetOption } from './facetOptionUtils';
import { FacetOptionLink } from './FacetOptionLink';

type FacetFilterOptionProps = {
  facetKey: string;
  filterType: string;
  option: FacetOption;
  isSelected: boolean;
  onSelectedChange: (isSelected: boolean) => void;
  tooltipId: number;
};

export const FacetFilterOption = ({
  facetKey,
  filterType,
  option,
  isSelected,
  onSelectedChange,
  tooltipId,
}: FacetFilterOptionProps) => (
  <Checkbox
    id={`facet-${facetKey}-option-${option.key}`}
    isSelected={isSelected}
    value={option.display_name}
    onValueChange={onSelectedChange}
    size="sm"
    classNames={{
      base: 'm-0 w-full max-w-none p-0',
      label: 'min-w-0 flex-1',
    }}
  >
    <div className="flex w-full items-center justify-between gap-2">
      <span
        id={`facet-${facetKey}-option-label-${option.key}`}
        className="truncate text-sm font-normal text-foreground"
      >
        {filterType === 'annotation'
          ? option.display_name || option.key
          : option.key}
      </span>
      {option.is_linked && (
        <FacetOptionLink tooltipId={tooltipId} option={option} />
      )}
    </div>
  </Checkbox>
);
