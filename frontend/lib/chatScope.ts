// The chat answers questions about the CONTENT of the archive's documents,
// nothing else: not how to use DAVE, not general knowledge or coding help.
//
// Each server-side mode flags out-of-scope questions in an LLM call it
// already makes (auto: router; agent: Query Analyzer; deep research: Planner;
// tool agent: its `answer` tool; LLAC: a check made before forwarding) and
// then replies with a fixed sentence (REPLIES) without retrieving anything. The answer writers carry SCOPE_RULE as a
// safety net, and standard / graph modes get it appended to their system
// prompt server-side (pages/api/generate.ts), whatever prompt is configured.

import { emitStepChunk } from './agentCore';

const REPLIES: Record<string, string> = {
  it: "Questa chat serve per chattare sulle informazioni contenute nei documenti: chiedimi cosa dicono (persone, eventi, date, clausole).",
  en: "This chat is for chatting about the information in the documents: ask me what they say (people, events, dates, clauses).",
};

/** Rule for every prompt that writes an answer. */
export const SCOPE_RULE = `SCOPE: you only answer questions about the content of the documents in the archive (what they say about people, events, facts, dates, clauses...). If the user asks something else - how to use this application (DAVE: uploading, annotating, collections, settings, features), technical or coding help, general knowledge, or chit-chat unrelated to the documents - do not answer it, not even partially: reply only with this sentence, in the user's language. English: "${REPLIES.en}" Italian: "${REPLIES.it}"`;

/** Field description for the JSON classifiers (router, analyzer, planner). */
export const OUT_OF_SCOPE_FIELD = `<true if the latest message is NOT a question or request about the content of the archive's documents: how to use this application (DAVE: uploading, annotating, collections, settings, features), technical or coding help, general knowledge unrelated to the documents, or chit-chat; false for any question that the documents could answer, including follow-ups in the conversation>`;

export function outOfScopeReply(language?: string): string {
  return language === 'en' ? REPLIES.en : REPLIES.it;
}

/** Streams the out-of-scope reply as the whole answer (with a step event saying why). */
export function streamOutOfScope(
  onChunk: ((chunk: string) => void) | undefined,
  language: string | undefined,
  agent: string
): string {
  const reply = outOfScopeReply(language);
  emitStepChunk(onChunk, agent, 'Question outside the documents: not answered', 'done', 0);
  onChunk?.(reply);
  return reply;
}

/** Appends SCOPE_RULE to the conversation's system message (adds one when there is none). */
export function withScopeRule<M extends { role: string; content: string }>(messages: M[]): M[] {
  const i = messages.findIndex((m) => m.role === 'system');
  if (i < 0) return [{ role: 'system', content: SCOPE_RULE } as M, ...messages];
  return messages.map((m, j) => (j === i ? { ...m, content: `${m.content}\n\n${SCOPE_RULE}` } : m));
}
