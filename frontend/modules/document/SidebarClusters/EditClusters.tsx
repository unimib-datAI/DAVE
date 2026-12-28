import { useText } from '@/components';
import { Checkbox } from '@/components/Checkbox';
import { FlatTreeObj, getAllNodeData } from '@/components/Tree';
import { cn } from '@/lib/utils';
import {
  Autocomplete,
  AutocompleteItem,
  AutocompleteSection,
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  addToast,
} from '@heroui/react';
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { css } from '@emotion/css';
import { ArrowLeftRight, GripVertical } from 'lucide-react';
import { darken, lighten } from 'polished';
import { Fragment, useEffect, useId, useMemo, useState } from 'react';
import {
  selectCurrentAnnotationSetName,
  selectDocumentTaxonomy,
  useDocumentDispatch,
  useSelector,
} from '../DocumentProvider/selectors';
import { ProcessedCluster } from '../DocumentProvider/types';

interface EditClustersProps {
  clusterGroups: {
    [key: string]: ProcessedCluster[];
  };
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

interface Item {
  id: string;
  content: string;
  fullText: string;
}

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const headingClass = (color: string) =>
  css`
    && {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      align-items: center;
      width: 100%;
      margin: 4px 0;
      padding: 4px 8px;
      border-radius: 6px;
      background: ${lighten(0.1, color)};
      border: 1px solid ${darken(0.05, color)};
      color: ${darken(0.5, color)};
      font-size: 14px;
      font-weight: 700;
      text-transform: uppercase;
    }
  `;

const highlightMention = (text: string, match: string, color: string) => {
  if (!match) return text;
  const matchRegex = RegExp(escapeRegExp(match), 'ig');
  const matches = Array.from(text.matchAll(matchRegex));

  return text.split(matchRegex).map((part, index, parts) => (
    <Fragment key={index}>
      {part}
      {index + 1 !== parts.length && (
        <mark
          style={{ backgroundColor: lighten(0.1, color) }}
          className="rounded px-0.5 text-inherit"
        >
          {matches[index]?.[0]}
        </mark>
      )}
    </Fragment>
  ));
};

type ClusterSelectProps = {
  labelledBy: string;
  selectedCluster: ProcessedCluster | null;
  onSelectCluster: (cluster: ProcessedCluster | null) => void;
  clusterGroups: Record<string, ProcessedCluster[]>;
  taxonomy: FlatTreeObj;
};

const ClusterSelect = ({
  labelledBy,
  selectedCluster,
  onSelectCluster,
  clusterGroups,
  taxonomy,
}: ClusterSelectProps) => {
  const t = useText('document');

  const sections = Object.entries(clusterGroups).map(([type, clusters]) => {
    const { label, color } = getAllNodeData(taxonomy, type);
    return (
      <AutocompleteSection
        key={type}
        title={label}
        classNames={{ heading: headingClass(color) }}
      >
        {[...clusters]
          .sort((a, b) => a.title.localeCompare(b.title))
          .map((cluster) => (
            <AutocompleteItem
              key={String(cluster.id)}
              textValue={cluster.title}
              className="px-2 py-1 text-sm text-foreground data-[hover=true]:bg-secondary data-[selectable=true]:focus:bg-secondary data-[focus-visible=true]:outline-0"
            >
              {cluster.title}
            </AutocompleteItem>
          ))}
      </AutocompleteSection>
    );
  });

  return (
    <Autocomplete
      aria-labelledby={labelledBy}
      selectedKey={selectedCluster ? String(selectedCluster.id) : null}
      onSelectionChange={(selectedKey) => {
        if (selectedKey == null) {
          onSelectCluster(null);
          return;
        }
        const found = Object.values(clusterGroups)
          .flat()
          .find((cluster) => String(cluster.id) === String(selectedKey));
        onSelectCluster(found ?? null);
      }}
      variant="flat"
      size="lg"
      isVirtualized={false}
      placeholder={t('selectCluster')}
      popoverProps={{ placement: 'bottom', shouldFlip: false }}
      maxListboxHeight={256}
      scrollShadowProps={{ isEnabled: false, hideScrollBar: false }}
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
      listboxProps={{
        emptyContent: t('leftSidebar.clustersContent.noResults'),
      }}
    >
      {sections}
    </Autocomplete>
  );
};

type MentionItemContentProps = {
  id: string;
  name: string;
  mentionText: string;
  color: string;
  isSelected: boolean;
  onCheckboxChange: (id: string) => void;
};

const MentionItemContent = ({
  id,
  name,
  mentionText,
  color,
  isSelected,
  onCheckboxChange,
}: MentionItemContentProps) => (
  <>
    <span
      className="flex shrink-0 items-center"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <Checkbox
        aria-label={name}
        isSelected={isSelected}
        onValueChange={() => onCheckboxChange(id)}
      />
    </span>
    <span className="min-w-0 flex-1 break-words text-sm leading-relaxed text-foreground">
      {highlightMention(mentionText, name, color)}
    </span>
    <GripVertical
      size={16}
      strokeWidth={2}
      aria-hidden="true"
      className="shrink-0 text-muted-foreground"
    />
  </>
);

const SortableMentionItem = ({
  id,
  name,
  mentionText,
  color,
  isSelected,
  onCheckboxChange,
}: MentionItemContentProps) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition: transition ?? undefined,
      }}
      {...attributes}
      {...listeners}
      className={cn(
        'mb-1.5 flex cursor-grab touch-none items-center gap-2.5 rounded-lg border bg-background px-3 py-2 last:mb-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        isSelected
          ? 'border-success-600 ring-2 ring-inset ring-success-600'
          : 'border-border',
        isDragging && 'opacity-60'
      )}
    >
      <MentionItemContent
        id={id}
        name={name}
        mentionText={mentionText}
        color={color}
        isSelected={isSelected}
        onCheckboxChange={onCheckboxChange}
      />
    </div>
  );
};

