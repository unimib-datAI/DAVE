import { useCollectionPermissions, useForm } from '@/hooks';
import { useQuery } from '@/utils/trpc';
import { useSession, getSession } from 'next-auth/react';
import { useRouter } from 'next/router';
import { useEffect, useMemo, useState } from 'react';
import { CollectionConfigModal } from '@/components/CollectionConfigModal';
import { UploadDocumentsModal } from '@/components/UploadDocumentsModal';
import { uploadModalOpenAtom } from '@/atoms/upload';
import { LLMSearch } from '@/modules/search/chat/LLMSearch';
import { useAtom } from 'jotai';
import { globalAnonymizationAtom } from '@/utils/atoms';
import {
  ToolbarHeading,
  ToolbarLayout,
} from '@/components/ToolbarLayout';
import { useText } from '@/components/TranslationProvider';
import { activeCollectionAtom, collectionsAtom, Collection } from '@/atoms/collection';
import { GetServerSideProps } from 'next';
import { loadLocale } from '@/translation';
import DocumentsSidePanel from '@/modules/search/documents/sidepanel/DocumentsSidePanel';
import { Facets } from '@/modules/search/facets/Facets';
import { getFacetsFromUrl } from '@/modules/search/facets/facetUtils';
import { useFacetFilters } from '@/modules/search/facets/useFacetFilters';
import { useDocumentSearch } from '@/modules/search/hooks/useDocumentSearch';
import { useOrderedDocuments } from '@/modules/search/hooks/useOrderedDocuments';
import { SearchHeader } from '@/modules/search/shared/SearchHeader';
import { SelectedFilterChips } from '@/modules/search/documents/SelectedFilterChips';
import { ResultsArea } from '@/modules/search/documents/ResultsArea';

