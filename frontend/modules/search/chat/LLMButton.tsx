import {
  SIDE_PANEL_RIBBON_MARGIN,
  SIDE_PANEL_TIMING_CLASSES,
} from '@/lib/sidePanel';
import { cn } from '@/lib/utils';
import { Sparkles } from 'lucide-react';
import { useText } from '@/components/TranslationProvider';

type LLMButtonProps = {
  isPanelOpen: boolean;
  panelWidth: number;
  onTogglePanel: () => void;
};

const LLMButton = ({
  isPanelOpen,
  panelWidth,
  onTogglePanel,
}: LLMButtonProps) => {
  const t = useText('search');
  const label = t('sidePanel.chat');
  const documentPanelOffset = isPanelOpen ? panelWidth : 0;

  return (
    <button
      id="open-chat-btn"
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={isPanelOpen}
      onClick={onTogglePanel}
      style={{
        top: SIDE_PANEL_RIBBON_MARGIN,
        right: SIDE_PANEL_RIBBON_MARGIN + documentPanelOffset,
      }}
      className={cn(
        'absolute z-50 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-none bg-gradient-to-tl from-primary-400 via-primary-600 to-primary-900 text-white transition-[right] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        SIDE_PANEL_TIMING_CLASSES
      )}
    >
      <Sparkles size={20} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
};

export { LLMButton };
