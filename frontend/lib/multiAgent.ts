import OpenAI from 'openai';
import { z } from 'zod';
import { findEntityDocuments } from './entityLookup';
import {
  legalAssistantEnabled,
  legalPassagesToDocuments,
  queryLegalAssistant,
} from './legalAssistant';
import { searchKnowledgeServices } from './knowledgeServices/chat';
import { llacSearchEnabled, searchLlac } from './llacSearch';
import { planRegulationQueries } from './regulationPlanner';
import {
  contextChunkNumbers,
  findCitedSentences,
  parseJSONWithSchema,
  promoteSubQueryHits,
  summarizeForTrace,
} from './agentUtils';
import {
  AgentLLM,
  RESET_SENTINEL,
  buildContextSentinel,
  buildNumberedContext,
  emitStepChunk,
  reciprocalRankFusion,
  searchArchive,
  searchNamedDocument,
  verifyCitations,
  type DocumentChunk,
  type Message,
  type RetrievedDocument,
} from './agentCore';
import { previewForQuery } from './chunkSpans';
import { decomposeQuery } from './queryDecomposer';
import { fetchDocTexts, findNamedDocument, findTitleCandidates } from './vectorSearch';
import { whichDocumentReply } from './documentTitles';
import {
  DOCUMENT_SCOPE_FALLBACK,
  DOCUMENT_SCOPE_SYSTEM,
  DocumentScopeSchema,
  buildDocumentScopeUser,
  scopeAction,
  type DocumentScopeVerdict,
} from './documentScope';
import { readFullDocument, type FullDocBudget } from './fullDocuments';
import { groundedAnswerSystemPrompt } from './groundedAnswer';
import { OUT_OF_SCOPE_FIELD, streamOutOfScope } from './chatScope';
import {
  ANSWER_TYPES,
  ANSWER_TYPE_GUIDE,
  isShortAnswerType,
  parseAnswerType,
  type AnswerType,
} from './answerFormat';

export type { Message } from './agentCore';

/**
 * Multi-Agent RAG System
 *
 * Pipeline:
 *  1. QueryAnalyzer        – understand intent, topics, language
 *     (also turns follow-up questions into a standalone query using the chat history)
 *  1b. DocumentScope       – when the question names one document: is that document
 *                            the right one, and does the user want information from it
 *                            ONLY? If so, every later step is limited to that document
 *                            (lib/documentScope.ts). One short LLM call, only when a
 *                            document is named
 *  2. QueryRewriter        – expand into multiple search queries
 *  2b. QueryDecomposer     – when the question needs several documents or facts, one
 *                            self-contained sub-query each (lib/queryDecomposer.ts; the
 *                            LLM decides, [] for single-fact questions). Each is searched
 *                            on its own and its best documents lead the fused results
 *  3. Orchestrator         – choose retrieval strategy (dense / fulltext / hybrid / summary)
 *  4. Retrievers           – dense, fulltext, or document-summary retrievers, plus an
 *                            EntityRetriever that finds the documents mentioning the
 *                            entities named in the question (via the stored annotations)
 *  5. ResultFusion         – RRF (Reciprocal Rank Fusion) across retriever results
 *  6. RelevanceCoverage    – check if context is sufficient; if not, loop back (max 2 iterations)
 *  7. ContextSelector      – keep only the retrieved chunks relevant to the question
 *  7b. FullDocumentReader – when the question (documentScope) or the coverage check
 *                            needs whole documents, put their full text in as numbered
 *                            sections, or only the relevant sections of a long one
 *                            (lib/fullDocuments.ts)
 *  8. AnswerGenerator      – write the answer from the numbered chunks, STREAMING the
 *                            tokens live with inline [n] citations
 *  9. AnswerEvaluator      – score for coverage / hallucinations; if bad, loop back (max 2 iterations)
 *                            (skipped for simple factual questions with sufficient context)
 * 10. CitationAgent        – fallback only: adds [n] markers when the model wrote none
 * 11. CitationVerifier     – drop markers whose chunk does not support the sentence
 *                            (if anything changed the streamed text is replaced)
 */

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

type OrchestratorStrategy = 'dense' | 'fulltext' | 'hybrid' | 'summary';

interface QueryAnalysis {
  intent: string;
  /** The question rewritten to be understandable without the chat history. */
  standaloneQuery: string;
  keyTopics: string[];
  /** Named entities (people, places, organisations...) written in the question. */
  entities: string[];
  queryType:
    | 'factual'
    | 'analytical'
    | 'comparative'
    | 'summary'
    | 'procedural';
  language: string;
  requiresFullDocument: boolean;
  /** 'whole_document' when answering needs entire documents, not just retrieved passages. */
  documentScope: 'passages' | 'whole_document';
  /** The one document the question is about, as the user names it ("the X agreement between A and B"); '' if none. */
  documentReference: string;
  /** What to find inside that document, without its name ("governing law"); '' if none. */
  informationNeed: string;
  /** The information need reworded as the document itself would put it ("guaranteed fee" for "minimum commitment"). */
  needVariants: string[];
  /** The shape of the expected answer (a date, a name, yes/no...), see lib/answerFormat.ts. */
  answerType: AnswerType;
  /** Not a question about the documents' content: answered with the fixed reply (lib/chatScope.ts). */
  outOfScope: boolean;
  /** What to look up in EU regulation through LLAC; '' when the question doesn't need it. */
  regulationQuery: string;
}

interface OrchestratorDecision {
  strategy: OrchestratorStrategy;
  reasoning: string;
}

interface CoverageResult {
  isSufficient: boolean;
  coverageIssues: string[];
  gapQueries: string[];
  /** DOC_n numbers of the retrieved documents that must be read whole. */
  fullDocuments: number[];
}

interface EvaluationResult {
  isGood: boolean;
  score: number; // 0–10
  issues: string[];
  additionalInstructions: string;
}

// ── Tracing ──────────────────────────────────────────────────────────────────

interface TraceEntry {
  agent: string;
  step: string;
  timestamp: string;
  durationMs: number;
  output?: unknown;
  notes?: string;
}

interface AgentTrace {
  query: string;
  strategy: OrchestratorStrategy | null;
  retrievalIterations: number;
  answerIterations: number;
  totalMs: number;
  steps: TraceEntry[];
}

// ── State ─────────────────────────────────────────────────────────────────────

interface AgentState {
  originalQuery: string;
  /** originalQuery resolved against the chat history; what the agents search for. */
  searchQuery: string;
  messages: Message[];
  // step 1
  queryAnalysis: QueryAnalysis | null;
  // step 2
  rewrittenQueries: string[];
  /** One query per document or fact the question needs; [] when it needs one. */
  subQueries: string[];
  /** Each sub-query's own ranked results (dense and/or full-text, fused). */
  subQueryResults: RetrievedDocument[][];
  // step 3
  strategy: OrchestratorStrategy | null;
  orchestratorReasoning: string;
  // step 4
  denseResults: RetrievedDocument[];
  fulltextResults: RetrievedDocument[];
  summaryResults: RetrievedDocument[];
  /** Chunks of the documents that mention the entities named in the question. */
  entityResults: RetrievedDocument[];
  /** Chunks of the document the question names, searched for its informationNeed. */
  documentResults: RetrievedDocument[];
  /** Set by DocumentScope: the user wants information from this document only. */
  scopedDocument: { id: string; title: string } | null;
  /** Set by DocumentScope: the document found for the reference is not the one meant. */
  namedDocumentRejected: boolean;
  /** Set by DocumentScope: titles the reference could mean; the user is asked which. */
  ambiguousTitles: string[];
  entityLookupDone: boolean;
  /** Passages returned by the legal-assistant service (when enabled). */
  legalResults: RetrievedDocument[];
  legalLookupDone: boolean;
  /** Passages from registered knowledge services (lib/knowledgeServices). */
  knowledgeResults: RetrievedDocument[][];
  knowledgeLookupDone: boolean;
  /** Regulation passages from LLAC (lib/llacSearch.ts). */
  llacResults: RetrievedDocument[];
  llacLookupDone: boolean;
  /** Legally relevant kinds of data seen in the archive passages (RegulationPlanner). */
  dataFound: string[];
  // step 5
  fusedResults: RetrievedDocument[];
  // step 6
  isContextSufficient: boolean;
  coverageIssues: string[];
  gapQueries: string[];
  /** Ids of the documents the coverage check asked to read whole (last round). */
  fullDocIds: string[];
  /** Whole documents were already read (FullDocumentReader ran and changed the context). */
  fullDocsRead: boolean;
  retrievalIteration: number;
  // step 7
  /** The numbered chunks ([n] text) the answer is written from. */
  answerContext: string;
  // step 8
  draftAnswer: string;
  answerIteration: number;
  answerFeedback: string;
  // step 9 → final
  finalAnswer: string;
  // step 10 – citations
  /** flat map of every chunk in the fused results: chunkId → display text */
  chunkMap: { [chunkId: string]: string };
  /** chunkId → 1-based sequential number used in [n] markers */
  chunkIndexMap: { [chunkId: string]: number };
  /** finalAnswer annotated with inline [n] citation markers */
  citedAnswer: string;
  // trace
  trace: TraceEntry[];
}

