import { FiList } from '@react-icons/all-files/fi/FiList';
import TypePill from '@/components/TypePill';
import styled from '@emotion/styled';
import { useText } from '@/components';
import { Cluster } from '@/server/routers/document';
import { FlatTreeNode, getAllNodeData } from '@/components/Tree';
import { ListItem } from '../ui/ListItem';
import { ListPane } from '../ui/ListPane';

type EntityTypesListProps = {
  isEmpty: boolean;
  isLoading?: boolean;
  emptyMessage: string;
  selectedType: string | undefined;
  clustersByType: Record<string, Cluster[]>;
  onTypeSelection: (type: string) => void;
  taxonomy: { [x: string]: FlatTreeNode };
};

export function EntityTypesList({
  isEmpty,
  isLoading,
  emptyMessage,
  selectedType,
  clustersByType,
  onTypeSelection,
  taxonomy,
}: EntityTypesListProps) {
  const t = useText('clusters');

  return (
    <ListPane
      title={t('types')}
      icon={FiList}
      isEmpty={isEmpty}
      isLoading={isLoading}
      emptyMessage={emptyMessage}
    >
      {!isEmpty &&
        Object.keys(clustersByType).map((type) => {
          return (
            <ListItem
              key={type}
              onClick={() => onTypeSelection(type)}
              selected={type === selectedType}
            >
              <TypePill
                color={getAllNodeData(taxonomy, type).color}
                className="min-w-0"
              >
                {type}
              </TypePill>
              <NumberLabel>
                <span>
                  ({clustersByType[type].length} {t('entities').toLowerCase()})
                </span>
              </NumberLabel>
            </ListItem>
          );
        })}
    </ListPane>
  );
}

const NumberLabel = styled.div`
  display: flex;
  flex-direction: row;
  gap: 4px;
  align-items: center;
  color: var(--muted-foreground);
  font-size: 14px;
  margin-left: auto;
`;
