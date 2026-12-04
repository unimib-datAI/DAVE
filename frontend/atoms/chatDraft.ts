import { atom } from 'jotai';
import type { ChatMode } from '@/lib/chatMode';
import type { GenerateOptions } from '@/hooks/use-chat';

type ChatDraft = {
  message: string;
  mode: ChatMode;
  thinking: GenerateOptions['thinking'];
};

export const emptyChatDraft: ChatDraft = {
  message: '',
  mode: 'agent', // the multi-agent pipeline is the default chat mode
  thinking: 'off',
};

/**
 * What the user has typed and chosen in the chat but not sent. Kept outside the
 * chat panel and saved with the conversation (lib/chatPersistence.ts).
 */
export const chatDraftAtom = atom<ChatDraft>(emptyChatDraft);
