import { Flex, useText } from '@/components';
import { useForm } from '@/hooks';
import { Candidate, EntityAnnotation } from '@/server/routers/document';
import styled from '@emotion/styled';
import { Button, ModalBody, ModalFooter } from '@heroui/react';
import Text from '@/components/HtmlText';
import { useState } from 'react';
import { addCandidate, uniqueByUrl } from '@/lib/linkCandidates';
import {
  selectDocumentText,
  useDocumentDispatch,
  useSelector,
} from '../../DocumentProvider/selectors';
import EntityContext from '../EntityContext';
import TypesHierarchy from '../TypesHierarchy';
import AddLinkItem from './AddLinkItem';
import LinkList from './LinkList';
import SelectType from './SelectType';

type FormProps = {
  annotation: EntityAnnotation;
  setVisible: (value: boolean) => void;
};

type FormState = {
  types: string[];
  linkCandidate: {
    url: string;
    title: string;
  };
};

// The form sits between ModalContent and ModalBody; without flex/min-height
// here the body never gets a bounded height, so it cannot scroll and its
// content spills out of the modal.
const Form = styled.form({
  display: 'flex',
  flexDirection: 'column',
  flex: '1 1 auto',
  minHeight: 0,
  minWidth: 0,
});

const EditAnnotationForm = ({
  annotation,
  setVisible,
}: FormProps) => {
  const t = useText('document');
  const {
    type,
    features: {
      is_nil,
      title,
      url,
      types,
      additional_candidates,
      // linking: {
      //   candidates,
      //   top_candidate
      // } = {}
    },
  } = annotation;
  const resolvedTypes = Array.from(new Set([type, ...(types || [])]));

  const { value, register, onSubmit, setValue } = useForm<FormState>({
    types: resolvedTypes,
    linkCandidate: { url, title },
  });
  const text = useSelector(selectDocumentText);
  const dispatch = useDocumentDispatch();

  // Edited here and written to the document on confirm, with the rest
  const [candidates, setCandidates] = useState(() =>
    uniqueByUrl(additional_candidates ?? [])
  );

  const handleAddCandidate = (candidate: Candidate) => {
    setCandidates((current) => addCandidate(current, candidate));
    setValue({
      linkCandidate: { url: candidate.url, title: candidate.title },
    });
  };

  const handleSubmit = (data: FormState) => {
    dispatch({
      type: 'editAnnotation',
      payload: {
        annotationId: annotation.id,
        // only a changed link: editing the types leaves it as it was
        ...(data.linkCandidate.url !== (url ?? '') && {
          topCandidate: data.linkCandidate,
        }),
        additional_candidates: candidates,
        types: data.types,
      },
    });
    setVisible(false);
  };

  const tempAnn = {
    ...annotation,
    type: value.types[0],
    features: {
      ...annotation.features,
      types: value.types.slice(1),
    },
  };

  return (
    <Form onSubmit={onSubmit(handleSubmit)}>
      <ModalBody
        style={{ padding: '0px 24px', overflowY: 'auto', minHeight: 0 }}
      >
        <Flex direction="column" gap="10px">
          <Flex direction="column">
            <Text size={20}>{t('modals.editAnnotation.context')}</Text>
            {text && <EntityContext text={text} annotation={tempAnn} />}
          </Flex>
          <Flex direction="column">
            <Text size={20}>{t('modals.editAnnotation.type')}</Text>
            <Text size={16} css={{ color: 'rgba(0,0,0,0.5)' }}>
              {t('modals.editAnnotation.typeDescription')}
            </Text>
          </Flex>
          <SelectType {...register('types')} />
          {value.types.map((type, index) => (
            <Flex key={type} direction="row" alignItems="center" gap="5px">
              <Text size={11} b>
                {index + 1}.
              </Text>
              <TypesHierarchy type={type} />
            </Flex>
          ))}
          <Flex direction="column">
            <Text size={20}>{t('modals.editAnnotation.links')}</Text>
            <Text size={16} css={{ color: 'rgba(0,0,0,0.5)' }}>
              {t('modals.editAnnotation.linksDescription')}
            </Text>
          </Flex>

          <AddLinkItem onAdd={handleAddCandidate} />
          <LinkList
            candidates={candidates}
            mention={annotation.features.mention}
            {...register('linkCandidate')}
          />
        </Flex>
      </ModalBody>
      <ModalFooter>
        <Button
          variant="flat"
          onPress={() => setVisible(false)}
          style={{ background: 'rgba(0,0,0,0.1)', color: 'rgba(0,0,0,0.6)' }}
        >
          {t('modals.editAnnotation.btnCancel')}
        </Button>
        <Button type="submit" color="primary">
          {t('modals.editAnnotation.btnConfirm')}
        </Button>
      </ModalFooter>
    </Form>
  );
};

export default EditAnnotationForm;
