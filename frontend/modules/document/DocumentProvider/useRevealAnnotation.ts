import { useCallback } from 'react';
import { useDocumentDispatch } from './selectors';

/**
 * Highlight an annotation and scroll the document to it. The scrolling is done
 * by the document view, which can reach annotations it has not rendered yet.
 */
export const useRevealAnnotation = () => {
  const dispatch = useDocumentDispatch();

  return useCallback(
    (annotationId: number) => {
      // cleared first, so that asking for the same one again works
      dispatch({ type: 'highlightAnnotation', payload: { annotationId: -1 } });
      requestAnimationFrame(() => {
        dispatch({ type: 'highlightAnnotation', payload: { annotationId } });
      });
    },
    [dispatch]
  );
};
