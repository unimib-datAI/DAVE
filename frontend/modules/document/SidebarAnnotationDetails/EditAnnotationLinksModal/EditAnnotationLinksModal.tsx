import { useText } from '@/components';
import { Modal, ModalContent, ModalHeader } from '@heroui/react';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import {
  selectCurrentEntity,
  useSelector,
} from '../../DocumentProvider/selectors';
import AddLinkPanel from './AddLinkPanel';
import AnnotationLinksPanel from './AnnotationLinksPanel';

type EditModalProps = {
  setVisible: (value: boolean) => void;
  open?: boolean;
  onClose?: () => void;
  onOpenChange?: (isOpen: boolean) => void;
};

const EditAnnotationLinksModal = ({
  open,
  onClose,
  onOpenChange,
}: EditModalProps) => {
  const t = useText('document');
  const annotation = useSelector(selectCurrentEntity);
  const [isAddingLink, setIsAddingLink] = useState(false);

  useEffect(() => {
    if (!open) setIsAddingLink(false);
  }, [open]);

  useEffect(() => {
    setIsAddingLink(false);
  }, [annotation?.id]);

  if (!annotation) return null;

  const closeAddLinkForm = () => setIsAddingLink(false);

  const handleModalClose = () => {
    if (isAddingLink) {
      closeAddLinkForm();
      return;
    }
    onClose?.();
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && isAddingLink) {
      closeAddLinkForm();
      return;
    }
    onOpenChange?.(nextOpen);
  };

  return (
    <Modal
      size="2xl"
      scrollBehavior="inside"
      aria-labelledby="edit-entity-modal"
      isOpen={open ?? false}
      onClose={handleModalClose}
      onOpenChange={handleOpenChange}
      isDismissable
      isKeyboardDismissDisabled={false}
      classNames={{
        base: 'w-auto max-w-none overflow-hidden rounded-xl bg-background text-foreground',
        closeButton: 'right-6 top-6 z-20 text-foreground',
        wrapper: 'z-[1001]',
        backdrop: 'z-[1001]',
      }}
    >
      <ModalContent>
        {() => (
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <div className="relative flex w-[610px] shrink-0 flex-col">
              <div
                className="flex min-h-0 flex-1 flex-col"
                aria-hidden={isAddingLink}
                inert={isAddingLink}
              >
                <ModalHeader className="flex-col items-start gap-1.5 px-8 pb-2 pt-8">
                  <h2 className="text-2xl font-semibold leading-tight text-foreground">
                    {t('modals.editAnnotation.title')}
                  </h2>
                  <p className="max-w-[480px] text-sm font-normal leading-snug text-muted-foreground">
                    {t('modals.editAnnotation.description')}
                  </p>
                </ModalHeader>
                <AnnotationLinksPanel
                  annotation={annotation}
                  onAddLink={() => setIsAddingLink(true)}
                />
              </div>
              {isAddingLink && (
                <button
                  type="button"
                  aria-label={t('modals.editAnnotation.btnCancel')}
                  onClick={closeAddLinkForm}
                  className="absolute inset-0 z-10 animate-in cursor-pointer bg-secondary opacity-70 fade-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                />
              )}
            </div>
            <AnimatePresence initial={false}>
              {isAddingLink && (
                <motion.div
                  key="add-link-panel"
                  initial={{ width: 0 }}
                  animate={{
                    width: 420,
                    transition: { duration: 0.18, ease: 'easeOut' },
                  }}
                  exit={{
                    width: 0,
                    transition: { duration: 0.18, ease: 'easeOut' },
                  }}
                  className="flex shrink-0 overflow-hidden"
                >
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{
                      opacity: 1,
                      transition: {
                        duration: 0.08,
                        ease: 'easeOut',
                        delay: 0.12,
                      },
                    }}
                    exit={{
                      opacity: 0,
                      transition: { duration: 0.08, ease: 'easeOut' },
                    }}
                    className="flex shrink-0"
                  >
                    <AddLinkPanel
                      annotation={annotation}
                      onClose={closeAddLinkForm}
                    />
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </ModalContent>
    </Modal>
  );
};

export default EditAnnotationLinksModal;