const SearchPage = () => {
  const t = useText('collections');
  const router = useRouter();
  const { text } = router.query;
  const urlCollectionId =
    typeof router.query.id === 'string'
      ? router.query.id
      : typeof router.query.collectionId === 'string'
      ? router.query.collectionId
      : undefined;
  const facets = useMemo(() => {
    const {
      text: _text,
      id: _id,
      collectionId: _collectionId,
      ...facetsFilters
    } = router.query;
    return getFacetsFromUrl(facetsFilters);
  }, [router.query]);

  const [activeCollection, setActiveCollection] = useAtom(
    activeCollectionAtom
  );
  const [collections] = useAtom(collectionsAtom);
  const [, setUploadModalOpen] = useAtom(uploadModalOpenAtom);
  const [isAnonymized] = useAtom(globalAnonymizationAtom);
  const [isCollectionConfigOpen, setIsCollectionConfigOpen] = useState(false);
  const { canUpdate: canUpdateCollection } = useCollectionPermissions();
  const { register, onSubmit, setValue } = useForm({
    text: '',
  });

  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const authDisabled = process.env.NEXT_PUBLIC_USE_AUTH === 'false';
  const {
    data: fetchedCollection,
    isLoading: isCollectionLoading,
    isError: isCollectionError,
  } = useQuery(
    ['collection.getById', { id: urlCollectionId ?? '', token }],
    {
      enabled: !!urlCollectionId && (authDisabled || !!token),
      retry: false,
    }
  );
  const routeCollection = fetchedCollection as Collection | undefined;
  const collection = urlCollectionId
    ? routeCollection ??
      (activeCollection?.id === urlCollectionId ? activeCollection : null)
    : activeCollection;

  useEffect(() => {
    if (routeCollection) {
      setActiveCollection(routeCollection);
    }
  }, [routeCollection, setActiveCollection]);

  useEffect(() => {
    if (
      !urlCollectionId ||
      collection ||
      isCollectionLoading ||
      !isCollectionError ||
      (!authDisabled && !token)
    ) {
      return;
    }
    router.replace('/');
  }, [
    urlCollectionId,
    collection,
    isCollectionLoading,
    isCollectionError,
    authDisabled,
    token,
    router,
  ]);

  useEffect(() => {
    if (!router.isReady) return;

    if (text) {
      setValue({
        text: text as string,
      });
    }
  }, [router.query]);

  const search = useDocumentSearch({
    text,
    facets,
    collectionId: collection?.id || 'N/A',
    activeCollectionId: collection?.id,
    isAnonymized,
  });

  // Fetch facets cache for active collection via tRPC
  const { data: facetsCache, isLoading: isFacetsLoading } = useQuery(
    [
      'collection.facetsCachePaginated',
      {
        id: collection && collection.id ? collection.id : '',
        page: 1,
        limit: 20,
        token,
      },
    ],
    {
      enabled: !!(collection && collection.id),
      // staleTime: Infinity means this never goes stale (and thus never
      // refetches) on its own - the only way it updates is an explicit
      // trpcContext.invalidateQueries(['collection.facetsCachePaginated'])
      // call (see ToolbarContent.tsx's save handler). refetchOnMount is
      // intentionally left at its default (true) so that once invalidated,
      // navigating back to this page actually picks up the fresh data -
      // refetchOnMount: false would otherwise keep serving the stale cache
      // even after invalidation.
      staleTime: Infinity,
      refetchOnWindowFocus: false,
    }
  );

  const facetsState = useFacetFilters({
    liveFacets: search.data?.pages?.[0]?.facets,
    facetsCache,
  });

  const reorderedDocuments = useOrderedDocuments({
    data: search.data,
    facetedDocuments: search.facetedDocuments,
    selectedFilters: facetsState.selectedFilters,
    matchedFilterNamesForHit: facetsState.matchedFilterNamesForHit,
  });

  const searchText = typeof text === 'string' ? text.trim() : '';
  const activeCollectionDocumentCount =
    collections.find((item) => item.id === collection?.id)?.documentCount ??
    collection?.documentCount ??
    (activeCollection?.id === collection?.id
      ? activeCollection?.documentCount
      : undefined);

  const handleSubmit = ({ text: submittedText }: { text: string }) => {
    facetsState.setSelectedFilters([]);
    const query: Record<string, string> = { text: submittedText };
    if (typeof router.query.id === 'string') {
      query.id = router.query.id;
    }
    if (typeof router.query.collectionId === 'string') {
      query.collectionId = router.query.collectionId;
    }
    router.push(
      { pathname: router.pathname, query },
      undefined,
      { shallow: true }
    );
  };

  const handleClearFilters = (ids: string[]) => {
    facetsState.setSelectedFilters(
      (facetsState.selectedFilters || [])
        .filter((filter) => !ids.includes(filter.id_ER))
        .map((filter) => filter.id_ER)
    );
  };

  return (
    <ToolbarLayout
      toolbarLeft={
        <ToolbarHeading
          backHref="/"
          backLabel={t('backToCollections')}
          title={collection?.name ?? ''}
        />
      }
    >
      <div className="h-[calc(100vh-var(--toolbar-height))] overflow-hidden">
        <DocumentsSidePanel
          panels={{
            chat: <LLMSearch />,
            filters: (
              <Facets
                facets={facetsState.normalizedCachedFacets}
                selectedFilters={facetsState.selectedFilterIds}
                setSelectedFilters={facetsState.setSelectedFilters}
                loadedDocIds={search.loadedDocIds}
                isLoading={isFacetsLoading}
              />
            ),
          }}
        >
          <main className="mx-auto flex h-full w-full max-w-7xl flex-col overflow-hidden px-6 py-10">
            <SearchHeader
              documentCount={activeCollectionDocumentCount}
              loading={search.isFetching}
              searchInputProps={register('text')}
              onSubmit={onSubmit(handleSubmit)}
              onAddDocuments={() => setUploadModalOpen(true)}
              canEditConfig={canUpdateCollection && !!collection}
              onEditConfig={() => setIsCollectionConfigOpen(true)}
            />

            <div className="mt-8 flex min-h-0 flex-1 flex-col overflow-hidden">
              <SelectedFilterChips
                selectedFilters={facetsState.selectedFilters}
                resolveFacetName={facetsState.resolveFacetName}
                onClearFilters={handleClearFilters}
              />
              <ResultsArea
                hasData={!!search.data}
                documents={reorderedDocuments}
                searchText={searchText}
                totalHits={search.totalHits}
                hasNextPage={search.hasNextPage}
                isFetching={search.isFetching}
                resultsScrollRef={search.setResultsScrollEl}
                loadMoreRef={search.loadMoreRef}
                onDocumentDeleted={search.handleDocumentDeleted}
                getMatchedFilterNames={facetsState.matchedFilterNamesForHit}
              />
            </div>
          </main>
        </DocumentsSidePanel>
      </div>
      <UploadDocumentsModal
        collectionId={collection?.id}
        doneUploading={search.refetch}
      />
      <CollectionConfigModal
        isOpen={isCollectionConfigOpen}
        collection={collection ?? null}
        token={token}
        onClose={() => setIsCollectionConfigOpen(false)}
      />
    </ToolbarLayout>
  );
};

// Protect this page - require authentication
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

export default SearchPage;
