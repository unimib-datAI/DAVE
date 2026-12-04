// Chat mode 'llac': DAVE as the chat front end of LLAC (LLM Advisor for
// Compliance). The question is sent to LLAC's advisor, which does retrieval and
// answering with its own models; DAVE only shows the answer and its evidence.
// Nothing of the active DAVE collection is used or sent.
//
// Same stream protocol as the other server-side modes (STEP / CTX sentinels).

import { z } from 'zod';
import { AgentLLM, emitStepChunk } from './agentCore';
import { streamOutOfScope } from './chatScope';
import {
  buildLlacSources,
  formatTriples,
  llacAnswerText,
  selectKgIds,
  type LlacAnswer,
  type LlacPassage,
  type LlacSources,
} from './llacUtils';

const config = () => ({
  url: (process.env.LLAC_URL || 'http://localhost:8200').replace(/\/+$/, ''),
  advisor: process.env.LLAC_ADVISOR || 'auto',
  folder: process.env.LLAC_FOLDER || '',
  // LLAC screens the question with its guard model first, slow on a CPU.
  timeoutMs: Number(process.env.LLAC_TIMEOUT_MS) || 300_000,
});

const AppQuestionSchema = z.object({
  aboutApp: z.boolean().catch(false),
  language: z.string().catch('it'),
});

/**
 * Questions on how to use DAVE are not forwarded: LLAC knows nothing about the
 * chat's scope. If the check fails, the question goes to LLAC.
 */
async function checkAppQuestion(question: string, llm: LlacOptions['llm']) {
  return new AgentLLM(llm.baseURL, llm.apiKey, llm.model, 'LLAC').askJSON({
    agent: 'ScopeCheck',
    system: `RESPOND ONLY WITH JSON: {"aboutApp": false, "language": "it"}
"aboutApp": true only if the message asks how to use this application (DAVE: uploading, annotating, collections, search, chat, settings, features). false for anything else, including every question about laws, compliance, data or documents.
"language": two-letter code of the message's language.`,
    user: question,
    schema: AppQuestionSchema as z.ZodType<z.infer<typeof AppQuestionSchema>>,
    fallback: { aboutApp: false, language: 'it' },
    maxTokens: parseInt(process.env.AGENT_JSON_MAX_TOKENS ?? '', 10) || 4000,
    temperature: 0,
  }).catch((error) => {
    console.warn('[LLAC] scope check failed, forwarding the question', error);
    return { aboutApp: false, language: 'it' };
  });
}

interface LlacOptions {
  signal?: AbortSignal;
  /** DAVE's LLM, used only for the check above. */
  llm: { baseURL: string; apiKey: string; model: string };
}

export async function executeLlac(
  messages: { role: string; content: string }[],
  options: LlacOptions,
  onChunk: (chunk: string) => void
): Promise<void> {
  const { url, advisor, folder, timeoutMs } = config();
  // The advisor takes one self-contained question, without chat history.
  const question = [...messages].reverse().find((m) => m.role === 'user')?.content.trim();
  if (!question) throw new Error('No question to send to LLAC');

  const check = await checkAppQuestion(question, options.llm);
  if (check.aboutApp) {
    streamOutOfScope(onChunk, check.language, 'LLAC');
    return;
  }

  const timeout = AbortSignal.timeout(timeoutMs);
  const abort = new AbortController();
  const stop = () => abort.abort();
  timeout.addEventListener('abort', stop);
  options.signal?.addEventListener('abort', stop);

  const call = async <T>(path: string, body?: unknown): Promise<T> => {
    const res = await fetch(`${url}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: abort.signal,
    });
    if (!res.ok) throw new Error(`${path} returned HTTP ${res.status}`);
    return (await res.json()) as T;
  };

  const started = Date.now();
  const stepName = 'Asking the compliance advisor';
  emitStepChunk(onChunk, 'LLAC', stepName, 'start');
  const done = (details?: string) =>
    emitStepChunk(onChunk, 'LLAC', stepName, 'done', Date.now() - started, details);

  try {
    const kgIds = selectKgIds(await call<LlacSources>('/api/ground/sources'), folder);
    const res = await call<LlacAnswer>('/api/advisor/ask', {
      question,
      advisor,
      ...(kgIds.length ? { kg_ids: kgIds } : {}),
    });
    done(
      JSON.stringify({
        blocked: Boolean(res.blocked),
        advisor: res.advisor_used,
        routing: res.routing?.rationale,
        query: res.query,
      })
    );
    onChunk(llacAnswerText(res));

    const citations = res.citations ?? [];
    if (res.blocked || citations.length === 0) return;
    // Only labels the citations with regulation and article: optional.
    const passages = await call<{ passages?: LlacPassage[] }>('/api/ground', {
      query: question,
      ...(kgIds.length ? { kg_ids: kgIds } : {}),
      top_k: 50,
    })
      .then((r) => r.passages ?? [])
      .catch(() => [] as LlacPassage[]);
    const payload = JSON.stringify({
      ...buildLlacSources(citations, passages),
      graphFacts: formatTriples(res.triples),
    });
    onChunk(`\x02DAVE_CTX\x1E${payload}\x03`);
  } catch (error) {
    if (options.signal?.aborted) return;
    done();
    console.error('[LLAC] request failed', error);
    const reason = timeout.aborted
      ? `no answer within ${Math.round(timeoutMs / 1000)}s`
      : error instanceof Error
      ? error.message
      : String(error);
    onChunk(`LLAC is not available at ${url} (${reason}).`);
  } finally {
    options.signal?.removeEventListener('abort', stop);
  }
}
