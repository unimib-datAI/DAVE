// "auto" chat mode: one LLM call routes each question to the cheapest mode
// that can answer it (adaptive RAG), instead of the user picking a mode.
//
//   quick  – a single fact, likely stated in one place: one hybrid search and
//            one answer (lib/quickAnswer.ts), 3 LLM calls in all
//   agent  – several documents or facts, comparisons, whole-document reading,
//            exhaustive lists: the multi-agent pipeline (lib/multiAgent.ts) or,
//            with AUTO_AGENT_ENGINE=tools, the tool agent (lib/toolAgent.ts)
//   deep   – an explicit request for a long report or in-depth research
//            across the archive: deep research (lib/deepResearch.ts)
//
// The same call resolves follow-up questions against the chat history and
// classifies the answer type (lib/answerFormat.ts), which the quick path uses.
// When the router fails, the question goes to the agent (the previous default).

import { z } from 'zod';
import { AgentLLM, emitStepChunk, type Message } from './agentCore';
import { ANSWER_TYPES, ANSWER_TYPE_GUIDE, parseAnswerType, type AnswerType } from './answerFormat';
import { executeDeepResearch } from './deepResearch';
import { historyForPrompt, lastUserMessage } from './groundedAnswer';
import { executeMultiAgent } from './multiAgent';
import { executeQuickAnswer } from './quickAnswer';
import { executeToolAgent } from './toolAgent';
import { OUT_OF_SCOPE_FIELD, streamOutOfScope } from './chatScope';

export const ROUTES = ['quick', 'agent', 'deep'] as const;
export type Route = (typeof ROUTES)[number];

export interface RouteDecision {
  route: Route;
  standaloneQuery: string;
  answerType: AnswerType;
  language: string;
  /** The one document the question is about, as written ('' if none). */
  documentReference: string;
  /** What to find in it, without its name ('' if none). */
  informationNeed: string;
  /** The need in the words such a document uses (clause headings, defined terms). */
  needVariants: string[];
  /** 'whole_document' when the answer needs entire documents: always routed to the agent. */
  documentScope: 'passages' | 'whole_document';
  /** Not a question about the documents' content (how to use DAVE, general knowledge...). */
  outOfScope: boolean;
  reason: string;
}

const RouteSchema = z.object({
  route: z.enum(ROUTES).catch('agent'),
  standaloneQuery: z.string().catch(''),
  answerType: z.preprocess(parseAnswerType, z.enum(ANSWER_TYPES)).catch('explanation'),
  language: z.string().catch(''),
  documentReference: z.string().catch(''),
  informationNeed: z.string().catch(''),
  needVariants: z.array(z.string()).catch([]),
  documentScope: z.enum(['passages', 'whole_document']).catch('passages'),
  outOfScope: z.boolean().catch(false),
  reason: z.string().catch(''),
});

const SYSTEM_PROMPT = `You route questions about a private document archive to the right answering mode.
Modes:
- "quick": the answer is ONE fact or passage likely stated in one place: who/when/where/how much, what a named document says about one thing (its governing law, a party, a date, one clause), a definition. One search is enough. Most questions are quick.
- "agent": the answer needs several documents or several separate facts (comparisons, "both", "which of", "consistent", "changed", links between reports of different sources or dates), multi-step reasoning, an exhaustive list, a summary of a document, or checking whether a document contains or lacks something ("is there a ... clause?", "does it mention ...?").
- "deep": the user explicitly asks for a long report, in-depth research, or an overview across many documents of the archive. Rare: it takes minutes.
When unsure between quick and agent, choose agent.

Return ONLY a JSON object:
{
  "route": "quick|agent|deep",
  "standaloneQuery": "<the latest message rewritten so it is understandable WITHOUT the conversation (resolve pronouns and references); same language; unchanged if already self-contained>",
  "answerType": "<one of: ${ANSWER_TYPE_GUIDE}>",
  "language": "<ISO 639-1 code of the latest message, e.g. 'it' or 'en'>",
  "documentScope": "<'whole_document' if the answer needs ENTIRE documents: a summary, an exhaustive list over a document, or whether a document contains or lacks something; otherwise 'passages'>",
  "documentReference": "<if the question is about ONE specific document (a contract, article, policy, report) it names or describes, that name/description exactly as written, e.g. 'the Cooperation Agreement between HPIL ENERGYTECH Inc. and GINARES GROUP AG'; otherwise ''>",
  "informationNeed": "<when documentReference is set: what to look for inside it, without the document's name, e.g. 'expiration date'; otherwise ''>",
  "needVariants": ["<when documentReference is set: 2-4 rewordings of informationNeed in the words such a document itself uses (clause headings, defined terms, synonyms), e.g. for 'expiration date': 'term', 'initial term', 'termination'; for 'change of control': 'assignment', 'successor', 'merger'. Otherwise []>"],
  "outOfScope": ${OUT_OF_SCOPE_FIELD},
  "reason": "<a few words>"
}`;

