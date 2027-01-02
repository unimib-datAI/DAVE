import { useCallback } from 'react';
import { useAtom } from 'jotai';
import { useSession } from 'next-auth/react';
import type { FacetedQueryHit } from '@/server/routers/search';
import { facetsDocumentsAtom } from '@/utils/atoms';
import { useMutation } from '@/utils/trpc';

export const useFacetDocumentLoader = (loadedDocIds?: string[]) => {
  const { data: session } = useSession();
  const [, setFacetedDocuments] = useAtom(facetsDocumentsAtom);
  const getDocsByIdsMutation = useMutation(['document.fetchFacetDocuments']);

  // Ensures the documents carried by a selected facet option are in
  // `facetsDocumentsAtom`, fetching the ones not loaded in the current results.
  const ensureDocumentsLoaded = useCallback(
    async (docIds: string[]) => {
      if (!docIds.length) return;
      try {
        const missingDocIds = docIds.filter(
          (docId) => !loadedDocIds?.includes(docId)
        );
        if (missingDocIds.length === 0) return;
        const token = (session as { accessToken?: string } | null)?.accessToken;
        const result = await getDocsByIdsMutation.mutateAsync({
          ids: missingDocIds,
          token,
        });
        if (Array.isArray(result) && result.length > 0) {
          const hits = result as FacetedQueryHit[];
          setFacetedDocuments((prev) => {
            const existingIds = new Set(prev.map((doc) => String(doc.id)));
            const toAdd: FacetedQueryHit[] = [];
            hits.forEach((hit) => {
              const hitId = String(hit.id);
              if (!existingIds.has(hitId)) {
                existingIds.add(hitId);
                toAdd.push(hit);
              }
            });
            return [...prev, ...toAdd];
          });
        }
      } catch (err) {
        console.error('Failed to fetch missing docs for facet:', err);
      }
    },
    [getDocsByIdsMutation, loadedDocIds, session, setFacetedDocuments]
  );

  return { ensureDocumentsLoaded };
};
