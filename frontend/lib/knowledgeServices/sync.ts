// Imports a knowledge service's `export` stream into a DAVE collection and
// keeps it linked: re-running continues from the saved cursor, so only
// changed documents are fetched, and documents deleted at the source are
// deleted here too.
//
// Each imported document gets a stable id derived from (service, source id)
// and `features.knowledgeSource = {serviceId, externalId, sourceUrl,
// updatedAt}`, which is how it is recognised on later syncs.

import crypto from 'crypto';
import { dbConnect } from '../db/connection';
import { DocumentModel } from '../db/models/Document';
import {
  KnowledgeServiceModel,
  KnowledgeSyncModel,
} from '../db/models/KnowledgeService';
import { runCreateDocument, runDeleteDocument } from '@/server/routers/document';
import { exportDocuments, supports } from './client';
import type { KnowledgeExportRecord } from './types';

// Running syncs, by "serviceId:collectionId". In-process, like the HippoRAG build.
const running = new Map<string, AbortController>();
const key = (serviceId: string, collectionId: string) =>
  `${serviceId}:${collectionId}`;

export const isSyncing = (serviceId: string, collectionId: string) =>
  running.has(key(serviceId, collectionId));

export function cancelSync(serviceId: string, collectionId: string) {
  running.get(key(serviceId, collectionId))?.abort();
}

/** Stable DAVE document id for a source document. */
export function importedDocId(serviceId: string, externalId: string): string {
  return crypto
    .createHash('sha256')
    .update(`knowledge:${serviceId}:${externalId}`)
    .digest('hex');
}

async function applyRecord(
  serviceId: string,
  collectionId: string,
  record: KnowledgeExportRecord,
  token: string,
  counts: { created: number; updated: number; deleted: number }
) {
  const id = importedDocId(serviceId, record.id);
  const existing = await DocumentModel.findOne({ id, collectionId }).lean();

  if (record.deleted) {
    if (existing) {
      await runDeleteDocument(id, collectionId);
      counts.deleted++;
    }
    return;
  }
  if (!record.text?.trim()) return;

  if (existing) {
    // Unchanged since the last import: nothing to do.
    const had = (existing as any).features?.knowledgeSource?.updatedAt;
    if (had && record.updated_at && had === record.updated_at) return;
    await runDeleteDocument(id, collectionId);
  }

  await runCreateDocument({
    document: {
      id,
      text: record.text,
      name: record.title || record.id,
      annotation_sets: {},
      features: {
        ...(record.metadata ?? {}),
        knowledgeSource: {
          serviceId,
          externalId: record.id,
          sourceUrl: record.source_url,
          updatedAt: record.updated_at,
        },
      },
    },
    collectionId,
    token,
    toAnonymize: false,
  });
  if (existing) counts.updated++;
  else counts.created++;
}

/**
 * Starts importing (or re-syncing) `serviceId` into `collectionId` in the
 * background. Returns at once; progress is in KnowledgeSyncModel.
 * `full` ignores the saved cursor and re-reads everything.
 */
export async function startSync(opts: {
  serviceId: string;
  collectionId: string;
  token: string;
  full?: boolean;
}) {
  const { serviceId, collectionId, token, full } = opts;
  const k = key(serviceId, collectionId);
  if (running.has(k)) throw new Error('A sync is already running');

  await dbConnect();
  const service = await KnowledgeServiceModel.findById(serviceId).select(
    '+apiKey'
  );
  if (!service) throw new Error('Service not found');
  const ref = {
    uri: service.uri,
    apiKey: service.apiKey,
    manifest: service.manifest,
  };
  if (!supports(ref, 'export')) {
    throw new Error('This service does not offer "export"');
  }

  const link = await KnowledgeSyncModel.findOneAndUpdate(
    { serviceId, collectionId },
    {
      $set: { status: 'running', startedAt: new Date() },
      $unset: { error: 1, ...(full ? { cursor: 1 } : {}) },
    },
    { upsert: true, new: true }
  );

  const controller = new AbortController();
  running.set(k, controller);

  void (async () => {
    const counts = { created: 0, updated: 0, deleted: 0, failed: 0 };
    try {
      for await (const item of exportDocuments(
        ref,
        full ? undefined : link.cursor,
        { signal: controller.signal }
      )) {
        if (item.kind === 'cursor') {
          // The page is fully applied; resume from here next time.
          await KnowledgeSyncModel.updateOne(
            { serviceId, collectionId },
            { $set: { cursor: item.cursor, counts } }
          );
          continue;
        }
        try {
          await applyRecord(serviceId, collectionId, item.record, token, counts);
        } catch (err) {
          counts.failed++;
          console.warn(
            `[KnowledgeSync] ${service.name}: record ${item.record.id} failed:`,
            err
          );
        }
      }
      await KnowledgeSyncModel.updateOne(
        { serviceId, collectionId },
        { $set: { status: 'completed', finishedAt: new Date(), counts } }
      );
    } catch (err: any) {
      const cancelled = controller.signal.aborted;
      await KnowledgeSyncModel.updateOne(
        { serviceId, collectionId },
        {
          $set: {
            status: cancelled ? 'cancelled' : 'failed',
            finishedAt: new Date(),
            counts,
            ...(cancelled ? {} : { error: String(err?.message ?? err) }),
          },
        }
      );
    } finally {
      running.delete(k);
    }
  })();
}
