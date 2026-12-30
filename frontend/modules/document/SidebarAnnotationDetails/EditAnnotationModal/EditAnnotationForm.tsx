import { useText } from '@/components';
import { Checkbox } from '@/components/Checkbox';
import { cn } from '@/lib/utils';
import { Candidate, EntityAnnotation } from '@/server/routers/document';
import { Button, ModalBody, ModalFooter } from '@heroui/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDocumentDispatch } from '../../DocumentProvider/selectors';

type EditAnnotationFormProps = {
  annotation: EntityAnnotation;
};

type LinkCandidate = {
  title: string;
  url: string;
};

const isAnnotationNil = (annotation: EntityAnnotation) => {
  const { features } = annotation;
  if (features.is_nil === undefined) {
    return features.linking?.is_nil ?? false;
  }
  return features.is_nil;
};

const getPrimaryCandidate = (
  annotation: EntityAnnotation
): LinkCandidate | null => {
  if (isAnnotationNil(annotation)) return null;
  const { features } = annotation;
  const topCandidate = features.linking?.top_candidate;
  const url = features.url || topCandidate?.url;
  if (!url) return null;
  return {
    title: features.title || topCandidate?.title || url,
    url,
  };
};

const getOtherCandidates = (
  annotation: EntityAnnotation,
  primary: LinkCandidate | null
): Candidate[] => {
  const { features } = annotation;
  const source: Candidate[] =
    features.additional_candidates &&
    features.additional_candidates.length > 0
      ? features.additional_candidates
      : features.linking?.candidates ?? [];
  const seen = new Set<string>();
  return source.filter((candidate) => {
    if (!candidate.url || candidate.url === primary?.url) return false;
    if (seen.has(candidate.url)) return false;
    seen.add(candidate.url);
    return true;
  });
};

type CandidateItemProps = {
  candidate: LinkCandidate;
  isPrimary: boolean;
  onSelectPrimary?: (candidate: LinkCandidate) => void;
  onUnsetPrimary?: () => void;
  className?: string;
};

const CandidateItem = ({
  candidate,
  isPrimary,
  onSelectPrimary,
  onUnsetPrimary,
  className,
}: CandidateItemProps) => (
  <div className={cn('flex items-start gap-3', className)}>
    <Checkbox
      aria-label={candidate.title || candidate.url}
      isSelected={isPrimary}
      onValueChange={() => {
        if (isPrimary) onUnsetPrimary?.();
        else onSelectPrimary?.(candidate);
      }}
      className="mt-0.5 shrink-0"
    />
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="break-words text-base font-medium leading-snug text-foreground">
        {candidate.title || candidate.url}
      </span>
      <a
        href={candidate.url}
        target="_blank"
        rel="noreferrer"
        className="break-all text-sm text-primary-500 underline underline-offset-2 hover:text-primary-700 hover:underline"
      >
        {candidate.url}
      </a>
    </div>
  </div>
);

type SwapState = {
  outgoingUrl: string;
  incomingUrl: string;
  isFadingOut: boolean;
};

const SWAP_FADE_MS = 150;

const EditAnnotationForm = ({ annotation }: EditAnnotationFormProps) => {
  const t = useText('document');
  const dispatch = useDocumentDispatch();
  const [swap, setSwap] = useState<SwapState | null>(null);
  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(
    () => () => {
      timeoutsRef.current.forEach(clearTimeout);
    },
    []
  );

  const primaryCandidate = useMemo(
    () => getPrimaryCandidate(annotation),
    [annotation]
  );
  const otherCandidates = useMemo(
    () => getOtherCandidates(annotation, primaryCandidate),
    [annotation, primaryCandidate]
  );

  const scheduleTimeout = (callback: () => void, delay: number) => {
    const timeoutId = setTimeout(callback, delay);
    timeoutsRef.current.push(timeoutId);
  };

  const handleSelectPrimary = (candidate: LinkCandidate) => {
    if (swap) return;
    const outgoingUrl = primaryCandidate?.url ?? '';
    const incomingUrl = candidate.url;
    setSwap({ outgoingUrl, incomingUrl, isFadingOut: true });

    scheduleTimeout(() => {
      dispatch({
        type: 'editAnnotation',
        payload: {
          annotationId: annotation.id,
          topCandidate: { title: candidate.title, url: candidate.url },
          types: Array.from(
            new Set([annotation.type, ...(annotation.features.types || [])])
          ),
        },
      });
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setSwap((current) =>
            current ? { ...current, isFadingOut: false } : current
          );
          scheduleTimeout(() => setSwap(null), SWAP_FADE_MS);
        });
      });
    }, SWAP_FADE_MS);
  };

  const handleUnsetPrimary = () => {
    if (swap) return;
    dispatch({
      type: 'editAnnotation',
      payload: {
        annotationId: annotation.id,
        topCandidate: null,
        types: Array.from(
          new Set([annotation.type, ...(annotation.features.types || [])])
        ),
      },
    });
  };

  const getSwapClassName = (url: string) => {
    if (!swap) return undefined;
    if (url !== swap.outgoingUrl && url !== swap.incomingUrl) return undefined;
    return cn(
      'transition-opacity duration-150',
      swap.isFadingOut ? 'opacity-0' : 'opacity-100'
    );
  };

  return (
    <>
      <ModalBody className="gap-6 px-8 pb-2 pt-4">
        <section className="flex flex-col gap-3">
          <h3 className="text-base font-semibold text-foreground">
            {t('modals.editAnnotation.primaryLink')}
          </h3>
          {primaryCandidate ? (
            <CandidateItem
              candidate={primaryCandidate}
              isPrimary
              onUnsetPrimary={handleUnsetPrimary}
              className={getSwapClassName(primaryCandidate.url)}
            />
          ) : (
            <p className="text-sm leading-snug text-muted-foreground">
              {t('leftSidebar.annotationDetailsContent.noPrimaryLink')}
            </p>
          )}
        </section>
        <section className="flex flex-col gap-3">
          <h3 className="text-base font-semibold text-foreground">
            {t('modals.editAnnotation.otherCandidates')}
          </h3>
          <div className="h-[440px] overflow-y-auto overscroll-contain rounded-xl bg-secondary p-6">
            {otherCandidates.length > 0 ? (
              <div className="flex flex-col gap-6">
                {otherCandidates.map((candidate) => (
                  <CandidateItem
                    key={candidate.url}
                    candidate={candidate}
                    isPrimary={false}
                    onSelectPrimary={handleSelectPrimary}
                    className={getSwapClassName(candidate.url)}
                  />
                ))}
              </div>
            ) : (
              <p className="text-sm leading-snug text-muted-foreground">
                {t('leftSidebar.annotationDetailsContent.noCandidates')}
              </p>
            )}
          </div>
        </section>
      </ModalBody>
      <ModalFooter className="px-8 pb-8 pt-2">
        <Button
          type="button"
          color="primary"
          radius="sm"
          className="h-11 w-full text-base font-medium"
        >
          {t('modals.editAnnotation.addLink')}
        </Button>
      </ModalFooter>
    </>
  );
};

export default EditAnnotationForm;
