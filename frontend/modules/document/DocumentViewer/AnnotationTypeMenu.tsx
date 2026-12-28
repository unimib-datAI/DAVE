import TypePill from '@/components/TypePill';
import { useText } from '@/components';
import { useClickOutside } from '@/hooks';
import { cn } from '@/lib/utils';
import { ascend, getAllNodeData, ParentNode } from '@/components/Tree';
import { Autocomplete, AutocompleteItem, Button } from '@heroui/react';
import { Plus, Search } from 'lucide-react';
import {
  FormEvent,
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

type TypeOption = {
  key: string;
  label: string;
  color: string;
};

const DEFAULT_COLOR = '#AA9CFC';

type HierarchicalType = TypeOption & {
  depth: number;
  isLastSibling: boolean;
  ancestorContinuations: boolean[];
};

const buildHierarchicalTypes = (
  taxonomy: ReturnType<typeof selectDocumentTaxonomy>
): HierarchicalType[] => {
  const keys = Object.keys(taxonomy);
  const keySet = new Set(keys);
  const options: TypeOption[] = keys.map((key) => {
    const node = getAllNodeData(taxonomy, key);
    return { key, label: node.label, color: node.color };
  });
  const optionByKey = new Map(options.map((option) => [option.key, option]));
  const childrenByParent = new Map<string | null, string[]>();

  keys.forEach((key) => {
    const rawParent = taxonomy[key]?.parent ?? null;
    const parent =
      rawParent && rawParent !== key && keySet.has(rawParent)
        ? rawParent
        : null;
    const siblings = childrenByParent.get(parent) ?? [];
    siblings.push(key);
    childrenByParent.set(parent, siblings);
  });

  const rows: HierarchicalType[] = [];
  const visited = new Set<string>();

  const visit = (
    parentKey: string | null,
    depth: number,
    ancestorContinuations: boolean[]
  ) => {
    const children = childrenByParent.get(parentKey) ?? [];
    children.forEach((key, index) => {
      if (visited.has(key)) return;
      visited.add(key);
      const option = optionByKey.get(key);
      if (!option) return;
      const isLastSibling = index === children.length - 1;
      rows.push({
        ...option,
        depth,
        isLastSibling,
        ancestorContinuations,
      });
      visit(
        key,
        depth + 1,
        depth === 0 ? [] : [...ancestorContinuations, !isLastSibling]
      );
    });
  };

  visit(null, 0, []);

  keys.forEach((key) => {
    if (visited.has(key)) return;
    visited.add(key);
    const option = optionByKey.get(key);
    if (!option) return;
    rows.push({
      ...option,
      depth: 0,
      isLastSibling: true,
      ancestorContinuations: [],
    });
    visit(key, 1, []);
  });

  return rows;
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
  const [parent, setParent] = useState('');
  const [color, setColor] = useState(DEFAULT_COLOR);

  const types = useMemo<TypeOption[]>(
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

  const visibleTypes = useMemo<HierarchicalType[]>(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) {
      return buildHierarchicalTypes(taxonomy);
    }
    return types
      .filter(
        (type) =>
          type.label.toLowerCase().includes(normalizedQuery) ||
          type.key.toLowerCase().includes(normalizedQuery)
      )
      .map((type) => ({
        ...type,
        depth: 0,
        isLastSibling: true,
        ancestorContinuations: [],
      }));
  }, [types, taxonomy, query]);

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

  const key = newTypeName.trim();
  const exists =
    key !== '' &&
    Object.keys(taxonomy).some(
      (typeKey) => typeKey.toLowerCase() === key.toLowerCase()
    );
  const canCreateType = key !== '' && !exists;
  const shownColor = parent
    ? (ascend(taxonomy, parent) as ParentNode).color
    : color;

  const resetCreateTypeForm = useCallback(() => {
    setNewTypeName('');
    setParent('');
    setColor(DEFAULT_COLOR);
  }, []);

  const handleCancelCreateType = useCallback(() => {
    resetCreateTypeForm();
    setIsCreatingType(false);
  }, [resetCreateTypeForm]);

  const handleCreateType = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      if (!canCreateType) return;

      dispatch({
        type: 'addTaxonomyType',
        payload: {
          type: {
            key,
            label: key,
            color: shownColor,
            parent: parent || null,
          },
        },
      });
      addAnnotation(key);
    },
    [addAnnotation, canCreateType, dispatch, key, parent, shownColor]
  );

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
            <form onSubmit={handleCreateType} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="annotation-new-type-name"
                  className="text-sm font-medium text-foreground"
                >
                  {t('modals.addType.typeNameInput')}
                </label>
                <input
                  id="annotation-new-type-name"
                  type="text"
                  autoFocus
                  value={newTypeName}
                  onChange={(event) => setNewTypeName(event.target.value)}
                  placeholder={t('modals.addType.typeNamePlaceholder')}
                  aria-invalid={exists}
                  spellCheck="false"
                  className={cn(
                    'h-12 w-full rounded-lg bg-secondary px-4 text-base text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary',
                    exists && 'ring-2 ring-danger'
                  )}
                />
                {exists && (
                  <p role="alert" className="text-xs text-danger">
                    {t('modals.addType.alreadyExists')}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <label
                  id="annotation-new-type-parent-label"
                  className="text-sm font-medium text-foreground"
                >
                  {t('modals.addType.subClassOf')}
                </label>
                <Autocomplete
                  aria-labelledby="annotation-new-type-parent-label"
                  defaultItems={types}
                  selectedKey={parent || null}
                  onSelectionChange={(selectedKey) =>
                    setParent(selectedKey == null ? '' : String(selectedKey))
                  }
                  onClear={() => setParent('')}
                  isClearable
                  variant="flat"
                  size="lg"
                  placeholder={t('modals.addType.subtypePlaceholder')}
                  popoverProps={{ placement: 'bottom', shouldFlip: false }}
                  maxListboxHeight={192}
                  scrollShadowProps={{ hideScrollBar: false }}
                  classNames={{
                    base: 'w-full',
                    popoverContent: 'bg-popover text-popover-foreground',
                  }}
                  inputProps={{
                    classNames: {
                      inputWrapper:
                        'bg-secondary shadow-none data-[hover=true]:bg-secondary group-data-[focus=true]:bg-secondary group-data-[focus-visible=true]:ring-primary group-data-[focus-visible=true]:ring-offset-0',
                      input:
                        'text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none',
                    },
                  }}
                >
                  {(item) => (
                    <AutocompleteItem
                      key={item.key}
                      textValue={item.label}
                      className="px-2 py-1 data-[hover=true]:bg-secondary data-[selectable=true]:focus:bg-secondary data-[focus-visible=true]:outline-0"
                    >
                      <TypePill color={item.color}>{item.label}</TypePill>
                    </AutocompleteItem>
                  )}
                </Autocomplete>
              </div>
              <label className="flex items-center gap-3 text-sm font-medium text-foreground">
                {t('modals.addType.colorInput')}:
                <input
                  type="color"
                  value={shownColor}
                  disabled={!!parent}
                  onChange={(event) => setColor(event.target.value)}
                  aria-label={t('modals.addType.colorInput')}
                  className="h-7 w-12 cursor-pointer rounded-md border border-border bg-secondary p-0.5 disabled:cursor-not-allowed disabled:opacity-60"
                />
              </label>
              <div className="mt-1 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="flat"
                  onPress={handleCancelCreateType}
                >
                  {t('modals.addType.btnCancel')}
                </Button>
                <Button
                  type="submit"
                  color="primary"
                  isDisabled={!canCreateType}
                >
                  {t('modals.addType.btnConfirm')}
                </Button>
              </div>
            </form>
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
                    resetCreateTypeForm();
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
                      {type.depth > 0 &&
                        Array.from({ length: type.depth }, (_, columnIndex) => {
                          const isOwnConnector = columnIndex === type.depth - 1;
                          const hasAncestorContinuation =
                            !isOwnConnector &&
                            type.ancestorContinuations[columnIndex];
                          return (
                            <span
                              key={columnIndex}
                              aria-hidden="true"
                              className="relative block w-8 self-stretch"
                            >
                              {isOwnConnector ? (
                                <>
                                  <span
                                    className={cn(
                                      'absolute left-2 w-0.5 bg-border',
                                      type.isLastSibling
                                        ? '-top-1 h-[calc(50%+4px)]'
                                        : '-top-1 -bottom-2'
                                    )}
                                  />
                                  <span className="absolute left-2 top-1/2 h-0.5 w-5 bg-border" />
                                </>
                              ) : hasAncestorContinuation ? (
                                <span className="absolute -top-1 -bottom-2 left-2 w-0.5 bg-border" />
                              ) : null}
                            </span>
                          );
                        })}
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
