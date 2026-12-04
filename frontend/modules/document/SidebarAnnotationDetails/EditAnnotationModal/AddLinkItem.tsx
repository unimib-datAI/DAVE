import { Flex, useText } from '@/components';
import styled from '@emotion/styled';
import { Button } from '@heroui/react';
import { FiPlus } from '@react-icons/all-files/fi/FiPlus';
import AddCandidateForm from './AddCandidateForm';
import { useToggle } from '@/hooks';
import { Candidate } from '@/server/routers/document';

type AddLinkItemProps = {
  onAdd: (candidate: Candidate) => void;
};

const Container = styled.div({
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  gap: '10px',
  width: '100%',
});

const AddLinkItem = ({ onAdd }: AddLinkItemProps) => {
  const t = useText('document');
  const [formVisible, toggleFormVisibility] = useToggle(false);

  return (
    <Flex direction="column" gap="5px">
      <Container>
        <Button
          startContent={<FiPlus size="20px" />}
          onPress={() => toggleFormVisibility()}
        >
          {t('modals.editAnnotation.addCandidate.btn')}
        </Button>
      </Container>
      {formVisible && (
        <AddCandidateForm
          onAdd={(candidate) => {
            onAdd(candidate);
            toggleFormVisibility();
          }}
        />
      )}
    </Flex>
  );
};

export default AddLinkItem;
