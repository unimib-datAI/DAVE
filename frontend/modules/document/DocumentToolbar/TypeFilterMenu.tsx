import { Checkbox } from '@/components/Checkbox';
import { useText } from '@/components';
import { useClickOutside } from '@/hooks';
import { cn } from '@/lib/utils';
import { ChevronDown, Filter, Search } from 'lucide-react';
import { darken } from 'polished';
import { useMemo, useRef, useState } from 'react';
import {
  selectActiveEntityAnnotations,
  selectDocumentTagTypeFilter,
  selectDocumentTaxonomy,
  useDocumentDispatch,
  useSelector,
} from '../DocumentProvider/selectors';
import { getAnnotationTypes } from '../DocumentProvider/utils';

const TypeFilterMenu = () => {
  const t = useText('document');
  // The toolbar renders outside ViewProvider, and documents have one view.
  const viewIndex = 0;
  const annotations = useSelector((state) =>
    selectActiveEntityAnnotations(state, viewIndex)
  );
  const taxonomy = useSelector(selectDocumentTaxonomy);
  const typeFilters = useSelector((state) =>
    selectDocumentTagTypeFilter(state, viewIndex)
  );
  const dispatch = useDocumentDispatch();

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useClickOutside<HTMLDivElement>(() => setIsOpen(false));
  const triggerRef = useRef<HTMLButtonElement>(null);

  // One item per displayed type; each covers one or more raw types
  // (PERSON and persona are both "Person"), see getAnnotationTypes.
  const items = useMemo(
    () => getAnnotationTypes(taxonomy, annotations),
    [taxonomy, annotations]
  );

  // The view's filter holds RAW types (that is what annotations are filtered
  // by); an item is selected when all of its raw types are.
  const selectedKeys = useMemo(() => {
    const active = new Set(typeFilters.map((type) => type.toLowerCase()));
    return items
      .filter((item) =>
        item.types.every((type) => active.has(type.toLowerCase()))
      )
      .map((item) => item.key);
  }, [items, typeFilters]);

  const visibleItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) {
      return items;
    }
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(normalizedQuery) ||
        item.types.some((type) => type.toLowerCase().includes(normalizedQuery))
    );
  }, [items, query]);

  const setTypeFilter = (types: string[]) => {
    dispatch({
      type: 'setView',
      payload: {
        viewIndex,
        view: {
          typeFilter: types,
        },
      },
    });
  };

  const handleItemChange = (
    item: (typeof items)[number],
    isSelected: boolean
  ) => {
    const own = new Set(item.types.map((type) => type.toLowerCase()));
    const others = typeFilters.filter((type) => !own.has(type.toLowerCase()));
    setTypeFilter(isSelected ? [...others, ...item.types] : others);
  };

  const handleRemoveAll = () => setTypeFilter([]);
  const handleReset = () => setTypeFilter(items.flatMap((item) => item.types));

  const handleClose = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div
      ref={containerRef}
      className="relative"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && isOpen) {
          handleClose();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={t('toolbar.filter')}
        aria-haspopup="true"
        aria-expanded={isOpen}
        title={t('toolbar.filter')}
        onClick={() => (isOpen ? handleClose() : setIsOpen(true))}
        className={cn(
          'inline-flex h-8 shrink-0 items-center justify-center gap-0.5 rounded-md px-2 text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
          isOpen && 'bg-primary text-primary-foreground hover:bg-primary'
        )}
      >
        <Filter size={18} strokeWidth={2.25} aria-hidden="true" />
        <ChevronDown
          size={12}
          strokeWidth={2.25}
          aria-hidden="true"
          className={cn('transition-transform', isOpen && 'rotate-180')}
        />
      </button>
      {isOpen && (
        <div
          role="group"
          aria-label={t('toolbar.filter')}
          className="absolute left-0 top-full z-50 mt-1 flex h-96 w-80 flex-col rounded-lg border border-border bg-popover p-4 text-popover-foreground shadow-md"
        >
          <div className="flex h-10 w-full shrink-0 items-center gap-2 rounded-lg bg-secondary px-3 focus-within:ring-2 focus-within:ring-primary">
            <Search
              className="h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('toolbar.typeFilter.searchPlaceholder')}
              aria-label={t('toolbar.typeFilter.searchPlaceholder')}
              spellCheck="false"
              className="h-full w-full bg-transparent p-0 text-sm text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="mt-3 flex shrink-0 flex-row items-center gap-2 text-sm">
            <button
              type="button"
              onClick={handleRemoveAll}
              className="cursor-pointer border-none bg-transparent p-0 font-semibold text-foreground underline underline-offset-2"
            >
              {t('toolbar.typeFilter.removeAll')}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={handleReset}
              className="cursor-pointer border-none bg-transparent p-0 font-semibold text-foreground underline underline-offset-2"
            >
              {t('toolbar.typeFilter.reset')}
            </button>
          </div>
          <div className="mt-3 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
            {visibleItems.length === 0 ? (
              <div className="py-2 text-sm text-muted-foreground">
                {t('toolbar.typeFilter.noResults')}
              </div>
            ) : (
              visibleItems.map((item) => (
                <Checkbox
                  key={item.key}
                  isSelected={selectedKeys.includes(item.key)}
                  onValueChange={(isSelected) =>
                    handleItemChange(item, isSelected)
                  }
                  size="sm"
                  classNames={{
                    base: 'm-0 flex w-full max-w-none items-center p-0',
                    label: 'flex min-w-0 flex-1 items-center',
                  }}
                >
                  <span
                    className="inline-block max-w-full truncate rounded-md px-2 py-0.5 text-sm font-semibold"
                    style={{
                      backgroundColor: item.color,
                      color: darken(0.7, item.color),
                    }}
                  >
                    {item.label}
                  </span>
                </Checkbox>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default TypeFilterMenu;
