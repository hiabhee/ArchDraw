import type { Edge, Node } from 'reactflow';
import { findNodeCollisions } from '../geometry/diagramGeometry';
import { layoutDiagramViaMermaid, type LayoutDirection } from '../mermaid/relayout';
import { ensureSubgraphBoundsContainChildren } from '../mermaid/recomputeSubgraphBounds';
import type { NodeIconMode } from '../nodes/nodeIconVisibility';
import { getEffectiveNodeDimensions } from '../nodes/shapeNodeDimensions';

// The inline widget and SVG renderer both display icons, even when the editor hides them.
export const MCP_STUDIO = { renderStyleId: 'studio-minimal', iconMode: 'all' } as const;

/** Saved diagrams created before direction was included in preview links. */
function inferDirection(nodes: Node[], edges: Edge[], iconMode: NodeIconMode): LayoutDirection {
  const cards = new Map(nodes.map(node => [node.id, { ...node, ...getEffectiveNodeDimensions(node, MCP_STUDIO.renderStyleId, iconMode) }]));
  let down = 0;
  let right = 0;
  for (const edge of edges) {
    const source = cards.get(edge.source);
    const target = cards.get(edge.target);
    if (!source || !target || source.parentNode !== target.parentNode) continue;
    const dx = target.position.x - source.position.x - source.width;
    const dy = target.position.y - source.position.y - source.height;
    if (dy >= -2 && dx < 0) down++;
    if (dx >= -2 && dy < 0) right++;
  }
  return down > right ? 'TD' : 'LR';
}

// Expanding a stale group can cover a neighbour even when no two cards touch.
// Compare siblings in their common coordinate space, never a child with its ancestor.
function frameCollisions(nodes: Node[], iconMode: NodeIconMode) {
  const boxes = nodes.filter(node => ['shapeNode', 'systemNode', 'groupNode'].includes(node.type ?? ''))
    .map(node => ({ ...node, ...getEffectiveNodeDimensions(node, MCP_STUDIO.renderStyleId, iconMode) }));
  const pairs: string[][] = [];
  for (const frame of boxes) {
    if (frame.type !== 'groupNode') continue;
    for (const other of boxes) {
      if (other.parentNode !== frame.parentNode || (other.type === 'groupNode' && other.id <= frame.id)) continue;
      if (frame.position.x < other.position.x + other.width && other.position.x < frame.position.x + frame.width
        && frame.position.y < other.position.y + other.height && other.position.y < frame.position.y + frame.height) {
        pairs.push([frame.id, other.id]);
      }
    }
  }
  return pairs;
}

/** Open a saved MCP graph using the dimensions the Studio cards actually render. */
export async function recoverMcpLayout(nodes: Node[], edges: Edge[], requestedDirection?: string | null, iconMode: NodeIconMode = MCP_STUDIO.iconMode) {
  const studio = { ...MCP_STUDIO, iconMode };
  const direction = requestedDirection === 'TD' || requestedDirection === 'LR'
    ? requestedDirection : inferDirection(nodes, edges, iconMode);
  const containedNodes = ensureSubgraphBoundsContainChildren(nodes, MCP_STUDIO.renderStyleId, iconMode);
  if (!findNodeCollisions(containedNodes, studio).length && !frameCollisions(containedNodes, iconMode).length) return { nodes: containedNodes, direction };

  const candidate = await layoutDiagramViaMermaid(containedNodes, edges, direction, {
    ...studio, layoutProfile: 'studio-minimal', foldLongFlows: false, mixGroupDirections: false,
  });
  const fitted = ensureSubgraphBoundsContainChildren(candidate.nodes, MCP_STUDIO.renderStyleId, iconMode);
  if (!candidate.success || fitted.length !== containedNodes.length || findNodeCollisions(fitted, studio).length || frameCollisions(fitted, iconMode).length) {
    return { nodes: containedNodes, direction };
  }
  return { nodes: fitted, direction };
}

export async function prepareMcpResult(nodes: Node[], edges: Edge[], direction?: LayoutDirection) {
  const recovered = await recoverMcpLayout(nodes, edges, direction);
  return { ...recovered, collisions: frameCollisions(recovered.nodes, MCP_STUDIO.iconMode).concat(findNodeCollisions(recovered.nodes, MCP_STUDIO).flatMap(issue =>
    issue.code === 'NODE_COLLISION' ? [[issue.nodeId, issue.otherNodeId]] : [],
  )) };
}
