import { useText } from '@/components';
import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@heroui/react';

export type DeleteAnnotationTypeTarget = {
  key: string;
  label: string;
};

type DeleteAnnotationTypeModalProps = {
  target: DeleteAnnotationTypeTarget | null;
  documentName: string;
  onClose: () => void;
  onConfirm: (key: string) => void;
};

const DeleteAnnotationTypeModal = ({
  target,
  documentName,
  onClose,
  onConfirm,
}: DeleteAnnotationTypeModalProps) => {
  const t = useText('document');

  return (
    <Modal
      isOpen={!!target}
      onClose={onClose}
      size="lg"
      hideCloseButton
      classNames={{
        base: 'rounded-xl bg-background text-foreground',
      }}
    >
      <ModalContent>
        {() =>
          target && (
            <>
              <ModalHeader className="flex-col items-start gap-1 px-8 pb-2 pt-8">
                <h2 className="text-2xl font-semibold leading-tight text-foreground">
                  {t('modals.deleteType.title', { name: target.label })}
                </h2>
              </ModalHeader>
              <ModalBody className="px-8 py-4">
                <p className="text-base leading-relaxed text-foreground">
                  {t('modals.deleteType.description', {
                    name: target.label,
                    document: documentName,
                  })}
                </p>
              </ModalBody>
              <ModalFooter className="gap-2 px-8 pb-8 pt-4">
                <Button
                  type="button"
                  variant="flat"
                  radius="sm"
                  className="h-10 bg-secondary px-5 text-sm font-medium text-primary"
                  onPress={onClose}
                >
                  {t('modals.deleteType.btnCancel')}
                </Button>
                <Button
                  type="button"
                  color="danger"
                  radius="sm"
                  className="h-10 px-5 text-sm font-medium"
                  onPress={() => {
                    onConfirm(target.key);
                    onClose();
                  }}
                >
                  {t('modals.deleteType.btnConfirm')}
                </Button>
              </ModalFooter>
            </>
          )
        }
      </ModalContent>
    </Modal>
  );
};

export default DeleteAnnotationTypeModal;
