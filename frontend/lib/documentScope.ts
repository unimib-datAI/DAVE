// DocumentScope agent of the multi-agent pipeline (lib/multiAgent.ts).
//
// The Query Analyzer extracts `documentReference` when a question names or
// describes one document. That alone does not say whether the user wants the
// answer from THAT document only ("what is the governing law of the X
// agreement?") or uses it as a starting point for the whole collection
// ("which other contracts have the same governing law as the X agreement?").
// And the document the search finds for the reference may not be the one the
// user means. This agent answers both with one short LLM call that sees the
// question, the recent conversation and the candidate's title and opening.
//
//  - single document + right candidate -> the whole pipeline is limited to
//    that document (every search, the coverage loop, the answer);
//  - wrong candidate                   -> its chunks are kept out of the context;
//  - single document, several titles fit and none stands out -> the user is
//    asked which one (lib/documentTitles.ts);
//  - otherwise                         -> the pipeline runs as before.
//
// Pure helpers only (prompt, parsing, decision): the lookups and the LLM call
// live in multiAgent.ts.

import { z } from 'zod';

/** The LLM's verdict. */
export type DocumentScopeVerdict = {
  /** The user wants information from this one document only. */
  singleDocument: boolean;
  /** The candidate found by the search is the document the user means. */
  sameDocument: boolean;
  reason: string;
};

// Unreadable fields fall back to "change nothing": no restriction, and the
// candidate is kept (rejecting the right document would lose its chunks).
export const DocumentScopeSchema = z.object({
  singleDocument: z.boolean().catch(false),
  sameDocument: z.boolean().catch(true),
  reason: z.string().catch(''),
});

/** Used when the call fails: change nothing (no scope, keep the candidate). */
export const DOCUMENT_SCOPE_FALLBACK: DocumentScopeVerdict = {
  singleDocument: false,
  sameDocument: true,
  reason: 'scope check unavailable',
};

/** What the pipeline does with a verdict. */
export type DocumentScopeAction = 'restrict' | 'reject_candidate' | 'none';

export function scopeAction(v: DocumentScopeVerdict): DocumentScopeAction {
  if (!v.sameDocument) return 'reject_candidate';
  return v.singleDocument ? 'restrict' : 'none';
}

export const DOCUMENT_SCOPE_SYSTEM = `You are a Document Scope Agent for a document archive.
A user asked a question that refers to a specific document. A search found a candidate document; you see its title and opening.
Decide two things and return ONLY a JSON object:
{
  "singleDocument": <true if the user wants information from THIS ONE document only: what it says, contains, states, who signed it, its dates, clauses, summary... false if the question also needs OTHER documents: comparing it with others, finding other documents that mention its parties or topics, questions about the whole archive, or when the document is only an example>,
  "sameDocument": <true if the candidate is plausibly the document the user refers to (same title, parties, subject or date; spelling and wording may differ); false only when it is clearly a different document>,
  "reason": "<one short sentence>"
}
RESPOND ONLY WITH THE JSON OBJECT.`;

/** The user message: conversation, question, reference and the candidate. */
export function buildDocumentScopeUser(params: {
  question: string;
  history?: string;
  reference: string;
  title: string;
  opening: string;
}): string {
  return (
    (params.history ? `Earlier conversation:\n${params.history}\n\n` : '') +
    `Question: ${params.question}\n` +
    `The question refers to: ${params.reference}\n\n` +
    `Candidate document title: ${params.title || '(untitled)'}\n` +
    `Candidate document opening:\n${params.opening.trim() || '(no text)'}`
  );
}
