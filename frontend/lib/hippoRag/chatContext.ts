// Context for the "Standard + Graph RAG" chat mode: the passages found by
// standard retrieval, plus the passages HippoRAG ranks highest over the
// collection's graph (retrieve.ts), plus the graph facts that cued them.
//
// Graph passages are added in the same shape as standard chunks
// (DocumentWithChunk), with the same chunk id scheme (`<docId>_<sha256(text)>`,
// see makeChunk in lib/vectorSearch.ts). A passage that standard retrieval
// already found therefore keeps one entry, and citations work unchanged.

import { createHash } from 'crypto';
import type { DocumentWithChunk } from '@/server/routers/search';
import { getElasticClient } from '../elasticClient';
import { decryptFieldIfEncrypted } from '../crypto/fieldEncryption';
import { hippoConfig } from './config';
import { hippoSearch, HippoPassage } from './retrieve';

export type GraphChatContext = {
  documents: DocumentWithChunk[];
  /** Graph facts that matched the question ("A — predicate — B"), best first. */
  facts: string[];
  /** Passages the graph added on top of standard retrieval. */
  addedPassages: number;
  /** False when the collection has no finished graph (standard context only). */
  graphUsed: boolean;
};

const chunkId = (docId: string, text: string) =>
  `${docId}_${createHash('sha256').update(text, 'utf-8').digest('hex')}`;

/**
 * Anonymized text of each graph passage, read from the indexed chunks
 * (`chunks.vectors.text_anonymized`), keyed by chunk id. Passages the index
 * does not have (graph built from text split on the fly) are missing.
 */
async function anonymizedTexts(
  collectionId: string,
  passages: HippoPassage[]
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const index = process.env.ELASTIC_INDEX;
  const docIds = Array.from(new Set(passages.map((p) => p.docId)));
  if (!index || docIds.length === 0) return out;
  try {
    const res: any = await getElasticClient().search({
      index,
      size: docIds.length,
      _source: ['id', 'chunks.vectors.text', 'chunks.vectors.text_anonymized'],
      query: {
        bool: {
          filter: [
            { terms: { id: docIds } },
            { term: { 'collectionId.keyword': collectionId } },
          ],
        },
      },
    } as any);
    for (const hit of res.hits?.hits ?? []) {
      const docId = String(hit._source?.id);
      for (const c of hit._source?.chunks ?? []) {
        const text = decryptFieldIfEncrypted(c.vectors?.text ?? '');
        const anon = c.vectors?.text_anonymized;
        if (text && typeof anon === 'string' && anon) out.set(chunkId(docId, text), anon);
      }
    }
  } catch (error) {
    console.warn('[hippoRag] could not read anonymized chunks', error);
  }
  return out;
}

/**
 * Adds the graph's passages and facts to the standard retrieval results.
 *
 * @param documents   standard retrieval results (left unchanged, copied)
 * @param anonymized  the chat shows anonymized text: graph passages without an
 *                    anonymized version are skipped, and facts (which carry
 *                    entity names) are left out
 * @param filterIds   restrict graph passages to these documents (empty = all)
 * @param topK        graph passages to add at most (default HIPPO_CHAT_TOP_K)
 */
export async function graphChatContext(opts: {
  collectionId: string;
  query: string;
  documents: DocumentWithChunk[];
  anonymized?: boolean;
  filterIds?: string[];
  topK?: number;
}): Promise<GraphChatContext> {
  const documents = opts.documents.map((d) => ({ ...d, chunks: [...d.chunks] }));
  const topK = opts.topK ?? hippoConfig.chatTopK;
  const allowed = opts.filterIds?.length ? new Set(opts.filterIds) : null;
  // With a document filter, most top passages may belong to other documents:
  // rank more of them, keep the first `topK` that pass the filter.
  const result = await hippoSearch(opts.collectionId, opts.query, allowed ? topK * 5 : topK);
  if (!result) return { documents, facts: [], addedPassages: 0, graphUsed: false };

  const seen = new Set(documents.flatMap((d) => d.chunks.map((c) => c.id)));
  // Standard retrieval widens and merges chunks (vectorSearch expandChunks),
  // so a passage it already found may sit inside a longer chunk with another id.
  const inStandardChunk = (p: { docId: string; text: string }) =>
    documents.some(
      (d) => String(d.id) === p.docId && d.chunks.some((c) => c.text?.includes(p.text))
    );
  const candidates = result.passages.filter(
    (p) =>
      (!allowed || allowed.has(p.docId)) &&
      !seen.has(chunkId(p.docId, p.text)) &&
      !inStandardChunk(p)
  );
  const anon = opts.anonymized
    ? await anonymizedTexts(opts.collectionId, candidates)
    : new Map<string, string>();

  let added = 0;
  for (const p of candidates) {
    if (added >= topK) break;
    const id = chunkId(p.docId, p.text);
    const textAnonymized = anon.get(id);
    // Never show raw text in an anonymized chat.
    if (opts.anonymized && !textAnonymized) continue;
    const chunk = {
      id,
      distance: 0,
      metadata: { doc_id: p.docId, chunk_size: p.text.length },
      text: p.text,
      ...(textAnonymized ? { text_anonymized: textAnonymized } : {}),
      source: 'graph' as const, // shown with a "Knowledge graph" badge in the sources
    };
    const doc = documents.find((d) => String(d.id) === p.docId);
    if (doc) {
      doc.chunks.push(chunk);
    } else {
      documents.push({
        id: p.docId as any, // document ids are strings at runtime
        title: p.docName,
        preview: `${p.text.split(' ').slice(0, 20).join(' ')}...`,
        chunks: [chunk],
        fromGraph: true,
      });
    }
    seen.add(id);
    added++;
  }

  console.info(
    `[hippoRag] chat context for ${opts.collectionId}: graph returned ${result.passages.length} passage(s), ` +
      `${result.passages.length - candidates.length} already in standard retrieval, ${added} added; ` +
      `${result.facts.length} fact(s)${opts.anonymized ? ' (omitted: anonymized chat)' : ''}`
  );
  return {
    documents,
    facts: opts.anonymized ? [] : result.facts.map((f) => f.text),
    addedPassages: added,
    graphUsed: true,
  };
}
