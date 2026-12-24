import { ReactNode, useEffect, useMemo, useState } from 'react';
import { useAtom } from 'jotai';
import {
  addToast,
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Select,
  SelectItem,
} from '@heroui/react';
import {
  closestCenter,
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import { activeCollectionAtom, collectionsAtom, Collection } from '@/atoms/collection';
import { useText } from '@/components/TranslationProvider';
import { assignTypeColors, stableTypeColor } from '@/lib/typeColors';
import { isAuthDisabled } from '@/utils/auth';
import { useContext as useTrpcContext, useMutation } from '@/utils/trpc';

type CollectionWithTypes = Collection & {
  collectionTypes?: string[];
};

type CollectionConfigModalProps = {
  isOpen: boolean;
  collection: Collection | null;
  token?: string;
  onClose: () => void;
};

type SortableTypeItemProps = {
  id: string;
  children: ReactNode;
};

const SortableTypeItem = ({ id, children }: SortableTypeItemProps) => {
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
        transition,
      }}
      className={`flex items-center gap-2 rounded-md border border-border bg-secondary/60 px-2 py-1.5 ${
        isDragging ? 'opacity-80' : ''
      }`}
    >
      <span
        className="flex cursor-grab touch-none items-center text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        {...attributes}
        {...listeners}
      >
        <GripVertical size={14} aria-hidden="true" />
      </span>
      {children}
    </div>
  );
};

