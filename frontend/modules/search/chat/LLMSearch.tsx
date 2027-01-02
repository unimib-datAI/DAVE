import { Button } from '@heroui/react';
import { MessageSquareDashed, X, Lock } from 'lucide-react';
import { ChatPanel } from './ChatPanel';
import { motion } from 'framer-motion';
import { Popover, Button as AntButton } from 'antd';
import { ChatProvider } from '@/modules/chat/ChatProvider';
import { useSession } from 'next-auth/react';
import { useQuery } from '@/utils/trpc';
import { useCanUseChat } from '@/hooks';
import { useText } from '@/components/TranslationProvider';

type LLMSearchProps = {
  onClose: () => void;
};

const LLMSearch = ({ onClose }: LLMSearchProps) => {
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

  return (
    <motion.div
      layout
      className="flex flex-col h-[90%] w-[90%] bg-white shadow-2xl rounded-md border-[1px] border-solid border-slate-200"
    >
      <div
        className="flex flex-row items-center p-4 slate"
        style={{ borderBottom: '1px solid rgb(226, 232, 240)' }}
      >
        <div className="flex flex-row items-center gap-1">
          <span className="text-3xl">Dave</span>
          <MessageSquareDashed />
          <span className="rounded-md uppercase text-xs bg-blue-100 px-1 font-semibold">
            experimental
          </span>
        </div>
        <div className="flex flex-row items-center ml-auto gap-3">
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
            <AntButton type="primary">Info</AntButton>
          </Popover>
          <Button
            className="bg-slate-950 text-white"
            endContent={<X size={16} />}
            onClick={onClose}
          >
            Close
          </Button>
        </div>
      </div>
      {canUseChat ? (
        <ChatProvider>
          <ChatPanel />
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
    </motion.div>
  );
};

export { LLMSearch };
