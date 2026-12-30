import { getAllNodeData } from '@/components/Tree';
import { getMentionContext } from '@/utils/mentionContext';
import { EntityAnnotation } from '@/server/routers/document';
import { darken, lighten } from 'polished';
import { useMemo } from 'react';
import {
  selectDocumentTaxonomy,
  selectDocumentText,
  useSelector,
} from '../DocumentProvider/selectors';

type AnnotationContextPreviewProps = {
  annotation: EntityAnnotation;
};

const AnnotationContextPreview = ({
  annotation,
}: AnnotationContextPreviewProps) => {
  const text = useSelector(selectDocumentText);
  const taxonomy = useSelector(selectDocumentTaxonomy);

  const { before, mention, after } = useMemo(() => {
    const context = getMentionContext(text, annotation.start, annotation.end);
    return {
      before: context.context.slice(0, context.mentionStart),
      mention: context.context.slice(context.mentionStart, context.mentionEnd),
      after: context.context.slice(context.mentionEnd),
    };
  }, [text, annotation.start, annotation.end]);

  const { color, label } = useMemo(() => {
    const types = Array.from(
      new Set([annotation.type, ...(annotation.features.types ?? [])])
    );
    const shown = new Set<string>();
    const labels = types.flatMap((type) => {
      const typeLabel = taxonomy[type]
        ? getAllNodeData(taxonomy, type).label
        : type;
      if (shown.has(typeLabel)) return [];
      shown.add(typeLabel);
      return [typeLabel];
    });
    const node = taxonomy[annotation.type]
      ? getAllNodeData(taxonomy, annotation.type)
      : { color: '#e2e2e2' };
    const more = labels.length - 1;
    return {
      color: node.color,
      label: more > 0 ? `${labels[0]} +${more}` : labels[0] ?? annotation.type,
    };
  }, [taxonomy, annotation.type, annotation.features.types]);

  return (
    <div className="whitespace-pre-wrap break-words rounded-lg bg-secondary p-3 text-sm leading-relaxed text-foreground">
      {before}
      <span
        className="rounded-md px-1.5 py-0.5"
        style={{
          backgroundColor: lighten(0.1, color),
          boxDecorationBreak: 'clone',
          WebkitBoxDecorationBreak: 'clone',
        }}
      >
        <span
          className="mr-1.5 text-[0.85em] font-bold uppercase"
          style={{ color: darken(0.5, color) }}
        >
          {label}
        </span>
        {mention}
      </span>
      {after}
    </div>
  );
};

export default AnnotationContextPreview;
