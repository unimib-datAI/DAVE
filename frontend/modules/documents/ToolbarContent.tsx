import { useText } from '@/components';
import useModal from '@/hooks/use-modal';
import styled from '@emotion/styled';
import { Input } from '@heroui/react';
import { FaSistrix } from '@react-icons/all-files/fa/FaSistrix';
import SearchModal from './SearchModal';

const Container = styled.div({
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
});

const ToolbarContent = () => {
  const t = useText('documents');
  const tu = useText('ui');
  const { bindings, setVisible } = useModal();

  return (
    <>
      <Container>
        <Input
          css={{
            minWidth: '400px',
          }}
          aria-label={tu('searchDocuments')}
          shadow={false}
          contentLeft={<FaSistrix />}
          placeholder={t('toolbar.searchInput')}
          status="default"
          onClick={() => setVisible(true)}
        />
      </Container>
      <SearchModal {...bindings} />
    </>
  );
};

export default ToolbarContent;
