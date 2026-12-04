// Pure helpers of the tool agent (lib/toolAgent.ts): no I/O and no LLM, so
// they can be unit-tested (lib/tests/toolAgent.unit.ts).

import type { DocumentChunk, RetrievedDocument } from './agentCore';
import { extractJSON } from './agentUtils';
import { widenEnd, widenStart } from './chunkSpans';

// ─────────────────────────────────────────────────────────────────────────────
// Evidence: every passage the tools returned, with a stable [n]
// ─────────────────────────────────────────────────────────────────────────────

export class Evidence {
  readonly docs: RetrievedDocument[] = [];
  readonly chunkMap: { [chunkId: string]: string } = {};
  readonly chunkIndexMap: { [chunkId: string]: number } = {};
  private byDoc = new Map<string, RetrievedDocument>();
  private next = 1;

  get size(): number {
    return this.next - 1;
  }

  title(docId: string): string | undefined {
    return this.byDoc.get(docId)?.title;
  }

  /**
   * Registers a passage and returns its number. A passage already registered,
   * or lying inside a registered passage of the same document, keeps that
   * passage's number.
   */
  add(docId: string, title: string, chunk: DocumentChunk): number {
    const known = this.chunkIndexMap[chunk.id];
    if (known !== undefined) return known;
    let doc = this.byDoc.get(docId);
    if (doc) {
      const { start, end } = chunk.metadata;
      if (start !== undefined && end !== undefined) {
        const container = doc.chunks.find(
          (c) =>
            c.metadata.start !== undefined &&
            c.metadata.end !== undefined &&
            c.metadata.start <= start &&
            c.metadata.end >= end
        );
        if (container) return this.chunkIndexMap[container.id];
      }
    } else {
      doc = { id: docId, title, preview: '', chunks: [] };
      this.byDoc.set(docId, doc);
      this.docs.push(doc);
    }
    if (!doc.title && title) doc.title = title;
    doc.chunks.push(chunk);
    const n = this.next++;
    this.chunkMap[chunk.id] = chunk.text;
    this.chunkIndexMap[chunk.id] = n;
    return n;
  }

  /** Marks a document as coming from outside the archive. */
  markExternal(docId: string) {
    const doc = this.byDoc.get(docId);
    if (doc) doc.external = true;
  }

  /** Marks a document as read whole (complete="true" for the writer). */
  markComplete(docId: string) {
    const doc = this.byDoc.get(docId);
    if (doc) doc.full_docs = true;
  }
}

/** A case-insensitive regex matching `phrase` literally, any whitespace between its words. */
export function literalPhraseRegex(phrase: string): RegExp | null {
  const words = phrase.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(escaped.join('\\s+'), 'gi');
}

/**
 * The spans of `text` around each occurrence of `phrase`, widened by `margin`
 * characters to sentence boundaries. Occurrences inside an earlier span are
 * folded into it. At most `maxHits` spans.
 */
export function findPhraseSpans(
  text: string,
  phrase: string,
  margin: number,
  maxHits: number
): { start: number; end: number }[] {
  const re = literalPhraseRegex(phrase);
  if (!re || !text) return [];
  const spans: { start: number; end: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && spans.length <= maxHits) {
    const last = spans[spans.length - 1];
    const end = widenEnd(text, m.index + m[0].length, margin);
    if (last && m.index < last.end) {
      last.end = Math.max(last.end, end);
    } else {
      spans.push({ start: widenStart(text, m.index, margin), end });
    }
    if (m[0].length === 0) re.lastIndex++;
  }
  return spans.slice(0, maxHits);
}

export type ToolAction = { tool: string; args: Record<string, unknown> };

/**
 * A JSON action written as text ({"tool": ..., "args": ...}); null when there
 * is none or it names a tool not in `toolNames`.
 */
export function parseToolAction(text: string, toolNames: string[]): ToolAction | null {
  const raw = extractJSON<any>(text);
  if (!raw || typeof raw !== 'object' || typeof raw.tool !== 'string') return null;
  const tool = raw.tool.trim();
  const args = raw.args && typeof raw.args === 'object' && !Array.isArray(raw.args) ? raw.args : {};
  return toolNames.includes(tool) ? { tool, args } : null;
}

/** Document ids the agent asked for, limited to the chat's own document filter. */
export function scopeIds(requested: unknown, chatFilter?: string[]): string[] | undefined {
  const ids = Array.isArray(requested)
    ? requested.map((v) => String(v).trim()).filter(Boolean)
    : typeof requested === 'string' && requested.trim()
      ? [requested.trim()]
      : [];
  if (!ids.length) return chatFilter?.length ? chatFilter : undefined;
  if (!chatFilter?.length) return ids;
  const allowed = new Set(chatFilter);
  return ids.filter((id) => allowed.has(id));
}
