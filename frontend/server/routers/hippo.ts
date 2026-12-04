// tRPC procedures for the per-collection HippoRAG graph (lib/hippoRag/).
// Mounted as `hippo.*` in _app.ts.

import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { createRouter } from '../context';
import { GRAPH_ENABLED } from '@/lib/chatMode';
import { getRequestUser } from '@/lib/documentsBackend/keycloakAuth';
import { requirePermission, PermissionDeniedError } from '@/lib/documentsBackend/permission';
import { CollectionController } from '@/lib/documentsBackend/collectionController';
import { dbConnect } from '@/lib/db/connection';
import {
  HippoEdgeModel,
  HippoFactModel,
  HippoGraphStatusModel,
  HippoNodeModel,
} from '@/lib/db/models/HippoGraph';
import { cancelBuild, isBuilding, startBuild } from '@/lib/hippoRag/build';
import { hippoSearch } from '@/lib/hippoRag/retrieve';
import { graphChatContext } from '@/lib/hippoRag/chatContext';
import { search as runVectorSearch } from '@/lib/vectorSearch';
import {
  processResponseMostSImilartDocuments,
  type GetSimilarDocumentResponse,
} from './search';
import { hippoConfig } from '@/lib/hippoRag/config';

export type HippoGraphNode = {
  id: string;
  label: string;
  kind: 'entity' | 'passage';
  entityType?: string;
  linked?: boolean;
  degree: number;
  docs?: number;
  docName?: string;
  text?: string;
};
export type HippoGraphLink = {
  source: string;
  target: string;
  kind: 'fact' | 'contains' | 'synonym';
  weight: number;
  label?: string;
};

// One way a node is connected to another, as shown in the node panel.
export type HippoRelation =
  // an extracted fact: `out` = this node is the subject, `in` = the object
  | { type: 'fact'; predicate: string; direction: 'out' | 'in' | 'both' }
  // the two entities have near-identical names (weight = similarity 0..1)
  | { type: 'synonym'; weight: number }
  // the passage mentions the entity
  | { type: 'contains' };

/** A node connected to the selected one, with every relation between them. */
export type HippoConnection = {
  id: string;
  label: string;
  kind: 'entity' | 'passage';
  entityType?: string;
  docName?: string;
  /** Passage text excerpt. */
  text?: string;
  relations: HippoRelation[];
};

async function authorize(
  id: string,
  token: string | undefined,
  action: 'view' | 'update'
) {
  try {
    const user = await getRequestUser(token);
    await requirePermission(user, 'collections', action);
    const collection = await CollectionController.findById(id);
    if (!collection) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Collection not found' });
    }
    if (!(await CollectionController.hasAccess(id, user.sub))) {
      throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
    }
  } catch (error: any) {
    if (error instanceof TRPCError) throw error;
    if (error instanceof PermissionDeniedError) {
      throw new TRPCError({ code: 'FORBIDDEN', message: error.message });
    }
    throw new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: error?.message ?? 'Authorization failed',
    });
  }
}

const base = z.object({ id: z.string(), token: z.string().optional() });

