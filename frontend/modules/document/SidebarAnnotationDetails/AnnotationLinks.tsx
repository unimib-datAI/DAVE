import { useText } from '@/components';
import { Candidate, EntityAnnotation } from '@/server/routers/document';
import { cn } from '@/lib/utils';
import { FiLink } from '@react-icons/all-files/fi/FiLink';
import { ChevronDown } from 'lucide-react';
import { useMemo, useState } from 'react';

type AnnotationLinksProps = {
  annotation: EntityAnnotation;
};

const isAnnotationNil = (annotation: EntityAnnotation) => {
  const { features } = annotation;
  if (features.is_nil === undefined) {
    return features.linking?.is_nil ?? false;
  }
  return features.is_nil;
};

const CandidateLink = ({
  title,
  url,
  isPrimary = false,
}: {
  title: string;
  url: string;
  isPrimary?: boolean;
}) => (
  <div className="flex items-start gap-2">
    <FiLink
      size={14}
      strokeWidth={1.75}
      aria-hidden="true"
      className="mt-0.5 shrink-0 text-foreground"
    />
    <div className="flex min-w-0 flex-col gap-0.5">
      <span
        className={cn(
          'break-words text-sm text-foreground',
          isPrimary ? 'font-semibold' : 'font-normal'
        )}
      >
        {title || url}
      </span>
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="break-all text-xs text-primary-500 underline underline-offset-2 transition-none hover:text-primary-700 hover:underline"
      >
        {url}
      </a>
    </div>
  </div>
);

const AnnotationLinks = ({ annotation }: AnnotationLinksProps) => {
  const t = useText('document');
  const { features } = annotation;
  const [isOtherCandidatesOpen, setIsOtherCandidatesOpen] = useState(false);

  const isNil = isAnnotationNil(annotation);

  const mainCandidate = useMemo(() => {
    if (isNil) return null;
    const topCandidate = features.linking?.top_candidate;
    const url = features.url || topCandidate?.url;
    if (!url) return null;
    return {
      title: features.title || topCandidate?.title || url,
      url,
    };
  }, [isNil, features.url, features.title, features.linking?.top_candidate]);

  const otherCandidates = useMemo(() => {
    const source: Candidate[] =
      features.additional_candidates &&
      features.additional_candidates.length > 0
        ? features.additional_candidates
        : features.linking?.candidates ?? [];
    const seen = new Set<string>();
    return source.filter((candidate) => {
      if (!candidate.url || candidate.url === mainCandidate?.url) {
        return false;
      }
      if (seen.has(candidate.url)) {
        return false;
      }
      seen.add(candidate.url);
      return true;
    });
  }, [
    features.additional_candidates,
    features.linking?.candidates,
    mainCandidate?.url,
  ]);

  return (
    <>
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-foreground">
          {t('leftSidebar.annotationDetailsContent.link')}
        </h3>
        {mainCandidate ? (
          <CandidateLink
            title={mainCandidate.title}
            url={mainCandidate.url}
            isPrimary
          />
        ) : (
          <p className="text-sm leading-snug text-muted-foreground">
            {t('leftSidebar.annotationDetailsContent.noPrimaryLink')}
          </p>
        )}
      </section>
      <div className="rounded-xl bg-secondary">
        <button
          type="button"
          aria-expanded={isOtherCandidatesOpen}
          onClick={() => setIsOtherCandidatesOpen((open) => !open)}
          className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="text-sm text-muted-foreground">
            {t('leftSidebar.annotationDetailsContent.otherCandidates')}
          </span>
          <ChevronDown
            size={18}
            strokeWidth={1.75}
            aria-hidden="true"
            className={cn(
              'shrink-0 text-muted-foreground transition-transform',
              isOtherCandidatesOpen && 'rotate-180'
            )}
          />
        </button>
        {isOtherCandidatesOpen &&
          (otherCandidates.length > 0 ? (
            <div className="h-64 overflow-y-auto overscroll-contain px-4 pb-4">
              <div className="flex flex-col gap-4">
                {otherCandidates.map((candidate, index) => (
                  <CandidateLink
                    key={`${candidate.url}-${index}`}
                    title={candidate.title}
                    url={candidate.url}
                  />
                ))}
              </div>
            </div>
          ) : (
            <p className="px-4 pb-4 text-sm leading-snug text-muted-foreground">
              {t('leftSidebar.annotationDetailsContent.noCandidates')}
            </p>
          ))}
      </div>
    </>
  );
};

export default AnnotationLinks;
