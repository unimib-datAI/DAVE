import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable';
import { SortableMentionItem } from './MentionItem';
import { MentionItem } from './types';

type MentionColumnProps = {
  title: string;
  count: number;
  color: string;
  items: MentionItem[];
  selectedItems: Set<string>;
  onCheckboxChange: (id: string) => void;
  selectAll?: {
    label: string;
    onSelectAll: () => void;
  };
};

const MentionColumn = ({
  title,
  count,
  color,
  items,
  selectedItems,
  onCheckboxChange,
  selectAll,
}: MentionColumnProps) => (
  <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-secondary p-3">
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <span
          className="min-w-0 truncate text-sm font-semibold text-foreground"
          title={title}
        >
          {title}
        </span>
        <span className="shrink-0 text-sm font-medium text-muted-foreground">
          ({count})
        </span>
      </div>
      {selectAll && (
        <button
          type="button"
          onClick={selectAll.onSelectAll}
          className="shrink-0 cursor-pointer border-none bg-transparent p-0 text-sm font-semibold text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {selectAll.label}
        </button>
      )}
    </div>
    <div className="flex max-h-[32rem] min-h-24 flex-col overflow-y-auto overscroll-contain pr-1">
      <SortableContext items={items} strategy={rectSortingStrategy}>
        {items.map((item) => (
          <SortableMentionItem
            key={item.id}
            id={item.id}
            name={item.content}
            mentionText={item.fullText}
            color={color}
            isSelected={selectedItems.has(item.id)}
            onCheckboxChange={onCheckboxChange}
          />
        ))}
      </SortableContext>
    </div>
  </div>
);

export default MentionColumn;