export const hippo = createRouter()
  // Hidden in production builds: no procedure of this router answers there.
  .middleware(async ({ next }) => {
    if (!GRAPH_ENABLED) throw new TRPCError({ code: 'NOT_FOUND' });
    return next();
  })
  // Build state of the collection's graph (polled by the UI while running).
  .query('status', {
    input: base,
    async resolve({ input }) {
      await authorize(input.id, input.token, 'view');
      await dbConnect();
      const row: any = await HippoGraphStatusModel.findOne({
        collectionId: input.id,
      }).lean();
      if (!row) return { state: 'idle' as const, done: 0, total: 0 };
      // A `running` row nobody is updating belongs to a dead process.
      const stale =
        row.state === 'running' &&
        !isBuilding(input.id) &&
        Date.now() - new Date(row.updatedAt ?? 0).getTime() > hippoConfig.staleMs;
      return {
        state: (stale ? 'error' : row.state) as 'idle' | 'running' | 'done' | 'error' | 'cancelled',
        stage: row.stage as string | undefined,
        done: row.done as number,
        total: row.total as number,
        error: stale ? 'The build was interrupted' : (row.error as string | undefined),
        startedAt: row.startedAt ? new Date(row.startedAt).toISOString() : undefined,
        counts: row.counts as
          | {
              entities: number;
              facts: number;
              failures: number;
              reused?: number;
              calls?: number;
              llmMs?: number;
              tokens?: number;
              cleaned?: number;
              llmNer?: boolean;
              nerReused?: number;
              nerStored?: number;
            }
          | undefined,
        finishedAt: row.finishedAt ? new Date(row.finishedAt).toISOString() : undefined,
        stats: row.stats as
          | {
              documents: number;
              passages: number;
              entities: number;
              facts: number;
              edges: number;
            }
          | undefined,
      };
    },
  })

  // Create (or rebuild) the graph. Returns immediately; the build runs in
  // the background.
  .mutation('build', {
    input: base,
    async resolve({ input }) {
      await authorize(input.id, input.token, 'update');
      try {
        await startBuild(input.id);
      } catch (error: any) {
        throw new TRPCError({ code: 'CONFLICT', message: error.message });
      }
      return { started: true };
    },
  })

  // Stop a running build (the Stop button). It ends within moments; whatever
  // was already extracted is kept, so building again resumes quickly.
  .mutation('cancel', {
    input: base,
    async resolve({ input }) {
      await authorize(input.id, input.token, 'update');
      return { result: await cancelBuild(input.id) };
    },
  })

  // The graph for display: the most connected entities, the links between
  // them and (optionally) the passages that mention them.
  .query('graph', {
    input: base.extend({
      maxEntities: z.number().int().min(10).max(2000).default(300),
      includePassages: z.boolean().default(false),
    }),
    async resolve({ input }) {
      await authorize(input.id, input.token, 'view');
      await dbConnect();
      const collectionId = input.id;

      const [entities, entityLinks, passageCounts] = await Promise.all([
        HippoNodeModel.find({ collectionId, kind: 'entity' })
          .select('key label entityType linked docIds')
          .lean(),
        HippoEdgeModel.find({ collectionId, kind: { $in: ['fact', 'synonym'] } })
          .select('source target kind weight predicates')
          .lean(),
        HippoEdgeModel.aggregate([
          { $match: { collectionId, kind: 'contains' } },
          { $group: { _id: '$target', n: { $sum: 1 } } },
        ]),
      ]);

      const degree = new Map<string, number>();
      for (const e of entityLinks as any[]) {
        degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
        degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
      }
      const mentions = new Map<string, number>(
        passageCounts.map((r: any) => [r._id as string, r.n as number])
      );
      const score = (key: string) => (degree.get(key) ?? 0) * 10 + (mentions.get(key) ?? 0);

      const top = (entities as any[])
        .sort((a, b) => score(b.key) - score(a.key))
        .slice(0, input.maxEntities);
      const keep = new Set(top.map((e) => e.key));

      const nodes: HippoGraphNode[] = top.map((e) => ({
        id: e.key,
        label: e.label,
        kind: 'entity',
        entityType: e.entityType,
        linked: e.linked,
        degree: degree.get(e.key) ?? 0,
        docs: e.docIds?.length ?? 0,
      }));
      const links: HippoGraphLink[] = (entityLinks as any[])
        .filter((e) => keep.has(e.source) && keep.has(e.target))
        .map((e) => ({
          source: e.source,
          target: e.target,
          kind: e.kind,
          weight: e.weight,
          label: e.predicates?.slice(0, 3).join(' / '),
        }));

      if (input.includePassages) {
        const contains: any[] = await HippoEdgeModel.find({
          collectionId,
          kind: 'contains',
          target: { $in: Array.from(keep) },
        })
          .select('source target')
          .limit(5000)
          .lean();
        const passageKeys = Array.from(new Set(contains.map((c) => c.source))).slice(0, 1500);
        const passageSet = new Set(passageKeys);
        const passages: any[] = await HippoNodeModel.find({
          collectionId,
          key: { $in: passageKeys },
        })
          .select('key label docName text')
          .lean();
        for (const p of passages) {
          nodes.push({
            id: p.key,
            label: p.label,
            kind: 'passage',
            degree: 0,
            docName: p.docName,
            text: String(p.text ?? '').slice(0, 600),
          });
        }
        for (const c of contains) {
          if (passageSet.has(c.source)) {
            links.push({ source: c.source, target: c.target, kind: 'contains', weight: 1 });
          }
        }
      }

      return { nodes, links, totalEntities: entities.length };
    },
  })

  // Everything connected to one node: its neighbours and the relation(s)
  // linking each of them. Unlike `graph`, this is not limited to the entities
  // being displayed, so the panel can show the full picture of a node.
  .query('node', {
    input: base.extend({ nodeId: z.string() }),
    async resolve({ input }) {
      await authorize(input.id, input.token, 'view');
      await dbConnect();
      const collectionId = input.id;
      const key = input.nodeId;

      const self: any = await HippoNodeModel.findOne({ collectionId, key })
        .select('key label kind entityType linked docIds docName text')
        .lean();
      if (!self) throw new TRPCError({ code: 'NOT_FOUND', message: 'Node not found' });

      const [edges, facts] = await Promise.all([
        HippoEdgeModel.find({ collectionId, $or: [{ source: key }, { target: key }] })
          .select('source target kind weight predicates')
          .limit(5000)
          .lean(),
        // Facts carry the direction (who is subject / object) that the
        // undirected fact edge loses.
        self.kind === 'entity'
          ? HippoFactModel.find({
              collectionId,
              $or: [{ subject: key }, { object: key }],
            })
              .select('subject object predicate')
              .limit(3000)
              .lean()
          : Promise.resolve([]),
      ]);

      const other = (e: any) => (e.source === key ? e.target : e.source);
      const neighborKeys = Array.from(new Set((edges as any[]).map(other)));
      const neighborNodes: any[] = await HippoNodeModel.find({
        collectionId,
        key: { $in: neighborKeys },
      })
        .select('key label kind entityType docName text')
        .lean();
      const byKey = new Map(neighborNodes.map((n) => [n.key, n]));

      const connections = new Map<string, HippoConnection>();
      const conn = (k: string): HippoConnection | null => {
        const n = byKey.get(k);
        if (!n) return null;
        let c = connections.get(k);
        if (!c) {
          c = {
            id: n.key,
            label: n.label,
            kind: n.kind,
            entityType: n.entityType,
            docName: n.docName,
            text: n.kind === 'passage' ? String(n.text ?? '').slice(0, 400) : undefined,
            relations: [],
          };
          connections.set(k, c);
        }
        return c;
      };

      // fact relations, with direction, de-duplicated
      const seenFacts = new Set<string>();
      for (const f of facts as any[]) {
        const direction = f.subject === key ? 'out' : 'in';
        const c = conn(direction === 'out' ? f.object : f.subject);
        if (!c) continue;
        const id = `${c.id}|${direction}|${f.predicate.toLowerCase()}`;
        if (seenFacts.has(id)) continue;
        seenFacts.add(id);
        c.relations.push({ type: 'fact', predicate: f.predicate, direction });
      }
      for (const e of edges as any[]) {
        const c = conn(other(e));
        if (!c) continue;
        if (e.kind === 'synonym') {
          c.relations.push({ type: 'synonym', weight: e.weight });
        } else if (e.kind === 'contains') {
          c.relations.push({ type: 'contains' });
        } else if (e.kind === 'fact' && !c.relations.some((r) => r.type === 'fact')) {
          // fact edge whose fact rows are missing: fall back to its predicates
          for (const predicate of e.predicates ?? []) {
            c.relations.push({ type: 'fact', predicate, direction: 'both' });
          }
        }
      }

      // Most strongly related first; entities before passages.
      const list = Array.from(connections.values()).sort(
        (a, b) =>
          Number(a.kind === 'passage') - Number(b.kind === 'passage') ||
          b.relations.length - a.relations.length
      );

      return {
        node: {
          id: self.key as string,
          label: self.label as string,
          kind: self.kind as 'entity' | 'passage',
          entityType: self.entityType as string | undefined,
          linked: self.linked as boolean | undefined,
          documents: (self.docIds?.length ?? 0) as number,
          docName: self.docName as string | undefined,
          text: self.kind === 'passage' ? String(self.text ?? '') : undefined,
        },
        connections: list.slice(0, 300),
        totalConnections: list.length,
      };
    },
  })

  // HippoRAG retrieval: the passages of the collection most relevant to a
  // query, ranked by Personalized PageRank over the graph.
  .query('search', {
    input: base.extend({
      query: z.string().min(1).max(2000),
      topK: z.number().int().min(1).max(50).default(10),
    }),
    async resolve({ input }) {
      await authorize(input.id, input.token, 'view');
      const result = await hippoSearch(input.id, input.query, input.topK);
      if (!result) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'The graph of this collection has not been built yet',
        });
      }
      return result;
    },
  })

  // Context for the "Standard + Graph RAG" chat mode: standard retrieval (same
  // as search.mostSimilarDocuments) plus the graph's passages and facts. If
  // the graph is missing it returns the standard context alone (graphUsed:
  // false), so the chat still answers.
  .mutation('chatContext', {
    input: base.extend({
      query: z.string().min(1),
      filter_ids: z.array(z.string()).optional(),
      retrievalMethod: z.string().optional(),
      force_rag: z.boolean().optional(),
      anonymized: z.boolean().optional(),
      // "GraphRAG only" mode: skip standard retrieval, the context is the
      // graph's passages (HIPPO_CHAT_ONLY_TOP_K) and facts alone.
      graphOnly: z.boolean().optional(),
    }),
    async resolve({ input }) {
      await authorize(input.id, input.token, 'view');
      if (input.graphOnly) {
        const result = await graphChatContext({
          collectionId: input.id,
          query: input.query,
          documents: [],
          anonymized: input.anonymized,
          filterIds: input.filter_ids,
          topK: hippoConfig.chatOnlyTopK,
        });
        if (!result.graphUsed) {
          throw new TRPCError({
            code: 'PRECONDITION_FAILED',
            message: 'The graph of this collection has not been built yet',
          });
        }
        return result;
      }
      const standard = (await runVectorSearch({
        collectionName: process.env.ELASTIC_INDEX as string,
        query: input.query,
        filterIds: input.filter_ids,
        retrievalMethod: input.retrievalMethod || 'full',
        forceRag: input.force_rag,
        collectionId: input.id,
      })) as unknown as GetSimilarDocumentResponse;
      return graphChatContext({
        collectionId: input.id,
        query: input.query,
        documents: processResponseMostSImilartDocuments(standard),
        anonymized: input.anonymized,
        filterIds: input.filter_ids,
      });
    },
  });
