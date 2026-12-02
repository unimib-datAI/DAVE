// HTTP client for the DAVE knowledge-service protocol (see types.ts).

import {
  KnowledgeExportFooter,
  KnowledgeExportRecord,
  KnowledgeManifest,
  KnowledgePassage,
  KnowledgeServiceRef,
  KnowledgeSearchResponse,
  MANIFEST_PATH,
} from './types';

const DEFAULT_TIMEOUT_MS = 60_000;

export function baseUrl(uri: string): string {
  return uri.trim().replace(/\/+$/, '');
}

function headers(service: KnowledgeServiceRef, json = false) {
  const h: Record<string, string> = { Accept: 'application/json' };
  if (json) h['Content-Type'] = 'application/json';
  if (service.apiKey) {
    // Sent both ways: services read whichever their manifest's `auth` names.
    h['Authorization'] = `Bearer ${service.apiKey}`;
    h['X-API-Key'] = service.apiKey;
  }
  return h;
}

function withTimeout(signal?: AbortSignal, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

/** Fetches and validates a service's manifest. Throws a readable error. */
export async function fetchManifest(
  service: KnowledgeServiceRef,
  signal?: AbortSignal
): Promise<KnowledgeManifest> {
  const res = await fetch(`${baseUrl(service.uri)}${MANIFEST_PATH}`, {
    headers: headers(service),
    signal: withTimeout(signal, 15_000),
  });
  if (!res.ok) {
    throw new Error(`manifest request answered ${res.status}`);
  }
  const manifest = (await res.json()) as KnowledgeManifest;
  if (!manifest || typeof manifest !== 'object' || !manifest.capabilities) {
    throw new Error('manifest has no "capabilities"');
  }
  if (!manifest.capabilities.search && !manifest.capabilities.export) {
    throw new Error('manifest offers neither "search" nor "export"');
  }
  return manifest;
}

function requirePath(service: KnowledgeServiceRef, cap: 'search' | 'export') {
  const path = service.manifest?.capabilities?.[cap];
  if (!path) throw new Error(`service does not offer "${cap}"`);
  return `${baseUrl(service.uri)}${path.startsWith('/') ? path : `/${path}`}`;
}

export function supports(
  service: KnowledgeServiceRef,
  cap: 'search' | 'export'
): boolean {
  return !!service.manifest?.capabilities?.[cap];
}

/** Calls the service's `search` capability. */
export async function searchService(
  service: KnowledgeServiceRef,
  query: string,
  options: {
    topK?: number;
    filters?: Record<string, any>;
    signal?: AbortSignal;
    timeoutMs?: number;
  } = {}
): Promise<KnowledgePassage[]> {
  const res = await fetch(requirePath(service, 'search'), {
    method: 'POST',
    headers: headers(service, true),
    body: JSON.stringify({
      query,
      top_k: options.topK ?? 10,
      filters: options.filters,
    }),
    signal: withTimeout(options.signal, options.timeoutMs),
  });
  if (!res.ok) throw new Error(`search answered ${res.status}`);
  const body = (await res.json()) as KnowledgeSearchResponse;
  return Array.isArray(body?.passages) ? body.passages : [];
}

/**
 * Streams the `export` capability from `since` (undefined = from the start),
 * page after page. Yields each record, and after each page a `cursor` the
 * caller can persist to resume from.
 */
export async function* exportDocuments(
  service: KnowledgeServiceRef,
  since?: string,
  options: { limit?: number; signal?: AbortSignal } = {}
): AsyncGenerator<
  | { kind: 'record'; record: KnowledgeExportRecord }
  | { kind: 'cursor'; cursor: string }
> {
  const url = requirePath(service, 'export');
  let cursor = since;
  for (;;) {
    const params = new URLSearchParams();
    if (cursor) params.set('since', cursor);
    params.set('limit', String(options.limit ?? 100));
    const res = await fetch(`${url}?${params}`, {
      headers: { ...headers(service), Accept: 'application/x-ndjson' },
      signal: withTimeout(options.signal, 5 * 60_000),
    });
    if (!res.ok) throw new Error(`export answered ${res.status}`);

    const lines = (await res.text()).split('\n').filter((l) => l.trim());
    let footer: KnowledgeExportFooter | null = null;
    for (const line of lines) {
      const obj = JSON.parse(line);
      if ('next_cursor' in obj) footer = obj as KnowledgeExportFooter;
      else yield { kind: 'record', record: obj as KnowledgeExportRecord };
    }
    if (!footer) throw new Error('export page ended without a footer line');
    cursor = footer.next_cursor;
    yield { kind: 'cursor', cursor };
    if (footer.done) return;
  }
}
