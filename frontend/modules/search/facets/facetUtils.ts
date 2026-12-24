import { FacetedQueryOutput } from '@/server/routers/search';

export type FacetUrlFilters = {
  annotations: { type: string; value: string }[];
  metadata: { type: string; value: string }[];
};

type RawFacetChild = {
  id?: string;
  key?: string;
  ids_ER?: string[] | string;
  display_name?: string;
  displayName?: string;
  doc_ids?: string[] | string;
  is_linked?: boolean;
};

type RawFacetGroup = {
  key?: string;
  name?: string;
  children?: RawFacetChild[];
};

export type GroupedFacet = {
  filterType: string;
  key: string;
  n_children: number;
  children: {
    display_name: string;
    ids_ER: string[];
    doc_ids: string[];
    is_linked: boolean;
    key: string;
  }[];
};

const getCacheFacetGroups = (facetsCache: unknown): RawFacetGroup[] => {
  if (!facetsCache || typeof facetsCache !== 'object') return [];
  if (Array.isArray(facetsCache)) return facetsCache as RawFacetGroup[];
  const facets = (facetsCache as { facets?: unknown }).facets;
  return Array.isArray(facets) ? (facets as RawFacetGroup[]) : [];
};

const getLiveAnnotations = (liveFacets: unknown): RawFacetGroup[] => {
  if (!liveFacets || typeof liveFacets !== 'object') return [];
  const annotations = (liveFacets as { annotations?: unknown }).annotations;
  return Array.isArray(annotations) ? (annotations as RawFacetGroup[]) : [];
};

const toIdArray = (value: string[] | string | undefined): string[] =>
  Array.isArray(value) ? value : value ? [value] : [];

const toGroupedChild = (child: RawFacetChild) => ({
  display_name: child.display_name || child.displayName || '',
  ids_ER: toIdArray(child.ids_ER),
  doc_ids: toIdArray(child.doc_ids),
  is_linked: !!child.is_linked,
  key: child.key || child.id || '',
});

// Convert incoming facets (either cache array or live facets object)
// into a simple list of groups the UI can render.
export const toGroupedFacets = (facetsInput: unknown): GroupedFacet[] => {
  if (!facetsInput) return [];

  if (typeof facetsInput === 'object' && !Array.isArray(facetsInput)) {
    const facets = (facetsInput as { facets?: unknown }).facets;
    if (Array.isArray(facets)) return toGroupedFacets(facets);
  }

  if (Array.isArray(facetsInput)) {
    return (facetsInput as RawFacetGroup[]).map((group) => ({
      filterType: 'annotation',
      key: group.key || group.name || '',
      n_children: (group.children || []).length,
      children: (group.children || []).map(toGroupedChild),
    }));
  }

  if (typeof facetsInput === 'object') {
    const annotations = (facetsInput as { annotations?: unknown }).annotations;
    if (Array.isArray(annotations)) {
      return (annotations as RawFacetGroup[]).map((facet) => ({
        filterType: 'annotation',
        key: facet.key || '',
        n_children: (facet.children || []).length,
        children: (facet.children || []).map(toGroupedChild),
      }));
    }
  }

  return [];
};

export const getFacetsFromUrl = (
  facets: Record<string, string | string[] | undefined>
): FacetUrlFilters => {
  return Object.keys(facets).reduce(
    (acc, key) => {
      const [type, k] = key.split('_');
      const value = facets[key];

      const arrayToMutate =
        type === 'annotation' ? acc.annotations : acc.metadata;

      if (Array.isArray(value)) {
        const values = value.map((v) => ({ type: k, value: v }));
        arrayToMutate.push(...values);
      } else if (value) {
        arrayToMutate.push({ type: k, value });
      }

      return acc;
    },
    {
      annotations: [] as { type: string; value: string }[],
      metadata: [] as { type: string; value: string }[],
    }
  );
};

export const normalizeCachedFacets = (
  facetsCache: unknown
): FacetedQueryOutput['facets'] | undefined => {
  const cacheFacets = getCacheFacetGroups(facetsCache);
  return cacheFacets.length > 0
    ? ({
        annotations: cacheFacets,
        metadata: [],
      } as unknown as FacetedQueryOutput['facets'])
    : undefined;
};

export const buildFacetMappings = (
  liveFacets: FacetedQueryOutput['facets'] | undefined,
  facetsCache: unknown
) => {
  const filterIdToDisplayName: Record<string, string> = {};
  const filterIdToDocIds: Record<string, Set<string>> = {};

  [getLiveAnnotations(liveFacets), getCacheFacetGroups(facetsCache)].forEach(
    (groups) => {
      groups.forEach((group) => {
        (group.children || []).forEach((child) => {
          const idsER = toIdArray(child.ids_ER);
          idsER.forEach((id) => {
            if (!id) return;
            if (!filterIdToDisplayName[id]) {
              filterIdToDisplayName[id] =
                child.display_name || child.displayName || child.key || '';
            }
          });

          const docIds = toIdArray(child.doc_ids).map((d) => String(d));
          if (docIds.length === 0) return;
          const ids = idsER.length > 0 ? idsER : child.key ? [child.key] : [];
          ids.forEach((rawId) => {
            if (!rawId) return;
            const id = rawId.toLowerCase().trim();
            if (!filterIdToDocIds[id]) filterIdToDocIds[id] = new Set<string>();
            docIds.forEach((d) => filterIdToDocIds[id].add(d));
          });
        });
      });
    }
  );

  return { filterIdToDisplayName, filterIdToDocIds };
};