/** Asks the LLM for the route; the fallback is the agent with the question as written. */
export async function routeQuestion(messages: Message[], llm: AgentLLM): Promise<RouteDecision> {
  const question = lastUserMessage(messages);
  const history = historyForPrompt(messages);
  const fallback: RouteDecision = {
    route: 'agent',
    standaloneQuery: question,
    answerType: 'explanation',
    language: '',
    documentReference: '',
    informationNeed: '',
    needVariants: [],
    documentScope: 'passages',
    outOfScope: false,
    reason: 'router unavailable',
  };
  const decision = await llm.askJSON<RouteDecision>({
    agent: 'Router',
    system: SYSTEM_PROMPT,
    user: `${history ? `Earlier conversation:\n${history}\n\n` : ''}Latest message: ${question}`,
    schema: RouteSchema as z.ZodType<RouteDecision>,
    fallback,
    maxTokens: parseInt(process.env.AGENT_JSON_MAX_TOKENS ?? '', 10) || 4000,
    temperature: 0,
    escalateOnLength: true,
  });
  return {
    ...decision,
    // Whole documents are read by the agent (FullDocumentReader), never by one search.
    route: decision.route === 'quick' && decision.documentScope === 'whole_document' ? 'agent' : decision.route,
    standaloneQuery: decision.standaloneQuery.trim() || question,
  };
}

export interface AutoModeOptions {
  baseURL: string;
  apiKey: string;
  model: string;
  temperature?: number;
  max_tokens?: number;
  indexName?: string;
  collectionId?: string;
  filterIds?: string[];
  signal?: AbortSignal;
}

/** Which engine answers the "agent" route: AUTO_AGENT_ENGINE = pipeline (default) | tools. */
export const autoAgentEngine = (): 'pipeline' | 'tools' =>
  (process.env.AUTO_AGENT_ENGINE ?? '').toLowerCase() === 'tools' ? 'tools' : 'pipeline';

export async function executeAuto(
  messages: Message[],
  options: AutoModeOptions,
  onChunk?: (chunk: string) => void
): Promise<string> {
  const llm = new AgentLLM(options.baseURL, options.apiKey, options.model, 'AutoRouter');
  const start = Date.now();
  emitStepChunk(onChunk, 'Router', 'Choosing how to answer', 'start');
  const decision = await routeQuestion(messages, llm);
  const engine = decision.route === 'agent' ? autoAgentEngine() : undefined;
  console.log(`[AutoRouter] → ${decision.route}${engine ? ` (${engine})` : ''}: ${decision.reason}`);
  emitStepChunk(
    onChunk,
    'Router',
    'Choosing how to answer',
    'done',
    Date.now() - start,
    JSON.stringify({
      route: decision.route,
      engine,
      answerType: decision.answerType,
      document: decision.documentReference || undefined,
      reason: decision.reason,
    })
  );

  if (decision.outOfScope) return streamOutOfScope(onChunk, decision.language, 'Router');

  const base = {
    baseURL: options.baseURL,
    apiKey: options.apiKey,
    model: options.model,
    temperature: options.temperature,
    max_tokens: options.max_tokens,
    indexName: options.indexName,
    collectionId: options.collectionId,
    filterIds: options.filterIds,
  };
  switch (decision.route) {
    case 'quick':
      return executeQuickAnswer(
        messages,
        {
          ...base,
          llm,
          standaloneQuery: decision.standaloneQuery,
          answerType: decision.answerType,
          language: decision.language,
          documentReference: decision.documentReference,
          informationNeed: decision.informationNeed,
          needVariants: decision.needVariants,
        },
        onChunk
      );
    case 'deep':
      return executeDeepResearch(messages, { ...base, signal: options.signal }, onChunk);
    default:
      return engine === 'tools'
        ? executeToolAgent(messages, { ...base, llm }, onChunk)
        : executeMultiAgent(messages, base, onChunk);
  }
}
