type Mention = { id: number };
type Cluster = { id: number; mentions: Mention[] };

/**
 * Mentions that changed cluster, comparing the lists as the user left them with
 * the clusters they started from: a mention dragged away and back did not move.
 */
export const getClusterMoves = (
  source: Cluster,
  destination: Cluster,
  sourceIds: number[],
  destinationIds: number[]
) => ({
  toDestination: source.mentions
    .map((m) => m.id)
    .filter((id) => destinationIds.includes(id)),
  toSource: destination.mentions
    .map((m) => m.id)
    .filter((id) => sourceIds.includes(id)),
});

/**
 * Move mentions between two clusters, in place
 */
export const moveMentions = (
  source: Cluster,
  destination: Cluster,
  toDestination: number[],
  toSource: number[]
) => {
  const leaving = source.mentions.filter((m) => toDestination.includes(m.id));
  const arriving = destination.mentions.filter((m) => toSource.includes(m.id));
  source.mentions = source.mentions
    .filter((m) => !toDestination.includes(m.id))
    .concat(arriving);
  destination.mentions = destination.mentions
    .filter((m) => !toSource.includes(m.id))
    .concat(leaving);
};
