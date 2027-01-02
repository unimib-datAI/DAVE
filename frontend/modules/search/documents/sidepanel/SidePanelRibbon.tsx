import { KeyboardEvent, PointerEvent, RefObject } from 'react';
import { useRouter } from 'next/router';
import { useAtom } from 'jotai';
import { ExternalLink, Filter, Sparkles, Tags } from 'lucide-react';
import { activeCollectionAtom } from '@/atoms/collection';
import { useText } from '@/components/TranslationProvider';
import {
  SIDE_PANEL_RIBBON_WIDTH,
  SIDE_PANEL_TIMING_CLASSES,
} from '@/lib/sidePanel';
import { cn } from '@/lib/utils';

export type DocumentsPanelId = 'chat' | 'filters' | 'entities';

type PanelItem = {
  id: DocumentsPanelId;
  Icon: typeof Sparkles;
};

const PANEL_ITEMS: PanelItem[] = [
  { id: 'chat', Icon: Sparkles },
  { id: 'filters', Icon: Filter },
  { id: 'entities', Icon: Tags },
];

type SidePanelRibbonProps = {
  openPanel: DocumentsPanelId | null;
  width: number;
  isResizing: boolean;
  ribbonRef: RefObject<HTMLDivElement | null>;
  onTogglePanel: (panel: DocumentsPanelId) => void;
  onDragStart: (event: PointerEvent<HTMLDivElement>) => void;
  onDragMove: (event: PointerEvent<HTMLDivElement>) => void;
  onDragEnd: (event: PointerEvent<HTMLDivElement>) => void;
  onSeparatorKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onSeparatorKeyUp: () => void;
  onSeparatorBlur: () => void;
};

const SidePanelRibbon = ({
  openPanel,
  width,
  isResizing,
  ribbonRef,
  onTogglePanel,
  onDragStart,
  onDragMove,
  onDragEnd,
  onSeparatorKeyDown,
  onSeparatorKeyUp,
  onSeparatorBlur,
}: SidePanelRibbonProps) => {
  const t = useText('search');
  const router = useRouter();
  const [activeCollection] = useAtom(activeCollectionAtom);
  const isOpen = openPanel !== null;

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button')) return;
    onDragStart(event);
  };

  const handlePanelClick = (id: DocumentsPanelId) => {
    if (id === 'entities') {
      if (activeCollection?.id) {
        router.push(`/collections/${activeCollection.id}/clusters`);
      }
      return;
    }
    onTogglePanel(id);
  };

  return (
    <div
      ref={ribbonRef}
      role="group"
      aria-label={t('sidePanel.ribbonLabel')}
      onPointerDown={handlePointerDown}
      onPointerMove={onDragMove}
      onPointerUp={onDragEnd}
      onPointerCancel={onDragEnd}
      style={{
        width: SIDE_PANEL_RIBBON_WIDTH,
        transform: `translateX(${isOpen ? -width : 0}px)`,
      }}
      className={cn(
        'fixed bottom-6 right-0 top-[var(--toolbar-height)] z-30 flex touch-none flex-col items-center gap-4 pt-6 will-change-transform',
        !isResizing && `transition-transform ${SIDE_PANEL_TIMING_CLASSES}`,
        isOpen && 'cursor-col-resize'
      )}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t('sidePanel.resizeHandle')}
        tabIndex={isOpen ? 0 : -1}
        onKeyDown={onSeparatorKeyDown}
        onKeyUp={onSeparatorKeyUp}
        onBlur={onSeparatorBlur}
        className="absolute bottom-0 left-0 right-0 top-6 z-0 flex justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span
          className={cn(
            'h-full rounded-full bg-border transition-[width] duration-150',
            isResizing ? 'w-0.5' : 'w-px'
          )}
          aria-hidden="true"
        />
      </div>
      {PANEL_ITEMS.map(({ id, Icon }) => {
        const isActive = openPanel === id;
        const isAiButton = id === 'chat';
        const label = t(`sidePanel.${id}`);
        return (
          <button
            key={id}
            id={id === 'chat' ? 'open-chat-btn' : undefined}
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={id === 'entities' ? undefined : isActive}
            onClick={() => handlePanelClick(id)}
            className={cn(
              'group relative z-10 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              isAiButton
                ? 'bg-gradient-to-tl from-primary-400 via-primary-600 to-primary-900 text-white hover:brightness-110'
                : 'border border-primary-200 text-foreground hover:bg-secondary',
              isActive
                ? !isAiButton && 'bg-secondary'
                : !isAiButton && 'bg-background'
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute inset-0 rounded-full ring-2 ring-muted-foreground ring-offset-[3px] ring-offset-background transition-[opacity,transform] duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)]',
                isActive ? 'scale-100 opacity-100' : 'scale-75 opacity-0'
              )}
            />
            <span
              className="relative flex h-5 w-5 items-center justify-center"
              aria-hidden="true"
            >
              <Icon
                size={20}
                strokeWidth={1.75}
                aria-hidden="true"
                className={cn(
                  'relative transition-opacity',
                  id === 'entities' &&
                    'group-hover:opacity-0 group-focus-visible:opacity-0'
                )}
              />
              {id === 'entities' && (
                <ExternalLink
                  size={20}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                />
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
};

export default SidePanelRibbon;
