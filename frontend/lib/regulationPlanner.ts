// Turns "what does the law say about these documents?" into the legal lookups to
// run in LLAC: the archive passages show what data is at stake, and each issue
// that raises becomes one abstract query, free of names and case details (a
// regulation's text only matches generic legal wording).

import { z } from 'zod';
import type { AgentLLM } from './agentCore';
import { REGULATIONS, cleanPlan, type RegulationPlan } from './llacUtils';

const envInt = (name: string, fallback: number) => {
  const n = parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const PlanSchema = z.object({
  dataFound: z.array(z.string()).catch([]),
  queries: z.array(z.object({ query: z.string(), regulation: z.string().catch('GDPR') })).catch([]),
});

export async function planRegulationQueries(params: {
  llm: AgentLLM;
  question: string;
  /** The analyzer's single lookup: the fallback when planning fails. */
  fallbackQuery: string;
  /** Archive passages retrieved for the question. */
  evidence: string[];
}): Promise<RegulationPlan> {
  const max = envInt('LLAC_MAX_QUERIES', 7);
  const system = `You plan lookups in the text of EU law to answer a question about a set of documents.
First read the document excerpts and note which kinds of data and which circumstances matter legally, for example: names and other identifiers of private people; health or injury data; political opinions, religion or other special categories; criminal offences, convictions, suspects and trial records; victims, witnesses, minors, deceased people; public officials; data already published; historical, journalistic, research or archiving purposes.
Then write one lookup per legal issue that those findings and the question raise. Consider: whether the law applies, lawful basis, special categories, criminal-offence data, principles (purpose, minimisation, accuracy, storage), information duties and data subject rights and their exemptions, archiving / research / freedom of expression, security and anonymisation, disclosure to third parties, transfers outside the EU. Keep only the ones that matter here.
Rules for each query:
- English, generic legal wording as the regulation itself would put it, e.g. "processing of personal data relating to criminal convictions and offences"
- one issue per query; no names of people, places, organisations or events
- regulation: one of ${REGULATIONS.join(', ')}. Personal data questions are GDPR; use another only when the question or the data is really about its subject.
At most ${max} queries, the most important first.
Return ONLY JSON: {"dataFound": ["<kind of data or circumstance seen in the excerpts>"], "queries": [{"query": "...", "regulation": "GDPR"}]}`;

  const plan = await params.llm.askJSON({
    agent: 'RegulationPlanner',
    system,
    user: `Question: ${params.question}\n\nDocument excerpts:\n${
      params.evidence.length ? params.evidence.join('\n---\n') : '(none retrieved)'
    }`,
    schema: PlanSchema,
    fallback: { dataFound: [], queries: [] },
    maxTokens: envInt('AGENT_JSON_MAX_TOKENS', 4000),
  });
  return cleanPlan(plan, params.fallbackQuery, max);
}
