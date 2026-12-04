import { useText } from '@/components';
import {
  Button,
  Input,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@heroui/react';
import styled from '@emotion/styled';
import { FormEvent, useState } from 'react';
import { useSession } from 'next-auth/react';
import { message } from 'antd';
import { useContext as useTrpcContext, useMutation } from '@/utils/trpc';
import { isStorableTypeKey } from '@/lib/typeColors';
import {
  selectDocumentTaxonomy,
  useDocumentContext,
  useDocumentDispatch,
  useSelector,
} from '../DocumentProvider/selectors';
import { ascend, ParentNode } from '../../../components/Tree';

const DEFAULT_COLOR = '#AA9CFC';

const Field = styled.label({
  display: 'flex',
  alignItems: 'center',
  gap: '10px',
  fontSize: '14px',
  '> select': {
    flex: 1,
    padding: '8px',
    borderRadius: '8px',
    border: '1px solid #e5e7eb',
    background: '#fff',
  },
});

/**
 * Form to add an annotation type
 */
const Form = ({ onClose }: { onClose: () => void }) => {
  const t = useText('document');
  const taxonomy = useSelector(selectDocumentTaxonomy);
  const dispatch = useDocumentDispatch();
  const collectionId = (useDocumentContext().data as any)?.collectionId;
  const { data: session } = useSession();
  const saveType = useMutation(['collection.addType']);
  const trpcContext = useTrpcContext();
  const [isSaving, setIsSaving] = useState(false);

  const [label, setLabel] = useState('');
  // follows the name until typed by hand
  const [customKey, setCustomKey] = useState<string | null>(null);
  const [parent, setParent] = useState('');
  const [color, setColor] = useState(DEFAULT_COLOR);

  // Annotations show their type's tag, so by default it is the whole name
  const key = customKey ?? label.trim().toUpperCase().replace(/\s+/g, '_');
  // (the type being added is in the taxonomy while it is saved)
  const exists = !isSaving && key in taxonomy;
  const canSubmit =
    label.trim() !== '' && isStorableTypeKey(key) && !exists && !isSaving;
  // a sub-type has the color of its top type
  const shownColor = parent
    ? (ascend(taxonomy, parent) as ParentNode).color
    : color;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setIsSaving(true);
    dispatch({
      type: 'addTaxonomyType',
      payload: {
        type: { key, label: label.trim(), parent, color: shownColor },
      },
    });
    // ready to annotate with it
    dispatch({ type: 'changeActionData', payload: { data: key } });
    // Documents store neither types nor colors: the collection does
    if (collectionId) {
      try {
        await saveType.mutateAsync({
          id: collectionId,
          type: key,
          color: shownColor,
          token: (session as any)?.accessToken,
        });
        await trpcContext.invalidateQueries(['collection.getAll']);
      } catch (error) {
        console.error(error);
        message.warning(t('modals.addType.notSaved'));
      }
    }
    onClose();
  };

  return (
    <form onSubmit={handleSubmit}>
      <ModalHeader className="flex flex-col gap-1">
        {t('modals.addType.title')}
        <span className="text-sm font-normal text-gray-500">
          {t('modals.addType.description')}
        </span>
      </ModalHeader>
      <ModalBody>
        <Input
          autoFocus
          label={t('modals.addType.typeNameInput')}
          value={label}
          onValueChange={setLabel}
        />
        <Input
          label={t('modals.addType.tagInput')}
          value={key}
          onValueChange={setCustomKey}
          isInvalid={exists}
          errorMessage={t('modals.addType.alreadyExists')}
        />
        <Field>
          {t('modals.addType.subClassOf')}
          <select value={parent} onChange={(e) => setParent(e.target.value)}>
            <option value="">-</option>
            {Object.values(taxonomy).map((type) => (
              <option key={type.key} value={type.key}>
                {type.label}
              </option>
            ))}
          </select>
        </Field>
        <Field>
          {t('modals.addType.colorInput')}
          <input
            type="color"
            value={shownColor}
            disabled={!!parent}
            onChange={(e) => setColor(e.target.value)}
          />
        </Field>
      </ModalBody>
      <ModalFooter>
        <Button variant="flat" onPress={onClose}>
          {t('modals.addType.btnCancel')}
        </Button>
        <Button
          color="primary"
          type="submit"
          isDisabled={!canSubmit}
          isLoading={isSaving}
        >
          {t('modals.addType.btnConfirm')}
        </Button>
      </ModalFooter>
    </form>
  );
};

type AddAnnotationModalProps = {
  open: boolean;
  onClose: () => void;
};

/**
 * Modal which contains form to add a type
 */
const AddAnnotationModal = ({ open, onClose }: AddAnnotationModalProps) => {
  return (
    <Modal isOpen={open} onClose={onClose}>
      <ModalContent>
        <Form onClose={onClose} />
      </ModalContent>
    </Modal>
  );
};

export default AddAnnotationModal;
