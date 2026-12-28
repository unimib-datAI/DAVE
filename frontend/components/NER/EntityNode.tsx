import { getSpan } from '@/lib/ner/core';
import { Annotation, EntityNode as EntityNodeType } from '@/lib/ner/core/types';
import { ChildNodeWithColor, getAllNodeData } from '@/components/Tree';
import {
  AdditionalAnnotationProps,
  EntityAnnotation,
} from '@/server/routers/document';
import styled from '@emotion/styled';
import { Tooltip } from '@heroui/react';
import { darken, lighten, transparentize } from 'polished';
import {
  ReactNode,
  useCallback,
  useMemo,
  MouseEvent,
  useEffect,
  useState,
} from 'react';
import { REVEAL_HIGHLIGHT_DURATION_MS, useNERContext } from './nerContext';
import { keyframes } from '@emotion/react';
import {
  selectDocumentAnnotationMode,
  selectDocumentEraserMode,
  selectDocumentShowTypeLabels,
  useDocumentContext,
  useSelector,
} from '../../modules/document/DocumentProvider/selectors';

type EntityNodeProps = EntityNodeType<AdditionalAnnotationProps>;

// Prefix of values encrypted by the Vault transit engine (vault:v<key version>:)
const VAULT_PREFIX = /^vault:v\d+:/;

const highlightScale = keyframes`
0% {
  transform: scale(1);
}
35% {
  transform: scale(1.1);
}
100% {
  transform: scale(1);
}
`;

const Tag = styled.span<{
  color: string;
  highlight: boolean;
  isDimmed: boolean;
  isEraserTarget: boolean;
}>(({ color, highlight, isDimmed, isEraserTarget }) => ({
  // Inline, so that a long annotation wraps with the text around it and keeps
  // its line breaks; each line fragment gets its own border and padding
  display: 'inline',
  boxDecorationBreak: 'clone',
  WebkitBoxDecorationBreak: 'clone',
  position: 'relative',
  padding: '2px 6px',
  borderRadius: '6px',
  background: lighten(0.1, color),
  color: 'inherit',
  cursor: 'pointer',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  ...(highlight && {
    // Transforms do not apply to non-replaced inline elements
    display: 'inline-block',
    background: color,
    animation: `${highlightScale} ${REVEAL_HIGHLIGHT_DURATION_MS}ms ease-out`,
    transformOrigin: 'center',
    zIndex: 9999,
    position: 'relative',
  }),
  ...(isDimmed && {
    opacity: 0.35,
  }),
  ...(isEraserTarget && {
    '&:hover': {
      background: transparentize(0.6, lighten(0.1, color)),
      '& [data-type-label]': {
        opacity: 0.5,
      },
    },
  }),
  transition: isEraserTarget ? 'none' : 'all 200ms ease-out',
}));

const TagLabel = styled.span<{ color: string }>(({ color }) => ({
  fontSize: '0.85em',
  fontWeight: 700,
  textTransform: 'uppercase',
  marginRight: '6px',
  color: darken(0.5, color),
  pointerEvents: 'none',
}));

import React from 'react';

