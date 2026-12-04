// Colour of an entity type in the graph view. In its own file (no Sigma
// import) so the server-rendered page and legend can use it without loading
// the WebGL library.

const PALETTE = [
  '#4e79a7', '#f28e2b', '#e15759', '#76b7b2', '#59a14f',
  '#edc948', '#b07aa1', '#ff9da7', '#9c755f', '#86bcb6',
];

/** Stable colour for an entity type (same type = same colour everywhere). */
export function colorForType(type?: string): string {
  if (!type) return '#8a8f98';
  let h = 0;
  for (let i = 0; i < type.length; i++) h = (h * 31 + type.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
