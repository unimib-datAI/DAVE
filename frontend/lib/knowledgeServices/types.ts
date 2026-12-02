// The DAVE knowledge-service protocol (v1).
//
// A service is registered by its base URI. DAVE reads
// `GET {uri}/.well-known/dave-knowledge.json` (the manifest) to learn which
// capabilities it offers, then calls only those:
//
//   search  POST {uri}{search}  {query, top_k, filters?}  -> {passages: [...]}
//   export  GET  {uri}{export}?since=<cursor>&limit=<n>   -> JSON Lines
//   mcp     optional; not used by DAVE itself, for external MCP clients
//
// Docs: docs/content/docs/knowledge-services.mdx

export const PROTOCOL_VERSION = '1';
export const MANIFEST_PATH = '/.well-known/dave-knowledge.json';

export type KnowledgeManifest = {
  name: string;
  version: string;
  description?: string;
  capabilities: {
    /** Path of the search endpoint, e.g. "/search". */
    search?: string;
    /** Path of the export endpoint, e.g. "/export". */
    export?: string;
    /** Path of an MCP endpoint (informational). */
    mcp?: string;
  };
  /** How the service wants credentials sent. */
  auth?: 'none' | 'bearer' | 'api-key';
};

/** A passage returned by `search`. */
export type KnowledgePassage = {
  id: string;
  title?: string;
  text: string;
  source_url?: string;
  score?: number;
  metadata?: Record<string, any>;
};

export type KnowledgeSearchResponse = { passages: KnowledgePassage[] };

/** One line of the `export` stream. */
export type KnowledgeExportRecord = {
  id: string;
  title?: string;
  text: string;
  source_url?: string;
  metadata?: Record<string, any>;
  /** ISO timestamp of the last change at the source. */
  updated_at?: string;
  /** True when the document was removed at the source. */
  deleted?: boolean;
};

/**
 * The last line of an export page: `{"next_cursor": "...", "done": true|false}`.
 * Pass `next_cursor` as `since` to continue, or to fetch only changes later.
 */
export type KnowledgeExportFooter = { next_cursor: string; done: boolean };

/** What the client needs to talk to a registered service. */
export type KnowledgeServiceRef = {
  uri: string;
  apiKey?: string;
  manifest?: KnowledgeManifest | null;
};
