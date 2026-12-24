import {
  selectDocumentData,
  selectDocumentDirty,
  useDocumentDispatch,
  useSelector,
  selectCurrentAnnotationSetName,
} from '../DocumentProvider/selectors';
import { ToolbarHeading, useText } from '@/components';
import { useMutation, useContext as useTrpcContext } from '@/utils/trpc';
import { useRouter } from 'next/router';
import { useAtomValue } from 'jotai';
import { useEffect, useRef, useState } from 'react';
import { activeCollectionAtom } from '@/atoms/collection';
import SaveStatusIndicator from './SaveStatusIndicator';
import { AnnotationType } from '../DocumentProvider/types';
import { EntityAnnotation } from '@/server/routers/document';
import { useSession } from 'next-auth/react';
import { message } from 'antd';
import { useDocumentPermissions } from '@/hooks/use-permissions';
import { Button } from '@heroui/react';
import { FileText } from 'lucide-react';

const ToolbarContent = () => {
  const t = useText('document');
  const document = useSelector(selectDocumentData);
  // Single source of truth for "does this document have unsaved changes" -
  // set directly by edit actions in the reducer (see DIRTYING_ACTIONS in
  // reducer.ts) and cleared by dispatching `markSaved` below. Previously
  // this was inferred by diffing a JSON snapshot of the last-saved state
  // against the current state on every render, which was fragile: two
  // independently-serialized copies of "the same" data are one shape
  // difference away from a false positive (which is exactly what happened
  // when the save response's shape changed).
  const dirty = useSelector(selectDocumentDirty);
  const dispatch = useDocumentDispatch();
  const { data: session, status } = useSession();
  // accessToken is not part of the typed Session interface here, cast to any
  const token = (session as any)?.accessToken as string | undefined;
  const save = useMutation(['document.save']);
  const trpcContext = useTrpcContext();
  const router = useRouter();
  const activeCollection = useAtomValue(activeCollectionAtom);
  const currentAnnotationSetName = useSelector(selectCurrentAnnotationSetName);
  const { canUpdate } = useDocumentPermissions();
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'error'>(
    'idle'
  );
  const [lastSaveTime, setLastSaveTime] = useState<Date | null>(null);
  const lastSaveTimeRef = useRef<number>(0);

  const handleSave = () => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }

    // Prevent duplicate saves in quick succession
    if (!dirty && Date.now() - lastSaveTimeRef.current < 3000) {
      return;
    }

    // Prevent saves when user lacks update permission
    if (!canUpdate) {
      message.warning(t('noUpdatePermission'));
      return;
    }

    if (!token || !document.collectionId) {
      message.warning(t('notAuthorized'));
      return;
    }

    setSaveStatus('saving');
    lastSaveTimeRef.current = Date.now();

    // Save the document with annotation sets and features. `collectionId`
    // comes from the document itself (its actual owning collection), not
    // from the globally-persisted "active collection" atom - that atom can
    // be stale/mismatched (e.g. left over from a previously browsed
    // collection) and previously caused facet-cache updates to be written
    // under the wrong collection.
    save.mutate(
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
          lastSaveTimeRef.current = Date.now();
          setLastSaveTime(new Date());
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
        },
        onError: (error: any) => {
          console.error('Failed to save document:', error?.message ?? error);
          setSaveStatus('error');

          // Retry save after 5 seconds on failure
          saveTimeoutRef.current = setTimeout(() => {
            handleSave();
          }, 5000);
        },
      }
    );
  };

  // Expose a global save trigger so other UI can request a save.
  // Usage from other parts of the app:
  //   window.dispatchEvent(new CustomEvent('document:save'))
  useEffect(() => {
    const onGlobalSave = (e: Event) => {
      try {
        // Call the same save handler used by the toolbar button
        handleSave();
      } catch (err) {
        console.error('Global save failed', err);
      }
    };

    window.addEventListener('document:save', onGlobalSave);

    return () => {
      window.removeEventListener('document:save', onGlobalSave);
    };
  }, [handleSave]);

  // Cleanup any pending retry timeout on unmount
  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, []);

  const handleBack = () => {
    // Check if we have a referrer from the same origin
    const referrer = window.document.referrer || '';
    const isFromSameOrigin =
      referrer && referrer.startsWith(window.location.origin);

    if (isFromSameOrigin) {
      // Normal navigation - go back
      router.back();
    } else {
      // Opened in new tab - try to close tab first, then redirect as fallback
      window.close();

      // If tab closing is blocked, redirect to the collection's document list
      const collectionId =
        typeof router.query.collectionId === 'string'
          ? router.query.collectionId
          : activeCollection?.id;
      setTimeout(() => {
        router.push(collectionId ? `/collections/${collectionId}` : '/');
      }, 100);
    }
  };

  // Determine button label based on status
  const saveButtonLabel =
    saveStatus === 'saving'
      ? t('toolbar.saving')
      : saveStatus === 'error'
      ? t('toolbar.saveError')
      : dirty
      ? `${t('toolbar.save')} *`
      : t('toolbar.saved');

  return (
    <ToolbarHeading
      onBack={handleBack}
      backLabel={t('toolbar.backToDocuments')}
      icon={
        <FileText
          className="h-4 w-4 shrink-0 text-muted-foreground"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      }
      title={document.name}
    >
      <div className="flex shrink-0 items-center gap-2.5 pl-2">
        <SaveStatusIndicator
          status={saveStatus === 'error' ? 'error' : saveStatus === 'saving' ? 'saving' : dirty ? 'idle' : 'saved'}
          lastSaveTime={lastSaveTime}
          onRetry={handleSave}
          hasUnsavedChanges={dirty}
        />
        <Button
          auto
          size="sm"
          loading={saveStatus === 'saving'}
          onClick={handleSave}
          disabled={!canUpdate}
          title={
            !canUpdate
              ? t('noUpdatePermission')
              : undefined
          }
          color={
            saveStatus === 'error'
              ? 'danger'
              : saveStatus === 'saving'
              ? 'primary'
              : dirty
              ? 'warning'
              : 'success'
          }
          css={{
            marginLeft: '10px',
            minWidth: '120px',
            opacity: !canUpdate ? 0.5 : 1,
            cursor: !canUpdate ? 'not-allowed' : 'pointer',
            pointerEvents: !canUpdate ? 'none' : 'auto',
          }}
        >
          {saveButtonLabel}
        </Button>
      </div>
    </ToolbarHeading>
  );
};

export default ToolbarContent;
