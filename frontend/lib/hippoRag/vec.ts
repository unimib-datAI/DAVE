// Small dense-vector helpers shared by graph building and retrieval.
//
// The trick used everywhere: normalize each vector to length 1 ONCE, and then
// cosine similarity between two vectors is just their dot product - a cheap
// loop, which matters when comparing thousands of vectors.

/** Scales a vector to length 1 (a zero vector is returned unchanged). */
export function normalizeVec(v: number[]): Float32Array {
  let norm = 0;
  for (let i = 0; i < v.length; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / norm;
  return out;
}

/**
 * Dot product. For vectors normalized with normalizeVec this IS the cosine
 * similarity (1 = same direction, 0 = unrelated). If lengths differ, only the
 * common prefix is compared.
 */
export function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}
