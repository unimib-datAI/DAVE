import { useCallback } from 'react';
import { flushSync } from 'react-dom';
import {
  selectActiveEntityAnnotations,
  selectDocumentTagTypeFilter,
  useDocumentDispatch,
  useSelector,
} from './selectors';

const VIEW_INDEX = 0;

/**
 * Highlight an annotation and scroll the document to it. The scrolling is done
 * by the document view, which can reach annotations it has not rendered yet.
 */
export const useRevealAnnotation = () => {
  const dispatch = useDocumentDispatch();
  const annotations = useSelector((state) =>
    selectActiveEntityAnnotations(state, VIEW_INDEX)
  );
  const typeFilter = useSelector((state) =>
    selectDocumentTagTypeFilter(state, VIEW_INDEX)
  );

  return useCallback(
    (annotationId: number) => {
      const annotation = annotations.find((ann) => ann.id === annotationId);
      // A filtered-out type is not rendered, so it could not be scrolled to
      const isFilteredOut =
        annotation !== undefined &&
        !typeFilter.some(
          (type) => type.toLowerCase() === annotation.type.toLowerCase()
        );
      if (isFilteredOut) {
        dispatch({
          type: 'setView',
          payload: {
            viewIndex: VIEW_INDEX,
            view: { typeFilter: [...typeFilter, annotation.type] },
          },
        });
      }

      // Cleared first, so that asking for the same one again works. Flush it
      // so the reset state is committed before the next frame sets the id.
      flushSync(() => {
        dispatch({
          type: 'highlightAnnotation',
          payload: { annotationId: -1 },
        });
      });
      requestAnimationFrame(() => {
        dispatch({ type: 'highlightAnnotation', payload: { annotationId } });
      });
    },
    [annotations, typeFilter, dispatch]
  );
};
