// Personalized PageRank (PPR) over an undirected weighted graph - the
// retrieval engine of HippoRAG.
//
// Intuition: imagine a random walker that starts on the nodes the query
// activates (entities matched from facts, plus passages that look similar).
// At every step it either follows an edge (heavier edges are more likely) or,
// with probability 1 - damping, jumps back to one of its starting nodes. After
// many steps, the share of time spent on each node is its score. Passages
// connected - through shared entities - to SEVERAL of the query's entities get
// visited a lot, so they outrank passages that only look similar to the query.
// That is how the graph answers questions that need combining several
// documents ("multi-hop").
//
// Pure math: no database, no LLM, easy to unit test.

/** An undirected edge between node indexes `a` and `b` with weight `w` (> 0). */
export type PprEdge = { a: number; b: number; w: number };

export type PprOptions = {
  /** Probability of following an edge instead of jumping back to the seeds. */
  damping?: number;
  /** Maximum number of power-iteration steps. */
  iterations?: number;
  /** Stop early once the scores change less than this (L1 distance) per step. */
  tolerance?: number;
};

/**
 * Computes the PPR score of every node by power iteration.
 *
 * @param n      number of nodes (indexed 0..n-1)
 * @param edges  undirected weighted edges
 * @param reset  personalization vector: where the walker (re)starts, one value
 *               per node. Does not need to sum to 1 (it is normalized here).
 * @returns      one score per node, summing to 1. All zeros if `reset` is
 *               empty (nothing to start from).
 */
export function personalizedPageRank(
  n: number,
  edges: PprEdge[],
  reset: Float64Array,
  { damping = 0.5, iterations = 100, tolerance = 1e-8 }: PprOptions = {}
): Float64Array {
  // Normalize the starting distribution so it sums to 1.
  let resetSum = 0;
  for (let i = 0; i < n; i++) resetSum += reset[i];
  const r = new Float64Array(n);
  if (resetSum <= 0) return r;
  for (let i = 0; i < n; i++) r[i] = reset[i] / resetSum;

  // Build the adjacency in CSR form (compressed sparse rows): the neighbours
  // of node u are targets[offsets[u] .. offsets[u+1]), with matching weights.
  // Far smaller and faster than a per-node array of arrays on a big graph.
  // Each undirected edge is stored in both directions. `degree[u]` is the sum
  // of u's edge weights, used to split u's score among its neighbours.
  const degree = new Float64Array(n);
  for (const { a, b, w } of edges) {
    degree[a] += w;
    degree[b] += w;
  }
  const offsets = new Int32Array(n + 1); // prefix sums of the neighbour counts
  const counts = new Int32Array(n);
  for (const { a, b } of edges) {
    counts[a]++;
    counts[b]++;
  }
  for (let i = 0; i < n; i++) offsets[i + 1] = offsets[i] + counts[i];
  const targets = new Int32Array(offsets[n]);
  const weights = new Float64Array(offsets[n]);
  const cursor = offsets.slice(0, n); // next free slot per node while filling
  for (const { a, b, w } of edges) {
    targets[cursor[a]] = b;
    weights[cursor[a]++] = w;
    targets[cursor[b]] = a;
    weights[cursor[b]++] = w;
  }

  // `p` = current scores. Start from the restart distribution and repeat:
  //   p_next[v] = damping * (score arriving from neighbours) + restart share.
  let p: Float64Array = r.slice();
  for (let it = 0; it < iterations; it++) {
    const next = new Float64Array(n);
    let dangling = 0;
    for (let u = 0; u < n; u++) {
      if (p[u] === 0) continue;
      // An isolated node has nowhere to send its score: collect it, and give
      // it back to the restart nodes below so no probability is lost.
      if (degree[u] === 0) {
        dangling += p[u];
        continue;
      }
      // Send u's score to each neighbour in proportion to the edge weight.
      const share = p[u] / degree[u];
      for (let k = offsets[u]; k < offsets[u + 1]; k++) {
        next[targets[k]] += share * weights[k];
      }
    }
    // Combine the walk with the random restart, and measure how much changed.
    let diff = 0;
    for (let i = 0; i < n; i++) {
      // Mass stuck on isolated nodes goes back to the seeds.
      const v = damping * next[i] + (1 - damping + damping * dangling) * r[i];
      diff += Math.abs(v - p[i]);
      next[i] = v;
    }
    p = next;
    if (diff < tolerance) break; // converged: more iterations change nothing
  }
  return p;
}
