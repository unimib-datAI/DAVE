import { useText } from '@/components';
import { Modal, ModalBody, ModalContent, ModalHeader } from '@heroui/react';
import AddAnnotationTypeForm, {
  NewAnnotationType,
} from './AddAnnotationTypeForm';

type AddAnnotationTypeModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onTypeCreated: (type: NewAnnotationType) => void;
};

const AddAnnotationTypeModal = ({
  isOpen,
  onClose,
  onTypeCreated,
}: AddAnnotationTypeModalProps) => {
  const t = useText('document');

  return (
    <Modal isOpen={isOpen} onClose={onClose}>
      <ModalContent>
        <ModalHeader className="flex-col items-start gap-1 px-6 pb-2 pt-6">
          <h2 className="text-2xl font-semibold leading-tight text-foreground">
            {t('modals.addType.title')}
          </h2>
          <p className="text-sm font-normal leading-snug text-muted-foreground">
            {t('modals.addType.description')}
          </p>
        </ModalHeader>
        <ModalBody className="px-6 pb-6 pt-4">
          <AddAnnotationTypeForm
            onCancel={onClose}
            onSubmit={(type) => {
              onTypeCreated(type);
              onClose();
            }}
          />
        </ModalBody>
      </ModalContent>
    </Modal>
  );
};

export default AddAnnotationTypeModal;
