import { ToolbarHeading, ToolbarLayout, useText } from '@/components';
import { GetServerSideProps, NextPage } from 'next';
import { useQuery } from '@/utils/trpc';
import { useSession, getSession } from 'next-auth/react';
import styled from '@emotion/styled';
import { useState } from 'react';
import { useRouter } from 'next/router';
import {
  activeCollectionAtom,
  collectionsAtom,
  Collection,
} from '@/atoms/collection';
import { useAtom } from 'jotai';
import {
  DocumentClusterBrowser,
  CollectionClusterBrowser,
  ModeSelectionTabs,
} from '@/modules/clusters/ClusterBrowser';
import { collectionDocInfo } from '@/server/routers/collection';
import { useDisclosure } from '@heroui/react';
import { loadLocale } from '@/translation';

const PageContainer = styled.div`
  height: calc(100vh - var(--toolbar-height));
  overflow: hidden;
`;

const Mode = {
  document: 'document',
  collection: 'collection',
} as const;

const ClustersPage: NextPage = () => {
  const t = useText('clusters');
  const commonT = useText('common');

  const router = useRouter();
  const [activeCollection, setActiveCollection] = useAtom(
    activeCollectionAtom
  );
  const [collections] = useAtom(collectionsAtom);
  // The collection in the URL, not the active collection: documents are
  // looked up by (id, collectionId), as one file can be in several collections.
  const collectionId =
    typeof router.query.id === 'string' ? router.query.id : activeCollection?.id;
  const { data: session } = useSession();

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
  const { data: allCollections } = useQuery(['collection.getAll', { token }], {
    enabled: authDisabled || !!token,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const collection =
    (allCollections as Collection[] | undefined)?.find(
      (c) => c.id === collectionId
    ) ??
    collections.find((c) => c.id === collectionId) ??
    (activeCollection?.id === collectionId ? activeCollection : undefined);
  const { data: docsInfo, isLoading: docsLoading } = useQuery(
    ['collection.getCollectionInfo', { id: collectionId ?? '', token }],
    { enabled: !!collectionId && (authDisabled || !!token) }
  ) as { data: collectionDocInfo[]; isLoading: boolean };

  const handleBack = () => {
    if (collection) {
      setActiveCollection(collection);
    }
    router.push(collectionId ? `/collections/${collectionId}` : '/');
  };

  return (
    <ToolbarLayout
      toolbarLeft={
        <ToolbarHeading
          onBack={handleBack}
          backLabel={commonT('toolbar.back')}
          title={collection?.name ?? activeCollection?.name ?? ''}
        />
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
