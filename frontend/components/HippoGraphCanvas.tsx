// Entry point for the HippoRAG graph view (used by pages/collections/[id]/graph.tsx).
// The real work is in HippoSigmaGraph.tsx; this wrapper only loads it
// client-side, because Sigma needs WebGL and `window` and can't render on the
// server.

import dynamic from 'next/dynamic';

export { colorForType } from './graphColors';

export const HippoGraphCanvas = dynamic(() => import('./HippoSigmaGraph'), {
  ssr: false,
});