type MentionColumnProps = {
  title: string;
  count: number;
  color: string;
  items: Item[];
  selectedItems: Set<string>;
  onCheckboxChange: (id: string) => void;
  selectAll?: {
    label: string;
    onSelectAll: () => void;
  };
};

const MentionColumn = ({
  title,
  count,
  color,
  items,
  selectedItems,
  onCheckboxChange,
  selectAll,
}: MentionColumnProps) => (
  <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-secondary p-3">
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <span
          className="min-w-0 truncate text-sm font-semibold text-foreground"
          title={title}
        >
          {title}
        </span>
        <span className="shrink-0 text-sm font-medium text-muted-foreground">
          ({count})
        </span>
      </div>
      {selectAll && (
        <button
          type="button"
          onClick={selectAll.onSelectAll}
          className="shrink-0 cursor-pointer border-none bg-transparent p-0 text-sm font-semibold text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {selectAll.label}
        </button>
      )}
    </div>
    <div className="flex max-h-[32rem] min-h-24 flex-col overflow-y-auto overscroll-contain pr-1">
      <SortableContext items={items} strategy={rectSortingStrategy}>
        {items.map((item) => (
          <SortableMentionItem
            key={item.id}
            id={item.id}
            name={item.content}
            mentionText={item.fullText}
            color={color}
            isSelected={selectedItems.has(item.id)}
            onCheckboxChange={onCheckboxChange}
          />
        ))}
      </SortableContext>
    </div>
  </div>
);

