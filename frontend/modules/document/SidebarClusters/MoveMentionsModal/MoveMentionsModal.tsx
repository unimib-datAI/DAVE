import { useText } from '@/components';
import { cn } from '@/lib/utils';
import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@heroui/react';
import { DndContext, DragOverlay, closestCorners } from '@dnd-kit/core';
import { ArrowLeftRight } from 'lucide-react';
import MentionClusterSelect from './MentionClusterSelect';
import MentionColumn from './MentionColumn';
import { MentionItemContent } from './MentionItem';
import { MoveMentionsModalProps } from './types';
import { useMoveMentions } from './useMoveMentions';

const MoveMentionsModal = ({
  clusterGroups,
  isOpen,
  onOpenChange,
}: MoveMentionsModalProps) => {
  const t = useText('document');
  const {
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
  } = useMoveMentions({ onOpenChange });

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
                  <MentionClusterSelect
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
                  <MentionClusterSelect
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

export default MoveMentionsModal;
