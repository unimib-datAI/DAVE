// Asks before leaving a document with unsaved changes.
//
// In-app navigation (links, the toolbar's back arrow, the browser's back and
// forward buttons) is stopped and the app's own dialog offers: stay, leave
// without saving, or save and leave.
//
// Closing or reloading the tab cannot show a custom dialog - browsers only
// allow their own built-in prompt there (`beforeunload`), so that one is used.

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

type Props = {
  /** The document has changes that are not saved. */
  dirty: boolean;
  /** Starts a save (ToolbarContent's handleSave); absent if the user cannot save. */
  onSave?: () => void;
  /** The last save attempt failed. */
  saveFailed: boolean;
};

// Next.js aborts a route change when a routeChangeStart listener throws.
const ABORT = 'Navigation cancelled: the document has unsaved changes.';

const UnsavedChangesGuard = ({ dirty, onSave, saveFailed }: Props) => {
  const t = useText('document');
  const router = useRouter();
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
    let p = url.split(/[?#]/)[0];
    if (router.basePath && p.startsWith(router.basePath)) p = p.slice(router.basePath.length);
    return p.replace(/\/$/, '') || '/';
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

  // In-app navigation.
  useEffect(() => {
    const blocks = (url: string) =>
      dirtyRef.current && !allowRef.current && pathOf(url) !== pathOf(router.asPath);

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

  // "Save and leave": go once the save has gone through (dirty is cleared);
  // stay with the dialog open if it failed.
  useEffect(() => {
    if (!savingToLeave || !pendingUrl) return;
    if (!dirty) leave(pendingUrl);
    else if (saveFailed) setSavingToLeave(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savingToLeave, dirty, saveFailed, pendingUrl]);

  const stay = () => {
    setPendingUrl(null);
    setSavingToLeave(false);
  };

  return (
    <Modal isOpen={pendingUrl !== null} onClose={stay} isDismissable={!savingToLeave}>
      <ModalContent>
        <ModalHeader>
          <strong style={{ fontSize: 18 }}>{t('toolbar.leaveTitle')}</strong>
        </ModalHeader>
        <ModalBody>
          <span>{t('toolbar.leaveMessage')}</span>
          {saveFailed && !savingToLeave && (
            <span style={{ color: '#c0392b', fontSize: 14 }}>{t('toolbar.leaveSaveFailed')}</span>
          )}
        </ModalBody>
        <ModalFooter style={{ justifyContent: 'space-between' }}>
          <Button size="sm" variant="light" onPress={stay} isDisabled={savingToLeave}>
            {t('toolbar.leaveStay')}
          </Button>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button
              size="sm"
              variant="flat"
              color="danger"
              isDisabled={savingToLeave}
              onPress={() => pendingUrl && leave(pendingUrl)}
            >
              {t('toolbar.leaveDiscard')}
            </Button>
            {onSave && (
              <Button
                size="sm"
                color="primary"
                isLoading={savingToLeave}
                onPress={() => {
                  setSavingToLeave(true);
                  onSave();
                }}
              >
                {t('toolbar.leaveSave')}
              </Button>
            )}
          </div>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default UnsavedChangesGuard;