const EntityNodeInner = React.forwardRef<HTMLSpanElement, EntityNodeProps>(
  function EntityNodeComponent(props, ref) {
    const { text, start, annotation } = props;
    const [highlight, setHighlight] = useState(false);
    const {
      onTagClick,
      onTagEnter,
      onTagLeave,
      onTagDelete,
      getTaxonomyNode,
      renderContentHover,
      highlightAnnotation,
      isRevealActive,
    } = useNERContext();
    const { deAnonimize } = useDocumentContext();
    const annotationMode = useSelector(selectDocumentAnnotationMode);
    const eraserMode = useSelector(selectDocumentEraserMode);
    const showTypeLabels = useSelector(selectDocumentShowTypeLabels);

    useEffect(() => {
      if (highlightAnnotation !== annotation.id) {
        setHighlight(false);
        return;
      }

      // Reset first so the animation restarts when the same annotation is
      // revealed again
      setHighlight(false);
      let resetTimeout: ReturnType<typeof setTimeout> | undefined;
      const frame = requestAnimationFrame(() => {
        setHighlight(true);
        resetTimeout = setTimeout(
          () => setHighlight(false),
          REVEAL_HIGHLIGHT_DURATION_MS
        );
      });

      return () => {
        cancelAnimationFrame(frame);
        if (resetTimeout !== undefined) clearTimeout(resetTimeout);
      };
    }, [highlightAnnotation, annotation.id]);

    const handleTagClick = useCallback(
      (ann: Annotation<AdditionalAnnotationProps>) => (event: MouseEvent) => {
        event.stopPropagation();

        if (onTagClick) {
          onTagClick(event, ann);
        }
      },
      [onTagClick]
    );

    const handleTagDelete = useCallback(
      (
        event: MouseEvent<HTMLSpanElement>,
        ann: Annotation<AdditionalAnnotationProps>
      ) => {
        event.stopPropagation();

        if (onTagDelete) {
          onTagDelete(event, ann);
        }
      },
      [onTagDelete]
    );

    const handleOnTagEnter = useCallback(
      (ann: Annotation<AdditionalAnnotationProps>) => (event: MouseEvent) => {
        event.stopPropagation();

        if (onTagEnter) {
          onTagEnter(event, ann);
        }
      },
      [onTagEnter]
    );

    const handleOnTagLeave = useCallback(
      (ann: Annotation<AdditionalAnnotationProps>) => (event: MouseEvent) => {
        // event.stopPropagation();

        if (onTagLeave) {
          onTagLeave(event, ann);
        }
      },
      [onTagLeave]
    );

    const { color } = useMemo(
      () => getTaxonomyNode(annotation.type),
      [getTaxonomyNode, annotation.type]
    );

    const isDimmed =
      Boolean(isRevealActive) && highlightAnnotation !== annotation.id;

    const getTypesText = useCallback(
      (ann: Annotation<AdditionalAnnotationProps>) => {
        const types_set = new Set(ann.features.types || []);
        types_set.add(ann.type);
        const types = Array.from(types_set);

        // Map each type to its label. Each type is listed once.
        const shown = new Set<string>();
        const typeLabels = types.flatMap((t) => {
          const node = getTaxonomyNode(t);
          const label = node.label;
          if (shown.has(label)) return [];
          shown.add(label);
          return [label];
        });

        const nMoreTypes = typeLabels.length - 1;
        if (nMoreTypes === 0) {
          return typeLabels[0];
        }
        return `${typeLabels[0]} +${nMoreTypes}`;
      },
      [getTaxonomyNode]
    );
    /**
     * Get a tag element
     */
    const getTag = useCallback(
      ({
        color,
        children,
        annotation,
        isEncrypted,
      }: {
        color: string;
        children: ReactNode;
        annotation: Annotation<AdditionalAnnotationProps>;
        isEncrypted: boolean;
      }) => {
        // Only vault ciphertext is shortened: entities that were not
        // anonymized are readable text and must be shown in full.
        if (
          !deAnonimize &&
          isEncrypted &&
          typeof children === 'string' &&
          children.length > 15
        ) {
          children = children.slice(0, 15) + '...';
        }
        const tagElement = (
          <Tag
            id={`entity-tag-${annotation.id}`}
            data-testid={`entity-node-${annotation.id}`}
            data-entity-id={annotation.id}
            role={annotationMode ? undefined : 'button'}
            aria-label={`entity-${annotation.id}`}
            tabIndex={annotationMode ? -1 : 0}
            highlight={highlight}
            isDimmed={isDimmed}
            color={color}
            isEraserTarget={eraserMode && !annotationMode}
            onClick={
              annotationMode
                ? undefined
                : eraserMode
                ? (event: MouseEvent<HTMLSpanElement>) =>
                    handleTagDelete(event, annotation)
                : handleTagClick(annotation)
            }
            onMouseEnter={handleOnTagEnter(annotation)}
            onMouseLeave={handleOnTagLeave(annotation)}
          >
            {showTypeLabels && (
              <TagLabel color={color} data-type-label>
                {getTypesText(annotation)}
              </TagLabel>
            )}
            <span data-text-start={start}>{children}</span>
          </Tag>
        );

        if (renderContentHover) {
          return (
            <Tooltip
              css={{ display: 'inline-block' }}
              placement="top"
              content={renderContentHover(annotation)}
            >
              {tagElement}
            </Tooltip>
          );
        }

        return tagElement;
      },
      [
        annotationMode,
        eraserMode,
        highlight,
        isDimmed,
        deAnonimize,
        handleTagClick,
        handleTagDelete,
        handleOnTagEnter,
        handleOnTagLeave,
        getTypesText,
        showTypeLabels,
        renderContentHover,
      ]
    );

    /**
     * Build an entity tag by constructing its nested entities
     */
    // const recurseTag = useCallback((): ReactNode => {
    //   let children: ReactNode = null;

    //   nesting.forEach((entityId, index) => {
    //     const curr = annotations[entityId];
    //     const { color } = getTaxonomyNode(curr.type);

    //     if (index === 0) {
    //       const textStart = curr.start - start;
    //       const textEnd = textStart + (curr.end - curr.start);
    //       const { text: span } = getSpan(text, textStart, textEnd);
    //       children = getTag({
    //         index,
    //         color,
    //         children: span,
    //         annotation: curr
    //       })
    //     } else {
    //       const prev = getPreviousNestedAnnotation(annotations, nesting, index);
    //       const leftSpan = getLeftText(text, prev, curr, start);
    //       const rightSpan = getRightText(text, prev, curr, start);
    //       children = getTag({
    //         index,
    //         color,
    //         annotation: curr,
    //         children: (
    //           <>
    //             {leftSpan}{children}{rightSpan}
    //           </>
    //         )
    //       })
    //     }
    //   });

    //   return children;
    // }, [props])

    // memoized the tag recursion so that it runs only when the tag prop changes
    // const tagContent = useMemo(() => recurseTag(), [recurseTag]);

    return (
      <>
        {text
          ? getTag({
              color,
              annotation,
              children: text.replace(VAULT_PREFIX, ''),
              isEncrypted: VAULT_PREFIX.test(text),
            })
          : null}
      </>
    );
  }
);

// Apply memo separately after naming the component
const EntityNode = React.memo(EntityNodeInner, (prevProps, nextProps) => {
  // Custom equality check to prevent unnecessary re-renders
  return (
    prevProps.text === nextProps.text &&
    prevProps.start === nextProps.start &&
    prevProps.annotation.id === nextProps.annotation.id &&
    prevProps.annotation.type === nextProps.annotation.type &&
    JSON.stringify(prevProps.annotation.features?.types) ===
      JSON.stringify(nextProps.annotation.features?.types) &&
    prevProps.annotation.features?.url === nextProps.annotation.features?.url &&
    prevProps.annotation.features?.title ===
      nextProps.annotation.features?.title
  );
});

export default EntityNode;
