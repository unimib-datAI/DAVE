/**
 * How a chat question is answered:
 *  - standard: retrieval in the browser + one LLM call
 *  - graph:    like standard, with the context extended by the collection's
 *              HippoRAG graph (passages + facts, lib/hippoRag/chatContext.ts);
 *              only offered once the graph is built
 *  - graphOnly: like graph, without standard retrieval: the context is the
 *              graph's passages and facts alone
 *  - agent:    multi-agent pipeline (lib/multiAgent.ts)
 *  - deep:     deep research report (lib/deepResearch.ts)
 *  - tools:    tool agent: the LLM calls search / grep / read tools itself (lib/toolAgent.ts)
 *  - auto:     a router picks quick answer, agent or deep research per question (lib/chatRouter.ts)
 *  - llac:     the question goes to the external LLAC compliance advisor (lib/llacChat.ts)
 */
export type ChatMode = 'standard' | 'graph' | 'graphOnly' | 'agent' | 'deep' | 'tools' | 'auto' | 'llac';

/** Modes that need the collection's knowledge graph (offered once it is built). */
export function isGraphMode(mode: ChatMode | undefined): boolean {
  return mode === 'graph' || mode === 'graphOnly';
}

/**
 * The HippoRAG graph (chat modes, collection page button, graph view, `hippo.*`
 * procedures) is hidden in production builds (`next build` / `next start`).
 */
export const GRAPH_ENABLED = process.env.NODE_ENV !== 'production';

const ALL_MODES: ChatMode[] = ['standard', 'graph', 'graphOnly', 'agent', 'deep', 'tools', 'auto', 'llac'];

/** The modes this build offers and accepts. */
export const CHAT_MODES: ChatMode[] = ALL_MODES.filter((m) => GRAPH_ENABLED || !isGraphMode(m));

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
