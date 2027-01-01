import VirtualizedNER from '@/components/NER/VirtualizedNER';
import { SelectionNode } from '@/components/NER/TextNode';
import { useHashUrlId } from '@/hooks';
import { EntityAnnotation } from '@/server/routers/document';
import styled from '@emotion/styled';
import {
  MouseEvent,
  PropsWithChildren,
  RefObject,
  useEffect,
  useMemo,
  useCallback,
  useState,
} from 'react';
import { message } from 'antd';
import { useText } from '@/components';
import { normalizeSelection } from '@/lib/ner/core/selection';
import {
  selectDocumentAction,
  selectDocumentAnnotationMode,
  selectDocumentEraserMode,
  selectDocumentSectionAnnotations,
  selectDocumentTaxonomy,
  selectDocumentText,
  selectFilteredEntityAnnotationsWithSearch,
  selectDocumentLeftSidebarOpen,
  selectHighlightAnnotationId,
  selectSectionsSidebar,
  useDocumentDispatch,
  useSelector,
} from '../DocumentProvider/selectors';
import { useViewIndex } from '../ViewProvider/ViewProvider';
import AnnotationTypeMenu, {
  AnnotationSelection,
} from './AnnotationTypeMenu';
import AnnotationLinkHoverCard, {
  ANNOTATION_LINK_TOOLTIP_PROPS,
} from './AnnotationLinkHoverCard';
import { getPrimaryCandidate } from '@/modules/document/SidebarAnnotationDetails/EditAnnotationLinksModal/utils';

const Container = styled.div({
  padding: '0 20px',
});

const DocumentContainer = styled.div({
  background: '#fff',
  maxWidth: '900px',
  padding: '24px 36px',
  borderRadius: '6px',
  margin: '0 auto',
  contentVisibility: 'auto',
  overflow: 'hidden',
});

type DocumentViewerProps = {
  scrollContainerRef: RefObject<HTMLElement | null>;
};

