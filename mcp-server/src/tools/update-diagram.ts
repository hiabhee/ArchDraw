import type { ReactFlowNode, ReactFlowEdge } from '../types/index.js';
import type { UpdateDiagramInput } from '../lib/schema.js';
import { diagramPipeline } from '../lib/diagram-pipeline.js';
import { getDiagramState } from '../lib/diagram-state.js';
import { validateGraph } from './validate-diagram.js';
import { fetchWithTimeout, getApiBase } from '../lib/http.js';
import {
  TIER_COLORS,
  COMM_COLORS,
  TIER_X_POSITIONS_LR,
  DEFAULT_NODE_HEIGHT,
  DEFAULT_GROUP_WIDTH,
  DEFAULT_GROUP_HEIGHT,
  type CommStyle,
} from '../lib/constants.js';

const VERTICAL_GAP = 80;

function tierOf(node: ReactFlowNode): string {
  const tier = (node.data?.tier || node.data?.layer || 'compute').toLowerCase();
  return tier;
}

/** Find a non-colliding spot for a new node below the existing nodes of its tier. */
function findPlacement(nodes: ReactFlowNode[], tier: string): { x: number; y: number } {
  const sameTier = nodes.filter(n => !n.parentNode && tierOf(n) === tier);
  if (sameTier.length === 0) {
    return { x: TIER_X_POSITIONS_LR[tier as keyof typeof TIER_X_POSITIONS_LR] ?? 50, y: 80 };
  }
  const maxBottom = Math.max(...sameTier.map(n => n.position.y + (n.height || DEFAULT_NODE_HEIGHT)));
  const x = sameTier[0].position.x;
  return { x, y: maxBottom + VERTICAL_GAP };
}

function buildEdge(edge: {
  source: string;
  target: string;
  communicationType?: string;
  label?: string;
  pathType?: string;
}, id: string): ReactFlowEdge {
  const commType = (edge.communicationType || 'sync') as keyof typeof COMM_COLORS;
  const commStyle: CommStyle = COMM_COLORS[commType] || COMM_COLORS.sync;
  const label = edge.label || '';
  const pathType = edge.pathType || 'smooth';

  return {
    id,
    source: edge.source,
    target: edge.target,
    type: 'simpleFloating',
    animated: commStyle.animated,
    label,
    labelShowBg: true,
    labelBgPadding: [8, 4] as [number, number],
    labelBgBorderRadius: 4,
    labelBgStyle: { fill: '#1e1e2e', fillOpacity: 0.9 },
    labelStyle: { fontSize: 10, fontWeight: 600, fill: '#e2e8f0' },
    style: {
      stroke: commStyle.color,
      strokeWidth: 2,
      strokeDasharray: commStyle.dash,
    },
    markerEnd: { type: 'arrowclosed' as string, color: commStyle.color },
    data: {
      communicationType: commType as 'sync' | 'async' | 'stream' | 'event' | 'dep',
      pathType: pathType as ReactFlowEdge['data']['pathType'],
      label,
    },
  };
}

