// Keeps the chat (conversation, unsent draft, panel state) in localStorage, so
// it survives page reloads and closed tabs. The record names its user: another
// user of the same browser never gets it.
import type { State } from '@/modules/chat/ChatProvider/types';
import type { Message } from '@/hooks/use-chat';

const KEY = 'dave.chat.v1';

export type SavedChat<Draft> = {
  owner: string;
  open: boolean;
  width: number;
  draft: Draft;
  chat: State;
};

/** An answer cut off by a reload will not resume: show it as finished. */
const finished = (messages: Message[]) =>
  messages
    .filter((m) => !(m.role === 'assistant' && !m.content))
    .map((m) => ({ ...m, isDoneStreaming: true }));

export function loadChat<Draft>(owner: string): SavedChat<Draft> | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
    if (!saved || saved.owner !== owner || !saved.chat?.messages) return null;
    return {
      ...saved,
      chat: { ...saved.chat, messages: finished(saved.chat.messages) },
    };
  } catch {
    return null;
  }
}

export function saveChat<Draft>(data: SavedChat<Draft>) {
  const slim = (m: Message) => ({ ...m, context: undefined, devPrompt: undefined });
  // Browser storage is small (about 5 MB): if the conversation does not fit,
  // drop the stored sources first, then the oldest messages.
  const attempts: (() => Message[])[] = [
    () => data.chat.messages,
    () => data.chat.messages.map(slim),
    () => data.chat.messages.slice(-20).map(slim),
  ];
  for (const messages of attempts) {
    try {
      window.localStorage.setItem(
        KEY,
        JSON.stringify({
          ...data,
          chat: { ...data.chat, contexts: [], messages: messages() },
        })
      );
      return;
    } catch {
      // too large or storage unavailable: try the next, smaller form
    }
  }
}
