import { useText } from '@/components';
import { LinkCandidate } from '@/modules/document/SidebarAnnotationDetails/EditAnnotationLinksModal/utils';
import type { TooltipProps } from '@heroui/react';
import { FiExternalLink } from '@react-icons/all-files/fi/FiExternalLink';
import type { PointerEventHandler } from 'react';

type AnnotationLinkHoverCardProps = {
  candidate: LinkCandidate | null;
  onPointerEnter?: PointerEventHandler<HTMLElement>;
  onPointerLeave?: PointerEventHandler<HTMLElement>;
};

const BUBBLE_CLASSES =
  'max-w-xs rounded-lg bg-primary-100 px-3 py-2 dark:bg-primary-800';

const AnnotationLinkHoverCard = ({
  candidate,
  onPointerEnter,
  onPointerLeave,
}: AnnotationLinkHoverCardProps) => {
  const t = useText('document');

  if (!candidate) {
    return (
      <div
        className={`${BUBBLE_CLASSES} text-xs text-foreground`}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
      >
        {t('annotationLinkTooltip.noLink')}
      </div>
    );
  }

  return (
    <a
      href={candidate.url}
      target="_blank"
      rel="noreferrer"
      className={`group flex flex-col gap-1 transition-colors hover:bg-primary-200 dark:hover:bg-primary-700 ${BUBBLE_CLASSES}`}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1 break-words text-sm font-semibold leading-tight text-foreground">
          {candidate.title}
        </span>
        <FiExternalLink
          size={14}
          strokeWidth={2}
          aria-hidden="true"
          className="mt-0.5 shrink-0 text-foreground opacity-0 transition-opacity group-hover:opacity-100"
        />
      </span>
      <span className="block w-full truncate text-xs leading-tight text-primary-600 underline underline-offset-2 dark:text-primary-300">
        {candidate.url}
      </span>
    </a>
  );
};

export const ANNOTATION_LINK_TOOLTIP_PROPS: Pick<
  TooltipProps,
  'showArrow' | 'classNames' | 'offset' | 'delay' | 'closeDelay'
> = {
  showArrow: true,
  offset: 6,
  delay: 300,
  closeDelay: 150,
  classNames: {
    base: [
      'annotation-link-tooltip',
      'before:!bg-primary-100 dark:before:!bg-primary-800',
      '[&:has(a:hover)]:before:!bg-primary-200 dark:[&:has(a:hover)]:before:!bg-primary-700',
      'before:!transition-colors',
      'before:!shadow-none before:!w-4 before:!h-4 before:!rounded-none',
      'data-[placement=top]:before:!-bottom-1',
    ].join(' '),
    content: '!bg-transparent !p-0 !shadow-none !rounded-none',
  },
};

export default AnnotationLinkHoverCard;
