// De-duplication of extracted relations (facts).
//
// The LLM stage produces many redundant facts:
//  - the same relation in several passages (overlapping chunks, the same
//    thing said again in another document);
//  - the same relation worded differently ("is the CEO of" / "CEO of" /
//    "serves as CEO of").
// Left alone, each copy becomes its own embedded fact row (cost, and the
// top-k facts of a query fill up with near-copies) and inflates the weight of
// the edge between the two entities.
//
// mergeFacts() collapses them into ONE fact per (subject, object, meaning)
// that remembers every passage supporting it, so the support count is kept
// (it becomes the edge weight) while the graph and the embedding work shrink.
//
// It is cheap: facts are grouped by their (subject, object) pair first and
// predicates are only compared inside a group - groups are tiny, so the cost
// is linear in the number of facts, with no embeddings and no LLM involved.
//
// Pure functions: no database, easy to unit test.

export type RawFact = {
  subject: string; // entity node keys
  object: string;
  subjectLabel: string;
  objectLabel: string;
  predicate: string; // as written by the model
  passageKey: string;
};

export type MergedFact = {
  subject: string;
  object: string;
  subjectLabel: string;
  objectLabel: string;
  /** The wording kept for display and embedding: the most supported variant. */
  predicate: string;
  /** Every wording that was merged into this fact (includes `predicate`). */
  variants: string[];
  /** Passages that state this fact; its length is the fact's support. */
  passageKeys: string[];
};

// Words ignored when comparing two predicates: articles and auxiliaries
// (English + Italian, accents stripped), plus "of"/"di". Deliberately NOT
// including "by", "from", "to"...: "founded" and "founded by" point in
// opposite directions and must stay different.
const IGNORED = new Set([
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'has', 'have', 'had',
  'the', 'a', 'an', 'of',
  'e', 'sono', 'era', 'erano', 'ha', 'hanno', 'il', 'lo', 'la', 'i', 'gli',
  'le', 'un', 'uno', 'una', 'di',
]);
// A predicate with one of these means the opposite of one without it, so two
// predicates never merge if only one of them has a negation.
const NEGATIONS = new Set(['not', 'no', 'never', 'non', 'mai', 'senza']);
// "by" (passive voice) reverses who does what: "A founded B" vs "A was
// founded by B". Two predicates never merge if only one of them has it.
const PASSIVE = new Set(['by', 'da', 'dal', 'dalla', 'dai', 'dalle', 'dagli']);

// Anything that is not a letter, digit or space (RegExp() because the `u` flag
// literal is rejected by the project's ES5 type-check target).
const NON_WORD = new RegExp('[^\\p{L}\\p{N}\\s]', 'gu');

/** Lower-case words of a predicate, accents and punctuation removed. */
export function predicateTokens(predicate: string): string[] {
  return predicate
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(NON_WORD, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * The words of a predicate that carry meaning (articles/auxiliaries removed).
 * Empty for a predicate like "is" or "has" - a relation that says nothing.
 */
export function contentWords(predicate: string): string[] {
  return predicateTokens(predicate).filter((t) => !IGNORED.has(t));
}

/** The words that carry the meaning (ignorable words removed). */
function contentSet(tokens: string[]): Set<string> {
  const content = tokens.filter((t) => !IGNORED.has(t));
  return new Set(content.length > 0 ? content : tokens);
}

/**
 * Canonical key of a predicate: two predicates with the same key mean the same
 * thing for sure ("is the CEO of" and "CEO of" -> "ceo").
 */
export function predicateKey(predicate: string): string {
  return Array.from(contentSet(predicateTokens(predicate))).sort().join(' ');
}

/**
 * Do two predicates (already reduced to content-word sets) say the same thing?
 * Yes when they share most of their words, or one is the other plus at most
 * two extra words ("acquired" / "acquired in 2019"). Conservative on purpose:
 * wrongly merging two different relations loses information, while keeping a
 * paraphrase costs only a little redundancy.
 */
function similar(a: Set<string>, b: Set<string>): boolean {
  const negA = Array.from(a).some((t) => NEGATIONS.has(t));
  const negB = Array.from(b).some((t) => NEGATIONS.has(t));
  if (negA !== negB) return false;
  const passA = Array.from(a).some((t) => PASSIVE.has(t));
  const passB = Array.from(b).some((t) => PASSIVE.has(t));
  if (passA !== passB) return false;
  let inter = 0;
  a.forEach((t) => b.has(t) && inter++);
  if (inter === 0) return false;
  const union = a.size + b.size - inter;
  if (inter / union >= 0.6) return true; // Jaccard overlap
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  return inter === small.size && large.size - small.size <= 2; // subset + <= 2 extra words
}

/**
 * Collapses redundant facts. Order of the input does not matter; the output is
 * sorted by support (most repeated first).
 */
export function mergeFacts(raw: RawFact[]): MergedFact[] {
  // 1. Group by the directed (subject, object) pair: only predicates between
  //    the same two entities in the same direction can be duplicates.
  const groups = new Map<string, RawFact[]>();
  for (const f of raw) {
    const id = `${f.subject}\u0000${f.object}`;
    const list = groups.get(id);
    if (list) list.push(f);
    else groups.set(id, [f]);
  }

  const out: MergedFact[] = [];
  groups.forEach((facts) => {
    // 2. Exact merge: same canonical predicate key.
    type Bucket = {
      key: string;
      content: Set<string>;
      wordings: Map<string, number>; // original wording -> times seen
      passages: Set<string>;
    };
    const buckets = new Map<string, Bucket>();
    for (const f of facts) {
      const key = predicateKey(f.predicate);
      let b = buckets.get(key);
      if (!b) {
        b = {
          key,
          content: contentSet(predicateTokens(f.predicate)),
          wordings: new Map(),
          passages: new Set(),
        };
        buckets.set(key, b);
      }
      b.wordings.set(f.predicate, (b.wordings.get(f.predicate) ?? 0) + 1);
      b.passages.add(f.passageKey);
    }

    // 3. Paraphrase merge: most supported buckets first, each later bucket joins
    //    the first cluster it is similar to (the cluster's lead stays the
    //    best-supported wording).
    const ordered = Array.from(buckets.values()).sort(
      (x, y) => y.passages.size - x.passages.size || x.key.length - y.key.length
    );
    const clusters: Bucket[][] = [];
    for (const b of ordered) {
      const home = clusters.find((c) => similar(c[0].content, b.content));
      if (home) home.push(b);
      else clusters.push([b]);
    }

    const first = facts[0];
    for (const cluster of clusters) {
      const wordings = new Map<string, number>();
      const passages = new Set<string>();
      for (const b of cluster) {
        b.wordings.forEach((n, w) => wordings.set(w, (wordings.get(w) ?? 0) + n));
        b.passages.forEach((p) => passages.add(p));
      }
      // Display wording: the most frequent, shorter wins ties.
      const variants = Array.from(wordings.entries()).sort(
        (x, y) => y[1] - x[1] || x[0].length - y[0].length
      );
      out.push({
        subject: first.subject,
        object: first.object,
        subjectLabel: first.subjectLabel,
        objectLabel: first.objectLabel,
        predicate: variants[0][0],
        variants: variants.map(([w]) => w),
        passageKeys: Array.from(passages),
      });
    }
  });

  return out.sort((a, b) => b.passageKeys.length - a.passageKeys.length);
}
