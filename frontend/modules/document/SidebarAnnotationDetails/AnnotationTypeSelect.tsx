import { Checkbox } from '@/components/Checkbox';
import TypePill from '@/components/TypePill';
import { useText } from '@/components';
import { getAllNodeData } from '@/components/Tree';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@heroui/react';
import { ChevronDown, Search } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  selectDocumentTaxonomy,
  useSelector,
} from '../DocumentProvider/selectors';

type AnnotationTypeSelectProps = {
  selectedTypes: string[];
  onChange: (types: string[]) => void;
  isDisabled?: boolean;
};

const AnnotationTypeSelect = ({
  selectedTypes,
  onChange,
  isDisabled = false,
}: AnnotationTypeSelectProps) => {
  const t = useText('document');
  const taxonomy = useSelector(selectDocumentTaxonomy);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [triggerWidth, setTriggerWidth] = useState<number>();
  const triggerRef = useRef<HTMLSpanElement>(null);

  const options = useMemo(
    () =>
      Object.keys(taxonomy)
        .map((key) => {
          const node = getAllNodeData(taxonomy, key);
          return { key, label: node.label, color: node.color };
        })
        .sort((a, b) => a.label.localeCompare(b.label)),
    [taxonomy]
  );

  const filteredOptions = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return options;
    return options.filter((option) =>
      option.label.toLowerCase().includes(normalizedQuery)
    );
  }, [options, query]);

  const selectedText = useMemo(() => {
    if (selectedTypes.length === 0) {
      return t('typePlaceholder');
    }
    return selectedTypes
      .map((type) => {
        if (!taxonomy[type]) return type;
        return getAllNodeData(taxonomy, type).label;
      })
      .join(', ');
  }, [selectedTypes, taxonomy, t]);

  const handleOpenChange = (open: boolean) => {
    if (isDisabled) return;
    if (open) {
      setTriggerWidth(triggerRef.current?.offsetWidth);
    } else {
      setQuery('');
    }
    setIsOpen(open);
  };

  const handleToggle = (key: string) => {
    const isSelected = selectedTypes.includes(key);
    if (isSelected && selectedTypes.length === 1) {
      return;
    }
    onChange(
      isSelected
        ? selectedTypes.filter((type) => type !== key)
        : [...selectedTypes, key]
    );
  };

  return (
    <Popover
      isOpen={isOpen}
      onOpenChange={handleOpenChange}
      placement="bottom"
      shouldFlip={false}
      offset={4}
      showArrow={false}
      classNames={{
        content: 'bg-popover text-popover-foreground',
      }}
    >
      <span ref={triggerRef} className="block w-full">
        <PopoverTrigger>
          <button
            type="button"
            disabled={isDisabled}
            title={isDisabled ? t('noUpdatePermission') : undefined}
            aria-label={t('leftSidebar.annotationDetailsContent.type')}
            aria-expanded={isOpen}
            className="flex h-12 w-full items-center justify-between gap-2 rounded-lg bg-secondary px-4 text-left text-base text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="min-w-0 truncate">{selectedText}</span>
            <ChevronDown
              size={18}
              strokeWidth={2.25}
              aria-hidden="true"
              className={cn(
                'shrink-0 text-muted-foreground transition-transform',
                isOpen && 'rotate-180'
              )}
            />
          </button>
        </PopoverTrigger>
      </span>
      <PopoverContent style={{ width: triggerWidth }}>
        <div className="flex w-full flex-col gap-2">
          <div className="flex h-10 w-full items-center gap-2 rounded-lg bg-secondary px-3 focus-within:ring-2 focus-within:ring-primary">
            <Search
              className="h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              spellCheck="false"
              placeholder={t('leftSidebar.annotationDetailsContent.searchType')}
              aria-label={t('leftSidebar.annotationDetailsContent.searchType')}
              className="h-full w-full bg-transparent p-0 text-sm text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto overscroll-contain">
            {filteredOptions.length === 0 ? (
              <p className="px-2 py-2 text-sm text-muted-foreground">
                {t('leftSidebar.annotationDetailsContent.noTypes')}
              </p>
            ) : (
              filteredOptions.map((option) => (
                <Checkbox
                  key={option.key}
                  isSelected={selectedTypes.includes(option.key)}
                  onValueChange={() => handleToggle(option.key)}
                  isDisabled={isDisabled}
                  size="sm"
                  classNames={{
                    base: 'm-0 flex w-full max-w-none items-center rounded-md px-2 py-1.5 hover:bg-secondary',
                    label: 'flex min-w-0 flex-1 items-center',
                  }}
                >
                  <TypePill color={option.color}>{option.label}</TypePill>
                </Checkbox>
              ))
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
};

export default AnnotationTypeSelect;
