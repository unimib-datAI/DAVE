import useMediaQuery from '@/hooks/use-media-query';
import { PropsWithChildren, useEffect } from 'react';
import {
  SIDE_PANEL_RIBBON_MARGIN,
  SIDE_PANEL_RIBBON_WIDTH,
  SIDE_PANEL_TIMING_CLASSES,
} from '@/lib/sidePanel';
import { cn } from '@/lib/utils';
import {
  selectDocumentLeftSidebarOpen,
  useDocumentDispatch,
  useSelector,
} from '../../DocumentProvider/selectors';
import ActionSidebar from './ActionSidebar';
import ActionSidebarContent from './ActionSidebarContent';

const DOCUMENT_PANEL_WIDTH = 320;

type LeftSidebarProps = PropsWithChildren<{
  rightOffset?: number;
}>;

const LeftSidebar = ({ children, rightOffset = 0 }: LeftSidebarProps) => {
  const open = useSelector(selectDocumentLeftSidebarOpen);
  const dispatch = useDocumentDispatch();
  const matches = useMediaQuery('(max-width: 1250px)');

  useEffect(() => {
    dispatch({
      type: 'setUI',
      payload: {
        leftActionBarOpen: !matches,
      },
    });
  }, [matches]);

  return (
    <>
      <div
        style={{
          marginLeft:
            (open ? DOCUMENT_PANEL_WIDTH : 0) +
            SIDE_PANEL_RIBBON_WIDTH +
            SIDE_PANEL_RIBBON_MARGIN * 2,
          marginRight: rightOffset,
        }}
        className={cn(
          'flex h-full min-w-0 flex-1 flex-col bg-[color:var(--background-secondary)]',
          `transition-[margin-left,margin-right] ${SIDE_PANEL_TIMING_CLASSES}`
        )}
      >
        {children}
      </div>
      <aside
        aria-hidden={!open}
        inert={!open}
        style={{ width: DOCUMENT_PANEL_WIDTH }}
        className={cn(
          'absolute bottom-0 left-0 top-0 z-20 bg-background will-change-transform',
          `transition-transform ${SIDE_PANEL_TIMING_CLASSES}`,
          open ? 'translate-x-0' : 'pointer-events-none -translate-x-full'
        )}
      >
        {open && <ActionSidebarContent />}
      </aside>
      <ActionSidebar isOpen={open} panelWidth={DOCUMENT_PANEL_WIDTH} />
    </>
  );
};

export default LeftSidebar;
