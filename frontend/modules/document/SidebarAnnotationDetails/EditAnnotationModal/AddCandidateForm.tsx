import { Flex, useText } from '@/components';
import styled from '@emotion/styled';
import { Button, Divider, Input, Textarea } from '@heroui/react';
import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useQuery } from '@/utils/trpc';
import {
  isUri,
  LINK_SOURCES,
  LinkSearchResult,
  LinkSource,
} from '@/lib/linkSearch';

const Container = styled.div({
  display: 'flex',
  flexDirection: 'column',
  gap: '10px',
  borderRadius: '6px',
  border: '1px solid #0072F5',
  padding: '10px',
});

const Form = styled.div({
  display: 'flex',
  flexDirection: 'column',
  gap: '10px',
  button: {
    marginRight: 'auto',
  },
});

const SearchBox = styled.div({
  display: 'flex',
  alignItems: 'center',
  borderRadius: '12px',
  background: '#f4f4f5',
  overflow: 'hidden',
  '&:focus-within': {
    boxShadow: '0 0 0 2px #0072F5',
  },
  '&[data-invalid="true"]': {
    background: '#fee7ef',
    boxShadow: '0 0 0 2px #f31260',
  },
  select: {
    alignSelf: 'stretch',
    border: 'none',
    borderRight: '1px solid rgba(0,0,0,0.1)',
    background: 'transparent',
    padding: '0 8px',
    fontSize: '14px',
    cursor: 'pointer',
  },
  input: {
    flex: 1,
    minWidth: 0,
    border: 'none',
    outline: 'none',
    background: 'transparent',
    padding: '10px 12px',
    fontSize: '14px',
  },
});

const Results = styled.ul({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  maxHeight: '240px',
  overflowY: 'auto',
  borderRadius: '6px',
  border: '1px solid rgba(0,0,0,0.1)',
  button: {
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    margin: 0,
    padding: '8px 10px',
    border: 'none',
    background: 'transparent',
    textAlign: 'left',
    cursor: 'pointer',
    '&:hover, &:focus-visible': {
      background: 'rgba(0,114,245,0.08)',
    },
  },
});

const Hint = styled.span({
  fontSize: '12px',
  color: 'rgba(0,0,0,0.6)',
});

const ErrorText = styled.span({
  fontSize: '13px',
  color: '#c20e4d',
});

const SOURCE_LABELS: Record<LinkSource, string> = {
  wikipedia: 'Wikipedia',
  wikidata: 'Wikidata',
};

/** Waits for a pause in typing before the value changes */
const useDebounced = (value: string, delay: number) => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
};

type AddCandidateLinkProps = {
  url: string;
  setUrl: (url: string) => void;
  onPick: (result: LinkSearchResult) => void;
  error?: string;
};

