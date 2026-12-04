import { ToolbarLayout, useText } from '@/components';
import { GetServerSideProps, NextPage } from 'next';
import { useQuery } from '@/utils/trpc';
import { useSession, getSession } from 'next-auth/react';
import styled from '@emotion/styled';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { activeCollectionAtom } from '@/atoms/collection';
import { useAtom } from 'jotai';
import {
  DocumentClusterBrowser,
  CollectionClusterBrowser,
  ModeSelectionTabs,
} from '@/modules/clusters/ClusterBrowser';
import { collectionDocInfo } from '@/server/routers/collection';
import { Button, useDisclosure } from '@heroui/react';
import { FiGitMerge } from '@react-icons/all-files/fi/FiGitMerge';
import { loadLocale } from '@/translation';

const PageContainer = styled.div`
  height: calc(100vh - var(--toolbar-height));
  overflow: hidden;
`;

const ToolbarCenteredContent = styled.div`
  /* display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: end;
  width: 100%;
  padding: 0px 12px; */
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
`;

const ToolbarContent = styled.div`
  pointer-events: auto;
  display: flex;
  flex-direction: row;
  gap: 12px;
`;

const Mode = {
  document: 'document',
  collection: 'collection',
} as const;

const ClustersPage: NextPage = () => {
  const t = useText('clusters');

  const router = useRouter();
  const [activeCollection] = useAtom(activeCollectionAtom);
  // The collection in the URL, not the toolbar's selection: documents are
  // looked up by (id, collectionId), as one file can be in several collections.
  const collectionId =
    typeof router.query.id === 'string' ? router.query.id : activeCollection?.id;
  const { data: session } = useSession();

  // Picking another collection in the toolbar opens its entities page. Only a
  // change counts: opening the URL of a collection other than the selected one
  // must keep showing the URL's.
  const selectedId = activeCollection?.id;
  const previousSelectedId = useRef(selectedId);
  useEffect(() => {
    const previous = previousSelectedId.current;
    previousSelectedId.current = selectedId;
    if (previous && selectedId && selectedId !== previous) {
      router.replace(`/collections/${selectedId}/clusters`);
    }
  }, [selectedId]);

  // Use this to open the merge drawer
  const { isOpen, onOpen, onOpenChange } = useDisclosure();

  // Mode selection
  const modes = [
    {
      key: Mode.document,
      label: t('modes.byDocument'),
    },
    { key: Mode.collection, label: t('modes.wholeCollection') },
  ];
  const [selectedMode, setSelectedMode] = useState<string>(modes[0].key);

  // Get document IDs and names in the collection. Wait for the token: the query
  // cache ignores it (see _app.tsx), so a request sent before sign-in is
  // restored would fail and never be repeated.
  const token = (session as any)?.accessToken as string | undefined;
  const authDisabled = process.env.NEXT_PUBLIC_USE_AUTH === 'false';
  const { data: docsInfo, isLoading: docsLoading } = useQuery(
    ['collection.getCollectionInfo', { id: collectionId ?? '', token }],
    { enabled: !!collectionId && (authDisabled || !!token) }
  ) as { data: collectionDocInfo[]; isLoading: boolean };

  return (
    <ToolbarLayout
      toolbarContent={
        <ToolbarCenteredContent>
          <ToolbarContent>
            {selectedMode === Mode.document && (
              <MergeClustersButton onClick={onOpen} />
            )}
            {/* <ModeSelectionTabs
              modes={modes}
              selectedMode={selectedMode}
              setSelectedMode={setSelectedMode}
            /> */}
          </ToolbarContent>
        </ToolbarCenteredContent>
      }
    >
      <PageContainer>
        {selectedMode === Mode.document && (
          <DocumentClusterBrowser
            // nothing selected carries over to another collection
            key={collectionId}
            docsLoading={docsLoading}
            docsInfo={docsInfo}
            collectionId={collectionId}
            isDrawerOpen={isOpen}
            onDrawerChange={onOpenChange}
            openDrawer={onOpen}
          />
        )}
        {selectedMode === Mode.collection && (
          <CollectionClusterBrowser
            docsInfo={docsInfo}
            collectionId={collectionId}
          />
        )}
      </PageContainer>
    </ToolbarLayout>
  );
};

export default ClustersPage;

type MergeClustersButtonProps = {
  onClick: () => void;
};

function MergeClustersButton({ onClick }: MergeClustersButtonProps) {
  const t = useText('clusters');
  return (
    <MergeClusters onPress={onClick}>
      <FiGitMerge />
      <span>{t('mergeButtonLabel')}</span>
    </MergeClusters>
  );
}

const MergeClusters = styled(Button)`
  display: flex;
  flex-direction: row;
  align-items: center;

  height: auto;
  padding: 6px 12px;

  border-radius: 8px;
  border: 1px solid #e5e7eb;
  background: #ffffff;

  cursor: pointer;

  font-size: 14px;
  font-weight: 500;
  transition: all 150ms ease;

  &:hover {
    background: #f9fafb;
    border-color: #d1d5db;
  }
`;

// Protect this page - require authentication unless USE_AUTH is false
export const getServerSideProps: GetServerSideProps = async (context) => {
  if (process.env.USE_AUTH !== 'false') {
    const session = await getSession(context);

    if (!session) {
      return {
        redirect: {
          destination: '/sign-in',
          permanent: false,
        },
      };
    }
  }

  const localeObj = await loadLocale(process.env.LOCALE, 'eng');

  return {
    props: {
      locale: localeObj,
    },
  };
};
