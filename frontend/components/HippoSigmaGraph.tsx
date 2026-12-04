// The actual Sigma.js graph (WebGL). Client-only: loaded through the dynamic
// wrapper in HippoGraphCanvas.tsx, never rendered on the server.
//
// Why Sigma instead of a force-directed canvas: it draws with WebGL (smooth
// with thousands of nodes) and, above all, it decides which labels fit - a
// label is only drawn if it does not collide with a bigger one, which is what
// keeps a dense graph readable.
//
// Pipeline: build a graphology graph from the nodes/links -> compute a
// ForceAtlas2 layout (once, up front) -> hand it to Sigma. Hover or select a
// node and everything not connected to it fades out.

import Graph from 'graphology';
import forceAtlas2 from 'graphology-layout-forceatlas2';
import Sigma from 'sigma';
import { useEffect, useRef } from 'react';
import { colorForType } from './graphColors';
import type { HippoGraphLink, HippoGraphNode } from '@/server/routers/hippo';
import { useText } from '@/components/TranslationProvider';

// Edges are drawn faint on purpose: hundreds of dark lines are what turns a
// graph into a hairball. A node's own edges become visible when it is hovered
// or selected (see the reducers below).
const EDGE_COLORS: Record<HippoGraphLink['kind'], string> = {
  fact: '#cfd3d8',
  synonym: '#f0b4b5',
  contains: '#eceef1',
};
const DIMMED = '#e8eaed';

// On-screen node size (pixels): hubs are bigger, but capped, so they do not
// swallow their neighbours. Passages are small dots.
function nodeSize(n: HippoGraphNode): number {
  return n.kind === 'passage' ? 2 : Math.min(3 + Math.sqrt(n.degree) * 1.1, 11);
}

type Props = {
  nodes: HippoGraphNode[];
  links: HippoGraphLink[];
  selectedId?: string | null;
  onSelect: (node: HippoGraphNode | null) => void;
};