/** A link, or text to search in Wikipedia / Wikidata */
const AddCandidateLink = ({
  url,
  setUrl,
  onPick,
  error,
}: AddCandidateLinkProps) => {
  const t = useText('document');
  const { data: session } = useSession();
  const [source, setSource] = useState<LinkSource>('wikipedia');

  const text = url.trim();
  const query = useDebounced(text, 350);
  const searching = text.length >= 2 && !isUri(text);

  const search = useQuery(
    [
      'wikipedia.searchLinks',
      {
        token: (session as any)?.accessToken as string | undefined,
        query: query.slice(0, 200),
        source,
        lang: t('modals.editAnnotation.addCandidate.searchLanguage') === 'it' ? 'it' : 'en',
      },
    ],
    {
      enabled: searching && query === text,
      staleTime: 60_000,
      retry: false,
      refetchOnWindowFocus: false,
    }
  );

  const pending = query !== text || search.isLoading;

  return (
    <Flex direction="column" gap="5px">
      <SearchBox data-invalid={Boolean(error)}>
        <select
          aria-label={t('modals.editAnnotation.addCandidate.searchSource')}
          value={source}
          onChange={(e) => setSource(e.target.value as LinkSource)}
        >
          {LINK_SOURCES.map((s) => (
            <option key={s} value={s}>
              {SOURCE_LABELS[s]}
            </option>
          ))}
        </select>
        <input
          type="text"
          autoComplete="off"
          aria-label={t('resourceLinkPlaceholder')}
          aria-invalid={Boolean(error)}
          placeholder={t('resourceLinkPlaceholder')}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </SearchBox>
      {error && <ErrorText role="alert">{error}</ErrorText>}
      {searching &&
        (pending ? (
          <Hint role="status">{t('modals.editAnnotation.addCandidate.searching')}</Hint>
        ) : search.isError ? (
          <Hint role="alert">{t('modals.editAnnotation.addCandidate.searchFailed')}</Hint>
        ) : search.data?.length === 0 ? (
          <Hint role="status">{t('modals.editAnnotation.addCandidate.noResults')}</Hint>
        ) : (
          <Results>
            {search.data?.map((result) => (
              <li key={result.url}>
                <button type="button" onClick={() => onPick(result)}>
                  <strong>{result.title}</strong>
                  {result.description && <Hint>{result.description}</Hint>}
                </button>
              </li>
            ))}
          </Results>
        ))}
    </Flex>
  );
};

import { Candidate } from '@/server/routers/document';
import { message } from 'antd';

type AddCandidateFormProps = {
  onAdd: (candidate: Candidate) => void;
};

const AddCandidateForm = ({ onAdd }: AddCandidateFormProps) => {
  const t = useText('document');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  // Errors show from the first attempt to add, and go as the fields are fixed
  const [attempted, setAttempted] = useState(false);
  const linkError = !url.trim()
    ? t('modals.editAnnotation.addCandidate.linkRequired')
    : !isUri(url)
    ? t('modals.editAnnotation.addCandidate.linkInvalid')
    : undefined;
  const titleError = !title.trim()
    ? t('modals.editAnnotation.addCandidate.titleRequired')
    : undefined;

  const add = (link: { title: string; url: string }) => {
    onAdd({
      id: Date.now(),
      indexer: 0,
      score: 0,
      raw_score: 0,
      norm_score: 0,
      title: link.title.trim(),
      url: link.url.trim(),
    });
    message.success(t('candidateAdded'));
  };

  const handleSubmit = () => {
    setAttempted(true);
    if (!linkError && !titleError) add({ title, url });
  };

  return (
    <Container
      // Enter adds the link instead of confirming the whole dialog
      onKeyDown={(event) => {
        const { tagName } = event.target as HTMLElement;
        if (event.key !== 'Enter' || tagName !== 'INPUT') return;
        event.preventDefault();
        handleSubmit();
      }}
    >
      <Flex>
        <div style={{ lineHeight: 1.2, fontSize: 18, fontWeight: 600 }}>
          {t('modals.editAnnotation.addCandidate.title')}
        </div>
        <div style={{ color: 'rgba(0,0,0,0.5)', fontSize: 16 }}>
          {t('modals.editAnnotation.addCandidate.description')}
        </div>
      </Flex>
      <AddCandidateLink
        url={url}
        setUrl={setUrl}
        onPick={add}
        error={attempted ? linkError : undefined}
      />
      <Divider />
      <Form>
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="candidate-title"
          placeholder={t('modals.editAnnotation.addCandidate.candidateTitle')}
          isInvalid={attempted && Boolean(titleError)}
          errorMessage={titleError}
          fullWidth
        />
        <Textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          aria-label="candidate-description"
          placeholder={t(
            'modals.editAnnotation.addCandidate.candidateDescription'
          )}
          shadow={false}
          fullWidth
        />
        <Button color="primary" onPress={handleSubmit}>
          {t('modals.editAnnotation.addCandidate.add')}
        </Button>
      </Form>
    </Container>
  );
};

export default AddCandidateForm;
