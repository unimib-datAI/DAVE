// Tool agent ("tools" chat mode): the LLM drives retrieval itself.
//
// The multi-agent pipeline (lib/multiAgent.ts) runs a fixed sequence of steps
// and asks the LLM to fill in decisions. Here, as in current agentic search
// systems (coding agents, deep-research products), the model gets tools over
// the archive and decides what to call next, until it has what it needs:
//
//   search               hybrid search (dense + BM25 + reranker), optionally inside documents
//   find_document        the one document a name or description refers to
//   grep                 every literal occurrence of a word or phrase
//   read_document        a document's outline, then its numbered sections
//   documents_mentioning the documents annotated with the named entities
//   search_regulations   EU regulation passages from LLAC (only when configured)
//   answer               stop and name the passages the answer rests on
//
// Every passage a tool returns gets a global [n] number that stays valid for
// the whole run; the final answer is written from those passages (streamed,
// shaped by the answer type, citations checked) exactly like the other modes,
// with the same STEP / RESET / CTX stream protocol.
//
// Protocols: models served with tool calling get native `tools`; otherwise
// (the server rejects `tools`, or the model ignores them) each step is one
// JSON action ({"tool": ..., "args": ...}). AGENT_TOOL_PROTOCOL = auto
// (default) | native | json. Small models (phi4-mini) work better with the
// fixed pipeline: see docs/content/docs/tool-agent.mdx.

import { createHash } from 'crypto';
import type OpenAI from 'openai';
import { z } from 'zod';
import {
  AgentLLM,
  buildNumberedContext,
  createLimiter,
  emitStepChunk,
  searchArchive,
  type DocumentChunk,
  type Message,
  type RetrievedDocument,
} from './agentCore';
import { contextChunkNumbers } from './agentUtils';
import { ANSWER_TYPES, parseAnswerType, type AnswerType } from './answerFormat';
import { previewForQuery } from './chunkSpans';
import { getElasticClient } from './elasticClient';
import { findEntityDocuments } from './entityLookup';
import { llacSearchEnabled, searchLlac } from './llacSearch';
import { REGULATIONS } from './llacUtils';
import { splitSections } from './fullDocuments';
import {
  finishWithCitations,
  historyForPrompt,
  lastUserMessage,
  streamGroundedAnswer,
} from './groundedAnswer';
import { fetchDocTexts, findNamedDocument } from './vectorSearch';
import { streamOutOfScope } from './chatScope';
import { Evidence, findPhraseSpans, parseToolAction, scopeIds, type ToolAction } from './toolAgentUtils';

export { Evidence, findPhraseSpans, literalPhraseRegex, parseToolAction, scopeIds } from './toolAgentUtils';

// ─────────────────────────────────────────────────────────────────────────────
// Settings
// ─────────────────────────────────────────────────────────────────────────────

