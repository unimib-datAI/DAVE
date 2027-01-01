import { useVirtualizer } from '@tanstack/react-virtual';
import { getAllNodeData, mapEntityType } from '@/components/Tree';
import { EntityAnnotation, SectionAnnotation } from '@/server/routers/document';
import { FlattenedTaxonomy } from '@/modules/document/DocumentProvider/types';
import useNER from '@/lib/ner/core/use-ner';
import { chunkContentNodes, getChunkBoundaries } from '@/lib/ner/core/chunk';
import styled from '@emotion/styled';
import {
  useCallback,
  useMemo,
  MouseEvent,
  ReactNode,
  RefObject,
  useRef,
  useEffect,
  useState,
  memo,
} from 'react';
import EntityNode from './EntityNode';
import { scrollUntilCentered } from './scrollUntilCentered';
import { getSelectedOffsets } from './selectedOffsets';
import {
  HoverTooltipProps,
  NERContext,
  REVEAL_HIGHLIGHT_DURATION_MS,
} from './nerContext';
import Section from './Section';
import TextNode, { SelectionNode } from './TextNode';
import { AnnotationTooltipGroupProvider } from './useAnnotationTooltipIntent';

type VirtualizedNERProps = {
  text: string;
  entityAnnotations: EntityAnnotation[];
  sectionAnnotations?: SectionAnnotation[];
  taxonomy: FlattenedTaxonomy;
  highlightAnnotation?: number | null;
  persistHighlight?: boolean;
  isAnnotationMode?: boolean;
  renderContentHover?: (annotation: EntityAnnotation) => ReactNode;
  hoverTooltipProps?: HoverTooltipProps;
  onTagClick?: (event: MouseEvent, annotation: EntityAnnotation) => void;
  onTagDelete?: (event: MouseEvent, annotation: EntityAnnotation) => void;
  onTextSelection?: (selection: SelectionNode) => void;
  scrollContainerRef: RefObject<HTMLElement | null>;
};

// Stable default: a new array on every render would rebuild the NER nodes and
// the virtualized chunks, cancelling any scroll in progress
const EMPTY_SECTION_ANNOTATIONS: SectionAnnotation[] = [];

const Container = styled.div({
  position: 'relative',
  width: '100%',
  '& [data-ner-text]': {
    transition: 'opacity 200ms ease-out',
  },
  '&[data-highlight-active="true"] [data-ner-text], &[data-reveal-active="true"] [data-ner-text]':
    {
      opacity: 0.35,
    },
});

const VirtualContainer = styled.div({
  width: '100%',
});

const VirtualContent = styled.div({
  position: 'relative',
  width: '100%',
  minHeight: '100%',
});

const VirtualItem = styled.div({
  width: '100%',
  fontSize: '16px',
  fontFamily: 'system-ui, -apple-system, sans-serif',
  color: 'rgba(0, 0, 0, 0.8)',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'break-word',
  wordBreak: 'break-word',
  lineHeight: 1.7,
  display: 'block',
  boxSizing: 'border-box',
  // Allow natural content sizing - no height restrictions
});

/**
 * Everything about an annotation that changes how it renders. Used to decide
 * whether the NER tree must be rebuilt, so it has to cover every edit the
 * annotation modal can make (type(s) and link), not just positions.
 */
const annotationSignature = (ann: EntityAnnotation) =>
  [
    ann.id,
    ann.start,
    ann.end,
    ann.type,
    (ann.features?.types || []).join(','),
    ann.features?.url ?? '',
    ann.features?.title ?? '',
    ann.features?.is_nil ?? '',
  ].join('|');

