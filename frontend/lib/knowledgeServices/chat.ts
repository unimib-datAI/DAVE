// Chat side of the knowledge-service protocol: queries every registered
// service that offers `search` and returns its passages as DAVE documents,
// so they are fused and cited like archive results.

import type { RetrievedDocument } from '../agentCore';
import { dbConnect } from '../db/connection';
import { KnowledgeServiceModel } from '../db/models/KnowledgeService';
import { searchService, supports } from './client';
import type { KnowledgePassage } from './types';

export function passagesToDocuments(
  serviceId: string,
  serviceName: string,
  passages: KnowledgePassage[]
): RetrievedDocument[] {
  return passages.map((p, i) => {
    const id = `knowledge:${serviceId}:${p.id}`;
    return {
      id,
      title: p.title || `${serviceName} · ${p.id}`,
      preview: p.text.slice(0, 200),
      chunks: [
        {
          id,
          // Rank-ordered by the service, so keep the order as distance.
          distance: i,
          text: p.text,
          metadata: { doc_id: id, chunk_size: p.text.length },
        },
      ],
    };
  });
}

/**
 * Searches all enabled chat-enabled services in parallel. A failing service
 * is logged and skipped, never fatal. Returns one ranked list per service.
 */
export async function searchKnowledgeServices(
  query: string,
  options: { topK?: number; signal?: AbortSignal } = {}
): Promise<RetrievedDocument[][]> {
  await dbConnect();
  const services = await KnowledgeServiceModel.find({
    disabled: false,
    useInChat: true,
    'manifest.capabilities.search': { $exists: true },
  }).select('+apiKey');

  const lists = await Promise.all(
    services.map(async (s) => {
      const ref = { uri: s.uri, apiKey: s.apiKey, manifest: s.manifest };
      if (!supports(ref, 'search')) return [];
      try {
        const passages = await searchService(ref, query, options);
        return passagesToDocuments(String(s._id), s.name, passages);
      } catch (err) {
        console.warn(`[KnowledgeServices] search in "${s.name}" failed:`, err);
        return [];
      }
    })
  );
  return lists.filter((l) => l.length);
}
