export type AnnotationFeaturesLike = {
  is_nil?: unknown;
  title?: unknown;
  url?: unknown;
  linking?: {
    is_nil?: unknown;
    title?: unknown;
    top_candidate?: {
      title?: unknown;
      url?: unknown;
    } | null;
  } | null;
};

export type AnnotationLinkInfo = {
  isLinked: boolean;
  title: string;
  url: string;
};

/**
 * Resolves an annotation's canonical link from the root `features` fields,
 * falling back to the legacy `features.linking` shape for older documents.
 * A missing link URL is treated as unlinked even when `is_nil` is false.
 */
export function resolveAnnotationLink(
  features?: AnnotationFeaturesLike | null
): AnnotationLinkInfo {
  const linking = features?.linking;
  const isNil =
    typeof features?.is_nil === 'boolean'
      ? features.is_nil
      : linking?.is_nil === true;
  const url = isNil
    ? ''
    : typeof features?.url === 'string'
    ? features.url
    : typeof linking?.top_candidate?.url === 'string'
    ? linking.top_candidate.url
    : '';
  const title = typeof features?.title === 'string' ? features.title : '';

  return {
    isLinked: !isNil && url !== '',
    title,
    url,
  };
}
