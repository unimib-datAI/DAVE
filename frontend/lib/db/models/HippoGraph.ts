// Storage for the per-collection HippoRAG graph (see lib/hippoRag/).
//
// A graph is four kinds of rows, all scoped by `collectionId`:
//  - HippoGraphStatus: one row per collection, the build state/progress.
//  - HippoNode: entity nodes (from the already-extracted `entities_`
//    annotations) and passage nodes (the document chunks).
//  - HippoEdge: undirected weighted edges between node keys. `fact` edges
//    link two entities that an LLM extracted a relation for, `contains`
//    edges link a passage to the entities it mentions, `synonym` edges link
//    entities with near-identical embeddings.
//  - HippoFact: the extracted (subject, predicate, object) triples, embedded
//    so a query can be matched against them (HippoRAG's "fact retrieval").
import mongoose, { Schema, Model } from 'mongoose';

export type HippoBuildState = 'idle' | 'running' | 'done' | 'error' | 'cancelled';
export type HippoBuildStage =
  | 'loading'
  | 'ner' // only when the collection has no entity annotations (lib/hippoRag/ner.ts)
  | 'openie'
  | 'cleanup'
  | 'embedding'
  | 'linking'
  | 'saving';

export interface IHippoGraphStatus {
  collectionId: string;
  state: HippoBuildState;
  stage?: HippoBuildStage;
  done: number;
  total: number;
  error?: string;
  // Live counters while building (entities/facts found so far, passages
  // whose relation extraction failed).
  counts?: { entities: number; facts: number; failures: number };
  startedAt?: Date;
  finishedAt?: Date;
  // `updatedAt` is the build's heartbeat: it changes on every status write
  // and every few seconds while building (`heartbeatAt`). A `running` row
  // that stops updating (server restarted mid-build) is considered dead by
  // the router.
  heartbeatAt?: Date;
  updatedAt?: Date;
  stats?: {
    documents: number;
    passages: number;
    entities: number;
    facts: number;
    edges: number;
  };
}

const HippoGraphStatusSchema = new Schema<IHippoGraphStatus>(
  {
    collectionId: { type: String, required: true, unique: true },
    state: { type: String, default: 'idle' },
    stage: String,
    done: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    error: String,
    counts: Object,
    startedAt: Date,
    finishedAt: Date,
    heartbeatAt: Date,
    stats: Object,
  },
  { timestamps: { createdAt: false, updatedAt: true } }
);

export const HippoGraphStatusModel: Model<IHippoGraphStatus> =
  mongoose.models.HippoGraphStatus ||
  mongoose.model<IHippoGraphStatus>(
    'HippoGraphStatus',
    HippoGraphStatusSchema,
    'hippoGraphStatus'
  );

export interface IHippoNode {
  collectionId: string;
  key: string;
  kind: 'entity' | 'passage';
  label: string;
  // entity nodes
  entityType?: string;
  linked?: boolean;
  docIds?: string[];
  // passage nodes
  docId?: string;
  docName?: string;
  chunkIdx?: number;
  text?: string;
  embedding?: number[];
}

const HippoNodeSchema = new Schema<IHippoNode>({
  collectionId: { type: String, required: true },
  key: { type: String, required: true },
  kind: { type: String, required: true },
  label: String,
  entityType: String,
  linked: Boolean,
  docIds: [String],
  docId: String,
  docName: String,
  chunkIdx: Number,
  text: String,
  embedding: { type: [Number], select: false },
});
HippoNodeSchema.index({ collectionId: 1, key: 1 }, { unique: true });

export const HippoNodeModel: Model<IHippoNode> =
  mongoose.models.HippoNode ||
  mongoose.model<IHippoNode>('HippoNode', HippoNodeSchema, 'hippoNodes');

export interface IHippoEdge {
  collectionId: string;
  source: string;
  target: string;
  kind: 'fact' | 'contains' | 'synonym';
  weight: number;
  // fact edges: the relation names that produced it
  predicates?: string[];
}

const HippoEdgeSchema = new Schema<IHippoEdge>({
  collectionId: { type: String, required: true, index: true },
  source: { type: String, required: true },
  target: { type: String, required: true },
  kind: { type: String, required: true },
  weight: { type: Number, default: 1 },
  predicates: [String],
});

export const HippoEdgeModel: Model<IHippoEdge> =
  mongoose.models.HippoEdge ||
  mongoose.model<IHippoEdge>('HippoEdge', HippoEdgeSchema, 'hippoEdges');

