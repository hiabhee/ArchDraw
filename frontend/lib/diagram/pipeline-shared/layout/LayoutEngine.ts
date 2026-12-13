/** Dagre `rankdir` values (TB, not Mermaid's TD). See `Direction` for the RF/Mermaid form. */
export type RankDirection = 'TB' | 'BT' | 'LR' | 'RL';

import {
  DEFAULT_NODE_WIDTH,
  DEFAULT_NODE_HEIGHT,
  SUBGRAPH_PADDING_X,
  SUBGRAPH_PADDING_TOP,
  SUBGRAPH_PADDING_BOTTOM,
} from './layoutConstants';

export { DEFAULT_NODE_WIDTH, DEFAULT_NODE_HEIGHT };

export interface LayoutNode {
  id: string;
  label?: string;
  serviceType?: string;
  width: number;
  height: number;
  parentId?: string;
  isGroup?: boolean;
  direction?: RankDirection;
}

export type LayoutEdgeImportance = 'primary' | 'secondary' | 'supporting' | 'diagnostic' | 'optional';
export type LayoutFlowRole = 'main' | 'branch' | 'feedback' | 'supporting';

export interface LayoutEdge {
  id: string;
  source: string;
  target: string;
  /** Optional label — the engine reserves rank space for its pill. */
  label?: string;
  /** Existing relationship semantics from the Mermaid / React Flow pipeline. */
  importance?: LayoutEdgeImportance;
  flowRole?: LayoutFlowRole;
  importanceSource?: 'explicit' | 'inferred';
  flowRoleSource?: 'explicit' | 'inferred';
  flowRoleConfidence?: number;
  connectionType?: string;
  sourceServiceType?: string;
  targetServiceType?: string;
}

export interface AggregatedLayoutEdge extends LayoutEdge {
  width: number;
  height: number;
  weight: number;
}

export interface LayoutOptions {
  nodeSep?: number;
  rankSep?: number;
  /** Override rank spacing inside groups when labels need more room. */
  groupRankSep?: number;
  /** Clearance for infrastructure cards placed next to their dependencies. */
  infrastructureGap?: number;
  marginX?: number;
  marginY?: number;
  padding?: number;
  paddingTop?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  paddingRight?: number;
  /** Top-level groups are flow stages: keep them in rank order (no sidecar lanes). */
  flowAreas?: boolean;
  /** Place branches around the most connected component instead of in rank columns (falls back when there is no hub). */
  zones?: boolean;
  /**
   * `false` skips the settle passes (symmetry, even columns, column order): the raw
   * Dagre layout, much faster, for callers that only need its size and shape.
   */
  settle?: boolean;
}

export interface LayoutParams {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  direction: RankDirection;
  options?: LayoutOptions;
}

export interface PositionedNode extends LayoutNode {
  x: number;
  y: number;
}

export interface PositionedEdge extends LayoutEdge {
  points?: Array<{ x: number; y: number }>;
}

export interface LayoutResult {
  nodes: PositionedNode[];
  edges: PositionedEdge[];
  warnings: string[];
}

export interface LayoutEngine {
  readonly name: string;
  layout(params: LayoutParams): Promise<LayoutResult>;
  isAvailable(): boolean;
}

/**
 * Canonical compound-graph spacing — flow-first, generous air.
 * Tuned for fixed-grid nodes (160/200/240×100) with balanced separation so
 * ranks read as distinct columns/rows and edges have room to route without
 * crossing. History: tight (50/60,120,32) packed nodes and hid label space;
 * generous (150/180,240,80) sprawled small diagrams. This middle ground keeps
 * 2-node demos compact while giving 10-15 node architectures clear flow,
 * still centering mirrored sub-trees (e.g. Leader → 2 Followers).
 */
/** From this many nodes the density bump is skipped (fit-to-screen text size matters more). */
const LARGE_GRAPH_NODES = 20;

