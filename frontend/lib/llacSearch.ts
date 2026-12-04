// LLAC (LLM Advisor for Compliance) as a source of the agent modes: regulation
// passages from its retrieval endpoint (POST /api/ground, no LLM call there),
// which DAVE's own model reads and cites like archive passages. The chat mode
// that hands the whole question to LLAC is lib/llacChat.ts.

import { createHash } from 'crypto';
import { passagesToDocuments, selectKgIds, type LlacPassage, type LlacSources } from './llacUtils';

const TIMEOUT_MS = 30_000;

/** On when an LLAC address is configured, unless LLAC_AGENT_TOOL=false. */
export function llacSearchEnabled(): boolean {
  return Boolean(process.env.LLAC_URL) && (process.env.LLAC_AGENT_TOOL ?? '').toLowerCase() !== 'false';
}

/** The regulation passages for `query`. Throws when LLAC cannot be reached. */
export async function searchLlac(query: string, regulation?: string) {
  const url = (process.env.LLAC_URL || '').replace(/\/+$/, '');
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const call = async <T>(path: string, body?: unknown): Promise<T> => {
    const res = await fetch(`${url}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
    if (!res.ok) throw new Error(`LLAC ${path} returned HTTP ${res.status}`);
    return (await res.json()) as T;
  };
  const sources = await call<LlacSources>('/api/ground/sources');
  const kgIds = selectKgIds(sources, process.env.LLAC_FOLDER, regulation);
  const { passages } = await call<{ passages?: LlacPassage[] }>('/api/ground', {
    query,
    ...(kgIds.length ? { kg_ids: kgIds } : {}),
    top_k: Number(process.env.LLAC_TOP_K) || 6,
  });
  return passagesToDocuments(passages ?? [], (text) =>
    createHash('sha256').update(text, 'utf-8').digest('hex').slice(0, 32)
  );
}
