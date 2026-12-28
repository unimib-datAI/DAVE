import { useDocumentDispatch } from '../DocumentProvider/selectors';
import AddAnnotationTypeModal from '../AnnotationType/AddAnnotationTypeModal';

type AddAnnotationModalProps = {
  open: boolean;
  onClose: () => void;
};

const AddAnnotationModal = ({ open, onClose }: AddAnnotationModalProps) => {
  const dispatch = useDocumentDispatch();

  return (
    <AddAnnotationTypeModal
      isOpen={open}
      onClose={onClose}
      onTypeCreated={(type) => {
        dispatch({
          type: 'addTaxonomyType',
          payload: { type },
        });
        dispatch({ type: 'changeActionData', payload: { data: type.key } });
      }}
    />
  );
};

export default AddAnnotationModal;
