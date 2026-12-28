import { useText } from '@/components';
import { FlatTreeObj, getAllNodeData } from '@/components/Tree';
import {
  Autocomplete,
  AutocompleteItem,
  AutocompleteSection,
} from '@heroui/react';
import { css } from '@emotion/css';
import { darken, lighten } from 'polished';
import { ProcessedCluster } from '../../DocumentProvider/types';

type MentionClusterSelectProps = {
  labelledBy: string;
  selectedCluster: ProcessedCluster | null;
  onSelectCluster: (cluster: ProcessedCluster | null) => void;
  clusterGroups: Record<string, ProcessedCluster[]>;
  taxonomy: FlatTreeObj;
};

const headingClass = (color: string) =>
  css`
    && {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      align-items: center;
      width: 100%;
      margin: 4px 0;
      padding: 4px 8px;
      border-radius: 6px;
      background: ${lighten(0.1, color)};
      border: 1px solid ${darken(0.05, color)};
      color: ${darken(0.5, color)};
      font-size: 14px;
      font-weight: 700;
      text-transform: uppercase;
    }
  `;

const MentionClusterSelect = ({
  labelledBy,
  selectedCluster,
  onSelectCluster,
  clusterGroups,
  taxonomy,
}: MentionClusterSelectProps) => {
  const t = useText('document');

  const sections = Object.entries(clusterGroups).map(([type, clusters]) => {
    const { label, color } = getAllNodeData(taxonomy, type);
    return (
      <AutocompleteSection
        key={type}
        title={label}
        classNames={{ heading: headingClass(color) }}
      >
        {[...clusters]
          .sort((a, b) => a.title.localeCompare(b.title))
          .map((cluster) => (
            <AutocompleteItem
              key={String(cluster.id)}
              textValue={cluster.title}
              className="px-2 py-1 text-sm text-foreground data-[hover=true]:bg-secondary data-[selectable=true]:focus:bg-secondary data-[focus-visible=true]:outline-0"
            >
              {cluster.title}
            </AutocompleteItem>
          ))}
      </AutocompleteSection>
    );
  });

  return (
    <Autocomplete
      aria-labelledby={labelledBy}
      selectedKey={selectedCluster ? String(selectedCluster.id) : null}
      onSelectionChange={(selectedKey) => {
        if (selectedKey == null) {
          onSelectCluster(null);
          return;
        }
        const found = Object.values(clusterGroups)
          .flat()
          .find((cluster) => String(cluster.id) === String(selectedKey));
        onSelectCluster(found ?? null);
      }}
      variant="flat"
      size="lg"
      isVirtualized={false}
      placeholder={t('selectCluster')}
      popoverProps={{ placement: 'bottom', shouldFlip: false }}
      maxListboxHeight={256}
      scrollShadowProps={{ isEnabled: false, hideScrollBar: false }}
      classNames={{
        base: 'w-full',
        popoverContent: 'bg-popover text-popover-foreground',
      }}
      inputProps={{
        classNames: {
          inputWrapper:
            'bg-secondary shadow-none data-[hover=true]:bg-secondary group-data-[focus=true]:bg-secondary group-data-[focus-visible=true]:ring-primary group-data-[focus-visible=true]:ring-offset-0',
          input:
            'text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none',
        },
      }}
      listboxProps={{
        emptyContent: t('leftSidebar.clustersContent.noResults'),
      }}
    >
      {sections}
    </Autocomplete>
  );
};

export default MentionClusterSelect;
