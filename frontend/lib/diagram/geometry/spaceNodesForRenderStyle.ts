import type { Node } from 'reactflow';
import { isGroupNode } from '@/lib/diagram/edges/edgeRouteBuilder';
import { ensureSubgraphBoundsContainChildren } from '@/lib/diagram/mermaid/recomputeSubgraphBounds';
import { isDecorNode } from '@/lib/diagram/nodes/infographicNodes';
import type { NodeIconMode } from '@/lib/diagram/nodes/nodeIconVisibility';
import { getEffectiveNodeDimensions } from '@/lib/diagram/nodes/shapeNodeDimensions';
import type { DiagramRenderStyleId } from '@/lib/theme/renderStyles';
import { nodeSize } from './nodeBox';

type Point = Node['position'];
type Box = Point & { width: number; height: number };
const CLEARANCE = 8;
// ShapeNode and the current and legacy SystemNode aliases in the canvas registry.
const STYLE_SIZED_TYPES = new Set([
  'shapeNode', 'systemNode', 'architectureNode', 'baseNode', 'databaseNode', 'cacheNode',
  'serviceNode', 'messageBrokerNode', 'customNode', 'custom',
]);

function overlaps(a: Box, b: Box, gap = 0): boolean {
  return a.x < b.x + b.width + gap && b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;
}

function closestClearPosition(box: Box, obstacles: Box[]): Point {
  // A clear slot on either axis starts at the boundary of an obstacle.
  const candidates = obstacles.flatMap(other => [
    { x: box.x, y: other.y + other.height + CLEARANCE },
    { x: other.x + other.width + CLEARANCE, y: box.y },
    { x: box.x, y: other.y - box.height - CLEARANCE },
    { x: other.x - box.width - CLEARANCE, y: box.y },
  ]);
  const distance = (p: Point) => Math.abs(p.x - box.x) + Math.abs(p.y - box.y);
  return candidates.sort((a, b) => distance(a) - distance(b))
    .find(position => !obstacles.some(other => overlaps({ ...box, ...position }, other, CLEARANCE))) ?? box;
}

/** Make room for new silhouettes while keeping the authored layout as close as possible. */
export function spaceNodesForRenderStyle(
  nodes: Node[],
  style: DiagramRenderStyleId,
  iconMode: NodeIconMode,
  previousStyle?: DiagramRenderStyleId,
): Node[] {
  if (previousStyle === style || nodes.length < 2) return nodes;

  const size = (node: Node, renderStyle?: DiagramRenderStyleId) =>
    renderStyle && node.type && STYLE_SIZED_TYPES.has(node.type)
      ? getEffectiveNodeDimensions(node, renderStyle, iconMode)
      : nodeSize(node);
  const oldBoxes = new Map(nodes.map(node => [node.id, { ...node.position, ...size(node, previousStyle) }]));
  const byId = new Map(nodes.map(node => [node.id, node]));
  const children = new Map<string | undefined, Node[]>();
  for (const node of nodes) {
    const parent = node.parentNode ?? (node as Node & { parentId?: string }).parentId;
    const parentId = parent && byId.has(parent) ? parent : undefined;
    const siblings = children.get(parentId) ?? [];
    siblings.push(node);
    children.set(parentId, siblings);
  }

  const updated = new Map<string, Node>();
  const box = (node: Node): Box => ({ ...node.position, ...size(node, style) });
  const needsRoom = (node: Node) => {
    const before = oldBoxes.get(node.id)!;
    const after = box(node);
    return after.width > before.width || after.height > before.height || node !== byId.get(node.id);
  };

  function settleSiblings(siblings: Node[]): Node[] {
    const fitted = siblings.map(node => {
      const members = children.get(node.id);
      if (!isGroupNode(node) || !members?.length) return node;
      const settled = settleSiblings(members);
      if (!settled.some(needsRoom)) return node;

      // Fit direct children first, so nested groups move as units in their parent.
      const [group, ...fittedChildren] = ensureSubgraphBoundsContainChildren([node, ...settled], style, iconMode);
      for (const child of fittedChildren) {
        const original = byId.get(child.id)!;
        if (child.position.x !== original.position.x || child.position.y !== original.position.y || updated.has(child.id)) {
          updated.set(child.id, child);
        }
      }
      const originalSize = nodeSize(node);
      return group.position.x === node.position.x && group.position.y === node.position.y &&
        group.width === originalSize.width && group.height === originalSize.height ? node : group;
    });

    // Earlier nodes anchor the layout. A stacked pair separates vertically and
    // a side-by-side pair horizontally whenever that is the shorter move.
    const placed: { id: string; bounds: Box; changed: boolean }[] = [];
    for (const node of fitted.filter(node => !node.hidden && !isDecorNode(node))
      .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)) {
      const bounds = box(node);
      const before = oldBoxes.get(node.id)!;
      const changed = needsRoom(node);
      const obstacles = placed.filter(other => !overlaps(before, oldBoxes.get(other.id)!));
      const needsSeparation = obstacles.some(other =>
        (changed || other.changed) && overlaps(bounds, other.bounds));
      const position = needsSeparation ? closestClearPosition(bounds, obstacles.map(other => other.bounds)) : node.position;
      const next = position === node.position ? node : { ...node, position };
      if (next !== byId.get(node.id)) updated.set(node.id, next);
      placed.push({ id: node.id, bounds: { ...bounds, ...position }, changed: changed || position !== node.position });
    }
    return fitted.map(node => updated.get(node.id) ?? node);
  }

  settleSiblings(children.get(undefined) ?? []);
  if (updated.size === 0) return nodes;
  // React Flow recalculates absolute coordinates from the new parent offsets.
  return nodes.map(node => {
    const next = updated.get(node.id) ?? node;
    return next.positionAbsolute === undefined ? next : { ...next, positionAbsolute: undefined };
  });
}