const envInt = (name: string, fallback: number) => {
  const n = parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
/** Decision rounds per question before the answer is forced; tool calls per round. */
const MAX_ROUNDS = envInt('AGENT_TOOL_MAX_ROUNDS', 6);
const CALLS_PER_ROUND = envInt('AGENT_TOOL_CALLS_PER_ROUND', 4);
/** What one tool result may show the model. */
const RESULT_CHARS = envInt('AGENT_TOOL_RESULT_CHARS', 6000);
/** Tool results kept whole in the transcript; older ones are shortened beyond this. */
const TRANSCRIPT_CHARS = envInt('AGENT_TOOL_TRANSCRIPT_CHARS', 30000);
/** Context the final answer is written from. */
const ANSWER_CONTEXT_CHARS = envInt('AGENT_TOOL_ANSWER_CHARS', 40000);
/** read_document: section size, and text returned per call. */
const SECTION_CHARS = envInt('AGENT_FULL_DOC_SECTION_CHARS', 3000);
const READ_CHARS = envInt('AGENT_TOOL_READ_CHARS', 9000);
/** grep: occurrences returned, per call and per document; text shown around each. */
const GREP_MAX_HITS = 12;
const GREP_MAX_PER_DOC = 4;
const GREP_MARGIN = 300;
/** What the model sees of a passage in a search result (the writer gets it whole). */
const PASSAGE_PREVIEW_CHARS = 900;
/** Token budget of each decision call (thinking models spend it on reasoning too). */
const DECISION_TOKENS = envInt('AGENT_JSON_MAX_TOKENS', 4000);
const PARALLEL_TOOLS = 4;

type Protocol = 'native' | 'json';
const parseProtocol = (value: unknown): 'auto' | Protocol => {
  const v = String(value ?? '').toLowerCase();
  return v === 'native' || v === 'json' ? v : 'auto';
};
// Servers that rejected native tools, by baseURL|model: later runs skip straight to JSON.
const noNativeTools = new Set<string>();

const sha = (text: string) => createHash('sha256').update(text, 'utf-8').digest('hex');

// ─────────────────────────────────────────────────────────────────────────────
// Tool definitions
// ─────────────────────────────────────────────────────────────────────────────

const TOOLS: { name: string; description: string; parameters: Record<string, unknown> }[] = [
  {
    name: 'search',
    description:
      'Semantic + keyword search over the archive. Returns the best passages, numbered [n], grouped by document (with the document id). Give document_ids to search only inside those documents.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'What to look for, in the words the documents would use.' },
        document_ids: { type: 'array', items: { type: 'string' }, description: 'Optional: search only these documents.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'find_document',
    description:
      'Finds the one document a name or description refers to ("the Cooperation Agreement between HPIL and GINARES"), by its full text and title. Returns its id and title, or says none stands out.',
    parameters: {
      type: 'object',
      properties: { description: { type: 'string' } },
      required: ['description'],
    },
  },
  {
    name: 'grep',
    description:
      'Every literal (case-insensitive) occurrence of a word or phrase, with the surrounding text, numbered [n]. Best for names, defined terms, numbers, codes and clause headings that semantic search can miss.',
    parameters: {
      type: 'object',
      properties: {
        phrase: { type: 'string' },
        document_ids: { type: 'array', items: { type: 'string' }, description: 'Optional: only these documents.' },
      },
      required: ['phrase'],
    },
  },
  {
    name: 'read_document',
    description: `Reads a document in order, in numbered sections of about ${SECTION_CHARS} characters. Without from_section it returns the outline (the opening words of every section) and the first sections; then ask for the sections you need. Use it for summaries, exhaustive lists, and to decide whether a document contains something at all.`,
    parameters: {
      type: 'object',
      properties: {
        document_id: { type: 'string' },
        from_section: { type: 'integer', minimum: 1 },
        to_section: { type: 'integer', minimum: 1 },
      },
      required: ['document_id'],
    },
  },
  {
    name: 'documents_mentioning',
    description:
      'The documents annotated as mentioning the named people, organisations or places. Returns document ids and titles (no passages): then search or grep inside them.',
    parameters: {
      type: 'object',
      properties: { names: { type: 'array', items: { type: 'string' } } },
      required: ['names'],
    },
  },
  {
    name: 'answer',
    description:
      'Call when the passages found answer the question, or nothing more can be found. The answer is then written from the passages.',
    parameters: {
      type: 'object',
      properties: {
        evidence: { type: 'array', items: { type: 'integer' }, description: 'The [n] numbers of the passages the answer rests on.' },
        answer_type: { type: 'string', enum: [...ANSWER_TYPES], description: 'The shape of the expected answer.' },
        standalone_question: { type: 'string', description: 'The question rewritten to be understandable without the conversation.' },
        out_of_scope: { type: 'boolean', description: 'true when the question is not about the content of the archive\'s documents (how to use this application, general knowledge, coding help, chit-chat): it is then not answered.' },
        language: { type: 'string', description: 'Two-letter code of the language of the latest question, e.g. "it" or "en". Always give it with out_of_scope.' },
      },
    },
  },
];

// Offered only when an LLAC instance is configured (lib/llacSearch.ts).
const REGULATION_TOOL: (typeof TOOLS)[number] = {
  name: 'search_regulations',
  description:
    'Searches the text of EU data and AI law (GDPR, AI Act, Data Act, Data Governance Act), which is NOT in the archive. Returns passages numbered [n], titled by regulation and article. Use it only for questions about those laws, or to check something found in the documents against them. One legal issue per call, in generic legal wording without names or case details, e.g. "processing of personal data relating to criminal convictions and offences".',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'One legal issue, in English.' },
      regulation: { type: 'string', enum: REGULATIONS, description: 'Default GDPR.' },
    },
    required: ['query'],
  },
};

/** The tools of this run. */
const availableTools = () =>
  llacSearchEnabled() ? [...TOOLS.slice(0, -1), REGULATION_TOOL, TOOLS[TOOLS.length - 1]] : TOOLS;
const toolNames = () => availableTools().map((t) => t.name);

// The JSON protocol's reply.
const ActionSchema = z.object({
  thought: z.string().catch(''),
  tool: z.string(),
  args: z.record(z.string(), z.unknown()).catch({}),
});

const nativeTools = (): OpenAI.Chat.Completions.ChatCompletionTool[] =>
  availableTools().map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));

