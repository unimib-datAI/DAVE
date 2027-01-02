import { Fragment, useState } from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import { useClickOutside } from '@/hooks';
import { cn } from '@/lib/utils';
import { isServerSideMode, type ChatMode } from '@/lib/chatMode';
import type { ThinkingEffort } from '@/atoms/llmSettings';
import {
  MODE_LABELS,
  MODE_OPTIONS,
  THINKING_LABELS,
  THINKING_OPTIONS,
} from './chatOptions';

type ConfigureMenuProps = {
  mode: ChatMode;
  thinkingEffort: ThinkingEffort | undefined;
  onChangeMode: (mode: ChatMode) => void;
  onChangeThinkingEffort: (effort: ThinkingEffort) => void;
};

type ConfigureView = 'main' | 'mode' | 'thinking';

const ConfigureMenu = ({
  mode,
  thinkingEffort,
  onChangeMode,
  onChangeThinkingEffort,
}: ConfigureMenuProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState<ConfigureView>('main');
  const menuRef = useClickOutside<HTMLDivElement>(() => setIsOpen(false));

  const isThinkingDisabled = isServerSideMode(mode);
  const selectedModeLabel = MODE_LABELS[mode] ?? 'Agentic';
  const selectedThinkingLabel = isThinkingDisabled
    ? 'Only in standard mode'
    : THINKING_LABELS[thinkingEffort ?? 'medium'] ?? 'Medium';

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => {
          setView('main');
          setIsOpen((open) => !open);
        }}
        className="cursor-pointer rounded-md px-1.5 py-1 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Configure
      </button>
      {isOpen && (
        <div
          role="menu"
          aria-label="Chat configuration"
          className={cn(
            'absolute bottom-full right-0 z-50 mb-2 max-w-[calc(100vw-4rem)] overflow-hidden rounded-xl border border-border bg-background shadow-lg',
            view === 'mode'
              ? 'w-[420px]'
              : view === 'thinking'
              ? 'w-[400px]'
              : 'w-[360px]'
          )}
        >
          {view === 'thinking' ? (
            <div className="p-3">
              <button
                type="button"
                aria-label="Back"
                onClick={() => setView('main')}
                className="mb-2 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft size={18} />
              </button>
              <p className="mb-3 px-1 text-sm text-muted-foreground">
                Higher is slower but can be more accurate. Not used in agent and
                deep research mode.
              </p>
              <div className="overflow-hidden rounded-xl bg-secondary">
                {THINKING_OPTIONS.map((option, index) => (
                  <Fragment key={option.id}>
                    {index > 0 && (
                      <div className="mx-3 border-t border-border" />
                    )}
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={thinkingEffort === option.id}
                      onClick={() => {
                        onChangeThinkingEffort(option.id);
                        setView('main');
                        setIsOpen(false);
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-3 text-left text-base text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <span>{option.label}</span>
                      {thinkingEffort === option.id && (
                        <Check size={18} className="flex-shrink-0" />
                      )}
                    </button>
                  </Fragment>
                ))}
              </div>
            </div>
          ) : view === 'mode' ? (
            <div className="p-3">
              <button
                type="button"
                aria-label="Back"
                onClick={() => setView('main')}
                className="mb-2 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft size={18} />
              </button>
              <div className="overflow-hidden rounded-xl bg-secondary">
                {MODE_OPTIONS.map((option, index) => (
                  <Fragment key={option.id}>
                    {index > 0 && (
                      <div className="mx-3 border-t border-border" />
                    )}
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={mode === option.id}
                      onClick={() => {
                        onChangeMode(option.id);
                        setView('main');
                        setIsOpen(false);
                      }}
                      className="flex w-full cursor-pointer flex-col gap-1 px-3 py-3 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <span className="flex w-full items-center justify-between gap-3">
                        <span className="text-base font-medium text-foreground">
                          {option.label}
                        </span>
                        {mode === option.id && (
                          <Check size={18} className="flex-shrink-0" />
                        )}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {option.description}
                      </span>
                    </button>
                  </Fragment>
                ))}
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => setView('mode')}
                className="flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className="text-base text-foreground">Mode</span>
                <span className="text-base text-muted-foreground">
                  {selectedModeLabel}
                </span>
              </button>
              <div className="mx-4 border-t border-border" />
              <button
                type="button"
                role="menuitem"
                disabled={isThinkingDisabled}
                onClick={() => setView('thinking')}
                className={cn(
                  'flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  isThinkingDisabled
                    ? 'cursor-not-allowed text-muted-foreground opacity-60'
                    : 'cursor-pointer text-foreground hover:bg-secondary'
                )}
              >
                <span className="text-base">Thinking</span>
                <span
                  className={cn(
                    'text-base',
                    isThinkingDisabled
                      ? 'text-muted-foreground opacity-70'
                      : 'text-muted-foreground'
                  )}
                >
                  {selectedThinkingLabel}
                </span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default ConfigureMenu;
