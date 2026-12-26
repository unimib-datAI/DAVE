import { useText } from '@/components';
import { BaseSelect, Option } from '@/components/BaseSelect';
import { useForm } from '@/hooks';
import {
  Button,
  Input,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@heroui/react';
import {
  selectAllEntityAnnotationSets,
  selectNewAnnotationModalOpen,
  useDocumentDispatch,
  useSelector,
} from '../DocumentProvider/selectors';

type FormState = {
  name: string;
  preset: string;
};

type FormProps = {
  onClose: () => void;
};

const Form = ({ onClose }: FormProps) => {
  const t = useText('document');
  const annotationSets = useSelector(selectAllEntityAnnotationSets);
  const dispatch = useDocumentDispatch();

  const { value, register, onSubmit } = useForm<FormState>({
    name: '',
    preset: '',
  });

  const renderItems = () => {
    return annotationSets.map((item) => {
      const [key, ...rest] = item.name.split('_');
      const annotationName = rest.join('_');

      return (
        <Option key={item.name} value={item.name} label={annotationName}>
          {annotationName}
        </Option>
      );
    });
  };

  const handleSubmit = (formValues: FormState) => {
    dispatch({
      type: 'createAnnotationSet',
      payload: formValues,
    });
    onClose();
  };

  return (
    <form className="flex flex-col" onSubmit={onSubmit(handleSubmit)}>
      <ModalBody className="gap-4 px-8 py-4">
        <Input
          {...register('name')}
          variant="bordered"
          label={t('modals.addAnnotationSet.nameInput')}
          autoFocus
        />
        <BaseSelect
          {...register('preset')}
          onTop
          inputProps={{ label: t('modals.addAnnotationSet.presetInput') }}
        >
          <Option value="" label={t('emptyPreset')}>
            {t('emptyPreset')}
          </Option>
          {renderItems()}
        </BaseSelect>
      </ModalBody>
      <ModalFooter className="gap-2 px-8 pb-8 pt-4">
        <Button
          type="button"
          size="sm"
          variant="flat"
          radius="sm"
          onPress={onClose}
        >
          {t('cancel')}
        </Button>
        <Button
          type="submit"
          size="sm"
          radius="sm"
          isDisabled={value.name === ''}
        >
          {t('create')}
        </Button>
      </ModalFooter>
    </form>
  );
};

const NewAnnotationSetModal = () => {
  const t = useText('document');
  const isOpen = useSelector(selectNewAnnotationModalOpen);
  const dispatch = useDocumentDispatch();

  const closeModal = () => {
    dispatch({
      type: 'setUI',
      payload: {
        newAnnotationModalOpen: false,
      },
    });
  };

  return (
    <Modal isOpen={isOpen} onClose={closeModal} hideCloseButton>
      <ModalContent>
        {() => (
          <>
            <ModalHeader className="flex-col items-start gap-1 px-8 pb-2 pt-8">
              <h2 id="modal-title" className="text-2xl font-semibold leading-tight text-foreground">
                {t('modals.addAnnotationSet.title')}
              </h2>
              <p className="text-sm leading-snug text-foreground/60">
                {t('modals.addAnnotationSet.description')}
              </p>
            </ModalHeader>
            <Form onClose={closeModal} />
          </>
        )}
      </ModalContent>
    </Modal>
  );
};

export default NewAnnotationSetModal;