function systemPrompt(maxRounds: number, protocol: Protocol): string {
  const base = `You are a research agent answering a question from a private document archive. You cannot see the archive: use the tools to find the passages that answer the question, then call "answer".

How to work:
- Start with "search" on the question, or on its key part. Passages come numbered [n]; the numbers stay valid for the whole conversation.
- When the question is about one specific document (a named contract, article, report), call "find_document" with its name or description, then "search" inside it (document_ids) for what is asked, in the words such a document uses (clause headings, defined terms, synonyms).
- Use "grep" for exact words: names, defined terms, numbers, codes, clause titles.
- Use "read_document" when excerpts are not enough: a summary, an exhaustive list, or deciding whether a document contains something at all (an absence can only be told from the whole text). Read the outline first, then only the sections you need.
- When the question compares or links several documents or facts, search for each one separately.
- If a search returns nothing useful, reword it (synonyms, shorter, the other language of the archive) rather than repeating it.
- Never answer from your own knowledge. Stop as soon as the passages answer the question: you have at most ${maxRounds} rounds of tool calls${
    protocol === 'native' ? `, up to ${CALLS_PER_ROUND} calls per round (independent calls go in the same round)` : ''
  }.
- Finish with "answer", listing the [n] passages the answer rests on.
${
  llacSearchEnabled()
    ? '\n- Questions about EU data or AI law, and about whether something in the documents complies with it, are in scope: first use the other tools to see what data the documents hold (people, health, offences, trials, minors...), then call "search_regulations" once for EACH legal issue that data raises (lawful basis, special categories, criminal-offence data, rights, archiving and research, disclosure to third parties...), several in the same round.'
    : ''
}
- You only answer questions about the content of the archive's documents. When the question is about something else - how to use this application (DAVE), general knowledge, coding help, chit-chat - call "answer" at once with out_of_scope true, the question's language and no searches.`;
  if (protocol === 'native') return base;
  const listing = availableTools().map(
    (t) => `- ${t.name}: ${t.description}\n  args: ${JSON.stringify((t.parameters as any).properties)}`
  ).join('\n');
  return `${base}

Tools:
${listing}

Reply with ONE action per message, as JSON only:
{"thought": "<one short sentence: what you need next>", "tool": "<tool name>", "args": {<arguments>}}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// The agent
// ─────────────────────────────────────────────────────────────────────────────

export interface ToolAgentOptions {
  baseURL: string;
  apiKey: string;
  model: string;
  temperature?: number;
  max_tokens?: number;
  indexName?: string;
  collectionId?: string;
  filterIds?: string[];
  /** Decision rounds (default AGENT_TOOL_MAX_ROUNDS). */
  maxRounds?: number;
  /** Overrides AGENT_TOOL_PROTOCOL for this run (benchmarks, tests). */
  protocol?: 'auto' | Protocol;
  llm?: AgentLLM;
}

type Finish = { evidence: number[]; answerType?: AnswerType; question?: string; outOfScope?: boolean; language?: string };

class ToolAgent {
  private readonly llm: AgentLLM;
  private readonly indexName: string;
  private readonly evidence = new Evidence();
  private readonly maxRounds: number;
  private readonly limit = createLimiter(PARALLEL_TOOLS);
  private protocol: Protocol;
  private readonly breakerKey: string;
  private question = '';
  /** 'auto': native tools first, JSON actions when they are not supported. */
  private readonly configured: 'auto' | Protocol;
  private readonly options: ToolAgentOptions;
  private readonly onChunk?: (chunk: string) => void;

  constructor(options: ToolAgentOptions, onChunk?: (chunk: string) => void) {
    this.options = options;
    this.onChunk = onChunk;
    this.llm =
      options.llm ?? new AgentLLM(options.baseURL, options.apiKey, options.model, 'ToolAgent');
    this.indexName = options.indexName ?? process.env.ELASTIC_INDEX ?? '';
    this.maxRounds = options.maxRounds ?? MAX_ROUNDS;
    this.breakerKey = `${options.baseURL}|${options.model}`;
    this.configured = parseProtocol(options.protocol ?? process.env.AGENT_TOOL_PROTOCOL);
    this.protocol =
      this.configured === 'auto'
        ? noNativeTools.has(this.breakerKey)
          ? 'json'
          : 'native'
        : this.configured;
  }

  private async step<T>(agent: string, label: string, fn: () => Promise<T>, details?: (r: T) => string) {
    const start = Date.now();
    emitStepChunk(this.onChunk, agent, label, 'start');
    console.log(`[ToolAgent][${agent}] ${label}`);
    const result = await fn();
    emitStepChunk(this.onChunk, agent, label, 'done', Date.now() - start, details?.(result));
    return result;
  }

  async run(messages: Message[]): Promise<string> {
    this.question = lastUserMessage(messages);
    const history = historyForPrompt(messages);
    const finish = await this.loop(history);
    if (finish.outOfScope) return streamOutOfScope(this.onChunk, finish.language, 'ToolAgent');

    // A model that never searched still gets the question's own search results.
    if (!this.evidence.size) {
      await this.step('Search', `search: ${this.question.slice(0, 80)}`, () =>
        this.toolSearch({ query: finish.question || this.question })
      );
    }

    const known = new Set(Object.values(this.evidence.chunkIndexMap));
    const keep = finish.evidence.filter((n) => known.has(n));
    let context = keep.length
      ? buildNumberedContext(this.evidence.docs, this.evidence.chunkIndexMap, new Set(keep), ANSWER_CONTEXT_CHARS)
      : '';
    if (!context) {
      context = buildNumberedContext(this.evidence.docs, this.evidence.chunkIndexMap, null, ANSWER_CONTEXT_CHARS);
    }

    const question = finish.question?.trim() || this.question;
    const draft = await this.step(
      'AnswerGenerator',
      'Generating answer',
      () =>
        streamGroundedAnswer({
          llm: this.llm,
          model: this.options.model,
          temperature: this.options.temperature ?? 0.7,
          maxTokens: this.options.max_tokens ?? 4096,
          question,
          context: context || '(no passages were found for this question)',
          answerType: finish.answerType,
          onChunk: this.onChunk,
        }),
      (t) => JSON.stringify({ answerLength: t.length })
    );

    return finishWithCitations({
      llm: this.llm,
      draft,
      docs: this.evidence.docs,
      chunkMap: this.evidence.chunkMap,
      chunkIndexMap: this.evidence.chunkIndexMap,
      answerChunks: contextChunkNumbers(context),
      onChunk: this.onChunk,
      step: (fn) => this.step('CitationVerifier', 'Checking that each citation supports its sentence', fn),
    });
  }

  // ── decision loop ─────────────────────────────────────────────────────────

  private async loop(history: string): Promise<Finish> {
    const userTurn = `${history ? `Earlier conversation:\n${history}\n\n` : ''}Question: ${this.question}`;
    const native: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemPrompt(this.maxRounds, 'native') },
      { role: 'user', content: userTurn },
    ];
    const transcript: { action: ToolAction; result: string }[] = [];

    for (let round = 1; round <= this.maxRounds; round++) {
      let actions: ToolAction[] | null = null;
      if (this.protocol === 'native') {
        actions = await this.nextNative(native, round);
      }
      // null: native tools are not supported, this round is asked again as JSON.
      if (actions === null) {
        const action = await this.nextJSON(userTurn, transcript, round);
        actions = action ? [action] : [];
      }
      if (!actions?.length) return { evidence: [] }; // stopped without "answer": all passages

      const done = actions.find((a) => a.tool === 'answer');
      if (done) return this.finishFrom(done.args);

      const results = await Promise.all(
        actions.slice(0, CALLS_PER_ROUND).map((action) => this.limit(() => this.execute(action)))
      );
      if (this.protocol === 'native') {
        const assistant = native[native.length - 1] as any;
        const calls: any[] = assistant?.tool_calls ?? [];
        calls.forEach((call, i) =>
          native.push({
            role: 'tool',
            tool_call_id: call.id,
            content: results[i] ?? `Not executed: at most ${CALLS_PER_ROUND} calls per round.`,
          })
        );
        compactTranscript(native);
      } else {
        actions.forEach((action, i) => transcript.push({ action, result: results[i] ?? '' }));
      }
    }
    // Budget used up: one last decision, which can only be "answer".
    return this.forceAnswer(native, userTurn, transcript);
  }

  /** Asks for the "answer" action alone: which passages the answer rests on. */
  private async forceAnswer(
    native: OpenAI.Chat.Completions.ChatCompletionMessageParam[],
    userTurn: string,
    transcript: { action: ToolAction; result: string }[]
  ): Promise<Finish> {
    const notice =
      'You have no tool calls left. Call "answer" now, listing the [n] passages the answer rests on.';
    try {
      if (this.protocol === 'native') {
        const answerTool = nativeTools().filter((t: any) => t.function?.name === 'answer');
        const resp = await this.step('ToolAgent', 'Choosing the passages to answer from', () =>
          this.llm.withRetry(() =>
            this.llm.openai.chat.completions.create({
              model: this.options.model,
              messages: [...native, { role: 'user', content: notice }],
              tools: answerTool,
              tool_choice: { type: 'function', function: { name: 'answer' } },
              temperature: 0,
              max_tokens: DECISION_TOKENS,
              stream: false,
            })
          ),
          (r) => describeCalls(r.choices[0]?.message)
        );
        const call: any = resp.choices[0]?.message?.tool_calls?.[0];
        return this.finishFrom(call ? JSON.parse(call.function?.arguments || '{}') : {});
      }
      const action = await this.nextJSON(userTurn, transcript, this.maxRounds + 1, notice);
      return action?.tool === 'answer' ? this.finishFrom(action.args) : { evidence: [] };
    } catch (err) {
      console.warn('[ToolAgent] final passage selection failed, using every passage', err);
      return { evidence: [] };
    }
  }

  private finishFrom(args: Record<string, unknown>): Finish {
    const evidence = Array.isArray(args.evidence)
      ? args.evidence.map(Number).filter((n) => Number.isInteger(n) && n > 0)
      : [];
    return {
      evidence,
      answerType: args.answer_type ? parseAnswerType(args.answer_type) : undefined,
      question: typeof args.standalone_question === 'string' ? args.standalone_question : undefined,
      outOfScope: args.out_of_scope === true || args.out_of_scope === 'true',
      language: typeof args.language === 'string' ? args.language.trim().toLowerCase() : undefined,
    };
  }

  /** One native tool-calling turn; switches to the JSON protocol when tools are not supported. */
  private async nextNative(
    messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[],
    round: number
  ): Promise<ToolAction[] | null> {
    let resp: OpenAI.Chat.Completions.ChatCompletion;
    try {
      resp = await this.step(
        'ToolAgent',
        `Choosing the next step (${round})`,
        () =>
          this.llm.withRetry(() =>
            this.llm.openai.chat.completions.create({
              model: this.options.model,
              messages,
              tools: nativeTools(),
              tool_choice: 'auto',
              temperature: 0.2,
              max_tokens: DECISION_TOKENS,
              stream: false,
            })
          ),
        (r) => describeCalls(r.choices[0]?.message)
      );
    } catch (err: any) {
      const status = err?.status ?? err?.statusCode;
      if (this.configured === 'auto' && (status === 400 || status === 404 || status === 422 || status === 501)) {
        console.warn('[ToolAgent] the server rejected native tools, using JSON actions', err?.message);
        noNativeTools.add(this.breakerKey);
        this.protocol = 'json';
        return null;
      }
      throw err;
    }

    const message = resp.choices[0]?.message;
    const calls = (message?.tool_calls ?? []).filter((c: any) => c.type === 'function') as any[];
    if (calls.length) {
      messages.push({ role: 'assistant', content: message?.content ?? '', tool_calls: calls } as any);
      return calls.map((c) => {
        let args: Record<string, unknown>;
        try {
          const parsed = JSON.parse(c.function.arguments || '{}');
          args = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : { __invalid: c.function.arguments };
        } catch {
          args = { __invalid: c.function.arguments };
        }
        return { tool: c.function.name, args };
      });
    }

    // No tool call: some servers return the call as text (no tool parser).
    const fromText = parseToolAction(message?.content ?? '', toolNames());
    if (fromText) {
      if (this.configured === 'auto') this.protocol = 'json';
      return [fromText];
    }
    // A first reply that ignores the tools: the model does not use them.
    if (round === 1 && this.configured === 'auto') {
      console.warn('[ToolAgent] the model answered without using the tools, switching to JSON actions');
      this.protocol = 'json';
      return null;
    }
    return [];
  }

  /** One JSON-action turn (any model): the transcript so far, one action back. */
  private async nextJSON(
    userTurn: string,
    transcript: { action: ToolAction; result: string }[],
    round: number,
    /** Replaces the "rounds left" line (the forced final answer). */
    instruction?: string
  ): Promise<ToolAction | null> {
    const shown = transcript.map((t, i) => {
      const recent = i >= transcript.length - 2;
      const result = recent ? t.result : shorten(t.result, 1500);
      return `Step ${i + 1}: ${t.action.tool} ${JSON.stringify(t.action.args)}\nResult:\n${result}`;
    });
    const remaining = this.maxRounds - round + 1;
    let failed = false;
    const action = await this.step(
      'ToolAgent',
      `Choosing the next step (${round})`,
      () =>
        this.llm.askJSON({
          agent: 'ToolAgent',
          system: systemPrompt(this.maxRounds, 'json'),
          user: `${userTurn}\n\n${
            shown.length ? `Steps so far:\n\n${shown.join('\n\n')}\n\n` : ''
          }${instruction ?? `You have ${remaining} tool call(s) left.`} Next action (JSON only):`,
          schema: ActionSchema,
          fallback: { thought: '', tool: 'answer', args: {} },
          maxTokens: DECISION_TOKENS,
          temperature: 0.2,
          escalateOnLength: true,
          onFallback: () => {
            failed = true;
          },
        }),
      (a) => `${a.tool} ${JSON.stringify(a.args)}`.slice(0, 300)
    );
    if (failed && round === 1) {
      // No usable action at all: search the question, then answer.
      return { tool: 'search', args: { query: this.question } };
    }
    const tool = action.tool.trim();
    return toolNames().includes(tool)
      ? { tool, args: action.args }
      : { tool: 'answer', args: {} };
  }

  // ── tools ─────────────────────────────────────────────────────────────────

  private async execute(action: ToolAction): Promise<string> {
    const { tool, args } = action;
    if ('__invalid' in args) return `Error: the arguments were not valid JSON.`;
    const label = `${tool}: ${JSON.stringify(args).slice(0, 120)}`;
    const run = async () => {
      try {
        switch (tool) {
          case 'search':
            return await this.toolSearch(args);
          case 'find_document':
            return await this.toolFindDocument(args);
          case 'grep':
            return await this.toolGrep(args);
          case 'read_document':
            return await this.toolReadDocument(args);
          case 'documents_mentioning':
            return await this.toolDocumentsMentioning(args);
          case 'search_regulations':
            if (!llacSearchEnabled()) return 'Error: the regulation search is not configured.';
            return await this.toolSearchRegulations(args);
          default:
            return `Error: unknown tool "${tool}". Tools: ${toolNames().join(', ')}.`;
        }
      } catch (err) {
        console.warn(`[ToolAgent][${tool}] failed`, err);
        return `Error: ${tool} failed (${err instanceof Error ? err.message : String(err)}).`;
      }
    };
    const agent = { search: 'Search', find_document: 'FindDocument', grep: 'Grep', read_document: 'ReadDocument', documents_mentioning: 'EntityRetriever', search_regulations: 'LLAC' }[tool] ?? tool;
    const result = await this.step(agent, label, run, (r) => shorten(r, 400));
    return shorten(result, RESULT_CHARS);
  }

  private async toolSearch(args: Record<string, unknown>): Promise<string> {
    const query = String(args.query ?? '').trim();
    if (!query) return 'Error: "query" is required.';
    const ids = scopeIds(args.document_ids, this.options.filterIds);
    if (ids && !ids.length) return 'None of those documents is in the chat\'s scope.';
    const docs = await searchArchive({
      indexName: this.indexName,
      collectionId: this.options.collectionId,
      filterIds: ids,
      queries: [query],
      retrievalMethod: 'full',
      forceRag: true,
      maxQueries: 1,
      label: 'ToolAgent',
    });
    if (!docs.length) return `No passages found for "${query}".`;
    const blocks: string[] = [];
    let used = 0;
    for (const doc of docs) {
      const lines: string[] = [];
      for (const chunk of doc.chunks) {
        const n = this.evidence.add(String(doc.id), doc.title, chunk);
        const text = chunk.text.length > PASSAGE_PREVIEW_CHARS
          ? previewForQuery(chunk.text, query, PASSAGE_PREVIEW_CHARS)
          : chunk.text;
        const line = `[${n}] ${text}`;
        if (used + line.length > RESULT_CHARS && used > 0) continue;
        used += line.length;
        lines.push(line);
      }
      if (lines.length) blocks.push(`<document id="${doc.id}" name="${doc.title}">\n${lines.join('\n')}\n</document>`);
    }
    return blocks.join('\n\n');
  }

  private async toolSearchRegulations(args: Record<string, unknown>): Promise<string> {
    const query = String(args.query ?? '').trim();
    if (!query) return 'Error: "query" is required.';
    const docs = await searchLlac(query, String(args.regulation ?? '').trim() || 'GDPR');
    if (!docs.length) return `No regulation passages found for "${query}".`;
    return docs
      .map((doc) => {
        const lines = doc.chunks.map((chunk) => {
          const n = this.evidence.add(doc.id, doc.title, chunk);
          return `[${n}] ${chunk.text}`;
        });
        this.evidence.markExternal(doc.id);
        return `<document name="${doc.title}">\n${lines.join('\n')}\n</document>`;
      })
      .join('\n\n');
  }

  private async toolFindDocument(args: Record<string, unknown>): Promise<string> {
    const description = String(args.description ?? '').trim();
    if (!description) return 'Error: "description" is required.';
    const doc = await findNamedDocument({
      collectionName: this.indexName,
      collectionId: this.options.collectionId,
      filterIds: this.options.filterIds,
      reference: description,
    });
    return doc
      ? `Document id="${doc.id}" name="${doc.title}"`
      : 'No single document stands out for that description: try "search" or "grep" with its distinctive names.';
  }

  private async toolGrep(args: Record<string, unknown>): Promise<string> {
    const phrase = String(args.phrase ?? '').trim();
    if (!phrase) return 'Error: "phrase" is required.';
    if (phrase.length > 200) return 'Error: the phrase is too long; grep a few distinctive words.';
    let ids = scopeIds(args.document_ids, this.options.filterIds);
    if (ids && !ids.length) return 'None of those documents is in the chat\'s scope.';
    let titles = new Map<string, string>();
    if (!ids || ids.length > 20) {
      // Which documents contain the phrase (indexed full texts; encrypted ones can't be searched).
      const filter: any[] = [];
      if (ids?.length) filter.push({ terms: { id: ids } });
      if (this.options.collectionId) filter.push({ term: { 'collectionId.keyword': this.options.collectionId } });
      const resp: any = await getElasticClient().search({
        index: this.indexName,
        body: {
          _source: ['id', 'name_text', 'name'],
          size: 10,
          query: {
            bool: {
              filter,
              should: [
                { match_phrase: { text_deanonymized: phrase } },
                { match_phrase: { text: phrase } },
                { match_phrase: { name_text: phrase } },
                // File-name titles ("CopAcc_NDA-and-ToP-Mentors_2.0_2017") don't tokenize into words.
                { wildcard: { name: { value: titleWildcard(phrase), case_insensitive: true } } },
              ],
              minimum_should_match: 1,
            },
          },
        },
      } as any);
      const hits = resp.hits?.hits ?? [];
      ids = hits.map((h: any) => String(h._source?.id ?? h._id));
      titles = new Map(hits.map((h: any) => [String(h._source?.id ?? h._id), h._source?.name_text || h._source?.name || '']));
    }
    if (!ids?.length) return `"${phrase}" does not occur in the archive's searchable text.`;

    const texts = await fetchDocTexts(this.indexName, ids.slice(0, 10), this.options.collectionId);
    if (titles.size === 0) titles = await this.fetchTitles(Array.from(texts.keys()));
    const blocks: string[] = [];
    const titleOnly: string[] = [];
    let total = 0;
    for (const [docId, { text, anonymized }] of Array.from(texts.entries())) {
      if (total >= GREP_MAX_HITS) break;
      const spans = findPhraseSpans(text, phrase, GREP_MARGIN, Math.min(GREP_MAX_PER_DOC, GREP_MAX_HITS - total));
      const title = titles.get(docId) || this.evidence.title(docId) || docId;
      if (!spans.length) {
        if (titleMatches(title, phrase)) titleOnly.push(`id="${docId}" name="${title}"`);
        continue;
      }
      const lines = spans.map((s) => {
        const n = this.evidence.add(docId, title, makeChunk(docId, text, anonymized, s.start, s.end));
        return `[${n}] ${text.slice(s.start, s.end)}`;
      });
      total += spans.length;
      blocks.push(`<document id="${docId}" name="${title}">\n${lines.join('\n')}\n</document>`);
    }
    if (titleOnly.length) {
      blocks.push(
        `Documents whose title matches "${phrase}" (the phrase is not in their text; search or read them):\n${titleOnly.join('\n')}`
      );
    }
    return blocks.length
      ? blocks.join('\n\n')
      : `"${phrase}" was not found in ${ids.length === 1 ? 'that document' : 'those documents'}.`;
  }

  private async toolReadDocument(args: Record<string, unknown>): Promise<string> {
    const docId = String(args.document_id ?? '').trim();
    if (!docId) return 'Error: "document_id" is required.';
    if (this.options.filterIds?.length && !this.options.filterIds.includes(docId)) {
      return "That document is not in the chat's scope.";
    }
    const texts = await fetchDocTexts(this.indexName, [docId], this.options.collectionId);
    const full = texts.get(docId);
    if (!full?.text) return `Document "${docId}" was not found.`;
    const title = this.evidence.title(docId) || (await this.fetchTitles([docId])).get(docId) || docId;
    const sections = splitSections(full.text, SECTION_CHARS);
    const from = Math.max(1, Math.floor(Number(args.from_section) || 1));
    const askedRange = args.from_section !== undefined;
    const to = Math.min(sections.length, Math.floor(Number(args.to_section) || sections.length));

    const parts: string[] = [];
    let used = 0;
    if (!askedRange && sections.length > 1) {
      const outline = sections
        .map((s, i) => `§${i + 1}: ${s.text.replace(/\s+/g, ' ').slice(0, 70)}…`)
        .slice(0, 80)
        .join('\n');
      parts.push(`Document "${title}" (id="${docId}"): ${sections.length} sections, ${full.text.length} characters.\nOutline:\n${outline}`);
      used += parts[0].length;
    }
    let lastRead = from - 1;
    for (let i = from - 1; i < to; i++) {
      const s = sections[i];
      if (used + s.text.length > READ_CHARS && i > from - 1) break;
      const n = this.evidence.add(docId, title, makeChunk(docId, full.text, full.anonymized, s.start, s.end));
      parts.push(`§${i + 1} [${n}] ${s.text}`);
      used += s.text.length;
      lastRead = i + 1;
    }
    if (from === 1 && lastRead >= sections.length) this.evidence.markComplete(docId);
    if (lastRead < to) parts.push(`(Sections ${lastRead + 1}-${to} not shown: ask for them with from_section=${lastRead + 1}.)`);
    return parts.join('\n\n');
  }

  private async toolDocumentsMentioning(args: Record<string, unknown>): Promise<string> {
    const names = Array.isArray(args.names) ? args.names.map(String) : typeof args.names === 'string' ? [args.names] : [];
    if (!names.length) return 'Error: "names" is required.';
    const lookup = await findEntityDocuments({
      indexName: this.indexName,
      names,
      collectionId: this.options.collectionId,
      filterIds: this.options.filterIds,
    });
    if (!lookup.docIds.length) return `No document is annotated with ${names.join(', ')}.`;
    const titles = await this.fetchTitles(lookup.docIds);
    return lookup.docIds.map((id) => `id="${id}" name="${titles.get(id) ?? ''}"`).join('\n');
  }

  private async fetchTitles(ids: string[]): Promise<Map<string, string>> {
    const titles = new Map<string, string>();
    if (!ids.length) return titles;
    const filter: any[] = [{ terms: { id: ids } }];
    if (this.options.collectionId) filter.push({ term: { 'collectionId.keyword': this.options.collectionId } });
    try {
      const resp: any = await getElasticClient().search({
        index: this.indexName,
        body: { _source: ['id', 'name_text', 'name'], size: ids.length * 2, query: { bool: { filter } } },
      } as any);
      for (const hit of resp.hits?.hits ?? []) {
        const id = String(hit._source?.id ?? hit._id);
        if (!titles.has(id)) titles.set(id, hit._source?.name_text || hit._source?.name || '');
      }
    } catch (err) {
      console.warn('[ToolAgent] title lookup failed', err);
    }
    return titles;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Small helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A passage of a document's text as a chunk. An anonymized document's
 * passage shows its anonymized text, cut at the same relative position, never
 * the de-anonymized one (as in lib/fullDocuments.ts).
 */
function makeChunk(docId: string, text: string, anonymized: string, start: number, end: number): DocumentChunk {
  const slice = text.slice(start, end);
  const anon = anonymized || text;
  const scale = text.length ? anon.length / text.length : 1;
  return {
    id: `${docId}_${sha(slice)}`,
    distance: 0,
    text: slice,
    text_anonymized: anon === text ? slice : anon.slice(Math.round(start * scale), Math.round(end * scale)),
    metadata: { doc_id: docId, chunk_size: slice.length, start, end },
  };
}

/** `*copacc*nda*` for "CopAcc NDA": the phrase's words in order inside a keyword title. */
function titleWildcard(phrase: string): string {
  const words = phrase.split(/[\s_\-]+/).filter(Boolean).map((w) => w.replace(/[*?\\]/g, ''));
  return `*${words.join('*')}*`;
}

/** The title contains the phrase, ignoring case, spaces, underscores and dashes. */
function titleMatches(title: string, phrase: string): boolean {
  const squash = (t: string) => t.toLowerCase().replace(/[\s_\-]+/g, '');
  return !!phrase.trim() && squash(title).includes(squash(phrase));
}

function shorten(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}\n… (shortened; the [n] passages above remain available)`;
}

function describeCalls(message: any): string {
  const calls = message?.tool_calls ?? [];
  if (!calls.length) return message?.content ? `text reply: ${String(message.content).slice(0, 200)}` : 'no tool call';
  return calls
    .map((c: any) => `${c.function?.name}(${String(c.function?.arguments ?? '').slice(0, 150)})`)
    .join('; ');
}

/** Shortens the oldest tool results once the transcript passes TRANSCRIPT_CHARS. */
function compactTranscript(messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[]) {
  const size = () => messages.reduce((n, m) => n + (typeof m.content === 'string' ? m.content.length : 0), 0);
  for (const m of messages) {
    if (size() <= TRANSCRIPT_CHARS) return;
    if (m.role === 'tool' && typeof m.content === 'string' && m.content.length > 1500) {
      m.content = shorten(m.content, 1500);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Public entry point
// ─────────────────────────────────────────────────────────────────────────────

export async function executeToolAgent(
  messages: Message[],
  options: ToolAgentOptions,
  onChunk?: (chunk: string) => void
): Promise<string> {
  try {
    return await new ToolAgent(options, onChunk).run(messages);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[ToolAgent] error:', err);
    onChunk?.(`\n\n> ⚠️ The tool agent encountered an error and could not complete.\n> _${msg}_`);
    throw err;
  }
}