const CollectionConfigModal = ({
  isOpen,
  collection,
  token,
  onClose,
}: CollectionConfigModalProps) => {
  const t = useText('collections');
  const authDisabled = isAuthDisabled();
  const trpcContext = useTrpcContext();
  const [collections, setCollections] = useAtom(collectionsAtom);
  const [activeCollection, setActiveCollection] = useAtom(
    activeCollectionAtom
  );

  const [typesToHide, setTypesToHide] = useState<string[]>([]);
  const [typesOrder, setTypesOrder] = useState<string[]>([]);
  const [typeColors, setTypeColors] = useState<Record<string, string>>({});

  const sourceCollection = collection
    ? ((collections.find((c) => c.id === collection.id) as
        | CollectionWithTypes
        | undefined) ?? (collection as CollectionWithTypes))
    : null;
  const availableTypes = Array.isArray(sourceCollection?.collectionTypes)
    ? sourceCollection.collectionTypes
    : [];

  const generatedTypeColors = useMemo(
    () => assignTypeColors(typesOrder, typeColors),
    [typesOrder, typeColors]
  );

  const effectiveTypeColor = (type: string) =>
    typeColors[type] ?? generatedTypeColors[type] ?? stableTypeColor(type);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const updateMutation = useMutation(['collection.update']);

  useEffect(() => {
    if (!isOpen || !collection) return;

    const current =
      (collections.find((c) => c.id === collection.id) as
        | CollectionWithTypes
        | undefined) ?? (collection as CollectionWithTypes);
    const allTypes = Array.isArray(current.collectionTypes)
      ? current.collectionTypes
      : [];
    const savedTypesToHide = Array.isArray(current.config?.typesToHide)
      ? current.config.typesToHide
      : [];
    const savedOrder = Array.isArray(current.config?.typesOrder)
      ? current.config.typesOrder
      : [];

    setTypesToHide(savedTypesToHide);
    setTypesOrder(
      savedOrder.length > 0
        ? [
            ...savedOrder.filter((type) => allTypes.includes(type)),
            ...allTypes.filter((type) => !savedOrder.includes(type)),
          ]
        : [...allTypes]
    );
    setTypeColors({ ...(current.config?.typeColors ?? {}) });
  }, [isOpen, collection, collections]);

  const handleClose = () => {
    if (!updateMutation.isLoading) onClose();
  };

  const handleSave = async () => {
    if (!collection || updateMutation.isLoading) return;

    try {
      await updateMutation.mutateAsync({
        id: collection.id,
        config: {
          typesToHide,
          typesOrder,
          typeColors,
        },
        token: authDisabled ? undefined : token,
      });

      const updatedConfig = {
        ...(collection.config ?? { typesToHide: [] }),
        typesToHide,
        typesOrder,
        typeColors,
      };

      setCollections((previous) =>
        previous.map((item) =>
          item.id === collection.id
            ? {
                ...item,
                config: {
                  ...(item.config ?? { typesToHide: [] }),
                  typesToHide,
                  typesOrder,
                  typeColors,
                },
              }
            : item
        )
      );

      if (activeCollection?.id === collection.id) {
        setActiveCollection({
          ...activeCollection,
          config: updatedConfig,
        });
      }

      try {
        trpcContext.invalidateQueries(['collection.getAll', { token }]);
        trpcContext.invalidateQueries([
          'collection.getById',
          { id: collection.id, token },
        ]);
      } catch {
        // Refreshing the list is optional; local atoms are already updated.
      }

      addToast({
        title: t('typesSaved'),
        color: 'success',
      });
      onClose();
    } catch (error) {
      console.error('Failed to update collection via TRPC', error);
      addToast({
        title: t('errorSavingTypes'),
        color: 'danger',
      });
    }
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setTypesOrder((oldOrder) => {
      const fromIndex = oldOrder.indexOf(String(active.id));
      const toIndex = oldOrder.indexOf(String(over.id));
      if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) {
        return oldOrder;
      }
      return arrayMove(oldOrder, fromIndex, toIndex);
    });
  };

  const handleResetColor = (type: string) => {
    setTypeColors((previous) => {
      const { [type]: _removed, ...rest } = previous;
      return rest;
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      size="2xl"
      isDismissable={!updateMutation.isLoading}
      isKeyboardDismissDisabled={updateMutation.isLoading}
      classNames={{
        base: 'rounded-xl bg-background text-foreground',
      }}
    >
      <ModalContent>
        {() => (
          <>
            <ModalHeader className="flex-col items-start gap-1 px-8 pb-2 pt-8">
              <h2 className="text-2xl font-semibold leading-tight text-foreground">
                {t('editCollectionConfig')}
              </h2>
            </ModalHeader>
            <ModalBody className="gap-5 px-8 py-4">
              <div>
                <label
                  htmlFor="collection-types-to-hide"
                  className="mb-2 block text-sm font-medium text-foreground"
                >
                  {t('typesToHide')}
                </label>
                <Select
                  id="collection-types-to-hide"
                  aria-label={t('typesToHide')}
                  selectionMode="multiple"
                  placeholder={t('selectTypes')}
                  selectedKeys={new Set(typesToHide)}
                  onSelectionChange={(keys) => {
                    if (keys === 'all') {
                      setTypesToHide(availableTypes);
                    } else {
                      setTypesToHide(Array.from(keys).map(String));
                    }
                  }}
                  radius="sm"
                  className="w-full"
                  isDisabled={updateMutation.isLoading}
                >
                  {availableTypes.map((type) => (
                    <SelectItem key={type}>{type}</SelectItem>
                  ))}
                </Select>
              </div>

              <div className="my-1 h-px bg-border" />

              <div>
                <p className="mb-2 text-sm font-medium text-foreground">
                  {t('typesOrder')}
                </p>
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext
                    items={typesOrder}
                    strategy={verticalListSortingStrategy}
                  >
                    {typesOrder.map((type) => (
                      <div key={type} className="mb-1.5 last:mb-0">
                        <SortableTypeItem id={type}>
                          <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                            {type}
                          </span>
                          <input
                            type="color"
                            aria-label={`${type} color`}
                            value={effectiveTypeColor(type)}
                            onChange={(event) =>
                              setTypeColors((previous) => ({
                                ...previous,
                                [type]: event.target.value,
                              }))
                            }
                            className="h-7 w-7 cursor-pointer rounded border border-border bg-transparent p-0"
                          />
                          <button
                            type="button"
                            onClick={() => handleResetColor(type)}
                            disabled={!typeColors[type]}
                            className="text-xs text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {t('resetColor')}
                          </button>
                        </SortableTypeItem>
                      </div>
                    ))}
                  </SortableContext>
                </DndContext>
                <p className="mt-2 text-xs text-muted-foreground">
                  {t('typeColorsHint')}
                </p>
              </div>
            </ModalBody>
            <ModalFooter className="gap-2 px-8 pb-8 pt-4">
              <Button
                type="button"
                variant="flat"
                radius="sm"
                className="h-10 bg-secondary px-5 text-sm font-medium text-primary"
                isDisabled={updateMutation.isLoading}
                onPress={handleClose}
              >
                {t('cancel')}
              </Button>
              <Button
                type="button"
                color="primary"
                radius="sm"
                className="h-10 px-5 text-sm font-medium"
                isLoading={updateMutation.isLoading}
                onPress={handleSave}
              >
                {t('update')}
              </Button>
            </ModalFooter>
          </>
        )}
      </ModalContent>
    </Modal>
  );
};

export default CollectionConfigModal;
