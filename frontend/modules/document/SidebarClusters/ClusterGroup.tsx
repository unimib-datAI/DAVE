import { getAllNodeData, getNodesPath } from '@/components/Tree';
import TypePill from '@/components/TypePill';
import { cn } from '@/lib/utils';
import { ChevronDown } from 'lucide-react';
import { useMemo } from 'react';
import {
  selectDocumentTaxonomy,
  useSelector,
} from '../DocumentProvider/selectors';
import { ProcessedCluster } from '../DocumentProvider/types';

type ClusterGroupProps = {
  type: string;
  clusters: ProcessedCluster[];
  totalCount: number;
  isOpen: boolean;
  onToggle: () => void;
  onSelectCluster: (cluster: ProcessedCluster) => void;
};

const ClusterGroup = ({
  type,
  clusters,
  totalCount,
  isOpen,
  onToggle,
  onSelectCluster,
}: ClusterGroupProps) => {
  const taxonomy = useSelector(selectDocumentTaxonomy);
  const taxonomyNode = useMemo(
    () => getAllNodeData(taxonomy, type),
    [taxonomy, type]
  );

  const typesPath = useMemo(() => {
    const nodes = getNodesPath(taxonomy, type);
    const path = nodes.map((n) => n.label).join(' / ');
    return path || type;
  }, [taxonomy, type]);

  return (
    <div className="flex flex-col">
      <button
        id={`cluster-group-${type}`}
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className="flex w-full cursor-pointer items-center gap-2 rounded-sm py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <TypePill color={taxonomyNode.color}>{typesPath}</TypePill>
        <span className="text-sm font-medium text-muted-foreground">
          ({totalCount})
        </span>
        <span className="mx-1 h-px flex-1 bg-border" aria-hidden="true" />
        <ChevronDown
          size={18}
          strokeWidth={1.75}
          aria-hidden="true"
          className={cn(
            'shrink-0 text-muted-foreground transition-transform',
            isOpen && 'rotate-180'
          )}
        />
      </button>
      {isOpen && (
        <div className="flex flex-col pb-1 pl-1 pr-1 pt-1">
          {clusters.map((cluster) => (
            <button
              key={cluster.id}
              id={`cluster-${cluster.id}`}
              data-testid="cluster-item"
              data-cluster-id={cluster.id}
              data-cluster-testid={`cluster-${cluster.id}`}
              type="button"
              onClick={() => onSelectCluster(cluster)}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-1 py-1.5 text-left hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span
                className="min-w-0 truncate text-sm text-foreground"
                title={cluster.title}
              >
                {cluster.title}
              </span>
              <span className="shrink-0 text-sm text-foreground">
                {cluster.mentions.length}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default ClusterGroup;
