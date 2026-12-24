import { useCollectionPermissions, useForm } from '@/hooks';
import { useQuery } from '@/utils/trpc';
import { useSession, getSession } from 'next-auth/react';
import { useRouter } from 'next/router';
import { useEffect, useMemo, useState } from 'react';
import { CollectionConfigModal } from '@/components/CollectionConfigModal';
import { UploadDocumentsModal } from '@/components/UploadDocumentsModal';
import { uploadModalOpenAtom } from '@/atoms/upload';
import { LLMButton } from '@/modules/search/chat/LLMButton';
import { useAtom } from 'jotai';
import { globalAnonymizationAtom } from '@/utils/atoms';
import {
  ToolbarHeading,
  ToolbarLayout,
} from '@/components/ToolbarLayout';
import { useText } from '@/components/TranslationProvider';
import { activeCollectionAtom, collectionsAtom } from '@/atoms/collection';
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

const Search = () => {
  const t = useText('collections');
  const router = useRouter();
  const { text } = router.query;
  const facets = useMemo(() => {
    const { text: _text, ...facetsFilters } = router.query;
    return getFacetsFromUrl(facetsFilters);
  }, [router.query]);

  const [activeCollection] = useAtom(activeCollectionAtom);
  const [collections] = useAtom(collectionsAtom);
  const [, setUploadModalOpen] = useAtom(uploadModalOpenAtom);
  const [isAnonymized] = useAtom(globalAnonymizationAtom);
  const [isCollectionConfigOpen, setIsCollectionConfigOpen] = useState(false);
  const { canUpdate: canUpdateCollection } = useCollectionPermissions();
  const { register, onSubmit, setValue } = useForm({
    text: '',
  });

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
    collectionId: activeCollection?.id || 'N/A',
    activeCollectionId: activeCollection?.id,
    isAnonymized,
  });

  // Fetch facets cache for active collection via tRPC
  const { data: session } = useSession();
  const token = (session as any)?.accessToken;
  const { data: facetsCache, isLoading: isFacetsLoading } = useQuery(
    [
      'collection.facetsCachePaginated',
      {
        id: activeCollection && activeCollection.id ? activeCollection.id : '',
        page: 1,
        limit: 20,
        token,
      },
    ],
    {
      enabled: !!(activeCollection && activeCollection.id),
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
    collections.find((collection) => collection.id === activeCollection?.id)
      ?.documentCount ?? activeCollection?.documentCount;

  const handleSubmit = ({ text: submittedText }: { text: string }) => {
    facetsState.setSelectedFilters([]);
    const url = {
      pathname: router.pathname,
      query: { text: submittedText },
    };
    router.push(url, undefined, { shallow: true });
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
          title={activeCollection?.name ?? ''}
        />
      }
    >
      <div className="h-[calc(100vh-var(--toolbar-height))] overflow-hidden">
        <DocumentsSidePanel
          panels={{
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
              canEditConfig={canUpdateCollection && !!activeCollection}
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
        collectionId={activeCollection?.id}
        doneUploading={search.refetch}
      />
      <CollectionConfigModal
        isOpen={isCollectionConfigOpen}
        collection={activeCollection}
        token={token}
        onClose={() => setIsCollectionConfigOpen(false)}
      />
      <LLMButton />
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

export default Search;
