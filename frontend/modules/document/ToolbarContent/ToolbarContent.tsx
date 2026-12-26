import { selectDocumentData, useSelector } from '../DocumentProvider/selectors';
import { ToolbarHeading, useText } from '@/components';
import { useRouter } from 'next/router';
import { useAtomValue } from 'jotai';
import { activeCollectionAtom } from '@/atoms/collection';
import SaveStatusIndicator from './SaveStatusIndicator';
import UnsavedChangesGuard from './UnsavedChangesGuard';
import { useDocumentSave } from '../DocumentProvider/DocumentSaveContext';
import { FileText } from 'lucide-react';

const ToolbarContent = () => {
  const t = useText('document');
  const document = useSelector(selectDocumentData);
  const { dirty } = useDocumentSave();
  const router = useRouter();
  const activeCollection = useAtomValue(activeCollectionAtom);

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
      const collectionId =
        typeof router.query.collectionId === 'string'
          ? router.query.collectionId
          : activeCollection?.id;
      const fallbackUrl = collectionId
        ? `/collections/${collectionId}`
        : '/';

      if (dirty) {
        // Let the guard show the unsaved-changes dialog instead of closing
        // the tab, which would bypass it.
        router.push(fallbackUrl);
        return;
      }

      window.close();

      // If tab closing is blocked, redirect to the collection's document list
      setTimeout(() => {
        router.push(fallbackUrl);
      }, 100);
    }
  };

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
      <SaveStatusIndicator hasUnsavedChanges={dirty} />
      <UnsavedChangesGuard />
    </ToolbarHeading>
  );
};

export default ToolbarContent;
