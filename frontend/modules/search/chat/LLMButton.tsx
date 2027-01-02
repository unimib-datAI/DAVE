import {
  SIDE_PANEL_RIBBON_MARGIN,
  SIDE_PANEL_TIMING_CLASSES,
} from '@/lib/sidePanel';
import { cn } from '@/lib/utils';
import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import { useState, useEffect } from 'react';
import { LLMSearch } from './LLMSearch';

const variantsLLM = {
  hidden: { opacity: 0, scale: 0.9, translateY: 20 },
  visible: { opacity: 1, scale: 1, translateY: 0 },
  exit: { opacity: 0, scale: 0.9, translateY: 20 },
};

type FloatingLLMButtonProps = {
  placement?: 'floating';
};

type DocumentLLMButtonProps = {
  placement: 'document';
  isPanelOpen: boolean;
  panelWidth: number;
  onTogglePanel: () => void;
};

type LLMButtonProps = FloatingLLMButtonProps | DocumentLLMButtonProps;

const LLMButton = (props: LLMButtonProps) => {
  const [openLLM, setOpenLLM] = useState(false);
  const isDocumentPlacement = props.placement === 'document';
  const documentPanelOffset =
    props.placement === 'document' && props.isPanelOpen ? props.panelWidth : 0;

  const openLLMWindow = () => {
    setOpenLLM(true);
    document.body.style.overflowY = 'hidden';
  };

  const closeLLMWindow = () => {
    setOpenLLM(false);
    document.body.style.overflowY = 'auto';
  };

  const handleButtonClick = () => {
    if (props.placement === 'document') {
      props.onTogglePanel();
      return;
    }
    openLLMWindow();
  };

  // Cleanup: ensure body overflow is restored when component unmounts or LLM closes
  useEffect(() => {
    if (!openLLM) {
      document.body.style.overflowY = 'auto';
    }

    return () => {
      document.body.style.overflowY = 'auto';
    };
  }, [openLLM]);

  return (
    <>
      {/* Hide the button while the chat window is open so it never overlaps it.
          Use a reasonable z-index (50) instead of 9989 so other modals/drawers
          (which typically use z-50 to z-[100]) can still appear on top. */}
      {!openLLM && (
        <button
          id="open-chat-btn"
          onClick={handleButtonClick}
          style={
            isDocumentPlacement
              ? {
                  top: SIDE_PANEL_RIBBON_MARGIN,
                  right: SIDE_PANEL_RIBBON_MARGIN + documentPanelOffset,
                }
              : undefined
          }
          className={cn(
            'cursor-pointer border-none rounded-full bg-gradient-to-tl from-primary-400 via-primary-600 to-primary-900 text-white flex items-center justify-center h-11 w-11 z-50 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isDocumentPlacement
              ? `absolute transition-[right] ${SIDE_PANEL_TIMING_CLASSES}`
              : 'fixed bottom-5 right-5 transition-colors'
          )}
        >
          <Sparkles size={20} strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}
      <AnimatePresence>
        {openLLM && (
          <>
            <motion.div
              key={1}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 p-4 bg-neutral-700/10"
            />
            <motion.div
              key={2}
              variants={variantsLLM}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  closeLLMWindow();
                }
              }}
              className="fixed inset-0 z-50 p-4 flex items-center justify-center"
            >
              <LLMSearch onClose={closeLLMWindow} />
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
};

export { LLMButton };