export interface IHippoFact {
  collectionId: string;
  subject: string; // entity node key
  object: string; // entity node key
  subjectLabel: string;
  objectLabel: string;
  predicate: string;
  // First passage stating the fact (kept for simple lookups)...
  passageKey: string;
  // ...and every passage that states it, after de-duplication (see
  // lib/hippoRag/dedupe.ts). `support` = passageKeys.length.
  passageKeys?: string[];
  support?: number;
  // Other wordings merged into this fact.
  variants?: string[];
  text: string;
  embedding?: number[];
}

const HippoFactSchema = new Schema<IHippoFact>({
  collectionId: { type: String, required: true, index: true },
  subject: String,
  object: String,
  subjectLabel: String,
  objectLabel: String,
  predicate: String,
  passageKey: String,
  passageKeys: [String],
  support: Number,
  variants: [String],
  text: String,
  embedding: { type: [Number], select: false },
});

export const HippoFactModel: Model<IHippoFact> =
  mongoose.models.HippoFact ||
  mongoose.model<IHippoFact>('HippoFact', HippoFactSchema, 'hippoFacts');

// Relation-extraction results per passage, keyed by a hash of the passage
// text + its entities + the prompt version. The LLM is the slow part of a
// build, so a rebuild only calls it for passages whose hash changed, and a
// build that dies half way keeps everything extracted so far.
export interface IHippoOpenIeCache {
  collectionId: string;
  passageKey: string;
  hash: string;
  triples: {
    subject: string;
    subjectLabel: string;
    object: string;
    objectLabel: string;
    predicate: string;
  }[];
}

const HippoOpenIeCacheSchema = new Schema<IHippoOpenIeCache>({
  collectionId: { type: String, required: true },
  passageKey: { type: String, required: true },
  hash: { type: String, required: true },
  triples: [
    {
      _id: false,
      subject: String,
      subjectLabel: String,
      object: String,
      objectLabel: String,
      predicate: String,
    },
  ],
});
HippoOpenIeCacheSchema.index({ collectionId: 1, passageKey: 1 }, { unique: true });

export const HippoOpenIeCacheModel: Model<IHippoOpenIeCache> =
  mongoose.models.HippoOpenIeCache ||
  mongoose.model<IHippoOpenIeCache>(
    'HippoOpenIeCache',
    HippoOpenIeCacheSchema,
    'hippoOpenIeCache'
  );

// Entities the LLM found in a passage, for collections without entity
// annotations (lib/hippoRag/ner.ts). `hash` = NER prompt version + passage
// text, so a rebuild only runs NER on new or changed passages.
export interface IHippoNerCache {
  collectionId: string;
  passageKey: string;
  hash: string;
  entities: { name: string; type: string }[];
}

const HippoNerCacheSchema = new Schema<IHippoNerCache>({
  collectionId: { type: String, required: true },
  passageKey: { type: String, required: true },
  hash: { type: String, required: true },
  entities: [{ _id: false, name: String, type: { type: String } }],
});
HippoNerCacheSchema.index({ collectionId: 1, passageKey: 1 }, { unique: true });

export const HippoNerCacheModel: Model<IHippoNerCache> =
  mongoose.models.HippoNerCache ||
  mongoose.model<IHippoNerCache>('HippoNerCache', HippoNerCacheSchema, 'hippoNerCache');

// Verdicts of the cleanup stage's LLM check (lib/hippoRag/cleanup.ts), so a
// rebuild does not pay again for facts it already judged. `hash` identifies
// (prompt version + fact text + passage text); `value` = the LLM found the
// passage really states the fact.
export interface IHippoCleanupCache {
  collectionId: string;
  hash: string;
  value: boolean;
}

const HippoCleanupCacheSchema = new Schema<IHippoCleanupCache>({
  collectionId: { type: String, required: true },
  hash: { type: String, required: true },
  value: { type: Boolean, required: true },
});
HippoCleanupCacheSchema.index({ collectionId: 1, hash: 1 }, { unique: true });

export const HippoCleanupCacheModel: Model<IHippoCleanupCache> =
  mongoose.models.HippoCleanupCache ||
  mongoose.model<IHippoCleanupCache>(
    'HippoCleanupCache',
    HippoCleanupCacheSchema,
    'hippoCleanupCache'
  );
