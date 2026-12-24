import { Spinner } from '@heroui/react';
import { FacetedQueryHit } from '@/server/routers/search';
import { useText } from '@/components/TranslationProvider';
import { DocumentList } from './DocumentList';

type ResultsAreaProps = {
  hasData: boolean;
  documents: FacetedQueryHit[];
  searchText: string;
  totalHits: number;
  hasNextPage?: boolean;
  isFetching: boolean;
  resultsScrollRef: (element: HTMLDivElement | null) => void;
  loadMoreRef: (node?: Element | null) => void;
  onDocumentDeleted: (document: FacetedQueryHit) => void;
  getMatchedFilterNames: (document: FacetedQueryHit) => string[];
};

export const ResultsArea = ({
  hasData,
  documents,
  searchText,
  totalHits,
  hasNextPage,
  isFetching,
  resultsScrollRef,
  loadMoreRef,
  onDocumentDeleted,
  getMatchedFilterNames,
}: ResultsAreaProps) => {
  const t = useText('search');

  return (
    <>
      {searchText && hasData && (
        <p className="mb-4 shrink-0 text-sm text-muted-foreground">
          {t('resultsFor', { count: totalHits, query: searchText })}
        </p>
      )}
      <div className="min-h-0 flex-1 overflow-hidden">
        {!hasData ? (
          <div className="flex justify-center py-10">
            <Spinner size="lg" />
          </div>
        ) : documents.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {t('noDocuments')}
          </p>
        ) : (
          <div
            ref={resultsScrollRef}
            className="h-full overflow-y-auto overscroll-contain"
          >
            <DocumentList
              documents={documents}
              onDocumentDeleted={onDocumentDeleted}
              getMatchedFilterNames={getMatchedFilterNames}
            />
            {hasNextPage && (
              <div ref={loadMoreRef} className="flex justify-center py-6">
                {isFetching && <Spinner size="sm" />}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
};
