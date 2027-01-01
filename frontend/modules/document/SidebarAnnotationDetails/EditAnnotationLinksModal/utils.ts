import { Candidate, EntityAnnotation } from '@/server/routers/document';

export type LinkCandidate = {
  title: string;
  url: string;
};

export const toCandidate = (
  candidate: LinkCandidate,
  id: number
): Candidate => ({
  id,
  indexer: 0,
  score: 0,
  raw_score: 0,
  norm_score: 0,
  title: candidate.title,
  url: candidate.url,
});

export const isAnnotationNil = (annotation: EntityAnnotation) => {
  const { features } = annotation;
  if (features.is_nil === undefined) {
    return features.linking?.is_nil ?? false;
  }
  return features.is_nil;
};

export const getPrimaryCandidate = (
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

export const dedupeCandidates = (
  candidates: Candidate[],
  excludedUrl?: string
) => {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    if (!candidate.url || candidate.url === excludedUrl) return false;
    if (seen.has(candidate.url)) return false;
    seen.add(candidate.url);
    return true;
  });
};

export const getOtherCandidates = (
  annotation: EntityAnnotation,
  primary: LinkCandidate | null
): Candidate[] => {
  const { features } = annotation;
  const source: Candidate[] =
    features.additional_candidates &&
    features.additional_candidates.length > 0
      ? features.additional_candidates
      : features.linking?.candidates ?? [];
  return dedupeCandidates(source, primary?.url);
};

export const getAnnotationTypesForEdit = (annotation: EntityAnnotation) =>
  Array.from(
    new Set([annotation.type, ...(annotation.features.types || [])])
  );
