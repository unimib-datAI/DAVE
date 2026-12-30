import { Checkbox } from '@/components/Checkbox';
import TypePill from '@/components/TypePill';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@heroui/react';
import { ChevronDown, Search } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';

export type MultiSelectAutocompleteOption = {
  key: string;
  label: string;
  color?: string;
};

type MultiSelectAutocompleteProps = {
  options: MultiSelectAutocompleteOption[];
  selectedKeys: string[];
  onChange: (selectedKeys: string[]) => void;
  ariaLabel: string;
  placeholder: string;
  searchPlaceholder: string;
  emptyMessage: string;
  isDisabled?: boolean;
  disabledTitle?: string;
  minSelected?: number;
};

export const MultiSelectAutocomplete = ({
  options,
  selectedKeys,
  onChange,
  ariaLabel,
  placeholder,
  searchPlaceholder,
  emptyMessage,
  isDisabled = false,
  disabledTitle,
  minSelected = 0,
}: MultiSelectAutocompleteProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [triggerWidth, setTriggerWidth] = useState<number>();
  const triggerRef = useRef<HTMLSpanElement>(null);

  const filteredOptions = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return options;
    return options.filter((option) =>
      option.label.toLowerCase().includes(normalizedQuery)
    );
  }, [options, query]);

  const selectedText = useMemo(() => {
    if (selectedKeys.length === 0) return placeholder;
    const labels = new Map(options.map((option) => [option.key, option.label]));
    return selectedKeys.map((key) => labels.get(key) ?? key).join(', ');
  }, [options, placeholder, selectedKeys]);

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
    const isSelected = selectedKeys.includes(key);
    if (isSelected && selectedKeys.length <= minSelected) {
      return;
    }
    onChange(
      isSelected
        ? selectedKeys.filter((selectedKey) => selectedKey !== key)
        : [...selectedKeys, key]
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
      triggerScaleOnOpen={false}
      classNames={{
        content: 'overflow-hidden bg-popover text-popover-foreground',
      }}
    >
      <span ref={triggerRef} className="block w-full">
        <PopoverTrigger>
          <button
            type="button"
            disabled={isDisabled}
            title={isDisabled ? disabledTitle : undefined}
            aria-label={ariaLabel}
            aria-expanded={isOpen}
            className="flex h-12 w-full items-center justify-between gap-2 rounded-lg bg-secondary px-4 text-left text-base text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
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
        <div className="flex w-full min-w-0 flex-col gap-2">
          <div className="flex h-10 w-full min-w-0 items-center gap-2 rounded-lg bg-secondary px-3 focus-within:ring-2 focus-within:ring-ring">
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
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="h-full w-full min-w-0 bg-transparent p-0 text-sm text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="flex max-h-64 w-full min-w-0 flex-col gap-0.5 overflow-x-hidden overflow-y-auto overscroll-contain">
            {filteredOptions.length === 0 ? (
              <p className="px-2 py-2 text-sm text-muted-foreground">
                {emptyMessage}
              </p>
            ) : (
              filteredOptions.map((option) => (
                <Checkbox
                  key={option.key}
                  isSelected={selectedKeys.includes(option.key)}
                  onValueChange={() => handleToggle(option.key)}
                  isDisabled={isDisabled}
                  size="sm"
                  classNames={{
                    base: 'm-0 flex w-full min-w-0 max-w-none items-center rounded-md px-2 py-1.5 hover:bg-secondary',
                    label: 'flex min-w-0 flex-1 items-center overflow-hidden',
                  }}
                >
                  {option.color ? (
                    <TypePill color={option.color}>{option.label}</TypePill>
                  ) : (
                    <span className="truncate text-sm text-foreground">
                      {option.label}
                    </span>
                  )}
                </Checkbox>
              ))
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
};

export default MultiSelectAutocomplete;
