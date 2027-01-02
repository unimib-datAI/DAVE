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
    const collectionId =
      typeof router.query.collectionId === 'string'
        ? router.query.collectionId
        : activeCollection?.id;
    router.push(collectionId ? `/collections/${collectionId}` : '/');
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
