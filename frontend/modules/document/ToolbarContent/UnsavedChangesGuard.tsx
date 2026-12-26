import { useText } from '@/components';
import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@heroui/react';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import { useDocumentSave } from '../DocumentProvider/DocumentSaveContext';
import {
  selectDocumentData,
  useSelector,
} from '../DocumentProvider/selectors';

// Next.js aborts a route change when a routeChangeStart listener throws.
const ABORT = 'Navigation cancelled: the document has unsaved changes.';

const UnsavedChangesGuard = () => {
  const t = useText('document');
  const router = useRouter();
  const document = useSelector(selectDocumentData);
  const { dirty, save, saveStatus, canUpdate } = useDocumentSave();
  // Where the user wanted to go (as router.push accepts it), while the dialog is open.
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const [savingToLeave, setSavingToLeave] = useState(false);
  // Read inside the router callbacks, which are registered once.
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  // Set while leaving on purpose, so the guard lets that navigation through.
  const allowRef = useRef(false);

  // Path without base path, query and hash: navigating to the same document
  // (e.g. another #annotation) is not leaving it.
  const pathOf = (url: string) => {
    let path = url.split(/[?#]/)[0];
    if (router.basePath && path.startsWith(router.basePath)) {
      path = path.slice(router.basePath.length);
    }
    return path.replace(/\/$/, '') || '/';
  };
  const withoutBasePath = (url: string) =>
    router.basePath && url.startsWith(router.basePath)
      ? url.slice(router.basePath.length) || '/'
      : url;

  // Tab close / reload: only the browser's own prompt is possible.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // In-app navigation: links, the back arrow, and the browser's back/forward.
  useEffect(() => {
    const blocks = (url: string) =>
      dirtyRef.current &&
      !allowRef.current &&
      pathOf(url) !== pathOf(router.asPath);

    const onRouteChangeStart = (url: string) => {
      if (!blocks(url)) return;
      setPendingUrl(withoutBasePath(url));
      // Same arguments Next.js passes: other listeners (the progress bar) read them.
      router.events.emit('routeChangeError', ABORT, url, { shallow: false });
      throw ABORT;
    };

    // Back/forward: the browser has already moved, so step back to this
    // document and ask; leaving then re-runs the navigation.
    router.beforePopState(({ as }) => {
      if (!blocks(as)) return true;
      setPendingUrl(withoutBasePath(as));
      window.history.go(1);
      return false;
    });

    router.events.on('routeChangeStart', onRouteChangeStart);
    return () => {
      router.events.off('routeChangeStart', onRouteChangeStart);
      router.beforePopState(() => true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  const leave = (url: string) => {
    allowRef.current = true;
    setPendingUrl(null);
    setSavingToLeave(false);
    router.push(url).finally(() => {
      allowRef.current = false;
    });
  };

  const stay = () => {
    setPendingUrl(null);
    setSavingToLeave(false);
  };

  const saveAndLeave = async () => {
    if (!pendingUrl) return;
    const target = pendingUrl;
    setSavingToLeave(true);
    const saved = await save();
    if (saved) {
      leave(target);
    } else {
      setSavingToLeave(false);
    }
  };

  const saveFailed = saveStatus === 'error' && !savingToLeave;

  return (
    <Modal
      isOpen={pendingUrl !== null}
      onClose={stay}
      isDismissable={!savingToLeave}
      hideCloseButton
      size="lg"
      classNames={{
        base: 'rounded-xl bg-background text-foreground',
      }}
    >
      <ModalContent>
        {() => (
          <>
            <ModalHeader className="px-6 pb-2 pt-6">
              <h2 className="text-2xl font-semibold leading-tight text-foreground">
                {t('toolbar.leaveTitle', { name: document.name })}
              </h2>
            </ModalHeader>
            <ModalBody className="gap-2 px-6 py-3">
              <p className="text-base leading-relaxed text-foreground">
                {t('toolbar.leaveMessage')}
              </p>
              {saveFailed && (
                <p role="alert" className="text-sm text-destructive">
                  {t('toolbar.leaveSaveFailed')}
                </p>
              )}
            </ModalBody>
            <ModalFooter className="flex flex-row gap-2 px-6 pb-6 pt-4">
              <Button
                type="button"
                color="primary"
                radius="sm"
                className="h-10 flex-1 bg-primary text-sm font-medium text-primary-foreground"
                isLoading={savingToLeave}
                isDisabled={!canUpdate}
                onPress={saveAndLeave}
              >
                {t('toolbar.leaveYes')}
              </Button>
              <Button
                type="button"
                variant="flat"
                radius="sm"
                className="h-10 flex-1 bg-secondary text-sm font-medium text-foreground"
                isDisabled={savingToLeave}
                onPress={() => pendingUrl && leave(pendingUrl)}
              >
                {t('toolbar.leaveNo')}
              </Button>
              <Button
                type="button"
                variant="flat"
                radius="sm"
                className="h-10 shrink-0 bg-secondary px-5 text-sm font-medium text-foreground"
                isDisabled={savingToLeave}
                onPress={stay}
              >
                {t('toolbar.leaveCancel')}
              </Button>
            </ModalFooter>
          </>
        )}
      </ModalContent>
    </Modal>
  );
};

export default UnsavedChangesGuard;