const EditClusters = ({
  clusterGroups,
  isOpen,
  onOpenChange,
}: EditClustersProps) => {
  const [sourceCluster, setSourceCluster] = useState<ProcessedCluster | null>(
    null
  );
  const [active, setActive] = useState<Item[]>([]);
  const [dest, setDestCluster] = useState<ProcessedCluster | null>(null);
  const [sourceList, setSourceList] = useState<Item[]>([]);
  const [destList, setDestList] = useState<Item[]>([]);
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [movedEntities, setMovedEntities] = useState<number[]>([]);
  const [editedClusters, setEditedClusters] = useState(false);
  const taxonomy = useSelector(selectDocumentTaxonomy);
  const annSetName = useSelector(selectCurrentAnnotationSetName);
  const dispatch = useDocumentDispatch();
  const t = useText('document');
  const sourceLabelId = useId();
  const destinationLabelId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } })
  );

  const sourceColor = useMemo(
    () =>
      sourceCluster ? getAllNodeData(taxonomy, sourceCluster.type).color : '',
    [taxonomy, sourceCluster]
  );
  const destColor = useMemo(
    () => (dest ? getAllNodeData(taxonomy, dest.type).color : ''),
    [taxonomy, dest]
  );

  useEffect(() => {
    if (sourceCluster && dest) {
      const toItem = (mention: ProcessedCluster['mentions'][number]): Item => ({
        id: mention.id.toString(),
        content: mention.mention,
        fullText: mention.mentionText,
      });
      setSourceList(sourceCluster.mentions.map(toItem));
      setDestList(dest.mentions.map(toItem));
    }
  }, [sourceCluster, dest]);

  function handleCheckboxChange(id: string) {
    setSelectedItems((prev) => {
      const newSelectedItems = new Set(prev);
      if (newSelectedItems.has(id)) {
        newSelectedItems.delete(id);
      } else {
        newSelectedItems.add(id);
      }
      return newSelectedItems;
    });
  }

  function handleSelectAll() {
    if (selectedItems.size === sourceList.length) {
      setSelectedItems(new Set());
    } else {
      const allIds = sourceList.map((item) => item.id);
      setSelectedItems(new Set(allIds));
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active: dragged, over } = event;
    setActive([]);
    if (!over || over.id === dragged.id) return;

    const activeList = sourceList.some((item) => item.id === dragged.id)
      ? 'sourceList'
      : 'destList';
    const overList = sourceList.some((item) => item.id === over.id)
      ? 'sourceList'
      : 'destList';

    if (activeList === overList) {
      const list = activeList === 'sourceList' ? sourceList : destList;
      const setList = activeList === 'sourceList' ? setSourceList : setDestList;
      const oldIndex = list.findIndex((item) => item.id === dragged.id);
      const newIndex = list.findIndex((item) => item.id === over.id);
      if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
        setList(arrayMove(list, oldIndex, newIndex));
      }
      return;
    }

    const source = activeList === 'sourceList' ? sourceList : destList;
    const setSource = activeList === 'sourceList' ? setSourceList : setDestList;
    const destinationList = overList === 'sourceList' ? sourceList : destList;
    const setDestinationList =
      overList === 'sourceList' ? setSourceList : setDestList;
    let didMove = false;

    if (selectedItems.size > 0) {
      const selectedItemsArray = Array.from(selectedItems);
      const moved = source.filter((item) =>
        selectedItemsArray.includes(item.id)
      );

      if (moved.length > 0) {
        didMove = true;
        setSource(
          source.filter((item) => !selectedItemsArray.includes(item.id))
        );
        setDestinationList([...destinationList, ...moved]);
        setMovedEntities((prev) => [
          ...prev,
          ...moved.map((item) => Number(item.id.valueOf())),
        ]);
      }
    } else {
      const moved = source.find((item) => item.id === dragged.id);
      if (moved) {
        didMove = true;
        setSource(source.filter((item) => item.id !== dragged.id));
        setDestinationList([...destinationList, moved]);
        setMovedEntities((prev) => [...prev, Number(dragged.id.valueOf())]);
      }
    }

    if (didMove) {
      setEditedClusters(true);
    }
  }

  function handleDragStart(event: DragStartEvent) {
    const { active: dragged } = event;
    const activeList = sourceList.find((item) => item.id === dragged.id)
      ? 'sourceList'
      : 'destList';

    if (selectedItems.size > 0) {
      const list = activeList === 'sourceList' ? sourceList : destList;
      const selectedItemsArray = Array.from(selectedItems);
      const activeItems = selectedItemsArray
        .map((id) => list.find((item) => item.id === id))
        .filter((item) => item !== undefined);
      setActive(activeItems);
    } else {
      const list = activeList === 'sourceList' ? sourceList : destList;
      const item = list.find((item) => item.id === dragged.id);
      if (item) setActive([item]);
      else setActive([]);
    }
  }

  const resetState = () => {
    setSourceCluster(null);
    setDestCluster(null);
    setSourceList([]);
    setDestList([]);
    setSelectedItems(new Set());
    setMovedEntities([]);
    setEditedClusters(false);
    setActive([]);
  };

  function handleSave() {
    if (!sourceCluster || !dest || !annSetName) return;
    dispatch({
      type: 'moveEntities',
      payload: {
        entities: Array.from(new Set(movedEntities)),
        sourceCluster: sourceCluster.id,
        destinationCluster: dest.id,
        annotationSet: annSetName,
      },
    });
    addToast({
      title: t('clustersUpdated'),
      color: 'success',
    });
    resetState();
    onOpenChange(false);
  }

  const handleSwapClusters = () => {
    if (!sourceCluster && !dest) return;
    setSourceCluster(dest);
    setDestCluster(sourceCluster);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => onOpenChange(false)}
      size="5xl"
      scrollBehavior="inside"
      classNames={{ base: 'rounded-xl bg-background text-foreground' }}
    >
      <ModalContent>
        {() => (
          <>
            <ModalHeader className="flex-col items-start gap-1 px-8 pb-2 pt-8">
              <h2 className="text-2xl font-semibold leading-tight text-foreground">
                {t('leftSidebar.clustersContent.moveMentions')}
              </h2>
            </ModalHeader>
            <ModalBody className="gap-5 px-8 py-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)] sm:items-end sm:gap-0">
                <div className="flex flex-col gap-1.5">
                  <label
                    id={sourceLabelId}
                    className="text-sm font-medium text-foreground"
                  >
                    {t('sourceCluster')}
                  </label>
                  <ClusterSelect
                    labelledBy={sourceLabelId}
                    selectedCluster={sourceCluster}
                    onSelectCluster={setSourceCluster}
                    clusterGroups={clusterGroups}
                    taxonomy={taxonomy}
                  />
                </div>
                <button
                  type="button"
                  title={t('swapClusters')}
                  aria-label={t('swapClusters')}
                  disabled={!sourceCluster && !dest}
                  onClick={handleSwapClusters}
                  className="inline-flex h-12 w-12 shrink-0 items-center justify-center justify-self-center rounded-lg bg-transparent text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
                >
                  <ArrowLeftRight
                    size={18}
                    strokeWidth={2.25}
                    aria-hidden="true"
                  />
                </button>
                <div className="flex flex-col gap-1.5">
                  <label
                    id={destinationLabelId}
                    className="text-sm font-medium text-foreground"
                  >
                    {t('destinationCluster')}
                  </label>
                  <ClusterSelect
                    labelledBy={destinationLabelId}
                    selectedCluster={dest}
                    onSelectCluster={setDestCluster}
                    clusterGroups={clusterGroups}
                    taxonomy={taxonomy}
                  />
                </div>
              </div>
              {(sourceList.length > 0 || destList.length > 0) && (
                <DndContext
                  sensors={sensors}
                  onDragStart={handleDragStart}
                  collisionDetection={closestCorners}
                  onDragEnd={handleDragEnd}
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-x-20">
                    <MentionColumn
                      title={sourceCluster?.title ?? t('sourceCluster')}
                      count={sourceList.length}
                      color={sourceColor}
                      items={sourceList}
                      selectedItems={selectedItems}
                      onCheckboxChange={handleCheckboxChange}
                      selectAll={{
                        label: t('selectAll'),
                        onSelectAll: handleSelectAll,
                      }}
                    />
                    <MentionColumn
                      title={dest?.title ?? t('destinationCluster')}
                      count={destList.length}
                      color={destColor}
                      items={destList}
                      selectedItems={selectedItems}
                      onCheckboxChange={handleCheckboxChange}
                    />
                  </div>
                  <DragOverlay>
                    {active.length > 0 && (
                      <div className="flex flex-col">
                        {active.map((activeItem) => (
                          <div
                            key={activeItem.id}
                            className={cn(
                              'mb-1.5 flex items-center gap-2.5 rounded-lg border bg-background px-3 py-2 shadow-md last:mb-0',
                              selectedItems.has(activeItem.id)
                                ? 'border-success-600 ring-2 ring-inset ring-success-600'
                                : 'border-border'
                            )}
                          >
                            <MentionItemContent
                              id={activeItem.id}
                              name={activeItem.content}
                              mentionText={activeItem.fullText}
                              color={
                                sourceList.some(
                                  (item) => item.id === activeItem.id
                                )
                                  ? sourceColor
                                  : destColor
                              }
                              isSelected={selectedItems.has(activeItem.id)}
                              onCheckboxChange={handleCheckboxChange}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </DragOverlay>
                </DndContext>
              )}
            </ModalBody>
            <ModalFooter className="gap-2 px-8 pb-8 pt-4">
              <Button
                type="button"
                variant="flat"
                radius="sm"
                className="h-10 bg-secondary px-5 text-sm font-medium text-primary"
                onPress={() => onOpenChange(false)}
              >
                {t('cancel')}
              </Button>
              <Button
                type="button"
                color="primary"
                radius="sm"
                className="h-10 px-5 text-sm font-medium"
                isDisabled={!editedClusters || !sourceCluster || !dest}
                onPress={handleSave}
              >
                {t('save')}
              </Button>
            </ModalFooter>
          </>
        )}
      </ModalContent>
    </Modal>
  );
};

export default EditClusters;
