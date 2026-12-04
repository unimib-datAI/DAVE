/**
 * How a chat question is answered:
 *  - standard: retrieval in the browser + one LLM call
 *  - agent:    multi-agent pipeline (lib/multiAgent.ts)
 *  - deep:     deep research report (lib/deepResearch.ts)
 *  - tools:    tool agent: the LLM calls search / grep / read tools itself (lib/toolAgent.ts)
 *  - auto:     a router picks quick answer, agent or deep research per question (lib/chatRouter.ts)
 *  - llac:     the question goes to the external LLAC compliance advisor (lib/llacChat.ts)
 */
export type ChatMode = 'standard' | 'agent' | 'deep' | 'tools' | 'auto' | 'llac';

export const CHAT_MODES: ChatMode[] = ['standard', 'agent', 'deep', 'tools', 'auto', 'llac'];

/** Modes whose retrieval and answering both run server-side. */
export const isServerSideMode = (mode: ChatMode | undefined): boolean =>
  mode === 'agent' || mode === 'deep' || mode === 'tools' || mode === 'auto' || mode === 'llac';

export function parseChatMode(
  value: unknown,
  legacyUseMultiAgent?: unknown
): ChatMode {
  if (typeof value === 'string' && (CHAT_MODES as string[]).includes(value)) {
    return value as ChatMode;
  }
  return legacyUseMultiAgent ? 'agent' : 'standard';
}
