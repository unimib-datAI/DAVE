import { useText } from '@/components';
import { useMutation, useContext as useTrpcContext } from '@/utils/trpc';
import { message } from 'antd';
import { useSession } from 'next-auth/react';
import { createContext, PropsWithChildren, useContext, useEffect, useRef, useState } from 'react';
import { useDocumentPermissions } from '@/hooks/use-permissions';
import { isAuthDisabled } from '@/utils/auth';
import { selectDocumentData, selectDocumentDirty, useDocumentDispatch, useSelector } from './selectors';

export type SaveStatus = 'idle' | 'saving' | 'error';

type DocumentSaveContextType = {
  dirty: boolean;
  saveStatus: SaveStatus;
  canUpdate: boolean;
  save: () => Promise<boolean>;
};

const DocumentSaveContext = createContext<DocumentSaveContextType | undefined>(
  undefined
);

export const DocumentSaveProvider = ({ children }: PropsWithChildren) => {
  const t = useText('document');
  const document = useSelector(selectDocumentData);
  const dirty = useSelector(selectDocumentDirty);
  const dispatch = useDocumentDispatch();
  const { data: session } = useSession();
  // accessToken is not part of the typed Session interface here, cast to any
  const token = (session as any)?.accessToken as string | undefined;
  const authDisabled = isAuthDisabled();
  const saveMutation = useMutation(['document.save']);
  const trpcContext = useTrpcContext();
  const { canUpdate } = useDocumentPermissions();
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');

  const save = (): Promise<boolean> => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }

    // Prevent duplicate saves in quick succession
    if (!dirty || saveStatus === 'saving') {
      return Promise.resolve(false);
    }

    // Prevent saves when user lacks update permission
    if (!canUpdate) {
      message.warning(t('noUpdatePermission'));
      return Promise.resolve(false);
    }

    if (!document.collectionId || (!authDisabled && !token)) {
      message.warning(t('notAuthorized'));
      return Promise.resolve(false);
    }

    setSaveStatus('saving');

    // Save the document with annotation sets and features. `collectionId`
    // comes from the document itself (its actual owning collection), not
    // from the globally-persisted "active collection" atom - that atom can
    // be stale/mismatched (e.g. left over from a previously browsed
    // collection) and previously caused facet-cache updates to be written
    // under the wrong collection.
    return new Promise((resolve) => {
      saveMutation.mutate(
        {
          collectionId: document.collectionId,
          token,
          docId: String(document.id),
          annotationSets: document.annotation_sets,
          features: document.features,
        },
        {
          onSuccess: () => {
            setSaveStatus('idle');
            dispatch({ type: 'markSaved' });

            // The facets sidebar (pages/search/index.tsx) fetches
            // collection.facetsCache/facetsCachePaginated/facetsCacheSearch
            // with staleTime: Infinity and refetchOnMount: false, so it never
            // notices new/changed facet-cache entries on its own - invalidate
            // them here so a save is reflected without a manual hard refresh.
            try {
              trpcContext.invalidateQueries(['collection.facetsCache']);
              trpcContext.invalidateQueries(['collection.facetsCachePaginated']);
              trpcContext.invalidateQueries(['collection.facetsCacheSearch']);
            } catch (e) {
              console.error('Failed to invalidate facets queries', e);
            }

            // Notify other UI that document has been saved so they can react (e.g. refresh status)
            try {
              window.dispatchEvent(
                new CustomEvent('document:saved', {
                  detail: { docId: document.id, timestamp: Date.now() },
                })
              );
            } catch (e) {
              // Ignore errors in non-browser or restricted environments
            }

            resolve(true);
          },
          onError: (error: any) => {
            console.error('Failed to save document:', error?.message ?? error);
            setSaveStatus('error');

            // Retry save after 5 seconds on failure
            saveTimeoutRef.current = setTimeout(() => {
              save();
            }, 5000);

            resolve(false);
          },
        }
      );
    });
  };

  // Expose a global save trigger so other UI can request a save.
  // Usage from other parts of the app:
  //   window.dispatchEvent(new CustomEvent('document:save'))
  useEffect(() => {
    const onGlobalSave = () => {
      try {
        save();
      } catch (err) {
        console.error('Global save failed', err);
      }
    };

    window.addEventListener('document:save', onGlobalSave);

    return () => {
      window.removeEventListener('document:save', onGlobalSave);
    };
  }, [save]);

  // Cleanup any pending retry timeout on unmount
  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, []);

  return (
    <DocumentSaveContext.Provider
      value={{ dirty, saveStatus, canUpdate, save }}
    >
      {children}
    </DocumentSaveContext.Provider>
  );
};

export const useDocumentSave = () => {
  const context = useContext(DocumentSaveContext);
  if (context === undefined) {
    throw new Error(
      'useDocumentSave must be used within a DocumentSaveProvider'
    );
  }
  return context;
};
