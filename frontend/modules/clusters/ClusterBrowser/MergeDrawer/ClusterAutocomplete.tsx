import { FlatTreeNode, getAllNodeData } from '@/components/Tree';
import { ClusterWithDocId } from '../types';
import { AutocompleteItem, AutocompleteSection } from '@heroui/react';
import { StyledAutocomplete } from '@/components/StyledAutocomplete/StyledAutocomplete';
import { getClusterKey, getInfoFromClusterKey } from './utils';
import { groupBy } from '@/utils/shared';
import { css } from '@emotion/css';
import { darken, lighten } from 'polished';
import { useText } from '@/components';

type ClusterAutocompleteProps = {
  clusters: ClusterWithDocId[];
  selectedCluster: ClusterWithDocId | null;
  setSelectedCluster: (c: ClusterWithDocId | null) => void;
  taxonomy: { [x: string]: FlatTreeNode };
};

export function ClusterAutocomplete({
  clusters,
  selectedCluster,
  setSelectedCluster,
  taxonomy,
}: ClusterAutocompleteProps) {
  const t = useText('clusters');
  const grouped = Object.entries(groupBy(clusters, (c) => c.type));

  const headingClass = (color: string) =>
    css`
      && {
        position: sticky;
        top: 0;
        z-index: 20;
        display: inline-block;
        width: auto;
        max-width: 100%;
        margin: 4px 0;
        padding: 2px 6px;
        overflow: hidden;
        border-radius: 6px;
        background: ${lighten(0.1, color)};
        color: ${darken(0.5, color)};
        font-size: 14px;
        line-height: 20px;
        font-weight: 700;
        text-overflow: ellipsis;
        text-transform: uppercase;
        white-space: nowrap;
      }
    `;

  return (
    <StyledAutocomplete
      placeholder={t('merge.entitySelectionPlaceholder')}
      selectedKey={getClusterKey(selectedCluster)}
      onSelectionChange={(key: string | null) => {
        const info = getInfoFromClusterKey(key);
        const found = clusters.find(
          (c) => c.id === info?.clusterId && c.docId === info.docId
        );
        setSelectedCluster(found ?? null);
      }}
      variant="bordered"
      aria-label={t('merge.entitySelectionPlaceholder')}
      scrollShadowProps={{
        isEnabled: false,
      }}
      isVirtualized={false}
      listboxProps={{
        emptyContent: t('merge.noEntityFound'),
      }}
    >
      {grouped.map(([type, entities]) => (
        <AutocompleteSection
          key={type}
          title={type}
          classNames={{
            heading: headingClass(getAllNodeData(taxonomy, type).color),
          }}
        >
          {entities
            .sort((a, b) => a.title.localeCompare(b.title))
            .map((e) => (
              <AutocompleteItem key={getClusterKey(e)}>
                {e.title}
              </AutocompleteItem>
            ))}
        </AutocompleteSection>
      ))}
    </StyledAutocomplete>
  );
}