export interface MultiAgentOptions {
  baseURL: string;
  apiKey: string;
  model: string;
  temperature?: number;
  max_tokens?: number;
  // Retrieval
  indexerBaseURL?: string;
  indexName?: string;
  collectionId?: string;
  filterIds?: string[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

const MAX_RETRIEVAL_ITERATIONS = 2;
const MAX_ANSWER_ITERATIONS = 2;
const MAX_QUERIES_PER_RETRIEVER = 3; // how many expanded queries to actually fire
// Searches inside the document a question names: its information need plus rewordings.
const DOCUMENT_QUERIES_MAX = 5;
// Retrieved context shorter than this goes to the answer generator whole:
// selecting chunks costs an LLM call and saves nothing.
const SELECTION_MIN_CHARS = 4000;
const envInt = (name: string, fallback: number) => {
  const n = parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
// Upper bound on the context the answer is written from when no chunk
// selection was made (whole chunks only). Retrieved chunks are widened and
// merged passages (lib/vectorSearch.ts), often 1-3k characters each.
const ANSWER_CONTEXT_MAX_CHARS = envInt('AGENT_ANSWER_CONTEXT_CHARS', 30000);
// Chunks the Context Selector kept are all used, up to this safety limit.
const SELECTED_CONTEXT_MAX_CHARS = envInt('AGENT_SELECTED_CONTEXT_CHARS', 60000);
// What the Context Selector sees of each chunk (the opening plus the sentences
// sharing words with the question, see previewForQuery), and of all of them.
const SELECTOR_PREVIEW_CHARS = envInt('AGENT_SELECTOR_PREVIEW_CHARS', 800);
const SELECTOR_LISTING_MAX_CHARS = envInt('AGENT_SELECTOR_LISTING_CHARS', 40000);
// What the coverage check sees of each document, and of all of them.
const COVERAGE_PREVIEW_CHARS = 300;
const COVERAGE_LISTING_CHARS = 8000;
// Whole documents (FullDocumentReader, lib/fullDocuments.ts): how many, how
// much text in all and per document (a longer one is read in windows and only
// its relevant sections are kept), section and window sizes, parallel calls.
const FULL_DOCS_MAX = envInt('AGENT_FULL_DOCS_MAX', 3);
// DocumentScope agent: on unless AGENT_DOCUMENT_SCOPE=false.
const DOCUMENT_SCOPE_ENABLED = process.env.AGENT_DOCUMENT_SCOPE !== 'false';
// Opening of the candidate document shown to the DocumentScope agent.
const DOCUMENT_SCOPE_OPENING_CHARS = envInt('AGENT_DOCUMENT_SCOPE_OPENING_CHARS', 1500);
const FULL_DOCS_TOTAL_CHARS = envInt('AGENT_FULL_DOCS_TOTAL_CHARS', 120000);
const FULL_DOC_BUDGET: FullDocBudget = {
  docChars: envInt('AGENT_FULL_DOC_CHARS', 60000),
  sectionChars: envInt('AGENT_FULL_DOC_SECTION_CHARS', 3000),
  windowChars: envInt('AGENT_FULL_DOC_WINDOW_CHARS', 24000),
  concurrency: envInt('AGENT_FULL_DOC_CONCURRENCY', 4),
};

const SectionSelectionSchema = z.object({
  sections: z.array(z.number()).catch([]),
});
// Token budget of the JSON agents. Thinking models spend it on reasoning before
// the JSON: with a few hundred tokens their reply comes back empty ("length"),
// the agent silently uses its fallback and the circuit breaker trips. Models
// that do not think stop early, so a large budget costs them nothing.
const JSON_AGENT_TOKENS = (() => {
  const n = parseInt(process.env.AGENT_JSON_MAX_TOKENS ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : 4000;
})();
const HISTORY_MESSAGES = 6; // earlier chat messages shown to the query analyzer
const HISTORY_MESSAGE_CHARS = 400;
const MAX_VERIFIED_SENTENCES = 40;

// Shapes the agents' JSON replies must fit. Every field is lenient (`catch`):
// a missing or mistyped field takes its default instead of failing the reply.
const QUERY_TYPES = [
  'factual',
  'analytical',
  'comparative',
  'summary',
  'procedural',
] as const;

const QueryAnalysisSchema = z.object({
  intent: z.string().catch(''),
  standaloneQuery: z.string().catch(''),
  keyTopics: z.array(z.string()).catch([]),
  entities: z.array(z.string()).catch([]),
  queryType: z.enum(QUERY_TYPES).catch('factual'),
  language: z.string().catch('it'),
  requiresFullDocument: z.boolean().catch(false),
  documentScope: z.enum(['passages', 'whole_document']).catch('passages'),
  documentReference: z.string().catch(''),
  informationNeed: z.string().catch(''),
  needVariants: z.array(z.string()).catch([]),
  answerType: z.preprocess(parseAnswerType, z.enum(ANSWER_TYPES)).catch('explanation'),
  outOfScope: z.boolean().catch(false),
  regulationQuery: z.string().catch(''),
});

const QueriesSchema = z.array(z.string());

const OrchestratorSchema = z.object({
  strategy: z.enum(['dense', 'fulltext', 'hybrid', 'summary']),
  reasoning: z.string().catch(''),
});

const CoverageSchema = z.object({
  isSufficient: z.boolean().catch(true),
  coverageIssues: z.array(z.string()).catch([]),
  gapQueries: z.array(z.string()).catch([]),
  fullDocuments: z.array(z.number()).catch([]),
});

const EvaluationSchema = z.object({
  isGood: z.boolean().catch(true),
  score: z.number().catch(7),
  issues: z.array(z.string()).catch([]),
  additionalInstructions: z.string().catch(''),
});

const ChunkSelectionSchema = z.object({
  keep: z.array(z.number()).catch([]),
});

// ─────────────────────────────────────────────────────────────────────────────
// Pure Helpers
// ─────────────────────────────────────────────────────────────────────────────

export { contextChunkNumbers } from './agentUtils';

// ─────────────────────────────────────────────────────────────────────────────
// MultiAgentSystem Class
// ─────────────────────────────────────────────────────────────────────────────

class MultiAgentSystem {
  private llm: AgentLLM;
  private openai: OpenAI;
  private model: string;
  private baseURL: string;
  private temperature: number;
  private max_tokens: number;
  private indexerBaseURL: string;
  private indexName: string;
  private collectionId?: string;
  private filterIds?: string[];
  /** Callback used to stream both text chunks and progress sentinel events. */
  private streamChunk?: (chunk: string) => void;

  private get withRetry() {
    return this.llm.withRetry.bind(this.llm);
  }

  private get askJSON() {
    return this.llm.askJSON.bind(this.llm);
  }

  constructor(options: MultiAgentOptions) {
    this.llm = new AgentLLM(
      options.baseURL,
      options.apiKey,
      options.model,
      'MultiAgent'
    );
    this.openai = this.llm.openai;
    this.model = options.model;
    this.baseURL = options.baseURL;
    this.temperature = options.temperature ?? 0.7;
    this.max_tokens = options.max_tokens ?? 4096;
    this.indexerBaseURL =
      options.indexerBaseURL ?? process.env.API_INDEXER ?? '';
    this.indexName = options.indexName ?? process.env.ELASTIC_INDEX ?? '';
    this.collectionId = options.collectionId;
    this.filterIds = options.filterIds;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Main execution entry-point
  // ───────────────────────────────────────────────────────────────────────────

  async execute(
    messages: Message[],
    onChunk?: (chunk: string) => void
  ): Promise<string> {
    // Make onChunk available to runStep for real-time progress events.
    this.streamChunk = onChunk;
    try {
      const state: AgentState = {
        originalQuery: this.extractUserQuery(messages),
        searchQuery: this.extractUserQuery(messages),
        messages,
        queryAnalysis: null,
        rewrittenQueries: [],
        subQueries: [],
        subQueryResults: [],
        strategy: null,
        orchestratorReasoning: '',
        denseResults: [],
        fulltextResults: [],
        summaryResults: [],
        entityResults: [],
        documentResults: [],
        scopedDocument: null,
        namedDocumentRejected: false,
        ambiguousTitles: [],
        fullDocIds: [],
        fullDocsRead: false,
        entityLookupDone: false,
        legalResults: [],
        legalLookupDone: false,
        knowledgeResults: [],
        knowledgeLookupDone: false,
        llacResults: [],
        llacLookupDone: false,
        dataFound: [],
        fusedResults: [],
        isContextSufficient: false,
        coverageIssues: [],
        gapQueries: [],
        retrievalIteration: 0,
        answerContext: '',
        draftAnswer: '',
        answerIteration: 0,
        answerFeedback: '',
        finalAnswer: '',
        chunkMap: {},
        chunkIndexMap: {},
        citedAnswer: '',
        trace: [],
      };

      // ── 1. Query Analysis ────────────────────────────────────────────────────
      await this.runStep(
        state,
        'QueryAnalyzer',
        'Analysing query intent, topics and language',
        async () => {
          state.queryAnalysis = await this.queryAnalyzer(state);
          state.searchQuery = state.queryAnalysis.standaloneQuery;
          return state.queryAnalysis;
        }
      );

      // Not a question about the documents: the fixed reply, no retrieval.
      if (state.queryAnalysis?.outOfScope) {
        return streamOutOfScope(onChunk, state.queryAnalysis.language, 'QueryAnalyzer');
      }

      // ── 1b. Single-document check ────────────────────────────────────────────
      // Before any search: when the user wants one document only, every search
      // below is limited to it.
      if (this.needsScopeCheck(state)) {
        await this.runStep(
          state,
          'DocumentScope',
          'Checking whether the question is about a single document',
          async () => this.documentScopeChecker(state)
        ).catch((err) => {
          console.warn('[MultiAgent][DocumentScope] failed:', err);
        });
      }

      // The question is about one document, but which one is unclear: ask,
      // rather than answer from several.
      if (state.ambiguousTitles.length) {
        const reply = whichDocumentReply(
          state.queryAnalysis!.documentReference.trim(),
          state.ambiguousTitles,
          state.queryAnalysis!.language
        );
        onChunk?.(reply);
        this.logTrace(state);
        return reply;
      }

      // ── 2 + 3. Query Rewriting & Orchestration — run IN PARALLEL ─────────────
      // Both agents only READ state.queryAnalysis (set in step 1) and write to
      // completely disjoint state fields, so there is no race condition.
      // The question itself is searched at the same time (see
      // startEarlyRetrieval) so the retrieval is already done when they finish.
      const earlyRetrieval = this.startEarlyRetrieval(state);
      await Promise.all([
        this.runStep(
          state,
          'QueryRewriter',
          'Rewriting and expanding queries for retrieval',
          async () => {
            state.rewrittenQueries = await this.queryRewriter(state);
            return { queries: state.rewrittenQueries };
          }
        ),
        // Whole-document requests read documents, not passages: nothing to split.
        state.queryAnalysis?.requiresFullDocument
          ? Promise.resolve()
          : this.runStep(
              state,
              'QueryDecomposer',
              'Splitting multi-document questions into sub-queries',
              async () => {
                state.subQueries = await decomposeQuery(state.searchQuery, this.llm);
                return { subQueries: state.subQueries };
              }
            ),
        this.runStep(
          state,
          'Orchestrator',
          'Choosing retrieval strategy',
          async () => {
            const dec = await this.orchestrator(state);
            state.strategy = dec.strategy;
            state.orchestratorReasoning = dec.reasoning;
            return dec;
          }
        ),
      ]);

      const early = await earlyRetrieval;

      // ── 4-5-6. Retrieval → Fusion → Coverage ∥ Selection (loop) ──────────────
      do {
        state.retrievalIteration++;
        let queries =
          state.retrievalIteration === 1
            ? state.rewrittenQueries
            : state.gapQueries;

        // First round: the question was already searched early (unless the
        // strategy fetches whole documents); only the other queries are left.
        if (state.retrievalIteration === 1 && state.strategy !== 'summary') {
          const asked = state.searchQuery.trim().toLowerCase();
          queries = queries.filter((q) => q.trim().toLowerCase() !== asked);
          if (state.strategy !== 'fulltext') {
            state.denseResults.push(...early.dense);
          }
          if (state.strategy !== 'dense') {
            state.fulltextResults.push(...early.fulltext);
          }
        }

        // Sub-queries (first round only): searched alongside the main retrieval.
        const subQueryRetrieval =
          state.retrievalIteration === 1 &&
          state.subQueries.length &&
          state.strategy !== 'summary'
            ? this.runStep(
                state,
                'SubQueryRetriever',
                `Searching each of the ${state.subQueries.length} sub-queries on its own`,
                async () => {
                  state.subQueryResults = await this.subQueryRetriever(
                    state.subQueries,
                    state.strategy!
                  );
                  return { docCounts: state.subQueryResults.map((l) => l.length) };
                }
              ).catch((err) => {
                console.warn('[MultiAgent][SubQueryRetriever] failed:', err);
              })
            : Promise.resolve();

        if (state.strategy === 'summary') {
          // ── Summary path ──────────────────────────────────────────────────
          await this.runStep(
            state,
            'SummaryRetriever',
            `Fetching full document content (iter ${state.retrievalIteration})`,
            async () => {
              const results = await this.summaryRetriever(queries);
              state.summaryResults.push(...results);
              return { docCount: results.length };
            }
          );
          state.fusedResults = reciprocalRankFusion([state.summaryResults]);
        } else if (state.strategy === 'dense') {
          // ── Dense path ────────────────────────────────────────────────────
          await this.runStep(
            state,
            'DenseRetriever',
            `Vector (dense) retrieval (iter ${state.retrievalIteration})`,
            async () => {
              const results = queries.length
                ? await this.denseRetriever(queries)
                : [];
              state.denseResults.push(...results);
              return { docCount: results.length };
            }
          );
          state.fusedResults = reciprocalRankFusion([state.denseResults]);
        } else if (state.strategy === 'fulltext') {
          // ── Full-text path ────────────────────────────────────────────────
          await this.runStep(
            state,
            'FulltextRetriever',
            `Full-text (BM25) retrieval (iter ${state.retrievalIteration})`,
            async () => {
              const results = queries.length
                ? await this.fulltextRetriever(queries)
                : [];
              state.fulltextResults.push(...results);
              return { docCount: results.length };
            }
          );
          state.fusedResults = reciprocalRankFusion([state.fulltextResults]);
        } else {
          // ── Hybrid path (dense + fulltext) ────────────────────────────────
          await this.runStep(
            state,
            'HybridRetriever',
            `Hybrid retrieval (dense + fulltext, iter ${state.retrievalIteration})`,
            async () => {
              const [dense, fulltext] = queries.length
                ? await Promise.all([
                    this.denseRetriever(queries),
                    this.fulltextRetriever(queries),
                  ])
                : [[], []];
              state.denseResults.push(...dense);
              state.fulltextResults.push(...fulltext);
              return {
                denseCount: dense.length,
                fulltextCount: fulltext.length,
              };
            }
          );

          // ── Result Fusion ─────────────────────────────────────────────────
          await this.runStep(
            state,
            'ResultFusion',
            'Fusing results with Reciprocal Rank Fusion (RRF)',
            async () => {
              const lists: RetrievedDocument[][] = [];
              if (state.denseResults.length) lists.push(state.denseResults);
              if (state.fulltextResults.length)
                lists.push(state.fulltextResults);
              state.fusedResults = reciprocalRankFusion(lists);
              return { fusedDocCount: state.fusedResults.length };
            }
          );
        }

        // ── Sub-query results: fused into the main results ───────────────────
        await subQueryRetrieval;
        if (state.strategy !== 'summary' && state.subQueryResults.length) {
          state.fusedResults = reciprocalRankFusion([
            state.fusedResults,
            ...state.subQueryResults,
          ]);
        }

        // ── Entity retrieval (once) and fusion into the main results ─────────
        if (state.strategy !== 'summary' && state.entityResults.length) {
          state.fusedResults = reciprocalRankFusion([
            state.fusedResults,
            state.entityResults,
          ]);
        }

        // ── Named-document retrieval (once) and fusion ────────────────────────
        if (state.strategy !== 'summary' && state.documentResults.length) {
          state.fusedResults = reciprocalRankFusion([
            state.fusedResults,
            state.documentResults,
          ]);
        }

        // ── Legal assistant passages (once, optional) ────────────────────────
        // External sources are skipped when the user asked about one document.
        if (
          legalAssistantEnabled() &&
          state.strategy !== 'summary' &&
          !state.scopedDocument
        ) {
          if (!state.legalLookupDone) {
            state.legalLookupDone = true;
            await this.runStep(
              state,
              'LegalAssistant',
              'Querying the legal assistant',
              async () => {
                try {
                  const answer = await queryLegalAssistant(state.searchQuery);
                  state.legalResults = legalPassagesToDocuments(answer);
                } catch (err) {
                  console.warn('[MultiAgent][LegalAssistant] failed:', err);
                }
                return { documents: state.legalResults.length };
              }
            );
          }
          if (state.legalResults.length) {
            state.fusedResults = reciprocalRankFusion([
              state.fusedResults,
              state.legalResults,
            ]);
          }
        }

        // ── Registered knowledge services (once, optional) ───────────────────
        if (state.strategy !== 'summary' && !state.scopedDocument) {
          if (!state.knowledgeLookupDone) {
            state.knowledgeLookupDone = true;
            await this.runStep(
              state,
              'KnowledgeServices',
              'Querying external knowledge services',
              async () => {
                try {
                  state.knowledgeResults = await searchKnowledgeServices(
                    state.searchQuery
                  );
                } catch (err) {
                  console.warn('[MultiAgent][KnowledgeServices] failed:', err);
                }
                return {
                  documents: state.knowledgeResults.reduce(
                    (n, l) => n + l.length,
                    0
                  ),
                };
              }
            );
          }
          if (state.knowledgeResults.length) {
            state.fusedResults = reciprocalRankFusion([
              state.fusedResults,
              ...state.knowledgeResults,
            ]);
          }
        }

        // ── LLAC regulation passages (once, when the analyzer asked) ─────────
        // Kept even when the search is limited to one document: checking that
        // document against a regulation needs both.
        const regulationQuery = state.queryAnalysis?.regulationQuery.trim();
        if (llacSearchEnabled() && regulationQuery) {
          if (!state.llacLookupDone) {
            state.llacLookupDone = true;
            // What the archive passages show decides which legal issues to look up.
            const evidence = state.fusedResults
              .slice(0, 12)
              .map((d) => `${d.title}: ${d.chunks.slice(0, 2).map((c) => c.text).join(' … ').slice(0, 700)}`);
            let lookups = [{ query: regulationQuery, regulation: 'GDPR' }];
            await this.runStep(
              state,
              'RegulationPlanner',
              'Identifying the legal issues the documents raise',
              async () => {
                const plan = await planRegulationQueries({
                  llm: this.llm,
                  question: state.searchQuery,
                  fallbackQuery: regulationQuery,
                  evidence,
                });
                lookups = plan.queries;
                state.dataFound = plan.dataFound;
                return plan;
              }
            ).catch((err) => {
              console.warn('[MultiAgent][RegulationPlanner] failed:', err);
            });
            await this.runStep(
              state,
              'LLAC',
              `Looking up ${lookups.length} legal issues in LLAC`,
              async () => {
                const results = await Promise.allSettled(
                  lookups.map((l) => searchLlac(l.query, l.regulation))
                );
                const lists = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
                const failed = results.find((r) => r.status === 'rejected');
                if (failed) console.warn('[MultiAgent][LLAC] a lookup failed:', failed);
                state.llacResults = reciprocalRankFusion(lists);
                return { lookups, documents: state.llacResults.length };
              }
            );
          }
          if (state.llacResults.length) {
            state.fusedResults = reciprocalRankFusion([state.fusedResults, state.llacResults]);
          }
        }

        // ── 6 + 7. Coverage check ∥ context selection ────────────────────────
        // Selecting the chunks does not depend on the verdict: it runs while the
        // coverage check is thinking, and is simply redone on the next round
        // when the verdict is "insufficient". The last round's selection is the
        // one used, because it is made from the final set of documents.
        // Each sub-query's best documents first: after every other fusion,
        // which would re-sort them, and before the context limits cut the tail.
        if (state.strategy !== 'summary' && state.subQueryResults.length) {
          state.fusedResults = promoteSubQueryHits(
            state.fusedResults,
            state.subQueryResults
          );
        }
        this.buildChunkMaps(state);
        await Promise.all([
          this.runStep(
            state,
            'RelevanceCoverage',
            `Checking context sufficiency (iter ${state.retrievalIteration})`,
            async () => {
              const result = await this.relevanceCoverageChecker(state);
              state.isContextSufficient = result.isSufficient;
              state.coverageIssues = result.coverageIssues;
              state.gapQueries = result.gapQueries;
              state.fullDocIds = result.fullDocuments
                .map((n) => state.fusedResults[n - 1]?.id)
                .filter((id) => id !== undefined)
                .map(String);
              return result;
            }
          ),
          this.runStep(
            state,
            'ContextSelector',
            'Selecting the chunks relevant to the question',
            async () => {
              state.answerContext = await this.contextSelector(state);
              return { contextLength: state.answerContext.length };
            }
          ),
        ]);
      } while (
        !state.isContextSufficient &&
        state.retrievalIteration < MAX_RETRIEVAL_ITERATIONS
      );

      // ── 7b. Whole documents, when the question or the coverage check needs them
      await this.readWholeDocuments(
        state,
        this.fullDocTargets(state),
        'Reading whole documents the answer needs'
      );

      // ── 8-9. Answer Generation (streamed) → Evaluation (loop) ───────────────
      // The generator streams its tokens to the browser as they are produced,
      // with [n] citations inline. When the evaluator rejects a draft the text
      // streamed so far is discarded (RESET) and the answer is rewritten.
      do {
        state.answerIteration++;
        if (state.answerIteration > 1) onChunk?.(RESET_SENTINEL);

        await this.runStep(
          state,
          'AnswerGenerator',
          `Generating answer (iter ${state.answerIteration})`,
          async () => {
            state.draftAnswer = await this.answerGenerator(state);
            return { answerLength: state.draftAnswer.length };
          }
        );

        // The citations of this draft are checked while the evaluator judges
        // it. If the evaluator asks for a rewrite, that result is thrown away.
        const verification = this.verifyDraft(state, state.draftAnswer);

        // A simple factual question answered from sufficient context on the
        // first retrieval pass does not need a second LLM judging the answer.
        // Legal assessments (external sources) are not judged either.
        const skipEvaluation =
          state.fusedResults.some((d) => d.external) ||
          (state.queryAnalysis?.queryType === 'factual' &&
            state.isContextSufficient &&
            state.retrievalIteration === 1);

        if (skipEvaluation) {
          state.citedAnswer = await verification;
          break;
        } else if (state.answerIteration < MAX_ANSWER_ITERATIONS) {
          await this.runStep(
            state,
            'AnswerEvaluator',
            `Evaluating answer quality (iter ${state.answerIteration})`,
            async () => {
              const result = await this.answerEvaluator(state);
              state.answerFeedback = result.isGood
                ? ''
                : result.additionalInstructions;
              return result;
            }
          );
          if (!state.answerFeedback) {
            // evaluator approved – exit loop
            state.citedAnswer = await verification;
            break;
          }
        } else {
          // max iterations reached
          state.citedAnswer = await verification;
          break;
        }
      } while (state.answerIteration < MAX_ANSWER_ITERATIONS);

      state.finalAnswer = state.draftAnswer;
      if (!state.citedAnswer) state.citedAnswer = state.draftAnswer;

      // ── Replace the streamed text if verification or the fallback changed it ─
      if (onChunk && state.citedAnswer !== state.draftAnswer) {
        onChunk(RESET_SENTINEL);
        const CHUNK_SIZE = 200;
        for (let i = 0; i < state.citedAnswer.length; i += CHUNK_SIZE) {
          onChunk(state.citedAnswer.slice(i, i + CHUNK_SIZE));
        }
      }

      // ── Send retrieved context + chunk maps back to the frontend ─────────────
      // Encoded as a single sentinel chunk AFTER the answer text so the text
      // streams cleanly. use-chat.ts strips this before display and uses it to:
      //  • populate the context panel (docs) shown under the user message
      //  • render [n] citation tooltips on the assistant message
      if (onChunk && state.fusedResults.length > 0) {
        onChunk(
          buildContextSentinel(
            state.fusedResults,
            state.chunkMap,
            state.chunkIndexMap,
            contextChunkNumbers(this.answerContextFor(state))
          )
        );
      }

      // ── Print trace ──────────────────────────────────────────────────────────
      this.logTrace(state);

      return state.citedAnswer || state.finalAnswer;
    } catch (err: unknown) {
      // If a mid-pipeline error occurs and we haven't streamed anything yet,
      // send a graceful error message to the frontend so the user isn't left
      // staring at a blank or frozen response.
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[MultiAgentSystem] Pipeline error:', err);
      if (onChunk) {
        onChunk(
          `\n\n> ⚠️ The multi-agent pipeline encountered an error and could not complete.\n> _${msg}_`
        );
      }
      throw err;
    }
  }

  // ─────────────────────────────────────────────────────────────────
  // Step runner — wraps every agent call with timing, tracing and live events
  // ─────────────────────────────────────────────────────────────────

  /** Emit a sentinel step-progress event to the frontend stream. */
  private emitStep(
    agent: string,
    step: string,
    status: 'start' | 'done',
    durationMs?: number,
    details?: string
  ) {
    emitStepChunk(this.streamChunk, agent, step, status, durationMs, details);
  }

  private async runStep<T>(
    state: AgentState,
    agent: string,
    step: string,
    fn: () => Promise<T>
  ): Promise<T> {
    const start = Date.now();
    this.emitStep(agent, step, 'start');
    console.log(`[MultiAgent][${agent}] ${step}`);
    const output = await fn();
    const durationMs = Date.now() - start;
    state.trace.push({
      agent,
      step,
      timestamp: new Date(start).toISOString(),
      durationMs,
      output,
    });
    this.emitStep(agent, step, 'done', durationMs, summarizeForTrace(output));
    console.log(`[MultiAgent][${agent}] ✓ ${durationMs}ms`);
    return output;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Agent 1 — Query Analyzer
  // ─────────────────────────────────────────────────────────────────────────

  private async queryAnalyzer(state: AgentState): Promise<QueryAnalysis> {
    const system = `You are a Query Analysis Agent.
Analyse the user's latest message, using the earlier conversation only to understand it, and return ONLY a JSON object with this exact schema:
{
  "intent": "<one-sentence description of what the user wants>",
  "standaloneQuery": "<the latest message rewritten so it is fully understandable WITHOUT the conversation: resolve pronouns and references such as 'and in 2019?' or 'what about him?'; keep the same language; if it is already self-contained, repeat it unchanged>",
  "keyTopics": ["<topic1>", "<topic2>"],
  "entities": ["<people, places, organisations or other named entities written in the message, exactly as written; empty array if none>"],
  "queryType": "factual|analytical|comparative|summary|procedural",
  "language": "<ISO 639-1 code, e.g. 'it' or 'en'>",
  "requiresFullDocument": <true if the user needs an overview/summary of an entire document, false otherwise>,
  "documentScope": "<'whole_document' if the answer needs ENTIRE documents rather than a few passages: a summary or overview, an exhaustive list over a document (all obligations, all dates, every mention), checking whether a document contains or lacks something (is there a clause/provision/mention of X?), or reasoning across a document's whole structure; otherwise 'passages'>",
  "documentReference": "<if the question is about ONE specific document (a contract, article, report...) it names or describes, that name/description exactly as written, e.g. 'the Cooperation Agreement between HPIL ENERGYTECH Inc. and GINARES GROUP AG'; otherwise ''>",
  "informationNeed": "<when documentReference is set: what to look for inside that document, without the document's name, e.g. 'governing law'; otherwise ''>",
  "answerType": "<the shape of the expected answer, one of: ${ANSWER_TYPE_GUIDE}>",
  "outOfScope": ${OUT_OF_SCOPE_FIELD},
 ${llacSearchEnabled() ? `"regulationQuery": "<only when answering needs the text of EU data or AI law (GDPR, AI Act, Data Act, Data Governance Act): questions about those laws, or whether something in the documents complies with them: what to look up there, as a self-contained phrase in English; otherwise ''. When it is not '', outOfScope must be false>",
  ` : ''}"needVariants": ["<when documentReference is set: 2-4 rewordings of informationNeed using the words such a document would itself use for it: its usual clause headings, defined terms and synonyms, e.g. for 'minimum commitment' in an endorsement contract: 'guaranteed fee', 'minimum payment', 'compensation'; for 'shareholder meeting covenant': 'stockholder approval', 'stockholders meeting', 'company meeting'. Without the document's name. Otherwise []>"]
}
RESPOND ONLY WITH THE JSON OBJECT. No other text.`;

    const history = this.historyText(state);

    const fallback: QueryAnalysis = {
      intent: state.originalQuery,
      standaloneQuery: state.originalQuery,
      keyTopics: [state.originalQuery],
      entities: [],
      queryType: 'factual',
      language: 'it',
      requiresFullDocument: false,
      documentScope: 'passages',
      documentReference: '',
      informationNeed: '',
      needVariants: [],
      answerType: 'explanation',
      outOfScope: false,
      regulationQuery: '',
    };

    const analysis = await this.askJSON<QueryAnalysis>({
      agent: 'QueryAnalyzer',
      system,
      user: `${
        history ? `Earlier conversation:\n${history}\n\n` : ''
      }Latest message: ${state.originalQuery}`,
      schema: QueryAnalysisSchema,
      fallback,
      maxTokens: JSON_AGENT_TOKENS,
    });
    // The model may leave these empty: keep the original wording usable.
    return {
      ...analysis,
      // A question LLAC can answer is not out of scope.
      outOfScope: analysis.outOfScope && !(llacSearchEnabled() && analysis.regulationQuery.trim()),
      documentScope: analysis.requiresFullDocument ? 'whole_document' : analysis.documentScope,
      standaloneQuery: analysis.standaloneQuery.trim() || state.originalQuery,
      keyTopics: analysis.keyTopics.length
        ? analysis.keyTopics
        : [state.originalQuery],
    };
  }

  /** The earlier chat messages (shortened), as shown to the analysis agents. */
  private historyText(state: AgentState): string {
    return state.messages
      .slice(0, -1)
      .filter((m) => m.role !== 'system')
      .slice(-HISTORY_MESSAGES)
      .map(
        (m) =>
          `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(
            0,
            HISTORY_MESSAGE_CHARS
          )}`
      )
      .join('\n');
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Agent 1b — Document Scope (single-document check)
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * The check runs only when it can change something: a document is named,
   * the chat isn't already limited to one document, and there is an index.
   */
  private needsScopeCheck(state: AgentState): boolean {
    return (
      DOCUMENT_SCOPE_ENABLED &&
      Boolean(state.queryAnalysis?.documentReference?.trim()) &&
      Boolean(this.indexName) &&
      this.filterIds?.length !== 1
    );
  }

  /**
   * Finds the document the question names and asks the LLM whether it is the
   * right one and whether the user wants information from it only. On
   * "single document" the pipeline's filter becomes that document, so every
   * later search (early retrieval, rewritten queries, sub-queries, entities,
   * gap queries) stays inside it. A wrong candidate is kept out of the
   * context. When no document stands out but several titles fit the reference
   * and the question wants one document, they are left in ambiguousTitles so
   * the user is asked. If the lookup or the call fails nothing changes.
   */
  private async documentScopeChecker(state: AgentState) {
    const reference = state.queryAnalysis!.documentReference.trim();
    const lookup = {
      collectionName: this.indexName,
      collectionId: this.collectionId,
      filterIds: this.filterIds,
      reference,
    };
    const found = await findNamedDocument(lookup);
    const candidates = found ? [] : await findTitleCandidates(lookup);
    // With several candidates, the first one stands for them in the check of
    // whether the question wants a single document at all.
    const doc = found ?? (candidates.length > 1 ? candidates[0] : null);
    if (!doc) return { reference, document: null, scope: 'none' };

    const texts = await fetchDocTexts(this.indexName, [doc.id], this.collectionId).catch(
      () => new Map<string, { text: string; anonymized: string }>()
    );
    const opening = (texts.get(doc.id)?.text ?? '').slice(0, DOCUMENT_SCOPE_OPENING_CHARS);
    const verdict = await this.askJSON<DocumentScopeVerdict>({
      agent: 'DocumentScope',
      system: DOCUMENT_SCOPE_SYSTEM,
      user: buildDocumentScopeUser({
        question: state.searchQuery,
        history: this.historyText(state),
        reference,
        title: doc.title,
        opening,
      }),
      schema: DocumentScopeSchema,
      fallback: DOCUMENT_SCOPE_FALLBACK,
      maxTokens: JSON_AGENT_TOKENS,
    });

    if (!found) {
      if (verdict.singleDocument) state.ambiguousTitles = candidates.map((c) => c.title);
      return {
        reference,
        candidates: candidates.map((c) => c.title),
        scope: verdict.singleDocument ? 'ambiguous' : 'collection',
        reason: verdict.reason,
      };
    }

    const action = scopeAction(verdict);
    if (action === 'restrict') {
      state.scopedDocument = { id: doc.id, title: doc.title };
      this.filterIds = [doc.id];
    } else if (action === 'reject_candidate') {
      state.namedDocumentRejected = true;
    }
    return {
      reference,
      document: doc.title || doc.id,
      scope: action === 'restrict' ? 'single_document' : action === 'reject_candidate' ? 'wrong_document' : 'collection',
      reason: verdict.reason,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Agent 2 — Query Rewriter & Expander
  // ─────────────────────────────────────────────────────────────────────────

  private async queryRewriter(state: AgentState): Promise<string[]> {
    const analysis = state.queryAnalysis!;
    const system = `You are a Query Rewriting and Expansion Agent.
Generate 3–5 diverse search queries from the original query to maximise retrieval coverage.
Rules:
- Use the SAME language as the original query
- Vary vocabulary: include synonyms, related technical terms, broader/narrower formulations
- Always include the original query as one entry
- Do NOT add queries that are completely unrelated to the original intent
${
  llacSearchEnabled() && analysis.regulationQuery.trim()
    ? '- The legal text is looked up separately. These queries search the documents: aim them at the data in them that matters legally (people named, victims, witnesses, defendants, health, offences and trials, minors, political or religious affiliation), not at the law\n'
    : ''
}RESPOND ONLY WITH A JSON ARRAY OF STRINGS: ["q1", "q2", "q3"]`;

    const queries = await this.askJSON<string[]>({
      agent: 'QueryRewriter',
      system,
      user: `Original query: ${
        state.searchQuery
      }\nKey topics: ${analysis.keyTopics.join(', ')}\nQuery type: ${
        analysis.queryType
      }`,
      schema: QueriesSchema,
      fallback: [state.searchQuery],
      maxTokens: JSON_AGENT_TOKENS,
      temperature: 0.4,
      expectArray: true,
    });
    const clean = queries.map((q) => q.trim()).filter(Boolean);
    return clean.length ? clean : [state.searchQuery];
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Agent 3 — Orchestrator
  // ─────────────────────────────────────────────────────────────────────────

  private async orchestrator(state: AgentState): Promise<OrchestratorDecision> {
    const analysis = state.queryAnalysis!;

    // Fast path: full-document requests go straight to summary
    if (analysis.requiresFullDocument) {
      return {
        strategy: 'summary',
        reasoning:
          'Query requires full document content (overview / summary requested)',
      };
    }

    const system = `You are an Orchestrator Agent. Choose the best retrieval strategy for the query.

Strategies:
- "dense"    : Vector/semantic search. Best for conceptual, paraphrased, or natural-language queries.
- "fulltext" : BM25 keyword search. Best for specific entity names, codes, IDs, or exact phrases.
- "hybrid"   : Both dense and fulltext, results fused with RRF. Best when both semantic and keyword matching matter.
- "summary"  : Fetch full document text. Best when the user wants a document overview or needs broad coverage.

RESPOND ONLY WITH JSON: {"strategy": "...", "reasoning": "..."}`;

    return this.askJSON<OrchestratorDecision>({
      agent: 'Orchestrator',
      system,
      user: `User query: ${state.searchQuery}\nIntent: ${
        analysis.intent
      }\nKey topics: ${analysis.keyTopics.join(', ')}\nQuery type: ${
        analysis.queryType
      }`,
      schema: OrchestratorSchema,
      fallback: {
        strategy: 'hybrid',
        reasoning: 'Defaulting to hybrid strategy',
      },
      maxTokens: JSON_AGENT_TOKENS,
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Retriever — Dense (vector)
  // ─────────────────────────────────────────────────────────────────────────

  private async denseRetriever(
    queries: string[]
  ): Promise<RetrievedDocument[]> {
    return this.callIndexer(queries, 'dense', false);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Retriever — Full-text (BM25)
  // ─────────────────────────────────────────────────────────────────────────

  private async fulltextRetriever(
    queries: string[]
  ): Promise<RetrievedDocument[]> {
    return this.callIndexer(queries, 'full-text', false);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Retriever — sub-queries: each searched on its own, one ranked list each
  // ─────────────────────────────────────────────────────────────────────────

  private async subQueryRetriever(
    subQueries: string[],
    strategy: OrchestratorStrategy
  ): Promise<RetrievedDocument[][]> {
    return Promise.all(
      subQueries.map(async (query) => {
        const [dense, fulltext] = await Promise.all([
          strategy === 'fulltext' ? [] : this.denseRetriever([query]),
          strategy === 'dense' ? [] : this.fulltextRetriever([query]),
        ]);
        return reciprocalRankFusion([dense, fulltext].filter((l) => l.length));
      })
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Retriever — Full document / summary
  // ─────────────────────────────────────────────────────────────────────────

  private async summaryRetriever(
    queries: string[]
  ): Promise<RetrievedDocument[]> {
    // Finds the documents; FullDocumentReader then reads them whole.
    return this.callIndexer(queries.slice(0, 2), 'full', true);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Internal: call chroma indexer endpoint
  // ─────────────────────────────────────────────────────────────────────────

  private async callIndexer(
    queries: string[],
    retrievalMethod: string,
    forceRag: boolean,
    filterIdsOverride?: string[],
    maxQueries = MAX_QUERIES_PER_RETRIEVER
  ): Promise<RetrievedDocument[]> {
    return searchArchive({
      indexName: this.indexName,
      collectionId: this.collectionId,
      filterIds: filterIdsOverride ?? this.filterIds,
      queries,
      retrievalMethod,
      forceRag,
      maxQueries,
      label: 'MultiAgent',
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Agent 6 — Relevance & Coverage Checker
  // ─────────────────────────────────────────────────────────────────────────

  private async relevanceCoverageChecker(
    state: AgentState
  ): Promise<CoverageResult> {
    if (!state.fusedResults.length) {
      return {
        isSufficient: false,
        coverageIssues: ['No documents were retrieved'],
        gapQueries: [state.searchQuery],
        fullDocuments: [],
      };
    }

    // Every retrieved document, numbered, with a few question-focused
    // excerpts, so the checker can name the ones to read whole.
    let used = 0;
    const contextExcerpt = state.fusedResults
      .map((doc, i) => {
        const previews = doc.chunks
          .slice(0, 3)
          .map((c) => `  - ${previewForQuery(c.text, state.searchQuery, COVERAGE_PREVIEW_CHARS)}`);
        return `DOC_${i + 1} "${doc.title}" (${doc.chunks.length} excerpt${doc.chunks.length === 1 ? '' : 's'}):\n${previews.join('\n')}`;
      })
      .filter((block) => (used += block.length) <= COVERAGE_LISTING_CHARS)
      .join('\n\n');
    const scope = state.queryAnalysis?.documentScope ?? 'passages';

    const system = `You are a Relevance and Coverage Analysis Agent.
Determine whether the retrieved context is sufficient to answer the user's query completely.

Return ONLY a JSON object:
{
  "isSufficient": <true|false>,
  "coverageIssues": ["<issue1>", "<issue2>"],
  "gapQueries": ["<search query to fill gap 1>", "<search query to fill gap 2>"],
  "fullDocuments": [<DOC numbers of the documents that must be read in full>]
}
If sufficient, coverageIssues and gapQueries may be empty arrays.
The context is only excerpts of each document. List a document in fullDocuments only when the answer needs that document as a whole: a summary of it, an exhaustive list from it, deciding whether it contains or lacks something (a clause, a mention), or when the relevant information is clearly spread across it. Otherwise leave fullDocuments empty: most questions are answered by excerpts.
RESPOND ONLY WITH THE JSON OBJECT.`;

    return this.askJSON<CoverageResult>({
      agent: 'RelevanceCoverage',
      system,
      user: `User query: ${state.searchQuery}\nQuestion scope (from the analysis): ${scope}\n\nRetrieved documents (excerpts):\n${contextExcerpt}`,
      schema: CoverageSchema,
      fallback: { isSufficient: true, coverageIssues: [], gapQueries: [], fullDocuments: [] },
      maxTokens: JSON_AGENT_TOKENS,
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Parallel helpers
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Numbers every chunk across the fused documents (1-based) so the answer
   * generator, the citation checks and the frontend's tooltips all use the same
   * [n]. Rebuilt for every retrieval round: the last one matches the final set.
   */
  private buildChunkMaps(state: AgentState) {
    state.chunkMap = {};
    state.chunkIndexMap = {};
    let n = 0;
    for (const doc of state.fusedResults) {
      for (const chunk of doc.chunks) {
        n++;
        state.chunkMap[chunk.id] = chunk.text;
        state.chunkIndexMap[chunk.id] = n;
      }
    }
  }

  /**
   * Retrieval that does not need the rewritten queries or the strategy: the
   * question itself, dense and full-text, plus the entity lookup. It runs while
   * the rewriter and the orchestrator (LLM calls) are still working, so the
   * search time hides behind theirs. Never rejects.
   */
  private startEarlyRetrieval(state: AgentState) {
    state.entityLookupDone = true;
    const empty = { dense: [], fulltext: [] } as {
      dense: RetrievedDocument[];
      fulltext: RetrievedDocument[];
    };
    const question = [state.searchQuery];

    const main = this.runStep(
      state,
      'EarlyRetrieval',
      'Searching with the question while the queries are planned',
      async () => {
        const [dense, fulltext] = await Promise.all([
          this.denseRetriever(question),
          this.fulltextRetriever(question),
        ]);
        return { dense, fulltext };
      }
    ).catch(() => empty);

    const entities = this.runStep(
      state,
      'EntityRetriever',
      'Finding documents that mention the entities in the question',
      async () => this.entityRetriever(state)
    ).catch(() => undefined);

    const namedDocument = state.queryAnalysis?.documentReference?.trim()
      ? this.runStep(
          state,
          'DocumentRetriever',
          'Searching inside the document the question names',
          async () => this.documentRetriever(state)
        ).catch(() => undefined)
      : Promise.resolve(undefined);

    return Promise.all([main, entities, namedDocument]).then(([early]) => early);
  }

  /**
   * Makes a draft answer citable: annotates it when the model wrote no [n]
   * markers, then checks each marker. Returns the draft unchanged on any
   * failure. Runs while the evaluator judges the same draft, so its result is
   * simply dropped when the evaluator asks for a rewrite.
   */
  private async verifyDraft(state: AgentState, draft: string): Promise<string> {
    try {
      if (!draft || Object.keys(state.chunkIndexMap).length === 0) return draft;
      let text = draft;

      // The generator cites inline. A model that ignored that gets its answer
      // annotated afterwards.
      if (findCitedSentences(text).length === 0) {
        text = await this.runStep(
          state,
          'CitationAgent',
          'Annotating answer with inline chunk citations',
          async () => this.citationAgent(state, draft)
        );
      }

      if (findCitedSentences(text).length) {
        const current = text;
        text = await this.runStep(
          state,
          'CitationVerifier',
          'Checking that each citation supports its sentence',
          async () => {
            const { answer, removed } = await this.citationVerifier(
              state,
              current
            );
            return { answer, removed };
          }
        ).then((r) => r.answer);
      }
      return text;
    } catch (err) {
      console.error(
        '[MultiAgent] citation step failed, keeping the draft',
        err
      );
      return draft;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Agent 7 — Context Selector
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Picks which retrieved chunks the answer is written from. It selects whole
   * chunks instead of rewriting them, so the text stays exactly as indexed and
   * the generator can cite the chunk numbers inline.
   */
  private async contextSelector(state: AgentState): Promise<string> {
    // Applying a regulation to the archive: its excerpts are the subject being
    // assessed, though none "answers" the legal question, so a relevance filter
    // would drop them. No selection: both sides go to the writer.
    if (state.fusedResults.some((d) => d.external)) return this.assessmentContext(state);

    const all = buildNumberedContext(
      state.fusedResults,
      state.chunkIndexMap,
      null,
      Number.POSITIVE_INFINITY
    );
    if (!all) return '';
    // Short enough already → keep everything, no LLM call
    if (all.length < SELECTION_MIN_CHARS) return all;

    const numbers = Object.values(state.chunkIndexMap);
    // Sections of documents read whole are always kept: the selector only
    // judges the retrieved chunks.
    const fullDocNumbers = new Set<number>();
    for (const doc of state.fusedResults) {
      if (!doc.full_docs) continue;
      for (const chunk of doc.chunks) {
        const n = state.chunkIndexMap[chunk.id];
        if (n !== undefined) fullDocNumbers.add(n);
      }
    }
    const extra = fullDocNumbers.size ? FULL_DOCS_TOTAL_CHARS : 0;
    // Chunks listed under their document's name (a clause rarely names its
    // contract), each as a preview focused on the question. Chunks that don't
    // fit in the listing can't be judged, so they are kept.
    const listed = new Set<number>();
    const blocks: string[] = [];
    let used = 0;
    for (const doc of state.fusedResults) {
      if (doc.full_docs) continue;
      const lines: string[] = [];
      for (const chunk of doc.chunks) {
        const n = state.chunkIndexMap[chunk.id];
        if (n === undefined) continue;
        const line = `[${n}] ${previewForQuery(chunk.text, state.searchQuery, SELECTOR_PREVIEW_CHARS)}`;
        if (used + line.length > SELECTOR_LISTING_MAX_CHARS) continue;
        used += line.length;
        lines.push(line);
        listed.add(n);
      }
      if (lines.length) blocks.push(`Document: ${doc.title}\n${lines.join('\n')}`);
    }
    const listing = blocks.join('\n\n');
    // Only whole documents (or nothing to judge): no selection needed.
    if (!listing) {
      return buildNumberedContext(
        state.fusedResults,
        state.chunkIndexMap,
        null,
        ANSWER_CONTEXT_MAX_CHARS + extra
      );
    }

    const system = `You are a Context Selection Agent.
Given the user's question and numbered text chunks grouped by document, choose the chunks needed to answer it.
Long chunks are shown as excerpts ("…" marks skipped text).
Rules:
- Keep every chunk that contains information relevant to the question
- When the question is about a specific document (a named contract, agreement, article, report or its parties), keep the chunks of THAT document that address the question, and drop similar passages from other documents (e.g. another contract's governing-law clause)
- Drop chunks that are unrelated or only repeat another kept chunk
- Prefer keeping a borderline chunk over losing relevant information
Return ONLY a JSON object: {"keep": [<chunk numbers>]}
RESPOND ONLY WITH THE JSON OBJECT.`;

    const selection = await this.askJSON({
      agent: 'ContextSelector',
      system,
      user: `Question: ${state.searchQuery}\n\nChunks:\n${listing}`,
      schema: ChunkSelectionSchema,
      fallback: { keep: [] },
      maxTokens: JSON_AGENT_TOKENS,
    });

    // Only numbers that exist; an empty or unusable choice keeps everything.
    const valid = new Set(numbers);
    const keep = new Set(selection.keep.filter((n) => valid.has(n)));
    if (keep.size === 0) {
      return buildNumberedContext(
        state.fusedResults,
        state.chunkIndexMap,
        null,
        ANSWER_CONTEXT_MAX_CHARS + extra
      );
    }
    numbers.forEach((n) => {
      if (!listed.has(n)) keep.add(n);
    });
    return buildNumberedContext(
      state.fusedResults,
      state.chunkIndexMap,
      keep,
      SELECTED_CONTEXT_MAX_CHARS + extra
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Agent 8 — Answer Generator (streams its tokens)
  // ─────────────────────────────────────────────────────────────────────────

  private async answerGenerator(state: AgentState): Promise<string> {
    // Italian unless the analyzer says English (the archive's default language).
    const lang = state.queryAnalysis?.language === 'en' ? 'en' : 'it';

    const correctionNote = state.answerFeedback
      ? `\n\n⚠ CORRECTION INSTRUCTIONS (from the evaluator – apply these):\n${state.answerFeedback}`
      : '';

    // DocumentScope limited the search to one document: say so, so the model
    // doesn't hedge about "other documents".
    const scopeNote = state.scopedDocument
      ? `\n\nThe user asked about one document only ("${
          state.scopedDocument.title || state.scopedDocument.id
        }"); the context comes from that document alone. Answer about that document.`
      : '';

    const context = this.answerContextFor(state);

    const system = groundedAnswerSystemPrompt({
      language: lang,
      answerType: state.queryAnalysis?.answerType,
      context,
      extra:
        scopeNote +
        (state.dataFound.length
          ? `\n\nKinds of data noticed in the archive's documents (check them against the context): ${state.dataFound.join('; ')}.`
          : '') +
        correctionNote,
    });

    const stream = await this.withRetry(() =>
      this.openai.chat.completions.create({
        model: this.model,
        messages: [
          { role: 'system', content: system },
          {
            role: 'user',
            content: `Context:\n${context}\n\nQuestion: ${state.searchQuery}`,
          },
        ],
        temperature: this.temperature,
        max_tokens: this.max_tokens,
        stream: true,
      })
    );

    // Forward each token as it arrives. Reasoning deltas (a separate field on
    // thinking models) are not part of the answer and are not forwarded.
    let text = '';
    for await (const part of stream) {
      const delta = part.choices[0]?.delta?.content;
      if (delta) {
        text += delta;
        this.streamChunk?.(delta);
      }
    }
    return text;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Agent 9 — Answer Evaluator
  // ─────────────────────────────────────────────────────────────────────────

  private async answerEvaluator(state: AgentState): Promise<EvaluationResult> {
    // The whole context the answer was written from: judged against an excerpt,
    // facts found further down look invented and the rewrite drops them.
    const context = this.answerContextFor(state);

    const system = `You are an Answer Quality Evaluation Agent.
Critically evaluate the generated answer against the context and the user's query.

Criteria:
1. Factual accuracy – every claim must be traceable to the context
2. Completeness – the answer must address all aspects of the query${
      isShortAnswerType(state.queryAnalysis?.answerType)
        ? ' (the question asks for a single short fact: a short, direct answer is complete; never ask for a longer one)'
        : ''
    }
3. Hallucinations – flag any information NOT present in the context
4. Clarity and coherence

Return ONLY a JSON object:
{
  "isGood": <true|false>,
  "score": <0–10>,
  "issues": ["<issue1>"],
  "additionalInstructions": "<specific instructions for the answer generator to improve the answer, or empty string if good>"
}
RESPOND ONLY WITH THE JSON OBJECT.`;

    return this.askJSON<EvaluationResult>({
      agent: 'AnswerEvaluator',
      system,
      user: `User query: ${state.searchQuery}\n\nContext:\n${context}\n\nGenerated answer:\n${state.draftAnswer}`,
      schema: EvaluationSchema,
      fallback: {
        isGood: true,
        score: 7,
        issues: [],
        additionalInstructions: '',
      },
      maxTokens: JSON_AGENT_TOKENS,
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Helpers
  // ─────────────────────────────────────────────────────────────────
  // Agent 10 — Citation Agent
  // ─────────────────────────────────────────────────────────────────

  private async citationAgent(
    state: AgentState,
    answer: string
  ): Promise<string> {
    if (!answer || Object.keys(state.chunkIndexMap).length === 0) {
      return answer;
    }

    // Build a numbered chunk list for the prompt (sorted by display number).
    // Cap at 6000 chars to stay within context limits of small models.
    const chunkLines = Object.entries(state.chunkIndexMap)
      .sort(([, a], [, b]) => a - b)
      .map(([id, n]) => `[${n}] ${(state.chunkMap[id] ?? '').slice(0, 300)}`)
      .join('\n');

    const system = `You are a Citation Agent. Your ONLY job is to add inline citation markers to an answer.

RULES — read carefully:
1. You receive an ANSWER and a list of numbered CONTEXT CHUNKS.
2. After each sentence or clause that is supported by a specific chunk, insert [n] immediately after the statement (before any trailing punctuation or at the end of the sentence).
3. Use [n] for one source, [n][m] for multiple sources.
4. Only cite chunks that GENUINELY and DIRECTLY support the statement. Do NOT cite speculatively.
5. Do NOT change, rewrite, add, or remove any word from the answer. ONLY insert [n] markers.
6. Leave sentences uncited if no chunk directly supports them (e.g. introductory or transitional phrases).
7. RETURN ONLY THE ANNOTATED ANSWER TEXT. No preamble, no explanation.`;

    const resp = await this.withRetry(() =>
      this.openai.chat.completions.create({
        model: this.model,
        messages: [
          { role: 'system', content: system },
          {
            role: 'user',
            content: `ANSWER:\n${answer}\n\nCONTEXT CHUNKS:\n${chunkLines.slice(
              0,
              5000
            )}`,
          },
        ],
        temperature: 0.1,
        // Give the model enough room for the original answer plus citation markers
        max_tokens: Math.min(
          Math.ceil(answer.length / 3) + 400 + JSON_AGENT_TOKENS,
          this.max_tokens
        ),
        stream: false,
      })
    );

    const cited = resp.choices[0]?.message?.content?.trim() ?? '';

    // Sanity guard: if the model returned something radically longer than the
    // original (hallucinated text), fall back to the uncited answer.
    if (!cited || cited.length > answer.length * 2.5) {
      console.warn(
        '[CitationAgent] Output suspicious – falling back to uncited answer'
      );
      return answer;
    }

    return cited;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Retriever — Entities (documents that mention the named entities)
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * The annotations stored with every document say where people, places and
   * organisations are mentioned. This finds the documents mentioning the
   * entities written in the question (and, for linked entities, under any
   * other spelling), then pulls their best chunks with the regular vector
   * search restricted to those documents. Vector similarity alone often
   * misses them for short, name-only questions.
   */
  private async entityRetriever(state: AgentState) {
    const names = state.queryAnalysis?.entities ?? [];
    if (!names.length || !this.indexName) {
      return { entities: names, documents: 0 };
    }

    const lookup = await findEntityDocuments({
      indexName: this.indexName,
      names,
      collectionId: this.collectionId,
      filterIds: this.filterIds,
    });
    if (!lookup.docIds.length) {
      return { entities: names, documents: 0 };
    }

    state.entityResults = await this.callIndexer(
      state.rewrittenQueries.length
        ? state.rewrittenQueries
        : [state.searchQuery],
      'dense',
      false,
      lookup.docIds
    );
    return {
      entities: names,
      linked: lookup.entities.map((e) => `${e.name} (${e.type})`),
      documents: lookup.docIds.length,
      chunkDocuments: state.entityResults.length,
    };
  }

  /**
   * The analyzer splits a question about one document into the document's
   * reference and what to find in it. The document is looked up by its full
   * text (findNamedDocument: file names often don't carry the names a user
   * writes), then searched for the information need alone, so its chunks
   * aren't outranked by the ones that merely repeat the document's name.
   */
  private async documentRetriever(state: AgentState) {
    const analysis = state.queryAnalysis;
    const reference = analysis?.documentReference?.trim() ?? '';
    const need = analysis?.informationNeed?.trim() || state.searchQuery;
    // DocumentScope found the candidate is not the document the user means.
    if (state.namedDocumentRejected) return { reference, document: null, rejected: true };
    // Limited to the named document by DocumentScope: search it for the need
    // and its rewordings directly (no lookup, it is the only document left).
    if (state.scopedDocument && this.indexName) {
      const seen = new Set<string>();
      const queries = [need, ...(analysis?.needVariants ?? [])]
        .map((q) => q.trim())
        .filter((q) => q && !seen.has(q.toLowerCase()) && seen.add(q.toLowerCase()))
        .slice(0, DOCUMENT_QUERIES_MAX);
      state.documentResults = await searchArchive({
        indexName: this.indexName,
        collectionId: this.collectionId,
        filterIds: [state.scopedDocument.id],
        queries,
        retrievalMethod: 'full',
        forceRag: false,
        maxQueries: queries.length,
        label: 'MultiAgent',
      });
      return {
        reference,
        need,
        queries,
        document: state.scopedDocument.title || state.scopedDocument.id,
        chunkDocuments: state.documentResults.length,
      };
    }
    if (!reference || !this.indexName || this.filterIds?.length === 1) {
      return { document: null };
    }
    // The question's wording often isn't the document's ("minimum commitment"
    // for a "Guaranteed Fee" clause): the rewordings are searched too.
    const { document: doc, queries, results } = await searchNamedDocument({
      indexName: this.indexName,
      collectionId: this.collectionId,
      filterIds: this.filterIds,
      reference,
      need,
      variants: analysis?.needVariants ?? [],
      maxQueries: DOCUMENT_QUERIES_MAX,
      label: 'MultiAgent',
    });
    if (!doc) return { reference, document: null };
    state.documentResults = results;
    return {
      reference,
      need,
      queries,
      document: doc.title || doc.id,
      chunkDocuments: state.documentResults.length,
    };
  }

  /**
   * The documents to read whole, most important first: the one the question
   * names, those the coverage check asked for, and, for a whole-document
   * question with neither (or the summary strategy), the best retrieved one.
   */
  private fullDocTargets(state: AgentState): RetrievedDocument[] {
    if (state.fullDocsRead) return [];
    const wholeScope =
      state.queryAnalysis?.documentScope === 'whole_document' ||
      state.strategy === 'summary';
    const byId = new Map(state.fusedResults.map((d) => [String(d.id), d]));
    const ids: string[] = [];
    const add = (id: unknown) => {
      const key = String(id);
      if (byId.has(key) && !ids.includes(key)) ids.push(key);
    };
    if (wholeScope) state.documentResults.forEach((d) => add(d.id));
    state.fullDocIds.forEach(add);
    if (wholeScope && !ids.length) {
      const best = state.fusedResults.find((d) => !d.full_docs);
      if (best) add(best.id);
    }
    return ids
      .slice(0, FULL_DOCS_MAX)
      .map((id) => byId.get(id)!)
      .filter((d) => !d.full_docs);
  }

  /**
   * The context of a legal assessment: the archive's excerpts (best first, with
   * their own budget) followed by every regulation passage.
   */
  private assessmentContext(state: AgentState): string {
    const part = (external: boolean, maxChars: number) =>
      buildNumberedContext(
        state.fusedResults.filter((d) => Boolean(d.external) === external),
        state.chunkIndexMap,
        null,
        maxChars
      );
    const budget =
      ANSWER_CONTEXT_MAX_CHARS +
      (state.fusedResults.some((d) => d.full_docs) ? FULL_DOCS_TOTAL_CHARS : 0);
    return [part(false, budget), part(true, Number.POSITIVE_INFINITY)].filter(Boolean).join('\n\n');
  }

  /** The numbered context the answer is written from: the selection, else the first chunks. */
  private answerContextFor(state: AgentState): string {
    return (
      state.answerContext ||
      buildNumberedContext(
        state.fusedResults,
        state.chunkIndexMap,
        null,
        ANSWER_CONTEXT_MAX_CHARS
      )
    );
  }

  /**
   * Runs the FullDocumentReader on `targets` and, when it changed the context,
   * redoes the chunk numbering and selection. True when documents were read.
   */
  private async readWholeDocuments(
    state: AgentState,
    targets: RetrievedDocument[],
    label: string
  ): Promise<boolean> {
    if (!targets.length) return false;
    const read = await this.runStep(state, 'FullDocumentReader', label, async () =>
      this.fullDocumentReader(state, targets)
    ).catch(() => ({ documents: [] as unknown[] }));
    if (!read.documents.length) return false;
    state.fullDocsRead = true;
    // The selection was made from the retrieved chunks: redo it with the
    // documents' sections in place.
    this.buildChunkMaps(state);
    await this.runStep(
      state,
      'ContextSelector',
      'Selecting the chunks relevant to the question',
      async () => {
        state.answerContext = await this.contextSelector(state);
        return { contextLength: state.answerContext.length };
      }
    );
    return true;
  }

  /**
   * Replaces each target's retrieved chunks with its full text in numbered
   * sections (lib/fullDocuments.ts): whole when it fits AGENT_FULL_DOC_CHARS,
   * otherwise only the sections an LLM pass over each window finds relevant.
   * The documents move to the top of the results. A document that can't be
   * read keeps its retrieved chunks.
   */
  private async fullDocumentReader(state: AgentState, targets: RetrievedDocument[]) {
    const texts = await fetchDocTexts(
      this.indexName,
      targets.map((d) => String(d.id)),
      this.collectionId
    );
    let remaining = FULL_DOCS_TOTAL_CHARS;
    const read: RetrievedDocument[] = [];
    const report: { document: string; mode: string; sections: number; windows: number; chars: number }[] = [];
    for (const doc of targets) {
      const full = texts.get(String(doc.id));
      if (!full?.text || remaining <= 0) continue;
      const result = await readFullDocument({
        docId: String(doc.id),
        text: full.text,
        anonymized: full.anonymized || undefined,
        retrieved: doc.chunks,
        budget: { ...FULL_DOC_BUDGET, remaining },
        selectSections: (window) => this.selectSections(state, doc.title, window),
      });
      if (!result) continue;
      remaining -= result.chars;
      read.push({ ...doc, full_docs: true, chunks: result.chunks });
      report.push({
        document: doc.title,
        mode: result.mode,
        sections: result.chunks.length,
        windows: result.windows,
        chars: result.chars,
      });
    }
    if (read.length) {
      const readIds = new Set(read.map((d) => String(d.id)));
      state.fusedResults = [
        ...read,
        ...state.fusedResults.filter((d) => !readIds.has(String(d.id))),
      ];
    }
    return { documents: report };
  }

  /** One window of a long document: the numbers (1-based) of its sections relevant to the question. Throws on failure. */
  private async selectSections(
    state: AgentState,
    title: string,
    window: string[]
  ): Promise<number[]> {
    const listing = window.map((text, i) => `§${i + 1}\n${text}`).join('\n\n');
    let failed = false;
    const { sections } = await this.askJSON({
      agent: 'FullDocumentReader',
      system: `You read one part of a long document for a question and pick the sections that matter.
Return the numbers of every section that contains information relevant to the question, including partial or indirect information (definitions, conditions, exceptions it depends on). When the question asks whether the document contains something, keep any section that could hold it. Return an empty list when none is relevant.
Reply with JSON only: {"sections": [<section numbers>]}`,
      user: `Question: ${state.searchQuery}\n\nDocument: ${title}\n\n${listing}`,
      schema: SectionSelectionSchema,
      fallback: { sections: [] as number[] },
      maxTokens: JSON_AGENT_TOKENS,
      onFallback: () => {
        failed = true;
      },
    });
    if (failed) throw new Error('section selection failed');
    return sections;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Agent 11 — Citation Verifier
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * The CitationAgent only inserts [n] markers and may cite loosely. This
   * removes markers that point at no chunk, then asks the model whether each
   * remaining cited chunk really supports its sentence and drops the ones that
   * do not. Any failure keeps the citations as they were.
   */
  private async citationVerifier(
    state: AgentState,
    draft: string
  ): Promise<{ answer: string; removed: number }> {
    return verifyCitations({
      llm: this.llm,
      draft,
      chunkIndexMap: state.chunkIndexMap,
      chunkMap: state.chunkMap,
      maxSentences: MAX_VERIFIED_SENTENCES,
    });
  }

  // ─────────────────────────────────────────────────────────────────
  private extractUserQuery(messages: Message[]): string {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    return lastUser?.content ?? '';
  }

  private logTrace(state: AgentState): void {
    const totalMs = state.trace.reduce((sum, e) => sum + e.durationMs, 0);

    const traceObj: AgentTrace = {
      query: state.originalQuery,
      strategy: state.strategy,
      retrievalIterations: state.retrievalIteration,
      answerIterations: state.answerIteration,
      totalMs,
      steps: state.trace,
    };

    console.log('\n' + '═'.repeat(64));
    console.log('[MultiAgent] EXECUTION TRACE');
    console.log('═'.repeat(64));
    console.log(`  Query               : ${state.originalQuery}`);
    console.log(`  Strategy            : ${state.strategy}`);
    console.log(`  Retrieval iterations: ${state.retrievalIteration}`);
    console.log(`  Answer iterations   : ${state.answerIteration}`);
    console.log(`  Total time          : ${totalMs} ms`);
    console.log('─'.repeat(64));

    state.trace.forEach((entry, i) => {
      console.log(
        `\n  [${String(i + 1).padStart(2, '0')}] ${entry.agent}  —  ${
          entry.step
        }`
      );
      console.log(`       at ${entry.timestamp}  (${entry.durationMs} ms)`);
      if (entry.output !== undefined) {
        const s =
          typeof entry.output === 'object'
            ? JSON.stringify(entry.output)
            : String(entry.output);
        console.log(
          `       out: ${s.length > 280 ? s.slice(0, 280) + '…' : s}`
        );
      }
      if (entry.notes) console.log(`       note: ${entry.notes}`);
    });

    console.log('\n' + '─'.repeat(64));
    console.log('[MultiAgent] FULL TRACE OBJECT (JSON):');
    console.log(JSON.stringify(traceObj, null, 2));
    console.log('═'.repeat(64) + '\n');
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Public factory
// ─────────────────────────────────────────────────────────────────────────────

export async function executeMultiAgent(
  messages: Message[],
  options: MultiAgentOptions,
  onChunk?: (chunk: string) => void
): Promise<string> {
  const system = new MultiAgentSystem(options);
  return system.execute(messages, onChunk);
}
