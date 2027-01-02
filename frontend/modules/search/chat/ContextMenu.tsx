import { Fragment, useState } from 'react';
import { ChevronDown, FileText } from 'lucide-react';
import { useClickOutside } from '@/hooks';
import { cn } from '@/lib/utils';
import { ContextMode, getContextOptions } from './chatOptions';

type ContextMenuProps = {
  value: ContextMode;
  isDocumentPage: boolean;
  onChange: (mode: ContextMode) => void;
};

const ContextMenu = ({ value, isDocumentPage, onChange }: ContextMenuProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useClickOutside<HTMLDivElement>(() => setIsOpen(false));
  const options = getContextOptions(isDocumentPage);
  const selectedLabel =
    options.find((option) => option.id === value)?.label ?? 'Automatic';

  return (
    <div
      className="relative flex items-center gap-1.5 text-sm text-foreground"
      ref={menuRef}
    >
      <FileText size={16} />
      <span className="font-semibold">Context:</span>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className="flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-sm text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span>{selectedLabel}</span>
        <ChevronDown
          size={16}
          className={cn('transition-transform', isOpen && 'rotate-180')}
        />
      </button>
      {isOpen && (
        <div
          role="menu"
          aria-label="Context options"
          className="absolute bottom-full left-0 z-50 mb-2 w-[420px] max-w-[calc(100vw-4rem)] overflow-hidden rounded-xl border border-border bg-background shadow-lg"
        >
          {options.map((option, index) => (
            <Fragment key={option.id}>
              {index > 0 && <div className="mx-4 border-t border-border" />}
              <button
                type="button"
                role="menuitemradio"
                aria-checked={value === option.id}
                disabled={option.disabled}
                onClick={() => {
                  onChange(option.id);
                  setIsOpen(false);
                }}
                className={cn(
                  'flex w-full flex-col gap-0.5 px-4 py-3 text-left transition-colors',
                  option.disabled
                    ? 'cursor-not-allowed opacity-50'
                    : 'cursor-pointer hover:bg-secondary'
                )}
              >
                <span className="text-base font-medium text-foreground">
                  {option.label}
                </span>
                <span className="text-sm text-muted-foreground">
                  {option.description}
                </span>
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
};

export default ContextMenu;
