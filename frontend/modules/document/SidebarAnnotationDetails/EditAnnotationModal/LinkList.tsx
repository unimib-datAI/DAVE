import { useText } from '@/components/TranslationProvider';
import { Flex } from '@/components';
import { Candidate } from '@/server/routers/document';
import styled from '@emotion/styled';
import { Checkbox } from '@heroui/react';
import { MouseEvent } from 'react';
import { toggleLink } from '@/lib/linkCandidates';

const LinkListContainer = styled.div({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: '10px',
});

const ItemContainer = styled.div({
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  gap: '10px',
  borderRadius: '6px',
  border: '1px solid rgba(0,0,0,0.1)',
  padding: '10px',
  cursor: 'pointer',
  transition: 'background 200ms ease-out',
  '&:hover': {
    background: 'rgba(0,0,0,0.02)',
  },
});

const LinkItemDetailsContainer = styled.div({
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  overflowWrap: 'anywhere',
});

type LinkItemProps = {
  candidate: Candidate;
  selected: boolean;
  onClick: () => void;
};

const LinkItem = ({ candidate, selected, onClick }: LinkItemProps) => {
  return (
    <ItemContainer
      role="checkbox"
      aria-checked={selected}
      aria-label={candidate.title}
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return;
        event.preventDefault();
        onClick();
      }}
    >
      {/* only shows the state: the whole row handles clicks, once */}
      <span aria-hidden style={{ pointerEvents: 'none', display: 'flex' }}>
        <Checkbox excludeFromTabOrder isReadOnly isSelected={selected} />
      </span>
      <LinkItemDetailsContainer>
        <Flex direction="row" gap="10px" alignItems="center">
          <span>{candidate.title}</span>
          {/* <Text size={12} css={{ color: 'rgba(0,0,0,0.7)' }}>
            Score: {candidate.score.toFixed(2)}
          </Text> */}
        </Flex>
        <a
          href={candidate.url}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          style={{ fontSize: '12px' }}
        >
          {candidate.url}
        </a>
      </LinkItemDetailsContainer>
    </ItemContainer>
  );
};

type LinkListProps = {
  candidates: Candidate[] | undefined;
  value: { title: string; url: string } | undefined;
  onChange: (candidate: { title: string; url: string }) => void;
  // the annotated text, its name when it has no link
  mention: string;
};

const LinkList = ({
  candidates,
  value,
  onChange,
  mention,
}: LinkListProps) => {
  const t = useText('document');
  if (!candidates || candidates.length === 0) {
    return (
      <span style={{ color: 'rgba(0,0,0,0.7)' }}>{t('noLinks')}</span>
    );
  }

  return (
    <LinkListContainer>
      {candidates.map((candidate) => (
        <LinkItem
          key={candidate.url}
          candidate={candidate}
          selected={candidate.url === value?.url}
          onClick={() =>
            onChange(
              toggleLink(value ?? { url: '', title: '' }, candidate, mention)
            )
          }
        />
      ))}
    </LinkListContainer>
  );
};

export default LinkList;
