import { useText } from '@/components';
import { getAllNodeData } from '@/components/Tree';
import { ArrowLeft } from 'lucide-react';
import { lighten } from 'polished';
import { Fragment, useMemo } from 'react';
import {
  selectDocumentTaxonomy,
  useSelector,
} from '../DocumentProvider/selectors';
import { ProcessedCluster } from '../DocumentProvider/types';
import { useRevealAnnotation } from '../DocumentProvider/useRevealAnnotation';

type EntityMention = {
  id: number;
  mention: string;
  mentionText: string;
};

type ClusterMentionsDetailProps = {
  cluster: Omit<ProcessedCluster, 'mentions'> & { mentions: EntityMention[] };
  onBack: () => void;
};

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const highlightMention = (text: string, match: string, color: string) => {
  const matchRegex = RegExp(escapeRegExp(match), 'ig');
  const matches = Array.from(text.matchAll(matchRegex));

  return text.split(matchRegex).map((part, index, parts) => (
    <Fragment key={index}>
      {part}
      {index + 1 !== parts.length && (
        <mark
          style={{ backgroundColor: lighten(0.1, color) }}
          className="rounded px-0.5 text-inherit"
        >
          {matches[index]?.[0]}
        </mark>
      )}
    </Fragment>
  ));
};

const ClusterMentionsDetail = ({
  cluster,
  onBack,
}: ClusterMentionsDetailProps) => {
  const t = useText('document');
  const taxonomy = useSelector(selectDocumentTaxonomy);
  const revealAnnotation = useRevealAnnotation();
  const color = useMemo(
    () => getAllNodeData(taxonomy, cluster.type).color,
    [taxonomy, cluster.type]
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-col px-6 pt-6">
        <div className="flex items-start gap-2">
          <button
            type="button"
            aria-label={t('leftSidebar.clustersContent.backToEntities')}
            title={t('leftSidebar.clustersContent.backToEntities')}
            onClick={onBack}
            className="-ml-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ArrowLeft size={20} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <h2
            className="min-w-0 break-words text-xl font-bold leading-tight text-foreground"
            title={cluster.title}
          >
            {cluster.title}
          </h2>
        </div>
        <p className="mt-4 shrink-0 text-base text-foreground">
          {t('leftSidebar.clustersContent.mentions', {
            n: cluster.mentions.length,
          })}
        </p>
      </div>
      <div className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="flex flex-col gap-3 px-6 pb-6">
          {cluster.mentions.map((mention) => (
            <button
              key={mention.id}
              data-testid="mention"
              data-mention-id={mention.id}
              type="button"
              onClick={() => revealAnnotation(mention.id)}
              className="w-full shrink-0 cursor-pointer rounded-lg bg-secondary p-3 text-left text-sm leading-relaxed text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {highlightMention(mention.mentionText, mention.mention, color)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ClusterMentionsDetail;
