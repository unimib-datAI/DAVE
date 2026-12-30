import { ChildNodeWithColor } from '@/components/Tree';
import { EntityAnnotation } from '@/server/routers/document';
import { createContext, MouseEvent, ReactNode, useContext } from 'react';

export const REVEAL_HIGHLIGHT_DURATION_MS = 600;

type NERContextProps = {
  getTaxonomyNode: (key: string) => ChildNodeWithColor;
  highlightAnnotation?: number | null;
  isPersistentHighlightActive?: boolean;
  // True while a revealed annotation is animating, so other ones dim
  isRevealActive?: boolean;
  renderContentHover?: (annotation: EntityAnnotation) => ReactNode;
  onTagClick?: (event: MouseEvent, annotation: EntityAnnotation) => void;
  onTagEnter?: (event: MouseEvent, annotation: EntityAnnotation) => void;
  onTagLeave?: (event: MouseEvent, annotation: EntityAnnotation) => void;
  onTagDelete?: (event: MouseEvent, annotation: EntityAnnotation) => void;
};

export const NERContext = createContext<NERContextProps | undefined>(undefined);

export const useNERContext = () => {
  const ctx = useContext(NERContext);

  if (ctx === undefined) {
    throw new Error('useNERContext must be used within a NERContextProvider');
  }

  return ctx;
};