export default function HippoSigmaGraph({ nodes, links, selectedId, onSelect }: Props) {
  const tu = useText('ui');
  const container = useRef<HTMLDivElement>(null);
  const sigmaRef = useRef<Sigma | null>(null);
  // Mutable view state read by Sigma's reducers (see below). Kept in a ref so
  // hovering does not rebuild the graph - it only asks Sigma to redraw.
  const view = useRef<{ hovered: string | null; selected: string | null }>({
    hovered: null,
    selected: selectedId ?? null,
  });
  // Latest callback, so the effect below does not depend on its identity.
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // Build the graph, lay it out and create the Sigma renderer. Runs again only
  // when the data changes.
  useEffect(() => {
    if (!container.current) return;

    const byId = new Map(nodes.map((n) => [n.id, n]));
    const graph = new Graph({ type: 'undirected', multi: false });

    // Start from random positions spread over a disc (ForceAtlas2 needs them
    // distinct); the layout below does the real work.
    const spread = Math.sqrt(nodes.length) * 8;
    for (const n of nodes) {
      const angle = Math.random() * 2 * Math.PI;
      const radius = Math.sqrt(Math.random()) * spread;
      graph.addNode(n.id, {
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
        size: nodeSize(n),
        // Passage labels are long text excerpts: show them on hover only.
        label: n.kind === 'passage' ? null : n.label,
        color: n.kind === 'passage' ? '#b8bcc4' : colorForType(n.entityType),
        zIndex: n.kind === 'passage' ? 0 : 1,
      });
    }
    for (const l of links) {
      if (!graph.hasNode(l.source) || !graph.hasNode(l.target)) continue;
      if (l.source === l.target || graph.hasEdge(l.source, l.target)) continue;
      graph.addEdge(l.source, l.target, {
        size: l.kind === 'fact' ? 0.5 + Math.min(l.weight, 5) / 5 : 0.4,
        color: EDGE_COLORS[l.kind],
        weight: l.weight,
      });
    }

    // ForceAtlas2: connected nodes attract, all nodes repel, so communities
    // separate. The library's own inferred settings (scaled to the graph size)
    // are used on purpose: hand-tuned values (log-linear mode, weaker gravity,
    // heavier damping...) were measured to be MUCH worse - clusters stayed
    // blended into one blob. Barnes-Hut keeps big graphs fast; fewer iterations
    // on big graphs bound the (synchronous) layout time.
    if (graph.order > 1) {
      forceAtlas2.assign(graph, {
        iterations: graph.order > 800 ? 150 : graph.order > 300 ? 250 : 400,
        settings: {
          ...forceAtlas2.inferSettings(graph),
          barnesHutOptimize: graph.order > 200,
        },
      });
    }

    const sigma = new Sigma(graph, container.current, {
      // Labels: Sigma only draws a label if it fits without colliding with a
      // more important one. The size threshold means small nodes get labelled
      // only once you zoom in enough to make them large on screen.
      labelDensity: 0.6,
      labelGridCellSize: 120,
      labelRenderedSizeThreshold: 9,
      labelSize: 12,
      labelFont: 'sans-serif',
      labelColor: { color: '#222' },
      renderEdgeLabels: false,
      hideEdgesOnMove: graph.size > 3000,
      zIndex: true,
      minCameraRatio: 0.05,
      maxCameraRatio: 20,
      // Hover/selection focus: everything not connected to the active node is
      // dimmed and its edges hidden; the node and its neighbours stay vivid
      // and always show their labels.
      nodeReducer: (node, data) => {
        const active = view.current.hovered ?? view.current.selected;
        // No focus, or the selected node is not in the drawn graph (it was
        // chosen from the side panel and is filtered out / not loaded).
        if (!active || !graph.hasNode(active)) return data;
        if (node === active) {
          return { ...data, highlighted: true, forceLabel: true, zIndex: 2 };
        }
        if (graph.areNeighbors(node, active)) {
          return { ...data, forceLabel: true, zIndex: 2 };
        }
        return { ...data, color: DIMMED, label: null, zIndex: 0 };
      },
      edgeReducer: (edge, data) => {
        const active = view.current.hovered ?? view.current.selected;
        if (!active || !graph.hasNode(active)) return data;
        // The focused node's own edges are drawn dark and thick; all others vanish.
        return graph.hasExtremity(edge, active)
          ? { ...data, color: '#5f6368', size: Math.max(data.size ?? 1, 1.4), zIndex: 2 }
          : { ...data, hidden: true };
      },
    });
    sigmaRef.current = sigma;

    sigma.on('clickNode', ({ node }) => onSelectRef.current(byId.get(node) ?? null));
    sigma.on('clickStage', () => onSelectRef.current(null));
    sigma.on('enterNode', ({ node }) => {
      view.current.hovered = node;
      if (container.current) container.current.style.cursor = 'pointer';
      sigma.refresh();
    });
    sigma.on('leaveNode', () => {
      view.current.hovered = null;
      if (container.current) container.current.style.cursor = 'default';
      sigma.refresh();
    });

    return () => {
      sigma.kill();
      sigmaRef.current = null;
    };
  }, [nodes, links]);

  // The side panel selected (or cleared) a node: re-focus without rebuilding.
  useEffect(() => {
    view.current.selected = selectedId ?? null;
    sigmaRef.current?.refresh();
  }, [selectedId]);

  const camera = () => sigmaRef.current?.getCamera();
  const btn: React.CSSProperties = {
    width: 28,
    height: 28,
    border: '1px solid #ccc',
    borderRadius: 4,
    background: 'rgba(255,255,255,0.9)',
    cursor: 'pointer',
    fontSize: 16,
    lineHeight: '24px',
  };

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div ref={container} style={{ width: '100%', height: '100%' }} />
      <div style={{ position: 'absolute', right: 8, top: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <button type="button" style={btn} aria-label={tu('zoomIn')} onClick={() => camera()?.animatedZoom({ duration: 250 })}>+</button>
        <button type="button" style={btn} aria-label={tu('zoomOut')} onClick={() => camera()?.animatedUnzoom({ duration: 250 })}>−</button>
        <button type="button" style={btn} aria-label={tu('fitToScreen')} onClick={() => camera()?.animatedReset({ duration: 300 })}>⤢</button>
      </div>
    </div>
  );
}