export async function updateDiagram(input: UpdateDiagramInput, workingSession?: string): Promise<{
  success: boolean;
  nodes: ReactFlowNode[];
  edges: ReactFlowEdge[];
  message: string;
  changes: {
    nodesAdded: number;
    nodesRemoved: number;
    nodesUpdated: number;
    edgesAdded: number;
    edgesRemoved: number;
    nodesRepositioned: number;
  };
  sessionId?: string;
  diagramUrl?: string;
  shareUrl?: string;
  error?: string;
}> {
  const state = getDiagramState(workingSession);

  if (state.nodes.length === 0 && state.edges.length === 0) {
    return {
      success: false,
      nodes: [],
      edges: [],
      message: '',
      changes: { nodesAdded: 0, nodesRemoved: 0, nodesUpdated: 0, edgesAdded: 0, edgesRemoved: 0, nodesRepositioned: 0 },
      error: 'No diagram exists. Call generate_diagram first.',
    };
  }

  const changes = { nodesAdded: 0, nodesRemoved: 0, nodesUpdated: 0, edgesAdded: 0, edgesRemoved: 0, nodesRepositioned: 0 };

  let nodes = state.nodes.map(n => ({
    ...n,
    position: { ...n.position },
    data: { ...n.data },
  }));
  let edges = state.edges.map(e => ({ ...e }));

  if (input.removeNodeIds && input.removeNodeIds.length > 0) {
    const removeSet = new Set(input.removeNodeIds);
    nodes = nodes.filter(n => !removeSet.has(n.id));
    edges = edges.filter(e => !removeSet.has(e.source) && !removeSet.has(e.target));
    changes.nodesRemoved = input.removeNodeIds.length;
    changes.edgesRemoved = state.edges.length - edges.length;
  }

  if (input.removeEdgeIds && input.removeEdgeIds.length > 0) {
    const removeSet = new Set(input.removeEdgeIds);
    edges = edges.filter(e => !removeSet.has(e.id));
    changes.edgesRemoved += input.removeEdgeIds.length;
  }

  if (input.addNodes && input.addNodes.length > 0) {
    const existingIds = new Set(nodes.map(node => node.id));
    const addedIds = new Set<string>();
    for (const node of input.addNodes) {
      if (existingIds.has(node.id) || addedIds.has(node.id)) {
        return { success: false, nodes: state.nodes, edges: state.edges, message: '', changes, error: `Node id "${node.id}" already exists.` };
      }
      addedIds.add(node.id);
    }
    for (const node of input.addNodes) {
      const tier = (node.tier || 'compute').toLowerCase();
      const isGroup = node.isGroup === true;
      const siblings = nodes.filter(n => n.parentNode === node.parentId);
      const placement = node.parentId
        ? { x: 28, y: siblings.reduce((bottom, n) => Math.max(bottom, n.position.y + (n.height ?? DEFAULT_NODE_HEIGHT) + VERTICAL_GAP), 48) }
        : findPlacement(nodes, tier);
      const size = diagramPipeline?.mcpCardSize(node.label, node.subtitle);

      nodes.push({
        id: node.id,
        type: isGroup ? 'groupNode' : 'systemNode',
        position: placement,
        data: {
          label: node.label,
          icon: node.icon || (isGroup ? 'layers' : 'box'),
          layer: tier as ReactFlowNode['data']['layer'],
          tier: tier as ReactFlowNode['data']['tier'],
          tierColor: node.tierColor || TIER_COLORS[tier as keyof typeof TIER_COLORS] || TIER_COLORS.compute,
          accentColor: node.accentColor,
          subtitle: node.subtitle,
          status: node.status,
          isGroup,
          parentId: node.parentId,
          groupColor: node.groupColor,
        },
        width: isGroup ? (node.width || DEFAULT_GROUP_WIDTH) : (size?.width ?? node.width ?? 300),
        height: isGroup ? (node.height || DEFAULT_GROUP_HEIGHT) : (size?.height ?? node.height ?? DEFAULT_NODE_HEIGHT),
        zIndex: isGroup ? 0 : 1,
        ...(node.parentId ? { parentNode: node.parentId } : {}),
      });
    }
    changes.nodesAdded = input.addNodes.length;
    changes.nodesRepositioned += input.addNodes.length;
  }

  if (input.updateNodes && input.updateNodes.length > 0) {
    for (const update of input.updateNodes) {
      const node = nodes.find(n => n.id === update.id);
      if (node) {
        if (update.label !== undefined) node.data.label = update.label;
        if (update.subtitle !== undefined) node.data.subtitle = update.subtitle;
        if (update.icon !== undefined) node.data.icon = update.icon;
        if (update.accentColor !== undefined) node.data.accentColor = update.accentColor;
        if (update.status !== undefined) node.data.status = update.status;
        if (update.tier) {
          node.data.layer = update.tier as ReactFlowNode['data']['layer'];
          node.data.tier = update.tier as ReactFlowNode['data']['tier'];
          node.data.tierColor = update.tierColor || TIER_COLORS[update.tier as keyof typeof TIER_COLORS] || TIER_COLORS.compute;
        } else if (update.tierColor) {
          node.data.tierColor = update.tierColor;
        }
        changes.nodesUpdated++;
      }
    }
  }

  if (input.addEdges && input.addEdges.length > 0) {
    let edgeIndex = edges.length;
    const newEdges: ReactFlowEdge[] = input.addEdges.map(edge => buildEdge(edge, `edge-${edgeIndex++}`));
    edges = [...edges, ...newEdges];
    changes.edgesAdded = input.addEdges.length;
  }

  const validation = validateGraph(nodes, edges);
  const errors = validation.issues.filter(issue => issue.severity === 'error');
  if (errors.length > 0) {
    return {
      success: false,
      nodes: state.nodes,
      edges: state.edges,
      message: '',
      changes: { nodesAdded: 0, nodesRemoved: 0, nodesUpdated: 0, edgesAdded: 0, edgesRemoved: 0, nodesRepositioned: 0 },
      error: `Update rejected: ${errors.map(issue => issue.message).join(' ')}`,
    };
  }

  // Keep manual whiteboards intact. Pure architecture additions need ranks from their new edges.
  if (diagramPipeline && changes.nodesAdded && nodes.every(n => ['shapeNode', 'systemNode', 'groupNode'].includes(n.type))) {
    try {
      const laid = await diagramPipeline.layoutMcpGraph(nodes, edges, state.direction ?? 'LR');
      nodes = laid.nodes;
      edges = laid.edges;
    } catch {
      return { success: false, nodes: state.nodes, edges: state.edges, message: '', changes, error: 'Layout failed. The existing diagram was left unchanged.' };
    }
  }

  let sessionId: string | undefined;
  let diagramUrl: string | undefined;

  // A published canvas is updated in place using its capability token and
  // optimistic revision. Local-only diagrams never leave this MCP process.
  const API_BASE = getApiBase();
  if (API_BASE && state.sessionId && state.updateToken) {
    try {
    const saveResponse = await fetchWithTimeout(`${API_BASE}/api/diagram/load`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'mcp-update',
        sessionId: state.sessionId,
        updateToken: state.updateToken,
        expectedRevision: input.expectedRevision ?? state.revision,
        nodes,
        edges,
      }),
    });
    if (saveResponse.ok) {
      const saveData = await saveResponse.json() as { sessionId: string; revision: number };
      sessionId = saveData.sessionId;
      const urlPath = `/editor?session=${saveData.sessionId}`;
      diagramUrl = `${API_BASE}${urlPath}`;
      state.revision = saveData.revision;
    } else {
      return { success: false, nodes: state.nodes, edges: state.edges, message: '', changes, error: 'Published diagram changed elsewhere or could not be updated. Reload it before trying again.' };
    }
    } catch {
      return { success: false, nodes: state.nodes, edges: state.edges, message: '', changes, error: 'Could not update the published diagram. Your local diagram was left unchanged.' };
    }
  }

  const changeSummary = [
    changes.nodesAdded > 0 ? `${changes.nodesAdded} node(s) added` : '',
    changes.nodesRemoved > 0 ? `${changes.nodesRemoved} node(s) removed` : '',
    changes.nodesUpdated > 0 ? `${changes.nodesUpdated} node(s) updated` : '',
    changes.edgesAdded > 0 ? `${changes.edgesAdded} edge(s) added` : '',
    changes.edgesRemoved > 0 ? `${changes.edgesRemoved} edge(s) removed` : '',
  ].filter(Boolean).join(', ');

  // Links are rendered first by the tool handler (formatPreviewLinks).
  return {
    success: true,
    nodes,
    edges,
    message: `Diagram updated. ${changeSummary}.`,
    changes,
    sessionId: sessionId || state.sessionId,
    diagramUrl,
    shareUrl: sessionId && API_BASE ? `${API_BASE}/share/${sessionId}` : undefined,
  };
}
