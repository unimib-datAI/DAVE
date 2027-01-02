import { useEffect, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { RotateCw } from 'lucide-react';
import AutoResizeTextArea from '@/components/AutoResizeTextArea';
import { useText } from '@/components/TranslationProvider';
import ContextMenu from './ContextMenu';
import ConfigureMenu from './ConfigureMenu';
import type { ChatFormApi } from './chatOptions';

export type ChatState = 'searching' | 'generating' | 'idle';

type ChatComposerProps = {
  form: ChatFormApi;
  onSubmit: (event: FormEvent) => void;
  chatState: ChatState;
  isStreaming: boolean;
  isDocumentPage: boolean;
  onReset: () => void;
};

const ChatComposer = ({
  form,
  onSubmit,
  chatState,
  isStreaming,
  isDocumentPage,
  onReset,
}: ChatComposerProps) => {
  const t = useText('chat');
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // preventScroll avoids scrolling the page/container while the side pane
    // is still off-screen and sliding in.
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  const handleInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      if (chatState === 'idle') {
        event.currentTarget.form?.requestSubmit();
      }
    }
  };

  return (
    <div className="p-6">
      <form
        className="flex flex-col gap-3 rounded-2xl bg-secondary p-4"
        onSubmit={onSubmit}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rounded-xl bg-background px-4 py-3">
          <AutoResizeTextArea
            ref={inputRef}
            disabled={chatState !== 'idle'}
            id="chat-input"
            rows={1}
            maxHeight={160}
            className="w-full resize-none border-none bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground focus:outline-none focus:ring-0 disabled:opacity-50"
            spellCheck="false"
            placeholder={t('typeQuestionPlaceholder')}
            onKeyDown={handleInputKeyDown}
            {...form.register('message')}
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <ContextMenu
            value={form.value.contextMode}
            isDocumentPage={isDocumentPage}
            onChange={(contextMode) => form.setValue({ contextMode })}
          />
          <div className="flex items-center gap-4">
            <ConfigureMenu
              mode={form.value.mode}
              thinkingEffort={form.value.thinking_effort}
              onChangeMode={(mode) => form.setValue({ mode })}
              onChangeThinkingEffort={(thinking_effort) =>
                form.setValue({ thinking_effort })
              }
            />
            <button
              id="chat-reset-btn"
              type="button"
              aria-label={t('resetChat')}
              title={t('resetChat')}
              disabled={isStreaming}
              onClick={onReset}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCw size={18} />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

export default ChatComposer;
