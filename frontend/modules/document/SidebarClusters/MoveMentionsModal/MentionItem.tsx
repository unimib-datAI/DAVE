import { Checkbox } from '@/components/Checkbox';
import { cn } from '@/lib/utils';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import { lighten } from 'polished';
import { Fragment } from 'react';

type MentionItemContentProps = {
  id: string;
  name: string;
  mentionText: string;
  color: string;
  isSelected: boolean;
  onCheckboxChange: (id: string) => void;
};

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const highlightMention = (text: string, match: string, color: string) => {
  if (!match) return text;
  const matchRegex = RegExp(escapeRegExp(match), 'ig');
  const matches = Array.from(text.matchAll(matchRegex));

  return text.split(matchRegex).map((part, index, parts) => (
    <Fragment key={index}>
      {part}
      {index + 1 !== parts.length && (
        <mark
          style={{ backgroundColor: lighten(0.1, color) }}
          className="rounded px-0.5 text-inherit"
        >
          {matches[index]?.[0]}
        </mark>
      )}
    </Fragment>
  ));
};

export const MentionItemContent = ({
  id,
  name,
  mentionText,
  color,
  isSelected,
  onCheckboxChange,
}: MentionItemContentProps) => (
  <>
    <span
      className="flex shrink-0 items-center"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <Checkbox
        aria-label={name}
        isSelected={isSelected}
        onValueChange={() => onCheckboxChange(id)}
      />
    </span>
    <span className="min-w-0 flex-1 break-words text-sm leading-relaxed text-foreground">
      {highlightMention(mentionText, name, color)}
    </span>
    <GripVertical
      size={16}
      strokeWidth={2}
      aria-hidden="true"
      className="shrink-0 text-muted-foreground"
    />
  </>
);

export const SortableMentionItem = ({
  id,
  name,
  mentionText,
  color,
  isSelected,
  onCheckboxChange,
}: MentionItemContentProps) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition: transition ?? undefined,
      }}
      {...attributes}
      {...listeners}
      className={cn(
        'mb-1.5 flex cursor-grab touch-none items-center gap-2.5 rounded-lg border bg-background px-3 py-2 last:mb-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        isSelected
          ? 'border-success-600 ring-2 ring-inset ring-success-600'
          : 'border-border',
        isDragging && 'opacity-60'
      )}
    >
      <MentionItemContent
        id={id}
        name={name}
        mentionText={mentionText}
        color={color}
        isSelected={isSelected}
        onCheckboxChange={onCheckboxChange}
      />
    </div>
  );
};
