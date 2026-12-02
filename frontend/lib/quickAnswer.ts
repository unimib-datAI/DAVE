// Quick answer: the cheap server-side path of the "auto" chat mode
// (lib/chatRouter.ts) for single-fact questions.
//
//  1. Retriever  – one hybrid search (dense + BM25 + reranker, lib/vectorSearch.ts)
//                  of the standalone question; when it names one document, that
//                  document is also searched alone for the information need and
//                  its rewordings (searchNamedDocument), and its passages lead
//  2. AnswerGenerator – the answer, streamed, written from the numbered chunks
//                  and shaped by the router's answer type (lib/answerFormat.ts)
//  3. CitationVerifier – drops [n] markers whose chunk does not support the sentence
//
// Three LLM calls in all, router included, instead of the 8-12 of the
// multi-agent pipeline. Same stream protocol (STEP / RESET / CTX sentinels).

import {
  AgentLLM,
  buildNumberedContext,
  emitStepChunk,
  numberChunks,
  reciprocalRankFusion,
  searchArchive,
  searchNamedDocument,
  type Message,
  type RetrievedDocument,
} from './agentCore';
import { contextChunkNumbers } from './agentUtils';
import type { AnswerType } from './answerFormat';
import { finishWithCitations, lastUserMessage, streamGroundedAnswer } from './groundedAnswer';

const envInt = (name: string, fallback: number) => {
  const n = parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
// Context the quick answer is written from (whole chunks, best first).
const QUICK_CONTEXT_CHARS = envInt('QUICK_ANSWER_CONTEXT_CHARS', 20000);

export interface QuickAnswerOptions {
  baseURL: string;
  apiKey: string;
  model: string;
  temperature?: number;
  max_tokens?: number;
  indexName?: string;
  collectionId?: string;
  filterIds?: string[];
  /** The question rewritten without the chat history (router); default: the last user message. */
  standaloneQuery?: string;
  answerType?: AnswerType;
  language?: string;
  /** The one document the question is about (router), what to find in it, and its rewordings. */
  documentReference?: string;
  informationNeed?: string;
  needVariants?: string[];
  /** Reuse the caller's LLM wrapper (shares its circuit breaker). */
  llm?: AgentLLM;
}

export async function executeQuickAnswer(
  messages: Message[],
  options: QuickAnswerOptions,
  onChunk?: (chunk: string) => void
): Promise<string> {
  const llm =
    options.llm ?? new AgentLLM(options.baseURL, options.apiKey, options.model, 'QuickAnswer');
  const question = options.standaloneQuery?.trim() || lastUserMessage(messages);
  const step = async <T>(agent: string, label: string, fn: () => Promise<T>, details?: (r: T) => string) => {
    const start = Date.now();
    emitStepChunk(onChunk, agent, label, 'start');
    const result = await fn();
    emitStepChunk(onChunk, agent, label, 'done', Date.now() - start, details?.(result));
    return result;
  };

  const indexName = options.indexName ?? process.env.ELASTIC_INDEX ?? '';
  const reference = options.documentReference?.trim() ?? '';
  const named = reference && options.filterIds?.length !== 1;
  const [main, inDocument] = await Promise.all([
    step(
      'Retriever',
      'Hybrid retrieval (dense + full-text, reranked)',
      () =>
        searchArchive({
          indexName,
          collectionId: options.collectionId,
          filterIds: options.filterIds,
          queries: [question],
          retrievalMethod: 'full',
          forceRag: true,
          maxQueries: 1,
          label: 'QuickAnswer',
        }),
      (d) => JSON.stringify({ documents: d.length })
    ),
    named
      ? step(
          'DocumentRetriever',
          'Searching inside the document the question names',
          () =>
            searchNamedDocument({
              indexName,
              collectionId: options.collectionId,
              filterIds: options.filterIds,
              reference,
              need: options.informationNeed?.trim() || question,
              variants: options.needVariants,
              label: 'QuickAnswer',
            }).catch((err) => {
              console.warn('[QuickAnswer] named-document search failed', err);
              return { document: null, queries: [] as string[], results: [] as RetrievedDocument[] };
            }),
          (r) => JSON.stringify({ reference, document: r.document?.title ?? null, queries: r.queries })
        )
      : Promise.resolve(null),
  ]);
  // The named document's passages first (its chunks for the need, then the
  // ones the plain search found in it), then the other documents.
  const docs = inDocument?.results.length
    ? reciprocalRankFusion([inDocument.results, main])
    : main;

  const { chunkMap, chunkIndexMap } = numberChunks(docs);
  const context = buildNumberedContext(docs, chunkIndexMap, null, QUICK_CONTEXT_CHARS);

  const draft = await step(
    'AnswerGenerator',
    'Generating answer',
    () =>
      streamGroundedAnswer({
        llm,
        model: options.model,
        temperature: options.temperature ?? 0.7,
        maxTokens: options.max_tokens ?? 4096,
        question,
        context: context || '(no documents were found for this question)',
        language: options.language,
        answerType: options.answerType,
        onChunk,
      }),
    (t) => JSON.stringify({ answerLength: t.length })
  );

  return finishWithCitations({
    llm,
    draft,
    docs,
    chunkMap,
    chunkIndexMap,
    answerChunks: contextChunkNumbers(context),
    onChunk,
    step: (fn) =>
      step('CitationVerifier', 'Checking that each citation supports its sentence', fn),
  });
}
