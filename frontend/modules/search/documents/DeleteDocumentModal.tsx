import { useEffect, useState } from 'react';
import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@heroui/react';
import { FacetedQueryHit } from '@/server/routers/search';
import { useText } from '@/components/TranslationProvider';
import { useMutation } from '@/utils/trpc';

type DeleteDocumentModalProps = {
  document: FacetedQueryHit | null;
  collectionId?: string;
  onClose: () => void;
  onDeleted: (document: FacetedQueryHit) => void;
};

const DeleteDocumentModal = ({
  document,
  collectionId,
  onClose,
  onDeleted,
}: DeleteDocumentModalProps) => {
  const t = useText('collections');
  const [target, setTarget] = useState<FacetedQueryHit | null>(document);

  const deleteMutation = useMutation(['document.deleteDocument'], {
    onSuccess: () => {
      if (target) onDeleted(target);
      onClose();
    },
    onError: (err: any) => {
      console.warn('[document.deleteDocument] error', err);
    },
  });

  useEffect(() => {
    if (document) setTarget(document);
  }, [document?._id]);

  const handleDelete = () => {
    if (!target || deleteMutation.isLoading) return;
    deleteMutation.mutate({
      docId: String(target.id),
      collectionId,
    });
  };

  return (
    <Modal
      isOpen={!!document}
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
                  {t('deleteDocumentTitle')}
                </h2>
              </ModalHeader>
              <ModalBody className="px-8 py-4">
                <p className="text-base leading-relaxed text-foreground">
                  {t('deleteDocumentBody', { name: target.name })}
                </p>
              </ModalBody>
              {deleteMutation.isError && (
                <p role="alert" className="px-8 pb-2 text-sm text-destructive">
                  {t('deleteDocumentError')}
                </p>
              )}
              <ModalFooter className="gap-2 px-8 pb-8 pt-4">
                <Button
                  type="button"
                  variant="flat"
                  radius="sm"
                  className="h-10 bg-secondary px-5 text-sm font-medium text-primary"
                  onPress={onClose}
                >
                  {t('cancel')}
                </Button>
                <Button
                  type="button"
                  color="danger"
                  radius="sm"
                  className="h-10 px-5 text-sm font-medium"
                  isDisabled={deleteMutation.isLoading}
                  onPress={handleDelete}
                >
                  {t('confirm')}
                </Button>
              </ModalFooter>
            </>
          )
        }
      </ModalContent>
    </Modal>
  );
};

export default DeleteDocumentModal;
