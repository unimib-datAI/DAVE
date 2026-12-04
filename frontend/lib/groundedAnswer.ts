// The last steps shared by the server-side chat modes that write one answer
// from numbered chunks (multi-agent, quick answer, tool agent): the writer's
// grounding and citation rules, the streamed answer, the citation check and
// the DAVE_CTX sentinel.

import {
  AgentLLM,
  RESET_SENTINEL,
  buildContextSentinel,
  verifyCitations,
  type Message,
  type RetrievedDocument,
} from './agentCore';
import { findCitedSentences } from './agentUtils';
import { answerFormatInstruction, type AnswerType } from './answerFormat';
import { SCOPE_RULE } from './chatScope';
import { REGULATION_ANSWER_RULES, hasRegulationContext } from './llacUtils';

/** How to use the <document> blocks: the named document only, and what excerpts can't prove. */
export const USE_CONTEXT_ONLY = 'Use ONLY the provided context to answer the question.';

/** Grounding rules that follow the answer-format instruction. */
export const GROUNDING_RULES = `If the context does not contain enough information to fully answer, say so explicitly rather than guessing.
Do NOT hallucinate facts that are not present in the context.
The context is grouped into <document name="..."> blocks. When the question is about a specific document (a named contract, agreement, article or report, or its parties), answer from THAT document's chunks: similar passages in other documents (another contract's governing-law clause, another article's figures) are not about it and must not be used as its answer. Match the document by its name and by the parties, titles or dates in its chunks.
A <document ... complete="true"> block holds that whole document, or every part of it relevant to the question: you may conclude from it that the document does not contain something. Any other block holds only retrieved excerpts: when they lack what was asked, say it was not found in the retrieved excerpts, not that the document lacks it.`;

/** Inline [n] citations. */
export const CITATION_RULES = `Cite your sources: the context is split into numbered chunks like "[3] text". After each statement, add the numbers of EVERY chunk that supports it in square brackets, e.g. "... was approved [3]." or "... [2][5]." when several chunks support it. Always cite the chunk holding the clause, sentence or figure the statement is based on, also when you paraphrase it. Cite only numbers that appear in the context, never invent one, and do not add a list of sources at the end.`;

/** "Respond in ITALIAN/ENGLISH", or the question's language when unknown. */
export function languageInstruction(language: string | undefined): string {
  if (language === 'en') return 'Respond in ENGLISH.';
  if (language === 'it') return 'Rispondi in ITALIANO.';
  return 'Respond in the language of the question.';
}

export function groundedAnswerSystemPrompt(params: {
  language?: string;
  answerType?: AnswerType;
  extra?: string;
  /** The context the answer is written from: LLAC passages in it change the rules. */
  context?: string;
}): string {
  if (params.context && hasRegulationContext(params.context)) {
    return `You are a data-protection and EU-law analyst. ${languageInstruction(params.language)}

${REGULATION_ANSWER_RULES}

${CITATION_RULES}${params.extra ?? ''}`;
  }
  return `You are an expert knowledge-base assistant. ${languageInstruction(params.language)}

${USE_CONTEXT_ONLY}
${answerFormatInstruction(params.answerType)}
${GROUNDING_RULES}

${CITATION_RULES}

${SCOPE_RULE}${params.extra ?? ''}`;
}

/** Streams the answer to `question` written from `context` (numbered chunks); returns its text. */
export async function streamGroundedAnswer(params: {
  llm: AgentLLM;
  model: string;
  temperature: number;
  maxTokens: number;
  question: string;
  context: string;
  language?: string;
  answerType?: AnswerType;
  onChunk?: (chunk: string) => void;
}): Promise<string> {
  const { llm } = params;
  const stream = await llm.withRetry(() =>
    llm.openai.chat.completions.create({
      model: params.model,
      messages: [
        {
          role: 'system',
          content: groundedAnswerSystemPrompt({
            language: params.language,
            answerType: params.answerType,
            context: params.context,
          }),
        },
        {
          role: 'user',
          content: `Context:\n${params.context}\n\nQuestion: ${params.question}`,
        },
      ],
      temperature: params.temperature,
      max_tokens: params.maxTokens,
      stream: true,
    })
  );
  // Reasoning deltas (a separate field on thinking models) are not forwarded.
  let text = '';
  for await (const part of stream) {
    const delta = part.choices[0]?.delta?.content;
    if (delta) {
      text += delta;
      params.onChunk?.(delta);
    }
  }
  return text;
}

/**
 * Checks the draft's citations (verifyCitations), replaces the streamed text
 * when that changed it, then sends the DAVE_CTX sentinel. Returns the final text.
 */
export async function finishWithCitations(params: {
  llm: AgentLLM;
  draft: string;
  docs: RetrievedDocument[];
  chunkMap: { [chunkId: string]: string };
  chunkIndexMap: { [chunkId: string]: number };
  /** The chunk numbers the answer was written from (DAVE_CTX answerChunks). */
  answerChunks: number[];
  maxSentences?: number;
  onChunk?: (chunk: string) => void;
  /** Wraps the citation check, e.g. to report it as a progress step. */
  step?: (fn: () => Promise<string>) => Promise<string>;
}): Promise<string> {
  const { draft, onChunk } = params;
  let answer = draft;
  if (draft && findCitedSentences(draft).length && Object.keys(params.chunkIndexMap).length) {
    const check = async () => {
      try {
        return (
          await verifyCitations({
            llm: params.llm,
            draft,
            chunkIndexMap: params.chunkIndexMap,
            chunkMap: params.chunkMap,
            maxSentences: params.maxSentences ?? 40,
          })
        ).answer;
      } catch (err) {
        console.warn('[groundedAnswer] citation check failed, keeping the draft', err);
        return draft;
      }
    };
    answer = await (params.step ? params.step(check) : check());
  }
  if (onChunk && answer !== draft) {
    onChunk(RESET_SENTINEL);
    for (let i = 0; i < answer.length; i += 200) onChunk(answer.slice(i, i + 200));
  }
  if (onChunk && params.docs.length) {
    onChunk(
      buildContextSentinel(params.docs, params.chunkMap, params.chunkIndexMap, params.answerChunks)
    );
  }
  return answer;
}

/** The last user message. */
export function lastUserMessage(messages: Message[]): string {
  return [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
}

/** The conversation before the last message, compacted for a prompt ('' when there is none). */
export function historyForPrompt(messages: Message[], maxMessages = 6, maxChars = 400): string {
  return messages
    .slice(0, -1)
    .filter((m) => m.role !== 'system')
    .slice(-maxMessages)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, maxChars)}`)
    .join('\n');
}
