import { FiFolder } from '@react-icons/all-files/fi/FiFolder';
import { FiFile } from '@react-icons/all-files/fi/FiFile';
import styled from '@emotion/styled';
import { useText } from '@/components';
import { collectionDocInfo } from '@/server/routers/collection';
import { ListItem } from '../ui/ListItem';
import { ListPane } from '../ui/ListPane';

const DocumentFolderIcon = () => (
  <FiFolder size={12} color="var(--primary)" aria-hidden="true" />
);

type DocumentListProps = {
  selectedDocId: string | undefined;
  docsInfo: collectionDocInfo[];
  isLoading?: boolean;
  onDocumentSelection: (doc: collectionDocInfo) => void;
};

export function DocumentList({
  selectedDocId,
  onDocumentSelection,
  docsInfo,
  isLoading,
}: DocumentListProps) {
  const t = useText('clusters');

  return (
    <ListPane
      title={t('documents')}
      icon={DocumentFolderIcon}
      isLoading={isLoading}
      isEmpty={docsInfo?.length == 0}
      emptyMessage={t('collectionEmpty')}
    >
      {(docsInfo ?? []).map((doc) => {
        return (
          <ListItem
            key={doc.id}
            selected={doc.id === selectedDocId}
            onClick={() => onDocumentSelection(doc)}
          >
            <FiFile />
            <ItemLabel>{doc.name}</ItemLabel>
          </ListItem>
        );
      })}
    </ListPane>
  );
}

const ItemLabel = styled.span`
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;
