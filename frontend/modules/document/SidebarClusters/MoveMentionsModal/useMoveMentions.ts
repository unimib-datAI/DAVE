import { useText } from '@/components';
import { getAllNodeData } from '@/components/Tree';
import {
  DragEndEvent,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import { addToast } from '@heroui/react';
import { useEffect, useId, useMemo, useState } from 'react';
import {
  selectCurrentAnnotationSetName,
  selectDocumentTaxonomy,
  useDocumentDispatch,
  useSelector,
} from '../../DocumentProvider/selectors';
import { ProcessedCluster } from '../../DocumentProvider/types';
import { MentionItem } from './types';

type UseMoveMentionsOptions = {
  onOpenChange: (isOpen: boolean) => void;
};

export const useMoveMentions = ({ onOpenChange }: UseMoveMentionsOptions) => {
  const [sourceCluster, setSourceCluster] = useState<ProcessedCluster | null>(
    null
  );
  const [active, setActive] = useState<MentionItem[]>([]);
  const [dest, setDestCluster] = useState<ProcessedCluster | null>(null);
  const [sourceList, setSourceList] = useState<MentionItem[]>([]);
  const [destList, setDestList] = useState<MentionItem[]>([]);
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
      const toItem = (
        mention: ProcessedCluster['mentions'][number]
      ): MentionItem => ({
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

  return {
    sourceCluster,
    dest,
    sourceList,
    destList,
    active,
    selectedItems,
    sourceColor,
    destColor,
    sensors,
    editedClusters,
    sourceLabelId,
    destinationLabelId,
    taxonomy,
    setSourceCluster,
    setDestCluster,
    handleCheckboxChange,
    handleSelectAll,
    handleDragStart,
    handleDragEnd,
    handleSave,
    handleSwapClusters,
  };
};
