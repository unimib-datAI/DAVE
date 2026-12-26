import ButtonGroup from './ButtonGroup';
import {
  SIDE_PANEL_RIBBON_MARGIN,
  SIDE_PANEL_RIBBON_WIDTH,
  SIDE_PANEL_TIMING_CLASSES,
} from '@/lib/sidePanel';
import { cn } from '@/lib/utils';

type ActionSidebarProps = {
  isOpen: boolean;
  panelWidth: number;
};

const ActionSidebar = ({ isOpen, panelWidth }: ActionSidebarProps) => {
  return (
    <div
      style={{
        width: SIDE_PANEL_RIBBON_WIDTH,
        left: SIDE_PANEL_RIBBON_MARGIN,
        transform: `translateX(${isOpen ? panelWidth : 0}px)`,
      }}
      className={cn(
        'absolute bottom-6 top-0 z-30 flex flex-col items-center gap-4 pt-6 will-change-transform',
        `transition-transform ${SIDE_PANEL_TIMING_CLASSES}`
      )}
    >
      <div
        aria-hidden="true"
        className="absolute bottom-0 left-0 right-0 top-6 z-0 flex justify-center"
      >
        <span className="h-full w-px rounded-full bg-border" />
      </div>
      <ButtonGroup />
    </div>
  );
};

export default ActionSidebar;
