import { useText } from '@/components/TranslationProvider';
import { SIDE_PANEL_TIMING_CLASSES } from '@/lib/sidePanel';
import { cn } from '@/lib/utils';
import { LLMSearch } from '@/modules/search/chat/LLMSearch';

export const DOCUMENT_CHAT_PANEL_WIDTH = 600;

type RightChatSidebarProps = {
  isOpen: boolean;
};

const RightChatSidebar = ({ isOpen }: RightChatSidebarProps) => {
  const t = useText('search');

  return (
    <aside
      aria-hidden={!isOpen}
      inert={!isOpen}
      aria-label={t('sidePanel.chat')}
      style={{ width: DOCUMENT_CHAT_PANEL_WIDTH }}
      className={cn(
        'absolute bottom-0 right-0 top-0 z-20 bg-background will-change-transform',
        `transition-transform ${SIDE_PANEL_TIMING_CLASSES}`,
        isOpen ? 'translate-x-0' : 'pointer-events-none translate-x-full'
      )}
    >
      {isOpen && <LLMSearch />}
    </aside>
  );
};

export default RightChatSidebar;
