import TypePill from '@/components/TypePill';
import { useText } from '@/components';
import { useClickOutside } from '@/hooks';
import { cn } from '@/lib/utils';
import { getAllNodeData } from '@/components/Tree';
import { pickTypeColor } from '@/lib/typeColors';
import { Check, Plus, Search } from 'lucide-react';
import {
  KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  selectDocumentTaxonomy,
  useDocumentDispatch,
  useSelector,
} from '../DocumentProvider/selectors';

export type AnnotationSelection = {
  start: number;
  end: number;
  text: string;
};

type AnnotationTypeMenuProps = {
  viewIndex: number;
  selection: AnnotationSelection;
  onClose: () => void;
};

const AnnotationTypeMenu = ({
  viewIndex,
  selection,
  onClose,
}: AnnotationTypeMenuProps) => {
  const t = useText('document');
  const dispatch = useDocumentDispatch();
  const taxonomy = useSelector(selectDocumentTaxonomy);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [isCreatingType, setIsCreatingType] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');

  const types = useMemo(
    () =>
      Object.keys(taxonomy).map((key) => {
        const node = getAllNodeData(taxonomy, key);
        return {
          key,
          label: node.label,
          color: node.color,
        };
      }),
    [taxonomy]
  );

  const visibleTypes = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) {
      return types;
    }
    return types.filter(
      (type) =>
        type.label.toLowerCase().includes(normalizedQuery) ||
        type.key.toLowerCase().includes(normalizedQuery)
    );
  }, [types, query]);

  useEffect(() => {
    setActiveIndex((index) =>
      Math.min(index, Math.max(visibleTypes.length - 1, 0))
    );
  }, [visibleTypes.length]);

  const addAnnotation = useCallback(
    (type: string) => {
      dispatch({
        type: 'addAnnotation',
        payload: {
          viewIndex,
          type,
          start: selection.start,
          end: selection.end,
          text: selection.text,
        },
      });
      onClose();
    },
    [dispatch, onClose, selection, viewIndex]
  );

  const handleSelect = useCallback(
    (type: { key: string }) => {
      addAnnotation(type.key);
    },
    [addAnnotation]
  );

  const handleCreateType = useCallback(() => {
    const label = newTypeName.trim();
    if (!label) return;

    const existingType = types.find(
      (type) =>
        type.key.toLowerCase() === label.toLowerCase() ||
        type.label.toLowerCase() === label.toLowerCase()
    );
    if (existingType) {
      handleSelect(existingType);
      return;
    }

    const color = pickTypeColor(
      label,
      types.map((type) => type.color)
    );
    dispatch({
      type: 'addTaxonomyType',
      payload: {
        type: {
          key: label,
          label,
          color,
          parent: null,
        },
      },
    });
    addAnnotation(label);
  }, [addAnnotation, dispatch, handleSelect, newTypeName, types]);

  const containerRef = useClickOutside<HTMLDivElement>(onClose);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const option = listRef.current?.querySelector<HTMLElement>(
      `#annotation-type-option-${activeIndex}`
    );
    option?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }

    if (isCreatingType) {
      if (event.key === 'Enter') {
        event.preventDefault();
        handleCreateType();
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) =>
        visibleTypes.length === 0 ? 0 : (index + 1) % visibleTypes.length
      );
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) =>
        visibleTypes.length === 0
          ? 0
          : (index - 1 + visibleTypes.length) % visibleTypes.length
      );
      return;
    }

    if (event.key === 'Enter') {
      const activeType = visibleTypes[activeIndex];
      if (activeType) {
        event.preventDefault();
        handleSelect(activeType);
      }
    }
  };

  const activeType = visibleTypes[activeIndex];
  const activeOptionId = activeType
    ? `annotation-type-option-${activeIndex}`
    : undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />
      <div
        ref={containerRef}
        className="relative flex max-h-full flex-col items-center gap-4"
        onKeyDown={handleKeyDown}
      >
        <div className="max-h-32 max-w-md overflow-y-auto break-words rounded-xl bg-background px-4 py-3 text-base font-medium text-foreground shadow-md">
          {selection.text}
        </div>
        <div
          role="dialog"
          aria-label={t('leftSidebar.addContent.title')}
          className={cn(
            'flex w-80 shrink-0 flex-col rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-lg',
            !isCreatingType && 'h-80'
          )}
        >
          {isCreatingType ? (
            <div className="flex items-center gap-3">
              <input
                type="text"
                autoFocus
                value={newTypeName}
                onChange={(event) => setNewTypeName(event.target.value)}
                placeholder={t('toolbar.typeFilter.newTypePlaceholder')}
                aria-label={t('modals.addType.typeNameInput')}
                spellCheck="false"
                className="h-12 min-w-0 flex-1 rounded-lg bg-secondary px-4 text-base text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary"
              />
              <button
                type="button"
                aria-label={t('toolbar.typeFilter.newTypeConfirm')}
                title={t('toolbar.typeFilter.newTypeConfirm')}
                onClick={handleCreateType}
                disabled={!newTypeName.trim()}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:pointer-events-none disabled:opacity-40"
              >
                <Check size={22} strokeWidth={2.25} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <>
              <div className="flex shrink-0 items-center gap-2">
                <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg bg-secondary px-3 focus-within:ring-2 focus-within:ring-primary">
                  <Search
                    className="h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    autoFocus
                    role="combobox"
                    aria-expanded="true"
                    aria-controls="annotation-type-list"
                    aria-activedescendant={activeOptionId}
                    aria-label={t('toolbar.typeFilter.searchPlaceholder')}
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setActiveIndex(0);
                    }}
                    placeholder={t('toolbar.typeFilter.searchPlaceholder')}
                    spellCheck="false"
                    className="h-full w-full bg-transparent p-0 text-sm text-foreground outline-none placeholder:text-muted-foreground"
                  />
                </div>
                <button
                  type="button"
                  aria-label={t('leftSidebar.addContent.addType')}
                  title={t('leftSidebar.addContent.addType')}
                  onClick={() => {
                    setNewTypeName('');
                    setIsCreatingType(true);
                  }}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Plus size={20} strokeWidth={2.25} aria-hidden="true" />
                </button>
              </div>
              <div
                ref={listRef}
                id="annotation-type-list"
                role="listbox"
                aria-label={t('leftSidebar.addContent.title')}
                className="mt-3 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto"
              >
                {visibleTypes.length === 0 ? (
                  <div className="py-2 text-sm text-muted-foreground">
                    {t('toolbar.typeFilter.noResults')}
                  </div>
                ) : (
                  visibleTypes.map((type, index) => (
                    <button
                      key={type.key}
                      id={`annotation-type-option-${index}`}
                      type="button"
                      role="option"
                      aria-selected={index === activeIndex}
                      tabIndex={-1}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => handleSelect(type)}
                      className={cn(
                        'flex w-full shrink-0 items-center rounded-md px-2 py-1 text-left transition-colors',
                        index === activeIndex
                          ? 'bg-secondary'
                          : 'bg-transparent'
                      )}
                    >
                      <TypePill color={type.color}>{type.label}</TypePill>
                    </button>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default AnnotationTypeMenu;
