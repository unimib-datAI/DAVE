import { useText } from '@/components';
import { useDocumentPermissions } from '@/hooks';
import { cn } from '@/lib/utils';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  selectDocumentClusters,
  useSelector,
} from '../DocumentProvider/selectors';
import ClusterList, { ClusterSortMode } from './ClusterGroupsList';
import ClusterMentionsDetail from './ClusterMentionsDetail';
import EditClusters from './EditClusters';
import EntitiesHelpModal from './EntitiesHelpModal';
import { ProcessedCluster } from '../DocumentProvider/types';

const SidebarClusters = () => {
  const t = useText('document');
  const { canUpdate } = useDocumentPermissions();
  const clusterGroups = useSelector(selectDocumentClusters);
  const [clusterGroupsState, setClusterGroupsState] = useState(clusterGroups);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortMode, setSortMode] = useState<ClusterSortMode>('ALPHABETICAL');
  const [openTypes, setOpenTypes] = useState<Set<string>>(() => new Set());
  const [selectedCluster, setSelectedCluster] =
    useState<ProcessedCluster | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  // Update local state when selector value changes
  useEffect(() => {
    setClusterGroupsState(clusterGroups);
  }, [clusterGroups]);

  const searchQuery = searchTerm.trim().toLowerCase();

  const matchingTypesKey = useMemo(() => {
    if (!searchQuery || !clusterGroupsState) return '';
    return Object.keys(clusterGroupsState)
      .filter((type) =>
        clusterGroupsState[type].some((cluster) =>
          cluster.title.toLowerCase().includes(searchQuery)
        )
      )
      .join('\u0000');
  }, [clusterGroupsState, searchQuery]);

  // Searching opens every matching category by default; clearing the search
  // closes them again.
  useEffect(() => {
    setOpenTypes(
      searchQuery
        ? new Set(matchingTypesKey.split('\u0000').filter(Boolean))
        : new Set()
    );
  }, [searchQuery, matchingTypesKey]);

  const toggleType = (type: string) => {
    setOpenTypes((current) => {
      const next = new Set(current);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const collapseAll = () => setOpenTypes(new Set());

  return clusterGroups ? (
    <div className="flex h-full min-h-0 flex-col">
      {selectedCluster ? (
        <ClusterMentionsDetail
          cluster={selectedCluster}
          onBack={() => setSelectedCluster(null)}
        />
      ) : (
        <>
          <div className="flex shrink-0 flex-col gap-3 px-6 pt-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold leading-tight text-foreground">
                {t('leftSidebar.clustersContent.title')}
              </h2>
              <button
                type="button"
                aria-label={t('leftSidebar.clustersContent.helpButtonLabel')}
                title={t('leftSidebar.clustersContent.helpButtonLabel')}
                onClick={() => setIsHelpOpen(true)}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-base font-medium leading-none text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                ?
              </button>
            </div>
            <div className="flex h-10 w-full items-center gap-2 rounded-lg bg-secondary px-3 focus-within:ring-2 focus-within:ring-primary">
              <Search
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id="entity-search-input"
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                className="h-full w-full bg-transparent p-0 text-sm text-foreground outline-none placeholder:text-muted-foreground"
                spellCheck="false"
                placeholder={t('leftSidebar.clustersContent.searchPlaceholder')}
                aria-label={t('leftSidebar.clustersContent.searchPlaceholder')}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-sm">
              <button
                type="button"
                onClick={collapseAll}
                className="cursor-pointer border-none bg-transparent p-0 font-semibold text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {t('leftSidebar.clustersContent.collapseAll')}
              </button>
              <div className="flex items-center gap-2">
                <span className="text-foreground">
                  {t('leftSidebar.clustersContent.orderBy')}
                </span>
                <button
                  type="button"
                  title={t('leftSidebar.clustersContent.alphabeticalOrder')}
                  aria-label={t(
                    'leftSidebar.clustersContent.alphabeticalOrder'
                  )}
                  aria-pressed={sortMode === 'ALPHABETICAL'}
                  onClick={() => setSortMode('ALPHABETICAL')}
                  className={cn(
                    'cursor-pointer border-none bg-transparent p-0 font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    sortMode === 'ALPHABETICAL' &&
                      'underline underline-offset-2'
                  )}
                >
                  ABC
                </button>
                <button
                  type="button"
                  title={t('leftSidebar.clustersContent.mentionOrder')}
                  aria-label={t('leftSidebar.clustersContent.mentionOrder')}
                  aria-pressed={sortMode === 'NUMBER_MENTIONS'}
                  onClick={() => setSortMode('NUMBER_MENTIONS')}
                  className={cn(
                    'cursor-pointer border-none bg-transparent p-0 font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    sortMode === 'NUMBER_MENTIONS' &&
                      'underline underline-offset-2'
                  )}
                >
                  #
                </button>
              </div>
            </div>
          </div>
          <div className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-4">
            {clusterGroupsState && (
              <ClusterList
                clusterGroups={clusterGroupsState}
                searchTerm={searchQuery}
                sortMode={sortMode}
                openTypes={openTypes}
                onToggleType={toggleType}
                onSelectCluster={setSelectedCluster}
              />
            )}
          </div>
          <div className="shrink-0 px-6 pb-6 pt-4">
            <button
              type="button"
              disabled={!canUpdate}
              title={!canUpdate ? t('noUpdatePermission') : undefined}
              onClick={() => setIsEditOpen(true)}
              className="h-11 w-full rounded-xl bg-secondary px-4 text-base font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('leftSidebar.clustersContent.joinEntities')}
            </button>
          </div>
        </>
      )}
      {clusterGroupsState && (
        <EditClusters
          isOpen={isEditOpen}
          onOpenChange={setIsEditOpen}
          onEdit={(newGroups) => {
            setClusterGroupsState(newGroups);
          }}
          clusterGroups={clusterGroupsState}
        />
      )}
      <EntitiesHelpModal
        isOpen={isHelpOpen}
        onClose={() => setIsHelpOpen(false)}
      />
    </div>
  ) : null;
};

export default SidebarClusters;