export function defaultCompoundLayoutOptions(
  direction: RankDirection,
  density?: { edgeCount?: number; nodeCount?: number },
): LayoutOptions {
  const isVertical = direction === 'TB' || direction === 'BT';
  const base: LayoutOptions = {
    nodeSep: isVertical ? 140 : 160,
    rankSep: 220,
    marginX: 48,
    marginY: 48,
    // Group padding must match the subgraph sizer exactly (layoutConstants) so
    // the container dagre reserves is the container that gets drawn.
    paddingLeft: SUBGRAPH_PADDING_X,
    paddingRight: SUBGRAPH_PADDING_X,
    paddingTop: SUBGRAPH_PADDING_TOP,
    paddingBottom: SUBGRAPH_PADDING_BOTTOM,
  };

  // Adaptive density bump — adds air for crowded graphs (e.g. >10 edges) where
  // flat 170/110 would still feel tangled. Keeps base values stable for sparse
  // diagrams (tests, landing demo) but expands for URL-shortener / video-stream
  // style dense graphs. Capped to avoid sprawling extreme inputs.
  const edgeCount = density?.edgeCount ?? 0;
  const nodeCount = density?.nodeCount ?? 0;
  // Density trigger: either many edges or high edge-to-node ratio (>1.6 signals web)
  const densityScore = Math.max(edgeCount, Math.round((edgeCount / Math.max(1, nodeCount)) * 10));
  const effectiveCount = edgeCount > 10 || densityScore > 16 ? edgeCount : 0;
  if (nodeCount >= LARGE_GRAPH_NODES) {
    // Big graphs already sprawl: extra air per edge only shrinks them on screen.
  } else if (effectiveCount > 10) {
    const extraEdges = effectiveCount - 10;
    const nodeExtra = Math.min(30, extraEdges * 6);
    const rankExtra = Math.min(60, extraEdges * 10);
    base.nodeSep = (base.nodeSep ?? 0) + nodeExtra;
    base.rankSep = (base.rankSep ?? 0) + rankExtra;
  } else if (edgeCount > 6) {
    // Mild bump for moderate density (7-10 edges) – keeps legacy behavior but softer
    const extraEdges = edgeCount - 6;
    const nodeExtra = Math.min(20, extraEdges * 5);
    const rankExtra = Math.min(30, extraEdges * 7);
    base.nodeSep = (base.nodeSep ?? 0) + nodeExtra;
    base.rankSep = (base.rankSep ?? 0) + rankExtra;
  }

  return base;
}

/**
 * Rough edge-label pill size so dagre reserves rank space for it. Mirrors the
 * counter-scaled label sizing in `lib/diagram/edges/edgeLabelLayout.ts` (worst-case 1.5x
 * CSS size) without importing canvas-only modules into the engine.
 * Updated for larger readable labels (precision 10.5px / brutal 11px).
 *
 * Lives here (not in a single engine) so the flat compound path AND the
 * two-phase compound path reserve label space identically — otherwise grouped
 * diagrams, which take the two-phase path, would pack ranks as if labels had
 * zero size and drop labels onto nodes.
 */
/** Label pills are reserved at their CSS size; the old 1.5x worst case doubled rank gaps on labelled graphs. */
const LABEL_RESERVE_SCALE = 1;
/** Room along the flow for the arrowhead and its handle (about 24px) and a visible stretch of line either side of the pill. */
const LABEL_ALONG_CLEARANCE = 56;

export function estimateEdgeLabelSize(label: string | undefined): { width: number; height: number } {
  if (!label) return { width: 0, height: 0 };
  // Reserve for the larger brutal pill (worst case): 6.2px per char + 16 padding, 15px height, 1.5x counter-scale
  const cssWidth = Math.max(38, label.length * 6.2 + 16);
  return { width: cssWidth * LABEL_RESERVE_SCALE, height: 15 * LABEL_RESERVE_SCALE };
}

const IMPORTANCE_WEIGHT: Record<LayoutEdgeImportance, number> = {
  primary: 5,
  secondary: 3,
  supporting: 1.5,
  diagnostic: 0.5,
  optional: 0.25,
};

