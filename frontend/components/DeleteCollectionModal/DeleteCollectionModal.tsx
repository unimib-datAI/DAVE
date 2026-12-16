import { FormEvent, useEffect, useState } from 'react';
import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@heroui/react';
import { Collection } from '@/atoms/collection';
import { useText } from '@/components/TranslationProvider';
import { useMutation } from '@/utils/trpc';
import { isAuthDisabled } from '@/utils/auth';

type DeleteCollectionModalProps = {
  collection: Collection | null;
  token?: string;
  onClose: () => void;
  onDeleted: () => void;
};

const DeleteCollectionModal = ({
  collection,
  token,
  onClose,
  onDeleted,
}: DeleteCollectionModalProps) => {
  const t = useText('collections');
  const authDisabled = isAuthDisabled();
  const [target, setTarget] = useState<Collection | null>(collection);
  const [confirmText, setConfirmText] = useState('');

  const deleteMutation = useMutation(['collection.delete'], {
    onSuccess: () => {
      onDeleted();
      onClose();
    },
    onError: (err: any) => {
      console.warn('[collection.delete] error', err);
    },
  });

  useEffect(() => {
    if (collection) {
      setTarget(collection);
      setConfirmText('');
    }
  }, [collection?.id]);

  const canConfirm =
    !!target && confirmText === target.name && !deleteMutation.isLoading;

  const handleDelete = () => {
    if (!target || !canConfirm) return;
    deleteMutation.mutate({
      id: target.id,
      token: authDisabled ? undefined : token,
    });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    handleDelete();
  };

  return (
    <Modal
      isOpen={!!collection}
      onClose={onClose}
      size="2xl"
      hideCloseButton
      classNames={{
        base: 'rounded-xl bg-background text-foreground',
      }}
    >
      <ModalContent>
        {() =>
          target && (
            <form onSubmit={handleSubmit}>
              <ModalHeader className="flex-col items-start gap-1 px-8 pb-2 pt-8">
                <h2 className="text-2xl font-semibold leading-tight text-foreground">
                  {t('deleteModalTitle', { name: target.name })}
                </h2>
              </ModalHeader>
              <ModalBody className="gap-6 px-8 py-4">
                <p className="text-base leading-relaxed text-foreground">
                  {t('deleteModalWarning', { name: target.name })}
                </p>
                <input
                  id="delete-collection-confirm-input"
                  type="text"
                  autoFocus
                  autoComplete="off"
                  value={confirmText}
                  onChange={(event) => setConfirmText(event.target.value)}
                  placeholder={t('typeToConfirmPlaceholder')}
                  aria-label={t('typeToConfirmPlaceholder')}
                  className="h-12 w-full rounded-md bg-secondary px-4 text-base text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary"
                />
              </ModalBody>
              {deleteMutation.isError && (
                <p role="alert" className="px-8 pb-2 text-sm text-destructive">
                  {t('deleteError')}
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
                  isDisabled={!canConfirm}
                  onPress={handleDelete}
                >
                  {t('confirm')}
                </Button>
              </ModalFooter>
            </form>
          )
        }
      </ModalContent>
    </Modal>
  );
};

export default DeleteCollectionModal;