// Use memoization for the component
const DocumentViewer = ({ scrollContainerRef }: DocumentViewerProps) => {
  const t = useText('document');
  const dispatch = useDocumentDispatch();
  const viewIndex = useViewIndex();
  const text = useSelector(selectDocumentText);
  const taxonomy = useSelector(selectDocumentTaxonomy);
  const annotationMode = useSelector(selectDocumentAnnotationMode);
  const eraserMode = useSelector(selectDocumentEraserMode);
  const highlightAnnotationId = useSelector(selectHighlightAnnotationId);
  const action = useSelector(selectDocumentAction);
  const isLeftSidebarOpen = useSelector(selectDocumentLeftSidebarOpen);
  const sectionsSidebar = useSelector(selectSectionsSidebar);
  const [pendingSelection, setPendingSelection] =
    useState<AnnotationSelection | null>(null);

  // Memoize entity annotations to prevent unnecessary recalculations
  const entityAnnotations = useSelector((state) =>
    selectFilteredEntityAnnotationsWithSearch(state, viewIndex)
  );
  const sectionAnnotations = useSelector(selectDocumentSectionAnnotations);
  const hashUrlId = useHashUrlId();

  // Use all annotations - no pagination filtering
  const allAnnotations = useMemo(() => {
    return entityAnnotations || [];
  }, [entityAnnotations]);

  const allSectionAnnotations = useMemo(() => {
    return sectionAnnotations || [];
  }, [sectionAnnotations]);

  useEffect(() => {
    if (!annotationMode) {
      setPendingSelection(null);
    }
  }, [annotationMode]);

  const closeAnnotationMenu = useCallback(() => {
    setPendingSelection(null);
  }, []);

  // Handle annotation highlight from URL
  useEffect(() => {
    if (hashUrlId) {
      dispatch({
        type: 'highlightAnnotation',
        payload: { annotationId: parseInt(hashUrlId) },
      });
    }
  }, [hashUrlId, dispatch]);

  const isAnnotationDetailsOpen =
    isLeftSidebarOpen && action.value === 'annotationDetails';

  // Memoize event handlers to prevent unnecessary re-renders
  const handleTagClick = useCallback(
    (event: MouseEvent, annotation: EntityAnnotation) => {
      const isTogglingSelectedAnnotation =
        isAnnotationDetailsOpen && highlightAnnotationId === annotation.id;

      requestAnimationFrame(() => {
        if (isTogglingSelectedAnnotation) {
          dispatch({
            type: 'changeAction',
            payload: { action: 'annotationDetails' },
          });
          return;
        }

        dispatch({
          type: 'setUI',
          payload: {
            action: { value: 'annotationDetails' },
            leftActionBarOpen: true,
          },
        });
        // Set the current entity to open the sidebar annotation details
        dispatch({
          type: 'setCurrentEntityId',
          payload: {
            viewIndex,
            annotationId: annotation.id,
          },
        });
        dispatch({
          type: 'highlightAnnotation',
          payload: { annotationId: annotation.id },
        });
      });
    },
    [
      dispatch,
      highlightAnnotationId,
      isAnnotationDetailsOpen,
      viewIndex,
    ]
  );

  const handleTagDelete = useCallback(
    (event: MouseEvent, annotation: EntityAnnotation) => {
      // Remove console.log to improve performance
      dispatch({
        type: 'deleteAnnotation',
        payload: {
          viewIndex,
          id: annotation.id,
        },
      });
    },
    [dispatch, viewIndex]
  );

  const onTextSelection = useCallback(
    (selection: SelectionNode) => {
      if (!annotationMode) {
        return;
      }

      const result = normalizeSelection(text, selection, allAnnotations);
      if (result.status === 'blank') return;
      if (result.status === 'overlap') {
        message.warning(t('selectionOverlaps'));
        return;
      }

      // Clear any highlighted annotation when selecting text for a new annotation
      if (highlightAnnotationId !== -1) {
        dispatch({
          type: 'highlightAnnotation',
          payload: { annotationId: -1 },
        });
      }

      setPendingSelection({
        start: result.start,
        end: result.end,
        text: result.text,
      });
    },
    [
      annotationMode,
      text,
      allAnnotations,
      highlightAnnotationId,
      dispatch,
      t,
    ]
  );

  const renderContentHover = useCallback(
    (annotation: EntityAnnotation) => (
      <AnnotationLinkHoverCard
        candidate={getPrimaryCandidate(annotation)}
      />
    ),
    []
  );

  // Memoize the VirtualizedNER props to prevent unnecessary re-renders
  const nerProps = useMemo(
    () => ({
      taxonomy,
      text,
      entityAnnotations: allAnnotations,
      sectionAnnotations: allSectionAnnotations,
      highlightAnnotation: highlightAnnotationId,
      persistHighlight: isAnnotationDetailsOpen,
      isAnnotationMode: annotationMode,
      renderContentHover,
      hoverTooltipProps: ANNOTATION_LINK_TOOLTIP_PROPS,
      onTagClick: handleTagClick,
      onTextSelection,
      onTagDelete: handleTagDelete,
    }),
    [
      taxonomy,
      text,
      allAnnotations,
      allSectionAnnotations,
      highlightAnnotationId,
      isAnnotationDetailsOpen,
      annotationMode,
      renderContentHover,
      handleTagClick,
      onTextSelection,
      handleTagDelete,
    ]
  );

  return (
    <>
      <Container
        className={
          annotationMode
            ? 'cursor-highlighter'
            : eraserMode
              ? 'cursor-eraser'
              : undefined
        }
      >
        <DocumentContainer>
          <VirtualizedNER {...nerProps} scrollContainerRef={scrollContainerRef} />
        </DocumentContainer>
      </Container>
      {annotationMode && pendingSelection && (
        <AnnotationTypeMenu
          viewIndex={viewIndex}
          selection={pendingSelection}
          onClose={closeAnnotationMenu}
        />
      )}
    </>
  );
};

export default DocumentViewer;
