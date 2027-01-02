import { Tooltip } from '@heroui/react';
import { Link } from 'lucide-react';
import AnnotationLinkHoverCard, {
  ANNOTATION_LINK_TOOLTIP_PROPS,
} from '@/modules/document/DocumentViewer/AnnotationLinkHoverCard';
import type { LinkCandidate } from '@/modules/document/SidebarAnnotationDetails/EditAnnotationLinksModal/utils';
import { useAnnotationTooltipIntent } from '@/components/NER/useAnnotationTooltipIntent';

const FACET_LINK_TOOLTIP_PROPS = {
  ...ANNOTATION_LINK_TOOLTIP_PROPS,
  classNames: {
    ...ANNOTATION_LINK_TOOLTIP_PROPS.classNames,
    base: [
      ANNOTATION_LINK_TOOLTIP_PROPS.classNames?.base,
      'data-[placement=left]:before:!-right-1',
    ]
      .filter(Boolean)
      .join(' '),
  },
};

type FacetLinkOption = {
  key?: string;
  display_name?: string;
  ids_ER?: string[];
};

const isHttpUrl = (value: unknown): value is string =>
  typeof value === 'string' && /^https?:\/\//i.test(value);

const getFacetLinkCandidate = (
  option: FacetLinkOption
): LinkCandidate | null => {
  const url = [option.key, ...(option.ids_ER ?? [])].find(isHttpUrl);
  if (!url) return null;
  return {
    title: option.display_name || url,
    url,
  };
};

type FacetOptionLinkProps = {
  tooltipId: number;
  option: FacetLinkOption;
};

export const FacetOptionLink = ({
  tooltipId,
  option,
}: FacetOptionLinkProps) => {
  const candidate = getFacetLinkCandidate(option);
  const { isOpen, triggerHandlers, contentHandlers } =
    useAnnotationTooltipIntent({
      id: tooltipId,
      enabled: true,
      delay: ANNOTATION_LINK_TOOLTIP_PROPS.delay ?? 0,
      closeDelay: ANNOTATION_LINK_TOOLTIP_PROPS.closeDelay ?? 150,
    });

  const triggerClassName =
    'relative z-[2] inline-flex shrink-0 rounded-sm text-muted-foreground transition-colors hover:text-primary focus-visible:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  const icon = <Link size={16} strokeWidth={2.25} aria-hidden="true" />;

  return (
    <Tooltip
      placement="left"
      {...FACET_LINK_TOOLTIP_PROPS}
      trigger="focus"
      isOpen={isOpen}
      content={
        <AnnotationLinkHoverCard
          candidate={candidate}
          onPointerEnter={contentHandlers.onPointerEnter}
          onPointerLeave={contentHandlers.onPointerLeave}
        />
      }
    >
      {candidate ? (
        <a
          href={candidate.url}
          target="_blank"
          rel="noreferrer"
          className={triggerClassName}
          onClick={(event) => event.stopPropagation()}
          {...triggerHandlers}
        >
          {icon}
        </a>
      ) : (
        <span tabIndex={0} className={triggerClassName} {...triggerHandlers}>
          {icon}
        </span>
      )}
    </Tooltip>
  );
};