const CORE_SERVICE_TYPES = new Set([
  'actor', 'client', 'mobile', 'load-balancer', 'gateway', 'api-gateway',
  'service', 'function', 'container', 'compute', 'application', 'api',
]);
const INFRASTRUCTURE_SERVICE_TYPES = new Set([
  'database', 'cache', 'queue', 'broker', 'message-broker', 'event-bus', 'storage',
  'external-service', 'observability', 'monitoring',
]);
const RETURN_EDGE_LABEL = /\b(return(?:s|ed)?|response|responds|reply|ack(?:nowledg(?:e|ment))?|callback|sends back|confirms)\b/i;

export function isCoreServiceType(serviceType?: string): boolean {
  return CORE_SERVICE_TYPES.has(serviceType?.toLowerCase() ?? '');
}

export function isInfrastructureServiceType(serviceType?: string): boolean {
  return INFRASTRUCTURE_SERVICE_TYPES.has(serviceType?.toLowerCase() ?? '');
}

/**
 * Layout priority is deliberately separate from visual styling. It controls
 * which relationships establish ranks when a graph contains feedback loops,
 * and how strongly a candidate layout is judged on crossings.
 */
export function getLayoutEdgeWeight(edge: LayoutEdge): number {
  // A caller-declared feedback edge (e.g. back to an earlier stage) never
  // ranks, whatever importance the classifier inferred for it.
  if (edge.flowRole === 'feedback' && edge.flowRoleSource === 'explicit' && edge.importanceSource !== 'explicit') {
    return IMPORTANCE_WEIGHT.diagnostic;
  }
  // A primary relationship is semantic backbone intent. Infrastructure and
  // async metadata describe transport, not a reason to demote that intent.
  if (edge.importance === 'primary') return IMPORTANCE_WEIGHT.primary;
  if (edge.flowRole === 'main') return IMPORTANCE_WEIGHT.primary;
  if (edge.flowRole === 'branch') return IMPORTANCE_WEIGHT.secondary;
  if (edge.flowRole === 'feedback') return IMPORTANCE_WEIGHT.diagnostic;
  if (RETURN_EDGE_LABEL.test(edge.label ?? '')) return IMPORTANCE_WEIGHT.diagnostic;

  let weight = IMPORTANCE_WEIGHT[edge.importance ?? 'secondary'] ?? IMPORTANCE_WEIGHT.secondary;
  const sourceType = edge.sourceServiceType?.toLowerCase();
  const targetType = edge.targetServiceType?.toLowerCase();

  // Service-to-service calls usually form the readable request path. The
  // generation classifier labels many of these as generic secondary links.
  if (
    sourceType && targetType &&
    isCoreServiceType(sourceType) && isCoreServiceType(targetType) &&
    edge.importance !== 'diagnostic' && edge.importance !== 'optional'
  ) {
    weight = Math.max(weight, 4.5);
  }

  // Infrastructure and asynchronous links should remain visible, but should
  // not pull the business-flow nodes into extra ranks or long detours.
  if (
    isInfrastructureServiceType(sourceType) ||
    isInfrastructureServiceType(targetType) ||
    ['async', 'event', 'stream', 'publish', 'consume'].includes(edge.connectionType?.toLowerCase() ?? '')
  ) {
    weight = Math.min(weight, 1.5);
  }

  return weight;
}

/**
 * Combine parallel relationships into one Dagre constraint while reserving room for every label.
 * Parallel labels sit side by side across the flow, so across the flow their sizes add up and
 * along the flow only the widest counts. Left to right, the flow runs along x: summing label
 * widths there reserved 450px of empty rank gap for five stacked labels.
 */
