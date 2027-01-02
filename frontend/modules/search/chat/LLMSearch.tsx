import { Info, Lock, Settings } from 'lucide-react';
import { useRouter } from 'next/router';
import { Popover } from 'antd';
import { ChatPanel } from './ChatPanel';
import { ChatProvider } from '@/modules/chat/ChatProvider';
import { useSession } from 'next-auth/react';
import { useQuery } from '@/utils/trpc';
import { useCanUseChat } from '@/hooks';
import { useText } from '@/components/TranslationProvider';

const LLMSearch = () => {
  const router = useRouter();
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
  const t = useText('chat');
  const tSearch = useText('search');

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-background">
      <div className="flex shrink-0 items-center justify-between gap-4 px-8 pb-4 pt-6">
        <h2 className="text-2xl font-semibold text-foreground">
          {tSearch('sidePanel.chat')}
        </h2>
        <div className="flex items-center gap-1">
          <Popover
            content={
              <div>
                <p>
                  The model used for generation is:{' '}
                  <strong>
                    {llmInfo.data?.model ||
                      process.env.NEXT_PUBLIC_LLM_NAME ||
                      'unknown'}
                  </strong>
                </p>
              </div>
            }
          >
            <button
              type="button"
              aria-label="Info"
              title="Info"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Info size={20} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </Popover>
          <button
            type="button"
            aria-label="LLM settings"
            title="LLM settings"
            onClick={() => router.push('/settings/llm')}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Settings size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>
      {canUseChat ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <ChatProvider>
            <ChatPanel />
          </ChatProvider>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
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
};

export { LLMSearch };
