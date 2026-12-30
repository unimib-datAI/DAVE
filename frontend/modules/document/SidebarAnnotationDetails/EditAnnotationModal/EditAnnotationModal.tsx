import { useText } from '@/components';
import { Modal, ModalContent, ModalHeader } from '@heroui/react';
import {
  selectCurrentEntity,
  useSelector,
} from '../../DocumentProvider/selectors';
import EditAnnotationForm from './EditAnnotationForm';

type EditModalProps = {
  setVisible: (value: boolean) => void;
  open?: boolean;
  onClose?: () => void;
  onOpenChange?: (isOpen: boolean) => void;
};

const EditAnnotationModal = ({
  open,
  onClose,
  onOpenChange,
}: EditModalProps) => {
  const t = useText('document');
  const annotation = useSelector(selectCurrentEntity);

  if (!annotation) return null;

  return (
    <Modal
      size="2xl"
      scrollBehavior="inside"
      aria-labelledby="edit-entity-modal"
      isOpen={open ?? false}
      onClose={onClose}
      onOpenChange={onOpenChange}
      isDismissable
      isKeyboardDismissDisabled={false}
      classNames={{
        base: 'max-w-[610px] rounded-xl bg-background text-foreground',
        closeButton: 'right-6 top-6 text-foreground',
        wrapper: 'z-[1001]',
        backdrop: 'z-[1001]',
      }}
    >
      <ModalContent>
        {() => (
          <>
            <ModalHeader className="flex-col items-start gap-1.5 px-8 pb-2 pt-8">
              <h2 className="text-2xl font-semibold leading-tight text-foreground">
                {t('modals.editAnnotation.title')}
              </h2>
              <p className="max-w-[480px] text-sm font-normal leading-snug text-muted-foreground">
                {t('modals.editAnnotation.description')}
              </p>
            </ModalHeader>
            <EditAnnotationForm annotation={annotation} />
          </>
        )}
      </ModalContent>
    </Modal>
  );
};

export default EditAnnotationModal;
