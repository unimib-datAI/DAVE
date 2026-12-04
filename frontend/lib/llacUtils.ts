// Pure helpers of the LLAC chat mode (lib/llacChat.ts): which knowledge graphs
// to ask, and how LLAC's evidence becomes entries of the chat's sources panel.

export type LlacSource = { kg_id: string; regulation: string; folder: string };

export type LlacSources = { default_folder?: string; sources?: LlacSource[] };

export type LlacPassage = { text: string; regulation?: string; article?: string | null };

export type LlacTriple = { subject?: string; predicate?: string; object?: string };

export type LlacAnswer = {
  schema?: string;
  blocked?: boolean;
  ok?: boolean;
  answer?: string;
  error?: string;
  advisor_used?: string;
  routing?: { mode?: string; rationale?: string };
  query?: string;
  triples?: LlacTriple[];
  citations?: string[];
};

/**
 * The knowledge graphs of one LLAC folder (the server's default one unless
 * given). The same regulations exist in several folders, so asking all of them
 * would repeat the evidence.
 */
export function selectKgIds(data: LlacSources, folder?: string, regulation?: string): string[] {
  const wanted = folder?.trim() || data.default_folder;
  const sources = data.sources ?? [];
  const inFolder = sources.filter((s) => s.folder === wanted);
  if (folder?.trim() && inFolder.length === 0) {
    const known = Array.from(new Set(sources.map((s) => s.folder))).join(', ');
    throw new Error(`LLAC has no folder "${folder}" (available: ${known || 'none'})`);
  }
  const key = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '');
  const ofRegulation = regulation ? inFolder.filter((s) => key(s.regulation) === key(regulation)) : [];
  // An unknown regulation asks the whole folder rather than nothing.
  return (ofRegulation.length ? ofRegulation : inFolder).map((s) => s.kg_id);
}

const normalize = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

const LEGAL_NOTE = 'Regulation text';

/**
 * The cited sentences as documents of the sources panel, one per regulation
 * article where `passages` (LLAC /api/ground) identifies it.
 */
export function buildLlacSources(citations: string[], passages: LlacPassage[] = []) {
  const labels = new Map<string, string>();
  for (const p of passages) {
    const label = [p.regulation?.replace(/_/g, ' '), p.article].filter(Boolean).join(' · ');
    if (label) labels.set(normalize(p.text), label);
  }

  const groups = new Map<string, { id: string; text: string }[]>();
  const chunkMap: { [chunkId: string]: string } = {};
  const chunkIndexMap: { [chunkId: string]: number } = {};
  const seen = new Set<string>();
  let n = 0;
  for (const raw of citations) {
    const text = raw?.trim();
    if (!text || seen.has(normalize(text))) continue;
    seen.add(normalize(text));
    n++;
    const id = `llac-${n}`;
    const title = labels.get(normalize(text)) ?? LEGAL_NOTE;
    groups.set(title, [...(groups.get(title) ?? []), { id, text }]);
    chunkMap[id] = text;
    chunkIndexMap[id] = n;
  }

  const docs = Array.from(groups.entries()).map(([title, chunks], i) => ({
    id: -(i + 1), // not a DAVE document
    external: true,
    title,
    preview: '',
    chunks: chunks.map((c) => ({
      id: c.id,
      text: c.text,
      distance: 0,
      metadata: { doc_id: `llac-doc-${i + 1}`, chunk_size: c.text.length },
    })),
    full_docs: false,
  }));

  return { docs, chunkMap, chunkIndexMap };
}

/** LLAC's knowledge-graph triples as one line each. */
export function formatTriples(triples: LlacTriple[] = [], max = 25): string[] {
  const lines = triples
    .filter((t) => t.subject && t.object)
    .map((t) => [t.subject, t.predicate, t.object].filter(Boolean).join(' → '));
  return Array.from(new Set(lines)).slice(0, max);
}

/** The text to show for a response of POST /api/advisor/ask. */
export function llacAnswerText(res: LlacAnswer): string {
  if (res.answer?.trim()) return res.answer.trim();
  if (res.error) return `LLAC could not answer: ${res.error}`;
  return 'LLAC returned an empty answer.';
}

// ─────────────────────────────────────────────────────────────────────────────
// LLAC as a source of the agent modes (lib/llacSearch.ts)
// ─────────────────────────────────────────────────────────────────────────────

