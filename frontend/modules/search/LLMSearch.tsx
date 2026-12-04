import { Tooltip, Switch, Button } from '@heroui/react';
import { MessageSquareDashed, Code, X, Lock } from 'lucide-react';
import React, { forwardRef, useState } from 'react';
import { ChatPanel } from './ChatPanel';
import { Popover, Button as AntButton } from 'antd';
import { ChatProvider } from '@/modules/chat/ChatProvider';
import { useSession } from 'next-auth/react';
import { useQuery } from '@/utils/trpc';
import { GlobalAnonymizationToggle } from '@/components/GlobalAnonymizationToggle';
import { useCanUseChat, useCanDevModeChat } from '@/hooks';
import { useText } from '@/components/TranslationProvider';

type LLMSearchProps = {
  onClose: () => void;
};

const LLMSearch = forwardRef<HTMLDivElement, LLMSearchProps>(
  ({ onClose }, ref) => {
    const [devMode, setDevMode] = useState(false);
    const { data: session } = useSession();
    const token =
      process.env.NEXT_PUBLIC_USE_AUTH === 'false'
        ? undefined
        : ((session as any)?.accessToken as string | undefined);
    // The model in use is decided server-side (Settings > LLM or env).
    const llmInfo = useQuery(['llm.info', { token }], {
      enabled: process.env.NEXT_PUBLIC_USE_AUTH === 'false' || Boolean(token),
      refetchOnWindowFocus: true,
    });
    const canUseChat = useCanUseChat();
    const canDevMode = useCanDevModeChat();
    const t = useText('chat');
  const tu = useText('ui');

    const handleModeChange = (ev: React.ChangeEvent<HTMLInputElement>) => {
      setDevMode(ev.target.checked);
    };

    return (
      <div ref={ref} className="flex flex-col h-full w-full min-w-0 bg-white">
        <div
          className="flex flex-row flex-wrap items-center gap-2 px-4 py-2 slate"
          style={{ borderBottom: '1px solid rgb(226, 232, 240)' }}
        >
          <div className="flex flex-row items-center gap-1">
            <span className="text-2xl">Dave</span>
            <MessageSquareDashed />
            <span className="rounded-md uppercase text-xs bg-blue-100 px-1 font-semibold">
              {tu('experimental')}
            </span>
          </div>
          <div className="flex flex-row flex-wrap justify-end items-center ml-auto gap-2">
            {devMode && (
              <span className="rounded-md text-xs bg-green-100 px-1 font-semibold">
                {tu('devModeNotice')}
              </span>
            )}
            <Popover
              content={
                <div>
                  <p>
                    {tu('modelUsed')}{' '}
                    <strong>
                      {llmInfo.data?.model ||
                        process.env.NEXT_PUBLIC_LLM_NAME ||
                        tu('unknown')}
                    </strong>
                  </p>
                </div>
              }
            >
              <AntButton type="primary">{tu('info')}</AntButton>
            </Popover>
            <GlobalAnonymizationToggle />
            <Tooltip content={tu('devMode')} placement="bottom">
              <Switch
                onChange={handleModeChange}
                thumbIcon={<Code size={12} />}
                color="success"
                size="sm"
              />
            </Tooltip>
            <Button
              className="bg-slate-950 text-white"
              endContent={<X size={16} />}
              onClick={onClose}
            >
              {tu('close')}
            </Button>
          </div>
        </div>
        {canUseChat ? (
          <ChatProvider>
            <ChatPanel devMode={devMode} canDevMode={canDevMode} />
          </ChatProvider>
        ) : (
          <div className="flex flex-col items-center justify-center flex-1 gap-4 p-8">
            <Lock size={48} className="text-slate-300" />
            <div className="text-center">
              <p className="font-semibold text-slate-700 text-lg">
                {t('notAllowed')}
              </p>
              <p className="text-sm text-slate-500 mt-1">
                {t('notAllowedDescription')}
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }
);

LLMSearch.displayName = 'LLMSearch';

export { LLMSearch };
