import { FlatTreeObj, getAllNodeData } from '@/components/Tree';

export type TypeOption = {
  key: string;
  label: string;
  color: string;
};

export type HierarchicalType = TypeOption & {
  depth: number;
  isLastSibling: boolean;
  ancestorContinuations: boolean[];
};

export const getTypeOptions = (taxonomy: FlatTreeObj): TypeOption[] =>
  Object.keys(taxonomy).map((key) => {
    const node = getAllNodeData(taxonomy, key);
    return { key, label: node.label, color: node.color };
  });

export const buildHierarchicalTypes = (
  taxonomy: FlatTreeObj
): HierarchicalType[] => {
  const keys = Object.keys(taxonomy);
  const keySet = new Set(keys);
  const options = getTypeOptions(taxonomy);
  const optionByKey = new Map(options.map((option) => [option.key, option]));
  const childrenByParent = new Map<string | null, string[]>();

  keys.forEach((key) => {
    const rawParent = taxonomy[key]?.parent ?? null;
    const parent =
      rawParent && rawParent !== key && keySet.has(rawParent)
        ? rawParent
        : null;
    const siblings = childrenByParent.get(parent) ?? [];
    siblings.push(key);
    childrenByParent.set(parent, siblings);
  });

  const rows: HierarchicalType[] = [];
  const visited = new Set<string>();

  const visit = (
    parentKey: string | null,
    depth: number,
    ancestorContinuations: boolean[]
  ) => {
    const children = childrenByParent.get(parentKey) ?? [];
    children.forEach((key, index) => {
      if (visited.has(key)) return;
      visited.add(key);
      const option = optionByKey.get(key);
      if (!option) return;
      const isLastSibling = index === children.length - 1;
      rows.push({
        ...option,
        depth,
        isLastSibling,
        ancestorContinuations,
      });
      visit(
        key,
        depth + 1,
        depth === 0 ? [] : [...ancestorContinuations, !isLastSibling]
      );
    });
  };

  visit(null, 0, []);

  keys.forEach((key) => {
    if (visited.has(key)) return;
    visited.add(key);
    const option = optionByKey.get(key);
    if (!option) return;
    rows.push({
      ...option,
      depth: 0,
      isLastSibling: true,
      ancestorContinuations: [],
    });
    visit(key, 1, []);
  });

  return rows;
};
