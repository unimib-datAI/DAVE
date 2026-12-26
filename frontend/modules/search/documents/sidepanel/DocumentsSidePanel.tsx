import { PropsWithChildren, ReactNode, useState } from 'react';
import { useText } from '@/components/TranslationProvider';
import { cn } from '@/lib/utils';
import {
  SIDE_PANEL_RIBBON_WIDTH,
  SIDE_PANEL_TIMING_CLASSES,
} from '@/lib/sidePanel';
import SidePanelRibbon, { DocumentsPanelId } from './SidePanelRibbon';
import { useResizableSidePanel } from './useResizableSidePanel';

const PANEL_MIN_WIDTH = 320;
const PANEL_DEFAULT_WIDTH = 600;
const MIN_CONTENT_WIDTH = 320;
const KEYBOARD_RESIZE_STEP = 16;

type DocumentsSidePanelProps = PropsWithChildren<{
  panels?: Partial<Record<DocumentsPanelId, ReactNode>>;
}>;

const DocumentsSidePanel = ({ children, panels }: DocumentsSidePanelProps) => {
  const t = useText('search');
  const [openPanel, setOpenPanel] = useState<DocumentsPanelId | null>(
    'filters'
  );
  const isOpen = openPanel !== null;
  const activeLabel = openPanel
    ? t(`sidePanel.${openPanel}`)
    : t('sidePanel.ribbonLabel');

  const {
    width,
    isResizing,
    contentRef,
    panelRef,
    ribbonRef,
    handleDragStart,
    handleDragMove,
    handleDragEnd,
    handleSeparatorKeyDown,
    stopKeyboardResizing,
  } = useResizableSidePanel({
    isOpen,
    defaultWidth: PANEL_DEFAULT_WIDTH,
    minWidth: PANEL_MIN_WIDTH,
    minContentWidth: MIN_CONTENT_WIDTH,
    reservedWidth: SIDE_PANEL_RIBBON_WIDTH,
    keyboardStep: KEYBOARD_RESIZE_STEP,
  });

  const togglePanel = (panel: DocumentsPanelId) => {
    setOpenPanel((current) => (current === panel ? null : panel));
  };

  return (
    <>
      <div
        ref={contentRef}
        style={{
          marginRight: (isOpen ? width : 0) + SIDE_PANEL_RIBBON_WIDTH,
        }}
        className={cn(
          'h-full',
          !isResizing &&
            `transition-[margin-right] ${SIDE_PANEL_TIMING_CLASSES}`
        )}
      >
        {children}
      </div>
      <aside
        ref={panelRef}
        aria-hidden={!isOpen}
        inert={!isOpen}
        aria-label={activeLabel}
        style={{ width }}
        className={cn(
          'fixed bottom-0 right-0 top-[var(--toolbar-height)] z-20 bg-background will-change-transform',
          !isResizing && `transition-transform ${SIDE_PANEL_TIMING_CLASSES}`,
          isOpen ? 'translate-x-0' : 'pointer-events-none translate-x-full'
        )}
      >
        {openPanel && panels?.[openPanel] ? (
          <div className="h-full">{panels[openPanel]}</div>
        ) : null}
      </aside>
      <SidePanelRibbon
        openPanel={openPanel}
        width={width}
        isResizing={isResizing}
        ribbonRef={ribbonRef}
        onTogglePanel={togglePanel}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragEnd={handleDragEnd}
        onSeparatorKeyDown={handleSeparatorKeyDown}
        onSeparatorKeyUp={stopKeyboardResizing}
        onSeparatorBlur={stopKeyboardResizing}
      />
    </>
  );
};

export default DocumentsSidePanel;
