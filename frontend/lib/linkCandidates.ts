// Links of an annotation: candidates to choose from, at most one of them chosen.
// A link is identified by its URL.

export type Link = { url: string; title: string };

/** One candidate per URL, the first one listed */
export const uniqueByUrl = <T extends Link>(candidates: T[]) =>
  candidates.filter(
    (c, i) => candidates.findIndex((other) => other.url === c.url) === i
  );

/** Put a new candidate at the top; one with the same URL is replaced */
export const addCandidate = <T extends Link>(candidates: T[], added: T) =>
  uniqueByUrl([added, ...candidates]);

/**
 * The link after clicking a candidate: clicking the chosen one removes the
 * link, and the annotation is then named by its own text again
 */
export const toggleLink = (
  current: Link,
  clicked: Link,
  mention: string
): Link =>
  current.url === clicked.url
    ? { url: '', title: mention }
    : { url: clicked.url, title: clicked.title };
