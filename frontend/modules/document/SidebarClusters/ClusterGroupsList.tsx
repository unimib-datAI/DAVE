import { activeCollectionAtom } from '@/atoms/collection';
import { useText } from '@/components';
import { useAtomValue } from 'jotai';
import { useMemo } from 'react';
import { ProcessedCluster } from '../DocumentProvider/types';
import ClusterGroup from './ClusterGroup';

export type ClusterSortMode = 'ALPHABETICAL' | 'NUMBER_MENTIONS';

type ClusterListProps = {
  clusterGroups: Record<string, ProcessedCluster[]>;
  searchTerm: string;
  sortMode: ClusterSortMode;
  openTypes: Set<string>;
  onToggleType: (type: string) => void;
  onSelectCluster: (cluster: ProcessedCluster) => void;
};

const sortClusters = (
  clusters: ProcessedCluster[],
  sortMode: ClusterSortMode
) => {
  const sorted = [...clusters];
  if (sortMode === 'NUMBER_MENTIONS') {
    sorted.sort(
      (a, b) =>
        b.mentions.length - a.mentions.length || a.title.localeCompare(b.title)
    );
  } else {
    sorted.sort((a, b) => a.title.localeCompare(b.title));
  }
  return sorted;
};

const ClusterGroupsList = ({
  clusterGroups,
  searchTerm,
  sortMode,
  openTypes,
  onToggleType,
  onSelectCluster,
}: ClusterListProps) => {
  const t = useText('document');
  const activeCollection = useAtomValue(activeCollectionAtom);

  const orderedTypes = useMemo(() => {
    const keys = Object.keys(clusterGroups);
    const typesOrder: string[] = Array.isArray(
      activeCollection?.config?.typesOrder
    )
      ? (activeCollection.config.typesOrder as string[])
      : [];
    if (typesOrder.length === 0) return keys;
    return [
      ...typesOrder.filter((t) => keys.includes(t)),
      ...keys.filter((k) => !typesOrder.includes(k)),
    ];
  }, [clusterGroups, activeCollection]);

  const visibleGroups = useMemo(
    () =>
      orderedTypes
        .map((type) => {
          const allClusters = clusterGroups[type] ?? [];
          const matchingClusters = searchTerm
            ? allClusters.filter((cluster) =>
                cluster.title.toLowerCase().includes(searchTerm)
              )
            : allClusters;
          return {
            type,
            totalCount: allClusters.length,
            clusters: sortClusters(matchingClusters, sortMode),
          };
        })
        .filter(({ clusters }) => clusters.length > 0),
    [orderedTypes, clusterGroups, searchTerm, sortMode]
  );

  if (visibleGroups.length === 0) {
    return (
      <p className="py-2 text-sm text-muted-foreground">
        {t('leftSidebar.clustersContent.noResults')}
      </p>
    );
  }

  return (
    <div className="flex w-full flex-col gap-2">
      {visibleGroups.map(({ type, clusters, totalCount }) => (
        <ClusterGroup
          key={type}
          type={type}
          clusters={clusters}
          totalCount={totalCount}
          isOpen={openTypes.has(type)}
          onToggle={() => onToggleType(type)}
          onSelectCluster={onSelectCluster}
        />
      ))}
    </div>
  );
};

export default ClusterGroupsList;
