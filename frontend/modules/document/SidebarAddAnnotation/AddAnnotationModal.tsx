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
import {
  selectDocumentTaxonomy,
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

  const [name, setName] = useState('');
  const [parent, setParent] = useState('');
  const [color, setColor] = useState(DEFAULT_COLOR);

  const key = name.trim();
  const exists =
    key !== '' &&
    Object.keys(taxonomy).some(
      (typeKey) => typeKey.toLowerCase() === key.toLowerCase()
    );
  const canSubmit = key !== '' && !exists;
  // a sub-type has the color of its top type
  const shownColor = parent
    ? (ascend(taxonomy, parent) as ParentNode).color
    : color;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    dispatch({
      type: 'addTaxonomyType',
      payload: {
        type: { key, label: key, parent, color: shownColor },
      },
    });
    // ready to annotate with it
    dispatch({ type: 'changeActionData', payload: { data: key } });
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
          value={name}
          onValueChange={setName}
          isInvalid={exists}
          errorMessage={t('modals.addType.alreadyExists')}
        />
        <Field>
          {t('modals.addType.subClassOf')}
          <select value={parent} onChange={(e) => setParent(e.target.value)}>
            <option value="">-</option>
            {Object.values(taxonomy).map((type) => (
              <option key={type.key} value={type.key}>
                {type.key}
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
        <Button color="primary" type="submit" isDisabled={!canSubmit}>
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
