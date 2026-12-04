// External knowledge services (see lib/knowledgeServices/) and the state of
// importing each one into a DAVE collection.

import mongoose, { Schema, Document, Model } from 'mongoose';
import type { KnowledgeManifest } from '../../knowledgeServices/types';

export interface IKnowledgeService extends Document {
  name: string;
  /** Base URI; the manifest lives at {uri}/.well-known/dave-knowledge.json. */
  uri: string;
  /** Sent as Bearer + X-API-Key. Never returned to the browser. */
  apiKey?: string;
  description?: string;
  /** Use the service's `search` in chat. */
  useInChat: boolean;
  disabled: boolean;
  /** Last manifest read from the service. */
  manifest?: KnowledgeManifest | null;
  manifestFetchedAt?: Date;
  /** Last connection problem; cleared by a successful test. */
  lastError?: string;
}

const knowledgeServiceSchema = new Schema<IKnowledgeService>(
  {
    name: { type: String, required: true, unique: true, trim: true },
    uri: { type: String, required: true, trim: true },
    apiKey: { type: String, select: false },
    description: { type: String, trim: true },
    useInChat: { type: Boolean, default: true },
    disabled: { type: Boolean, default: false },
    manifest: { type: Schema.Types.Mixed },
    manifestFetchedAt: Date,
    lastError: String,
  },
  { timestamps: true }
);

export const KnowledgeServiceModel: Model<IKnowledgeService> =
  mongoose.models.KnowledgeService ||
  mongoose.model<IKnowledgeService>(
    'KnowledgeService',
    knowledgeServiceSchema,
    'knowledge_services'
  );

export type KnowledgeSyncStatus = 'running' | 'completed' | 'failed' | 'cancelled';

export interface IKnowledgeSync extends Document {
  serviceId: string;
  collectionId: string;
  status: KnowledgeSyncStatus;
  /** Cursor of the last fully imported page; the next sync starts here. */
  cursor?: string;
  counts: { created: number; updated: number; deleted: number; failed: number };
  error?: string;
  startedAt?: Date;
  finishedAt?: Date;
}

const knowledgeSyncSchema = new Schema<IKnowledgeSync>(
  {
    serviceId: { type: String, required: true },
    collectionId: { type: String, required: true },
    status: {
      type: String,
      enum: ['running', 'completed', 'failed', 'cancelled'],
      default: 'running',
    },
    cursor: String,
    counts: {
      created: { type: Number, default: 0 },
      updated: { type: Number, default: 0 },
      deleted: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
    },
    error: String,
    startedAt: Date,
    finishedAt: Date,
  },
  { timestamps: true }
);
// One link per (service, collection): re-sync continues from its cursor.
knowledgeSyncSchema.index({ serviceId: 1, collectionId: 1 }, { unique: true });

export const KnowledgeSyncModel: Model<IKnowledgeSync> =
  mongoose.models.KnowledgeSync ||
  mongoose.model<IKnowledgeSync>(
    'KnowledgeSync',
    knowledgeSyncSchema,
    'knowledge_syncs'
  );