export function aggregateLayoutEdges(edges: LayoutEdge[], direction: RankDirection = 'TB'): AggregatedLayoutEdge[] {
  const horizontal = direction === 'LR' || direction === 'RL';
  const pairs = new Map<string, AggregatedLayoutEdge>();
  for (const edge of edges) {
    if (!edge.source || !edge.target || edge.source === edge.target) continue;
    const key = `${edge.source}\u0000${edge.target}`;
    const labelSize = estimateEdgeLabelSize(edge.label);
    const weight = getLayoutEdgeWeight(edge);
    const previous = pairs.get(key);
    if (previous) {
      if (horizontal) {
        previous.width = Math.max(previous.width, labelSize.width);
        previous.height += labelSize.height + (previous.height > 0 && labelSize.height > 0 ? 8 : 0);
      } else {
        previous.width += labelSize.width + (previous.width > 0 && labelSize.width > 0 ? 12 : 0);
        previous.height = Math.max(previous.height, labelSize.height);
      }
      previous.weight = Math.max(previous.weight, weight);
    } else {
      pairs.set(key, { ...edge, width: labelSize.width, height: labelSize.height, weight });
    }
  }
  // A label also needs the arrowhead and a margin on both sides of the pill: reserving
  // only the pill left labels touching the marker on a short edge.
  return [...pairs.values()].map(edge => {
    if (edge.width <= 0 && edge.height <= 0) return edge;
    return horizontal
      ? { ...edge, width: edge.width + LABEL_ALONG_CLEARANCE }
      : { ...edge, height: edge.height + LABEL_ALONG_CLEARANCE };
  });
}

/**
 * Keep every relationship in the returned diagram, but use a priority ordered
 * acyclic subset for Dagre ranks. Feedback and low-priority links that would
 * close a cycle still render; they simply cannot distort the main flow.
 */
export function selectAcyclicLayoutEdges(
  edges: AggregatedLayoutEdge[],
  _direction?: RankDirection,
  _nodeOrder: string[] = [],
): AggregatedLayoutEdge[] {
  const ordered = [...edges].sort((a, b) => {
    const weightDelta = b.weight - a.weight;
    if (weightDelta !== 0) return weightDelta;
    return a.source.localeCompare(b.source) || a.target.localeCompare(b.target) || a.id.localeCompare(b.id);
  });
  const outgoing = new Map<string, Set<string>>();
  const selected: AggregatedLayoutEdge[] = [];

  const reaches = (start: string, goal: string): boolean => {
    const pending = [start];
    const visited = new Set<string>();
    while (pending.length > 0) {
      const current = pending.pop()!;
      if (current === goal) return true;
      if (visited.has(current)) continue;
      visited.add(current);
      for (const next of outgoing.get(current) ?? []) pending.push(next);
    }
    return false;
  };

  const dropped: AggregatedLayoutEdge[] = [];
  for (const edge of ordered) {
    if (reaches(edge.target, edge.source)) {
      dropped.push(edge);
      continue;
    }
    const targets = outgoing.get(edge.source) ?? new Set<string>();
    targets.add(edge.target);
    outgoing.set(edge.source, targets);
    selected.push(edge);
  }

  // A request and its reply (A to B and B to A) are drawn as two parallel edges, each with its
  // own label, but only one of them ranks. Top down, the two labels sit on two close vertical
  // lines and have to stack along them, so the gap between the ranks must hold both: the reply's
  // label is added to the request's. (Left to right they sit on two separate horizontal lines
  // and need no extra length.)
  const vertical = _direction === 'TB' || _direction === 'BT' || _direction === undefined;
  if (vertical) {
    const byPair = new Map(selected.map(edge => [`${edge.source}\u0000${edge.target}`, edge]));
    for (const edge of dropped) {
      const kept = byPair.get(`${edge.target}\u0000${edge.source}`);
      if (!kept || edge.height <= 0) continue;
      const replyLabel = Math.max(0, edge.height - LABEL_ALONG_CLEARANCE);
      // The reply's pill plus room to keep it clear of the request's pill and of its own arrowhead.
      if (replyLabel > 0) kept.height += replyLabel + LABEL_ALONG_CLEARANCE / 2;
    }
  }

  return selected;
}