const REGULATION_PREFIX = 'LLAC · ';

/**
 * LLAC passages as documents the agents can fuse and cite, one per regulation
 * article. Ids depend on the text only, so repeated searches don't duplicate.
 */
export function passagesToDocuments(passages: LlacPassage[], hash: (text: string) => string) {
  const docs = new Map<string, ReturnType<typeof regulationDoc>>();
  passages.forEach((p, rank) => {
    const text = p.text?.trim();
    if (!text) return;
    const label =
      [p.regulation?.replace(/_/g, ' '), p.article].filter(Boolean).join(' · ') || LEGAL_NOTE;
    const doc = docs.get(label) ?? regulationDoc(label);
    docs.set(label, doc);
    const id = `llac:${hash(text)}`;
    if (doc.chunks.some((c) => c.id === id)) return;
    doc.chunks.push({
      id,
      text,
      distance: rank, // LLAC returns them best first
      metadata: { doc_id: doc.id, chunk_size: text.length },
    });
  });
  return Array.from(docs.values());
}

function regulationDoc(label: string) {
  return {
    id: `llac:${label}`,
    external: true,
    title: `${REGULATION_PREFIX}${label}`,
    preview: '',
    chunks: [] as {
      id: string;
      text: string;
      distance: number;
      metadata: { doc_id: string; chunk_size: number };
    }[],
  };
}

/** True when the answer is written from a context holding LLAC passages. */
export function hasRegulationContext(context: string): boolean {
  return context.includes(`<document name="${REGULATION_PREFIX}`);
}

/**
 * The writer's instructions for such a context. They replace the archive-only
 * grounding and scope rules, under which a model refuses to apply a law to the
 * documents because no passage does it already.
 */
export const REGULATION_ANSWER_RULES = `The context holds two kinds of <document> blocks:
- blocks whose name starts with "LLAC ·" are EU regulation text, looked up for this question;
- all other blocks are excerpts of the user's own documents. "This collection", "these data" or "these documents" in the question mean them.

Your task is to answer the question by applying the regulation to those documents. This is in scope: never reply that the question cannot be answered or is not about the documents. Accept assumptions stated in the question (for example that the documents are not public).
Applying a cited rule to what the documents contain, and saying what follows in practice, is expected: no passage will do it for you.
When the question asks for compliance, permitted uses or sharing, write:
1. **The data**: what personal data the documents hold and about whom (named people and their roles, offences, trials, victims, health, political affiliation...), citing the documents;
2. **Obligations**: for each legal issue that data raises, a short heading, the rule (cited), what it means for these documents, and the concrete action to take;
3. **Allowed / not allowed / only under conditions**: a table or three lists;
4. **Sharing with third parties**: the steps in order, when asked;
5. **To verify**: what the retrieved passages do not settle.
For a narrower question, answer it directly in the same spirit.
The regulation passages are single sentences by design. Start directly with the answer: no preamble about their quality, the premise or what cannot be done; open points belong under "To verify" only.
Rules and article numbers must come from the "LLAC ·" blocks: if you rely on anything else, list it under "To verify" and say it is not in the retrieved text. Ignore passages that do not bear on the question. Be specific to these documents; no generic filler.`;

export const REGULATIONS = ['GDPR', 'EU AI Act', 'Data Act', 'Data Governance Act'];

export type RegulationPlan = {
  dataFound: string[];
  queries: { query: string; regulation: string }[];
};

/** Drops empty and repeated lookups and caps them; never leaves none. */
export function cleanPlan(
  plan: { dataFound?: string[]; queries?: { query?: string; regulation?: string }[] },
  fallbackQuery: string,
  max: number
): RegulationPlan {
  const seen = new Set<string>();
  const queries: RegulationPlan['queries'] = [];
  for (const q of plan.queries ?? []) {
    const query = q.query?.trim();
    const regulation = q.regulation?.trim() || 'GDPR';
    const key = `${regulation}|${query}`.toLowerCase();
    if (!query || seen.has(key) || queries.length >= max) continue;
    seen.add(key);
    queries.push({ query, regulation });
  }
  if (!queries.length) queries.push({ query: fallbackQuery, regulation: 'GDPR' });
  return { dataFound: (plan.dataFound ?? []).map((d) => d.trim()).filter(Boolean), queries };
}