const VirtualizedNER = memo(
  function VirtualizedNER({
    text,
    entityAnnotations,
    sectionAnnotations = EMPTY_SECTION_ANNOTATIONS,
    taxonomy,
    highlightAnnotation,
    persistHighlight,
    isAnnotationMode,
    renderContentHover,
    hoverTooltipProps,
    onTagClick,
    onTagDelete,
    onTextSelection,
    scrollContainerRef,
  }: VirtualizedNERProps) {
    const contentRef = useRef<HTMLDivElement>(null);
    const [scrollMargin, setScrollMargin] = useState(0);

    useEffect(() => {
      const scrollElement = scrollContainerRef.current;
      const contentElement = contentRef.current;
      if (!scrollElement || !contentElement) return;

      const updateScrollMargin = () => {
        const margin =
          contentElement.getBoundingClientRect().top -
          scrollElement.getBoundingClientRect().top +
          scrollElement.scrollTop;
        setScrollMargin(margin);
      };

      updateScrollMargin();
      window.addEventListener('resize', updateScrollMargin);
      return () => window.removeEventListener('resize', updateScrollMargin);
    }, [scrollContainerRef]);

    // Memoize entityAnnotations to prevent unnecessary recalculations
    const memoizedEntityAnnotations = useMemo(
      () => entityAnnotations,
      [
        // Only update if the actual annotations have changed
        JSON.stringify(entityAnnotations.map(annotationSignature)),
      ]
    );

    // Process all nodes using the existing NER logic
    const allNodes = useNER({
      text,
      entities: memoizedEntityAnnotations,
      sections: sectionAnnotations,
    });

    // Cut positions depend on the text only, so annotating never moves them
    const chunkBoundaries = useMemo(
      () => getChunkBoundaries(Array.from(text)),
      [text]
    );

    // Group nodes into blocks; sections are their own blocks
    const virtualizedChunks = useMemo<any[][]>(() => {
      if (allNodes.some((node: any) => node.type === 'section')) {
        return allNodes.map((node: any) => [node]);
      }
      return chunkContentNodes(allNodes as any[], chunkBoundaries);
    }, [allNodes, chunkBoundaries]);

    // Create virtualizer for the chunks
    const virtualizer = useVirtualizer({
      count: virtualizedChunks.length,
      getScrollElement: () => scrollContainerRef.current,
      scrollMargin,
      estimateSize: () => 80, // Simple base estimate, will be measured dynamically
      // Measured heights are cached per key: key blocks by their position in
      // the text, which survives annotating, not by their index
      getItemKey: (index) => {
        const first = virtualizedChunks[index]?.[0];
        return first && first.type !== 'section' ? first.start : `i${index}`;
      },
      overscan: 5, // Increased overscan to reduce visible loading
      // Enable dynamic sizing - each item will be measured after rendering
      measureElement: (element) => {
        if (!element) return 80;
        const height = element.getBoundingClientRect().height;
        return height || 80;
      },
    });

    const getTaxonomyNode = useCallback(
      (key: string) => {
        // First try to map the entity type to handle English variants
        const mappedKey = mapEntityType(key);
        return getAllNodeData(taxonomy, mappedKey);
      },
      [taxonomy]
    );

    // The annotation last clicked in the document itself
    const clickedTagRef = useRef<number | null>(null);

    // Transform event handlers to match NERContext interface
    // Listen on the whole page: a drag may end on another block, on an
    // annotation or in the margin, not only on the text it started on
    useEffect(() => {
      if (!isAnnotationMode || !onTextSelection) return;

      const handleMouseUp = (event: globalThis.MouseEvent) => {
        const selection = window.getSelection();
        if (event.button !== 0 || !contentRef.current) return;
        if (!selection || selection.isCollapsed) return;
        const offsets = getSelectedOffsets(
          contentRef.current,
          selection.getRangeAt(0)
        );
        if (!offsets) return;
        // used up: a later click must not annotate it again
        selection.removeAllRanges();
        onTextSelection({
          ...offsets,
          text: text.slice(offsets.start, offsets.end),
        });
      };

      // Dragging from text that is still selected would move the text instead
      // of selecting, and then no mouseup ever arrives
      const preventDrag = (event: DragEvent) => {
        if (contentRef.current?.contains(event.target as Node)) {
          event.preventDefault();
        }
      };

      // capture phase: nothing on the way can swallow the events
      document.addEventListener('mouseup', handleMouseUp, true);
      document.addEventListener('dragstart', preventDrag, true);
      return () => {
        document.removeEventListener('mouseup', handleMouseUp, true);
        document.removeEventListener('dragstart', preventDrag, true);
      };
    }, [isAnnotationMode, onTextSelection, text]);

    const handleTagClick = useCallback(
      (event: MouseEvent, annotation: EntityAnnotation) => {
        clickedTagRef.current = annotation.id;
        if (onTagClick) {
          onTagClick(event, annotation);
        }
      },
      [onTagClick]
    );

    const handleTagDelete = useCallback(
      (event: MouseEvent, annotation: EntityAnnotation) => {
        if (onTagDelete) {
          onTagDelete(event, annotation);
        }
      },
      [onTagDelete]
    );

    const highlightChunkIndex = useMemo(() => {
      if (highlightAnnotation == null || highlightAnnotation === -1) {
        return -1;
      }
      const hasIt = (node: any): boolean =>
        node.type === 'section'
          ? node.contentNodes?.some(hasIt)
          : node.type === 'entity' &&
            node.annotation?.id === highlightAnnotation;
      return virtualizedChunks.findIndex((chunk) => chunk.some(hasIt));
    }, [highlightAnnotation, virtualizedChunks]);

    const isPersistentHighlightActive = Boolean(
      persistHighlight &&
        highlightAnnotation != null &&
        highlightAnnotation !== -1
    );

    // Active while a revealed annotation animates: other annotations dim
    const [isRevealActive, setIsRevealActive] = useState(false);

    useEffect(() => {
      if (
        persistHighlight ||
        highlightAnnotation == null ||
        highlightAnnotation === -1 ||
        highlightChunkIndex < 0
      ) {
        setIsRevealActive(false);
        return;
      }

      let cancelled = false;
      let frame = 0;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      let attempts = 0;

      // Start when the target block is rendered, so the dimming ends with the
      // scale animation instead of starting while the document is scrolling
      const start = () => {
        if (cancelled) return;
        const target = contentRef.current?.querySelector(
          `#entity-tag-${highlightAnnotation}`
        );
        if (!target) {
          if (++attempts > 300) {
            setIsRevealActive(false);
            return;
          }
          frame = requestAnimationFrame(start);
          return;
        }
        setIsRevealActive(true);
        timeout = setTimeout(
          () => setIsRevealActive(false),
          REVEAL_HIGHLIGHT_DURATION_MS
        );
      };

      frame = requestAnimationFrame(start);
      return () => {
        cancelled = true;
        cancelAnimationFrame(frame);
        if (timeout !== undefined) clearTimeout(timeout);
      };
    }, [persistHighlight, highlightAnnotation, highlightChunkIndex]);

    const contextValue = useMemo(
      () => ({
        getTaxonomyNode,
        highlightAnnotation,
        isPersistentHighlightActive,
        isRevealActive,
        renderContentHover,
        hoverTooltipProps,
        onTagClick: handleTagClick,
        onTagDelete: handleTagDelete,
      }),
      [
        getTaxonomyNode,
        highlightAnnotation,
        isPersistentHighlightActive,
        isRevealActive,
        renderContentHover,
        hoverTooltipProps,
        handleTagClick,
        handleTagDelete,
      ]
    );

    // The highlighted annotation already scrolled to
    const scrolledToRef = useRef<number | null>(null);

    // Scroll to annotation when highlighted. Only once per highlight: this also
    // runs when annotations change, which must not move the document
    useEffect(() => {
      if (highlightAnnotation == null || highlightAnnotation === -1) {
        scrolledToRef.current = null;
        clickedTagRef.current = null;
        return;
      }
      if (scrolledToRef.current === highlightAnnotation) return;
      // Clicked in the document: it is already under the pointer
      if (clickedTagRef.current === highlightAnnotation) {
        scrolledToRef.current = highlightAnnotation;
        clickedTagRef.current = null;
        return;
      }
      // Not there (e.g. filtered out): retry when the blocks change
      if (highlightChunkIndex < 0) return;

      return scrollUntilCentered({
        getContainer: () => scrollContainerRef.current,
        getContent: () => contentRef.current,
        selector: `#entity-tag-${highlightAnnotation}`,
        estimateOffset: () => {
          const offset = virtualizer.getOffsetForIndex(
            highlightChunkIndex,
            'center'
          )?.[0];
          return offset === undefined ? undefined : offset - scrollMargin;
        },
        onDone: () => {
          scrolledToRef.current = highlightAnnotation;
        },
      });
    }, [
      highlightAnnotation,
      highlightChunkIndex,
      virtualizer,
      scrollContainerRef,
      scrollMargin,
    ]);

    // Render a single node
    const renderNode = useCallback(
      (node: any) => {
        if (node.type === 'section') {
          const { key, ...sectionProps } = node;
          return (
            <Section
              key={key}
              {...sectionProps}
              data-start={node.start}
              data-end={node.end}
            >
              {node.contentNodes.map(({ key, ...nodeProps }: any) => {
                if (nodeProps.type === 'text') {
                  return (
                    <TextNode
                      key={key}
                      {...nodeProps}
                      data-start={nodeProps.start}
                      data-end={nodeProps.end}
                    />
                  );
                }
                return (
                  <EntityNode
                    key={key}
                    {...nodeProps}
                    data-start={nodeProps.start}
                    data-end={nodeProps.end}
                  />
                );
              })}
            </Section>
          );
        }
        if (node.type === 'text') {
          const { key, ...textProps } = node;
          return (
            <TextNode
              key={key}
              {...textProps}
              data-start={node.start}
              data-end={node.end}
            />
          );
        }
        const { key, ...entityProps } = node;
        return (
          <EntityNode
            key={key}
            {...entityProps}
            data-start={node.start}
            data-end={node.end}
          />
        );
      },
      // Add dependencies that actually affect rendering
      [highlightAnnotation]
    );

    // Render a chunk of nodes (maintains inline flow)
    const renderChunk = useCallback(
      (chunk: any[]) => {
        return (
          <span style={{ display: 'inline' }}>
            {chunk.map((node: any) => renderNode(node))}
          </span>
        );
      },
      [renderNode]
    );

    const virtualItems = virtualizer.getVirtualItems();

    return (
      <NERContext.Provider value={contextValue}>
        <AnnotationTooltipGroupProvider>
          <Container
            data-highlight-active={
              isPersistentHighlightActive ? 'true' : 'false'
            }
            data-reveal-active={isRevealActive ? 'true' : 'false'}
          >
            <VirtualContainer ref={contentRef}>
              <VirtualContent
                style={{
                  height: virtualizer.getTotalSize(),
                  position: 'relative',
                }}
              >
                {virtualItems.map((virtualItem) => {
                  const chunk = virtualizedChunks[virtualItem.index];
                  return (
                    <VirtualItem
                      key={virtualItem.key}
                      ref={virtualizer.measureElement} // This enables dynamic measurement
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        transform: `translateY(${
                          virtualItem.start - scrollMargin
                        }px)`,
                        paddingBottom: '8px', // Consistent padding
                        boxSizing: 'border-box',
                      }}
                      data-index={virtualItem.index}
                    >
                      {renderChunk(chunk)}
                    </VirtualItem>
                  );
                })}
              </VirtualContent>
            </VirtualContainer>
          </Container>
        </AnnotationTooltipGroupProvider>
      </NERContext.Provider>
    );
  },
  (prevProps, nextProps) => {
    // Custom equality function to prevent unnecessary re-renders
    // Only re-render if text content changed or annotations meaningfully changed
    // Comparing only the length used to swallow in-place edits (changing an
    // entity's type or link keeps the count), leaving the view stale until a
    // reload. Unchanged annotations keep their reference across reducer
    // updates, so the signature is only computed for the ones that changed.
    const annotationsEqual =
      prevProps.entityAnnotations.length ===
        nextProps.entityAnnotations.length &&
      prevProps.entityAnnotations.every(
        (ann, i) =>
          ann === nextProps.entityAnnotations[i] ||
          annotationSignature(ann) ===
            annotationSignature(nextProps.entityAnnotations[i])
      ) &&
      prevProps.taxonomy === nextProps.taxonomy &&
      prevProps.onTextSelection === nextProps.onTextSelection &&
      prevProps.highlightAnnotation === nextProps.highlightAnnotation &&
      prevProps.persistHighlight === nextProps.persistHighlight;

    // For text, we only care if it's the same reference since text rarely changes
    const textEqual = prevProps.text === nextProps.text;

    // For section annotations, we only check if the length changed
    const sectionsEqual =
      (!prevProps.sectionAnnotations && !nextProps.sectionAnnotations) ||
      prevProps.sectionAnnotations?.length ===
        nextProps.sectionAnnotations?.length;

    // For UI state, we check specific props that affect rendering
    const uiStateEqual =
      prevProps.isAnnotationMode === nextProps.isAnnotationMode &&
      prevProps.renderContentHover === nextProps.renderContentHover &&
      prevProps.hoverTooltipProps === nextProps.hoverTooltipProps;

    return textEqual && annotationsEqual && sectionsEqual && uiStateEqual;
  }
);

// Ensure the component is properly exported with memo
export default VirtualizedNER;
