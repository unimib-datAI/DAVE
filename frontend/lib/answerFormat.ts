// Answer-type conditioning, shared by the server-side chat modes (multi-agent,
// tool agent, quick answer).
//
// Benchmarks showed answers that were grounded but long: "When did X start
// broadcasting?" answered with a paragraph about the network, while the
// expected answer was "1940". The question's expected answer type (a date, a
// name, yes/no, a clause...) is classified by an LLM call the mode already
// makes, and the writer is told to lead with the shortest answer of that type,
// then add only the support it needs.
//
// Dependency-free so it is unit-testable (lib/tests/answerFormat.unit.ts).

export const ANSWER_TYPES = [
  'date',
  'number',
  'entity',
  'yes_no',
  'span',
  'list',
  'explanation',
  'summary',
] as const;

export type AnswerType = (typeof ANSWER_TYPES)[number];

/** Short description of each type, for the classifier prompts. */
export const ANSWER_TYPE_GUIDE = `"date": a date, year or period ("when..."); "number": an amount, count, percentage or duration ("how much/many/long..."); "entity": a name of a person, organisation, place, law, document... ("who/which/where..."); "yes_no": whether something is true or present ("does/is/can..."); "span": a specific clause, sentence, definition or provision to quote or paraphrase ("what does the contract say about...", "what is the governing law"); "list": several items ("which are all the...", "list..."); "explanation": a reason, process or comparison that needs a few sentences ("why/how...", "compare..."); "summary": an overview of a document or topic`;

/** Normalizes whatever the model returned to an AnswerType ('explanation' when unknown). */
export function parseAnswerType(value: unknown): AnswerType {
  if (typeof value !== 'string') return 'explanation';
  const v = value.trim().toLowerCase().replace(/[\s/-]+/g, '_');
  if ((ANSWER_TYPES as readonly string[]).includes(v)) return v as AnswerType;
  if (v === 'yes' || v === 'no' || v === 'boolean' || v === 'yesno') return 'yes_no';
  if (v === 'name' || v === 'person' || v === 'place' || v === 'organization') return 'entity';
  if (v === 'quantity' || v === 'amount') return 'number';
  if (v === 'clause' || v === 'quote' || v === 'definition') return 'span';
  return 'explanation';
}

const SHORT_TYPES: AnswerType[] = ['date', 'number', 'entity', 'yes_no', 'span'];

/** True for the types whose answer is one short fact. */
export const isShortAnswerType = (type: AnswerType | undefined): boolean =>
  !!type && SHORT_TYPES.includes(type);

/**
 * The writer's instructions on the shape of the answer. `undefined` (type
 * unknown) asks the writer to judge it from the question.
 */
export function answerFormatInstruction(type: AnswerType | undefined): string {
  const lead =
    'Start with the direct answer to the question, in its first sentence, in the shortest form that fully answers it.';
  switch (type) {
    case 'date':
      return `${lead} The question asks for a DATE or period: give it first ("1940.", "From 1 March 2015."), then at most two short sentences of supporting detail. Do not narrate unrelated background.`;
    case 'number':
      return `${lead} The question asks for a NUMBER (amount, count, percentage, duration): give it first, with its unit, then at most two short sentences of supporting detail.`;
    case 'entity':
      return `${lead} The question asks for a NAME (person, organisation, place, document, law...): give the name first, exactly as the source writes it, then at most two short sentences of supporting detail.`;
    case 'yes_no':
      return `${lead} The question is a YES/NO question: start with "Yes" or "No" (or "Sì"/"No" in Italian), or say it cannot be determined from the context, then justify it in one to three sentences.`;
    case 'span':
      return `${lead} The question asks what a document SAYS about something (a clause, provision, definition): state its content first, quoting the decisive words of the source when they are short, then add only the conditions or exceptions that change its meaning.`;
    case 'list':
      return `${lead} The question asks for SEVERAL ITEMS: open with one short sentence that answers it as a whole, then a bullet list with one item per line. Each item starts with the item in bold (the person, organisation, clause, date...), followed by one or two sentences saying what the sources say about it that matters to the question: who or what it is, how it is related to what was asked (the relationship, role, event, when and where), with its citations. Never list bare names. When the sources give a lot about an item, keep the most relevant facts; when they give almost nothing, say only what they do say.`;
    case 'summary':
      return 'The question asks for a SUMMARY or overview: give a short opening sentence with the gist, then a well-structured summary (bullet points or short paragraphs) covering the main points.';
    case 'explanation':
      return `${lead} Then explain, concisely and well-structured (bullet points or numbered lists when they help), only as much as the question needs.`;
    default:
      return `${lead} When the question asks for a single fact (a date, number, name, yes/no or one clause), give that fact first and keep the rest to one to three short sentences; when it asks for an explanation, list or summary, structure it concisely, and give every listed item one or two sentences of what the sources say about it, never a bare name.`;
  }
}
