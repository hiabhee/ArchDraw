import type { Edge, Node } from 'reactflow'
import { Position } from '@/lib/diagram/edges/edgePositions'
import { type ObstacleRect } from './obstacleRect'
import { getBoundaryAnchor, getEdgeShiftOffset, INCOMING_OUTGOING_GAP } from './simpleFloatingEdge'
import { getEffectiveNodeDimensions } from '@/lib/diagram/nodes/shapeNodeDimensions'
import type { NodeIconMode } from '@/lib/diagram/nodes/nodeIconVisibility'
import { getBidirectionalLaneOffset, hasReverseEdge, resolveBidirectionalFacingSides } from './handleSlotOrder'
import logger from '@/lib/logger'
import { buildSmoothStepSvg, getCollisionFreeWaypointsDetailed, segmentIntersectsRect } from './collisionFreeEdgePath'
import type { RoutePathOutcome } from './routing/waypoints'
import type { EdgePathInput } from '../geometry/geometryTypes'
import { buildEdgePathGeometry, type RenderedEdgePath } from './edgePathGeometry'
import {
  selectBestHandlerPair,
  scoreAllHandlerPairs,
  buildDefaultOrthogonalWaypoints,
  anchorOutsideBoundary,
  HANDLER_ENDPOINT_GAP,
  type HandlerRect,
  type HandlerPairScore,
} from './handlerPairScorer'

const FOREIGN_NODE_CLEARANCE = 50
const BIDIRECTIONAL_ROUTE_LANE_OFFSET = 24
// A direct edge may pass near a node without detouring around it. The larger
// clearance remains for deliberate reroutes; using it for a clear straight
// corridor creates conspicuous U-turns around nodes that the edge never hits.
const DIRECT_FOREIGN_NODE_CLEARANCE = 20

export interface EdgeRouteResult {
  sourcePosition: Position
  targetPosition: Position
  sourcePoint: { x: number; y: number }
  targetPoint: { x: number; y: number }
  waypoints: Array<{ x: number; y: number }>
  svgPath: string
  path: EdgePathInput
  renderedPath: RenderedEdgePath
  status: 'ok' | 'invalid' | 'failed'
  failureReason?: 'no-path-found' | 'search-budget-exceeded' | 'invalid-terminal'
  expandedStates?: number
  violations: Array<
    | { code: 'OBSTACLE_INTERSECTION'; obstacleId: string }
    | { code: 'TERMINAL_INTERSECTION'; nodeId: string }
    | { code: 'CUSTOM_PATH_INVALID' }
  >
}

function completeRoute<T extends Omit<EdgeRouteResult, 'path' | 'renderedPath' | 'status' | 'failureReason' | 'violations'>>(
  result: T,
  nodes: Node[],
  excludedNodeIds: Set<string>,
  borderRadius: number,
  terminals?: { source: ObstacleRect; target: ObstacleRect; preserveLane?: boolean },
  routeOutcome?: RoutePathOutcome,
): EdgeRouteResult {
  // The router starts above or below the card for clearance. Draw the
  // departure from the border so the vertical leg is visible at the card.
  if (terminals && (result.sourcePosition === Position.Top || result.sourcePosition === Position.Bottom) && result.waypoints.length >= 2) {
    const [anchor, next] = result.waypoints;
    const box = terminals.source;
    const top = result.sourcePosition === Position.Top;
    const start = { x: anchor.x, y: top ? box.y : box.y + box.h };
    const rise = (y: number) => (y - start.y) * (top ? -1 : 1);
    if (rise(anchor.y) > 0 && rise(anchor.y) <= 16) {
      const leavesVertically = Math.abs(next.x - anchor.x) < 0.01 && rise(next.y) > 0;
      // Established vertical runs already show the departure clearly.
      // Extend a short or tangential exit to make the rise visible.
      let points = result.waypoints;
      if (!leavesVertically || rise(next.y) - rise(anchor.y) <= 8) {
        points = [start, ...result.waypoints.slice(leavesVertically ? 1 : 0)];
      }

      // A tiny step between two horizontal runs just after a vertical
      // departure can usually be absorbed into that departure.
      const firstSideways = result.waypoints.findIndex(point => Math.abs(point.x - anchor.x) >= 0.01);
      const [elbow, jogStart, jogEnd, laneEnd] = firstSideways > 0
        ? result.waypoints.slice(firstSideways - 1, firstSideways + 3)
        : [];
      if (!terminals.preserveLane && elbow && jogStart && jogEnd && laneEnd
        && Math.abs(elbow.y - jogStart.y) < 0.01
        && Math.abs(jogStart.x - jogEnd.x) < 0.01
        && Math.abs(jogEnd.y - laneEnd.y) < 0.01
        && Math.abs(jogEnd.y - jogStart.y) > 0.01
        && Math.abs(jogEnd.y - jogStart.y) <= 8
        && Math.sign(jogStart.x - elbow.x) * Math.sign(laneEnd.x - jogEnd.x) > 0
        && rise(jogEnd.y) >= 8) {
        const simplified = [start, { x: start.x, y: jogEnd.y }, ...result.waypoints.slice(firstSideways + 2)];
        if (routeStatus(simplified, nodes, excludedNodeIds, terminals).status === 'ok') points = simplified;
      }
      if (points !== result.waypoints) result = { ...result, waypoints: points, sourcePoint: start };
    }
  }
  if (terminals && result.waypoints.length >= 2
    && (result.sourcePosition === Position.Left || result.sourcePosition === Position.Right)) {
    const [anchor, next] = result.waypoints;
    const left = result.sourcePosition === Position.Left;
    const x = left ? terminals.source.x : terminals.source.x + terminals.source.w;
    const gap = (anchor.x - x) * (left ? -1 : 1);
    if (gap > 0 && gap <= 16) {
      const start = { x, y: anchor.y };
      const normalLeg = Math.abs(next.y - anchor.y) < 0.01 && (next.x - anchor.x) * (left ? -1 : 1) > 0;
      const points = [start, ...result.waypoints.slice(normalLeg ? 1 : 0)];
      if (routeStatus(points, nodes, excludedNodeIds, terminals).status === 'ok') {
        result = { ...result, waypoints: points, sourcePoint: start };
      }
    }
  }
  // Route corridors terminate outside the card for clearance. Extend only the
  // final terminal leg to the visible border so the arrow never floats in air.
  if (terminals && result.waypoints.length >= 2) {
    const points = [...result.waypoints];
    const last = points[points.length - 1];
    const previous = points[points.length - 2];
    const box = terminals.target;
    const side = result.targetPosition;
    const tip = side === Position.Top ? { x: last.x, y: box.y }
      : side === Position.Bottom ? { x: last.x, y: box.y + box.h }
      : side === Position.Left ? { x: box.x, y: last.y }
      : { x: box.x + box.w, y: last.y };
    if (Math.hypot(tip.x - last.x, tip.y - last.y) <= 16) {
      const normalLeg = side === Position.Top || side === Position.Bottom
        ? Math.abs(previous.x - last.x) < 0.01 : Math.abs(previous.y - last.y) < 0.01;
      if (normalLeg) points[points.length - 1] = tip;
      else points.push(tip);
      if (routeStatus(points, nodes, excludedNodeIds, terminals).status === 'ok') {
        result = { ...result, waypoints: points, targetPoint: tip };
      }
    }
  }
  const validation = routeStatus(result.waypoints, nodes, excludedNodeIds, terminals)
  const obstacleViolations = (routeOutcome?.violatedObstacleIds ?? []).map(obstacleId => ({
    code: 'OBSTACLE_INTERSECTION' as const,
    obstacleId,
  }))
  const violations = [...validation.violations]
  for (const violation of obstacleViolations) {
    if (!violations.some(item => item.code === violation.code && item.obstacleId === violation.obstacleId)) violations.push(violation)
  }
  const routeFailed = routeOutcome?.status === 'no-path-found' || routeOutcome?.status === 'search-budget-exceeded' || routeOutcome?.status === 'invalid-terminal'
  let path: EdgePathInput
  if (result.svgPath.includes(' C ') && result.waypoints.length === 4) {
    path = {
      kind: 'cubic',
      start: result.waypoints[0],
      control1: result.waypoints[1],
      control2: result.waypoints[2],
      end: result.waypoints[3],
    }
  } else {
    path = { kind: 'orthogonal', waypoints: result.waypoints, cornerRadius: borderRadius }
  }
  const renderedPath = buildEdgePathGeometry(path)
  return {
    ...result,
    ...validation,
    status: routeFailed ? 'failed' : validation.status,
    failureReason: routeOutcome?.status === 'search-budget-exceeded' || routeOutcome?.status === 'no-path-found' || routeOutcome?.status === 'invalid-terminal'
      ? routeOutcome.status
      : validation.failureReason,
    violations,
    expandedStates: routeOutcome?.expandedStates ?? 0,
    path,
    renderedPath,
    svgPath: renderedPath.d,
  }
}

function routeStatus(
  waypoints: Array<{ x: number; y: number }>,
  nodes: Node[],
  excludedNodeIds: Set<string>,
  terminals?: { source: ObstacleRect; target: ObstacleRect },
): Pick<EdgeRouteResult, 'status' | 'failureReason' | 'violations'> {
  const violations: EdgeRouteResult['violations'] = []
  for (const node of nodes) {
    if (excludedNodeIds.has(node.id)) continue
    const rect = getNodeRect(node, nodes)
    for (let i = 1; i < waypoints.length; i++) {
      if (segmentIntersectsRect(
        waypoints[i - 1].x, waypoints[i - 1].y,
        waypoints[i].x, waypoints[i].y,
        rect.x, rect.y, rect.w, rect.h,
      )) {
        violations.push({ code: 'OBSTACLE_INTERSECTION', obstacleId: node.id })
        break
      }
    }
  }
  if (terminals && pathEntersTerminalInterior(waypoints, terminals.source, terminals.target)) {
    violations.push({ code: 'TERMINAL_INTERSECTION', nodeId: [...excludedNodeIds][0] ?? '' })
  }
  return violations.length
    ? { status: 'invalid', violations }
    : { status: 'ok', violations }
}

function buildCustomWaypointPath(
  sourcePoint: { x: number; y: number },
  targetPoint: { x: number; y: number },
  customWaypoints: Array<{ x: number; y: number }>,
  borderRadius: number = 24,
): { waypoints: Array<{ x: number; y: number }>; svgPath: string } {
  const allPoints = [
    sourcePoint,
    ...customWaypoints,
    targetPoint,
  ]
  const svgPath = buildSmoothStepSvg(allPoints, borderRadius)
  return { waypoints: allPoints, svgPath }
}

function isAxisAligned(
  a: { x: number; y: number },
  b: { x: number; y: number },
): boolean {
  return Math.abs(a.x - b.x) < 0.5 || Math.abs(a.y - b.y) < 0.5
}

/** A measured handle anchor is trustworthy only when it sits on the scored anchor. */
const HANDLE_ANCHOR_TOLERANCE = 6

const SIDE_CHANGE_STABILITY_BIAS = 8
const ROUTE_BEND_COST = 28

/**
 * True when the route reverses direction across a leg shorter than `maxLeg`
 * (e.g. up, 16px right, back down) — the corners round into a tight U that
 * reads as the edge overshooting its handle.
 */
export function hasHairpinTurn(points: ReadonlyArray<{ x: number; y: number }>, maxLeg: number): boolean {
  const dir = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
    x: Math.abs(b.x - a.x) < 0.5 ? 0 : Math.sign(b.x - a.x),
    y: Math.abs(b.y - a.y) < 0.5 ? 0 : Math.sign(b.y - a.y),
  })
  for (let i = 0; i + 3 < points.length; i++) {
    const u = dir(points[i], points[i + 1])
    const w = dir(points[i + 2], points[i + 3])
    if ((u.x || u.y) && u.x === -w.x && u.y === -w.y
      && Math.hypot(points[i + 2].x - points[i + 1].x, points[i + 2].y - points[i + 1].y) < maxLeg) {
      return true
    }
  }
  return false
}

function pointsNear(
  a: { x: number; y: number },
  b: { x: number; y: number },
  tolerance: number = HANDLE_ANCHOR_TOLERANCE,
): boolean {
  return Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) <= tolerance
}

/**
 * Without measured handles, a 2–7px diagonal reads as a slanted wire while the
 * midpoint stays inside both handle donuts. Measured anchors keep their center.
 */
function snapNearAlignedEndpoints(
  sh: { x: number; y: number },
  th: { x: number; y: number },
  sourcePosition: Position,
  targetPosition: Position,
): [{ x: number; y: number }, { x: number; y: number }] {
  const facingHorizontal =
    (sourcePosition === Position.Right && targetPosition === Position.Left && sh.x < th.x) ||
    (sourcePosition === Position.Left && targetPosition === Position.Right && sh.x > th.x)
  const facingVertical =
    (sourcePosition === Position.Bottom && targetPosition === Position.Top && sh.y < th.y) ||
    (sourcePosition === Position.Top && targetPosition === Position.Bottom && sh.y > th.y)
  if (facingHorizontal && Math.abs(sh.y - th.y) > 0.01 && Math.abs(sh.y - th.y) < 8) {
    const midY = (sh.y + th.y) / 2
    return [{ x: sh.x, y: midY }, { x: th.x, y: midY }]
  }
  if (facingVertical && Math.abs(sh.x - th.x) > 0.01 && Math.abs(sh.x - th.x) < 8) {
    const midX = (sh.x + th.x) / 2
    return [{ x: midX, y: sh.y }, { x: midX, y: th.y }]
  }
  return [sh, th]
}

/** Measured handle centers can refine clearance but cannot shift the side's slot. */
function applyMeasuredClearance(
  scored: { x: number; y: number },
  measured: { x: number; y: number } | undefined,
  side: Position,
): { x: number; y: number } {
  if (!measured || !pointsNear(measured, scored)) return scored;
  return side === Position.Left || side === Position.Right
    ? { x: measured.x, y: scored.y }
    : { x: scored.x, y: measured.y };
}

/**
 * Custom waypoints are persisted in absolute canvas coordinates. After a
 * node moves or its measured handle changes, an old first/last waypoint can
 * leave a diagonal terminal segment. That produces the hooked paths seen in
 * the editor, so let the normal router recover when the saved path is stale.
 */
function hasValidCustomWaypointPath(
  sourcePoint: { x: number; y: number },
  targetPoint: { x: number; y: number },
  sourcePosition: Position,
  targetPosition: Position,
  waypoints: Array<{ x: number; y: number }>,
): boolean {
  if (waypoints.length === 0) return false;
  const first = waypoints[0];
  const last = waypoints[waypoints.length - 1];
  const sourceTerminalAligned =
    sourcePosition === Position.Left || sourcePosition === Position.Right
      ? Math.abs(first.y - sourcePoint.y) < 0.5
      : Math.abs(first.x - sourcePoint.x) < 0.5;
  const targetTerminalAligned =
    targetPosition === Position.Left || targetPosition === Position.Right
      ? Math.abs(last.y - targetPoint.y) < 0.5
      : Math.abs(last.x - targetPoint.x) < 0.5;
  if (!sourceTerminalAligned || !targetTerminalAligned) return false;

  const points = [sourcePoint, ...waypoints, targetPoint];
  return points.every((point, index) => index === 0 || isAxisAligned(points[index - 1], point));
}

function getAbsolutePosition(node: Node, nodes: Node[]): { x: number; y: number } {
  let x = node.position?.x ?? 0
  let y = node.position?.y ?? 0
  let current = node
  const visited = new Set<string>([node.id])
  while (current.parentId || current.parentNode) {
    const pId = current.parentId || current.parentNode
    if (!pId || visited.has(pId)) break
    visited.add(pId)
    const parent = nodes.find(n => n.id === pId)
    if (!parent || !parent.position) break
    x += parent.position.x
    y += parent.position.y
    current = parent
  }
  return { x, y }
}

export function getNodeRect(node: Node, nodes: Node[], renderStyleId?: string, iconMode?: NodeIconMode): ObstacleRect {
  const pos = getAbsolutePosition(node, nodes)
  const { width: w, height: h } = getEffectiveNodeDimensions(node, renderStyleId, iconMode)
  return { x: pos.x, y: pos.y, w, h }
}

function __passable(a: string, b: string, nodes: Node[]): Set<string> {
  if (!process.env.EXP_GROUP_WALLS) return allGroupIds(nodes)
  const byId = new Map(nodes.map(n => [n.id, n]))
  const out = new Set<string>()
  for (const id of [a, b]) {
    let cur = byId.get(id); const seen = new Set<string>()
    while (cur && !seen.has(cur.id)) { seen.add(cur.id); const p = cur.parentId || (cur as Node & { parentNode?: string }).parentNode; if (!p) break; const parent = byId.get(p); if (!parent) break; if (isGroupNode(parent)) out.add(p); cur = parent }
  }
  return out
}

function allGroupIds(nodes: Node[]): Set<string> {
  return new Set(nodes.filter(isGroupNode).map(node => node.id))
}

export function isGroupNode(node: Node): boolean {
  return (
    node.type === 'groupNode' ||
    node.type === 'frameNode' ||
    node.type === 'group' ||
    node.type === 'demoGroup' ||
    node.data?.isGroup === true
  )
}

function sideToPosition(side: string | undefined): Position | undefined {
  if (side === 'left') return Position.Left
  if (side === 'right') return Position.Right
  if (side === 'top') return Position.Top
  if (side === 'bottom') return Position.Bottom
  return undefined
}

function buildBlockingNodeRects(
  nodes: Node[],
  excludedIds: Set<string>,
  passableGroupIds: Set<string> = new Set(),
  renderStyleId?: string,
  iconMode?: NodeIconMode,
): Map<string, { id: string; x: number; y: number; w: number; h: number }> {
  const nodeRects = new Map<string, { id: string; x: number; y: number; w: number; h: number }>()
  for (const node of nodes) {
    if (excludedIds.has(node.id)) continue
    if (isGroupNode(node)) {
      // Edges of a group (their endpoints live inside it) may pass through
      // that group, but must not slice through any other group's rectangle.
      if (passableGroupIds.has(node.id)) continue
    }
    const rect = getNodeRect(node, nodes, renderStyleId, iconMode)
    nodeRects.set(node.id, { id: node.id, ...rect })
  }
  return nodeRects
}

function pathCollidesWithRects(
  waypoints: Array<{ x: number; y: number }>,
  nodeRects: Map<string, { id: string; x: number; y: number; w: number; h: number }>,
  clearance: number = FOREIGN_NODE_CLEARANCE,
): boolean {
  for (let i = 0; i < waypoints.length - 1; i++) {
    for (const [, rect] of nodeRects) {
      const expanded = {
        x: rect.x - clearance,
        y: rect.y - clearance,
        w: rect.w + clearance * 2,
        h: rect.h + clearance * 2,
      }
      if (segmentIntersectsRect(
        waypoints[i].x,
        waypoints[i].y,
        waypoints[i + 1].x,
        waypoints[i + 1].y,
        expanded.x,
        expanded.y,
        expanded.w,
        expanded.h
      )) {
        return true
      }
    }
  }
  return false
}

/**
 * True if the orthogonal path clips the interior of source or target.
 * Endpoints sit outside the node, so a correct path must never enter either.
 */
function pathEntersTerminalInterior(
  waypoints: Array<{ x: number; y: number }>,
  sourceRect: ObstacleRect,
  targetRect: ObstacleRect,
): boolean {
  const pad = 2
  const shrink = (r: ObstacleRect) => ({
    x: r.x + pad,
    y: r.y + pad,
    w: Math.max(1, r.w - pad * 2),
    h: Math.max(1, r.h - pad * 2),
  })
  const src = shrink(sourceRect)
  const tgt = shrink(targetRect)

  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i]
    const b = waypoints[i + 1]
    if (segmentIntersectsRect(a.x, a.y, b.x, b.y, src.x, src.y, src.w, src.h)) return true
    if (segmentIntersectsRect(a.x, a.y, b.x, b.y, tgt.x, tgt.y, tgt.w, tgt.h)) return true
  }
  return false
}

/**
 * Computes waypoints between two boundary anchors.
 * Avoids regular nodes and the source/target terminals themselves.
 */
function computeDirectWaypoints(
  sh: { x: number; y: number },
  th: { x: number; y: number },
  sourcePosition: Position,
  targetPosition: Position,
  edgeOffset: number,
  nodeRects: Map<string, { id: string; x: number; y: number; w: number; h: number }> | undefined,
  sourceRect: ObstacleRect,
  targetRect: ObstacleRect,
  borderRadius: number = 24,
  trustMeasuredTerminals: boolean = false,
  maxExpandedStates?: number,
  preferStraight: boolean = false,
  foreignNodeClearance: number = DIRECT_FOREIGN_NODE_CLEARANCE,
): { waypoints: Array<{ x: number; y: number }>; outcome?: RoutePathOutcome } {
  // A tiny height difference should read as one straight connector only when no
  // measured handle center must be honored. Measured anchors stay centered.
  const nearHorizontal =
    ((sourcePosition === Position.Right && targetPosition === Position.Left && sh.x < th.x) ||
      (sourcePosition === Position.Left && targetPosition === Position.Right && sh.x > th.x)) &&
    Math.abs(sh.y - th.y) > 0.01 &&
    Math.abs(sh.y - th.y) < 8;
  const nearVertical =
    ((sourcePosition === Position.Bottom && targetPosition === Position.Top && sh.y < th.y) ||
      (sourcePosition === Position.Top && targetPosition === Position.Bottom && sh.y > th.y)) &&
    Math.abs(sh.x - th.x) > 0.01 &&
    Math.abs(sh.x - th.x) < 8;
  if (!trustMeasuredTerminals && edgeOffset === 0 && (nearHorizontal || nearVertical)) {
    const [ssh, sth] = snapNearAlignedEndpoints(sh, th, sourcePosition, targetPosition);
    const straight = [ssh, sth];
    const blocked = nodeRects && pathCollidesWithRects(straight, nodeRects, DIRECT_FOREIGN_NODE_CLEARANCE);
    if (!blocked && !pathEntersTerminalInterior(straight, sourceRect, targetRect)) {
      return { waypoints: straight };
    }
  }

  // Shortest distance between the two anchors: draw a straight wire whenever
  // nothing is in the way. This is the common case (a clear corridor); when a
  // card blocks it, fall through to the orthogonal route and its detour. The
  // caller only enables this when no lane offset applies (parallel /
  // bidirectional edges keep their offset and never collapse here); a shared
  // fan channel is ignored because straight wires already diverge.
  const outwardProjection = (side: Position, dx: number, dy: number) =>
    side === Position.Right ? dx : side === Position.Left ? -dx : side === Position.Bottom ? dy : -dy;
  const leavesSource = outwardProjection(sourcePosition, th.x - sh.x, th.y - sh.y) > 0.5;
  const entersTarget = outwardProjection(targetPosition, sh.x - th.x, sh.y - th.y) > 0.5;
  if (preferStraight && leavesSource && entersTarget) {
    const straight = [sh, th];
    const blocked = nodeRects && pathCollidesWithRects(straight, nodeRects, DIRECT_FOREIGN_NODE_CLEARANCE);
    if (!blocked && !pathEntersTerminalInterior(straight, sourceRect, targetRect)) {
      return { waypoints: straight };
    }
  }

  const directWaypoints = buildDefaultOrthogonalWaypoints(
    sh, th, sourcePosition, targetPosition, edgeOffset,
  )

  const hitsObstacle = !!(
    nodeRects &&
    nodeRects.size > 0 &&
    pathCollidesWithRects(directWaypoints, nodeRects, foreignNodeClearance)
  )
  const hitsTerminal = !trustMeasuredTerminals && pathEntersTerminalInterior(directWaypoints, sourceRect, targetRect)

  if (!hitsObstacle && !hitsTerminal) {
    return { waypoints: directWaypoints }
  }

  // Include source/target as obstacles so detours cannot tunnel through them.
  // Anchors sit outside the node bounds, so A*/safe-path start cells stay free.
  const routingRects = new Map(nodeRects ?? [])
  routingRects.set('__edge_source__', { id: '__edge_source__', ...sourceRect })
  routingRects.set('__edge_target__', { id: '__edge_target__', ...targetRect })

  const outcome = getCollisionFreeWaypointsDetailed({
    sourceX: sh.x, sourceY: sh.y,
    targetX: th.x, targetY: th.y,
    sourcePosition,
    targetPosition,
    borderRadius,
    edgeOffset,
    nodeRects: routingRects,
    excludedNodeIds: new Set(),
    maxExpandedStates,
  })
  return { waypoints: outcome.waypoints, outcome }
}

function toHandlerRect(r: ObstacleRect): HandlerRect {
  return { x: r.x, y: r.y, width: r.w, height: r.h };
}

function buildScorerObstacles(
  nodes: Node[],
  excludedIds: Set<string>,
  passableGroupIds: Set<string> = new Set(),
  renderStyleId?: string,
  iconMode?: NodeIconMode,
): Map<string, HandlerRect> {
  const map = new Map<string, HandlerRect>()
  for (const node of nodes) {
    if (excludedIds.has(node.id)) continue
    if (isGroupNode(node)) {
      if (passableGroupIds.has(node.id)) continue
    }
    const rect = getNodeRect(node, nodes, renderStyleId, iconMode)
    map.set(node.id, toHandlerRect(rect))
  }
  return map
}

function orthogonalPenetratesTerminal(
  sourceRect: HandlerRect,
  targetRect: HandlerRect,
  sourceSide: Position,
  targetSide: Position,
): boolean {
  const srcA = anchorOutsideBoundary(sourceRect, sourceSide)
  const tgtA = anchorOutsideBoundary(targetRect, targetSide)
  const waypoints = buildDefaultOrthogonalWaypoints(srcA, tgtA, sourceSide, targetSide)

  const pad = 2
  const shrunkenSource = {
    x: sourceRect.x + pad,
    y: sourceRect.y + pad,
    width: Math.max(1, sourceRect.width - pad * 2),
    height: Math.max(1, sourceRect.height - pad * 2),
  }
  const shrunkenTarget = {
    x: targetRect.x + pad,
    y: targetRect.y + pad,
    width: Math.max(1, targetRect.width - pad * 2),
    height: Math.max(1, targetRect.height - pad * 2),
  }

  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i]
    const b = waypoints[i + 1]
    if (segmentIntersectsRect(
      a.x, a.y, b.x, b.y,
      shrunkenSource.x, shrunkenSource.y, shrunkenSource.width, shrunkenSource.height,
    )) {
      return true
    }
    if (segmentIntersectsRect(
      a.x, a.y, b.x, b.y,
      shrunkenTarget.x, shrunkenTarget.y, shrunkenTarget.width, shrunkenTarget.height,
    )) {
      return true
    }
  }
  return false
}

function applyLaneBias(
  scores: HandlerPairScore[],
  laneSourcePreference?: Position,
  laneTargetPreference?: Position,
): HandlerPairScore[] {
  const LANE_BIAS = -50
  const hasLane =
    laneSourcePreference !== undefined || laneTargetPreference !== undefined
  if (!hasLane) return scores

  const biased = scores.map(s => {
    let total = s.total
    if (laneSourcePreference !== undefined && s.pair.sourceSide === laneSourcePreference) {
      total += LANE_BIAS
    }
    if (laneTargetPreference !== undefined && s.pair.targetSide === laneTargetPreference) {
      total += LANE_BIAS
    }
    return { ...s, total }
  })
  biased.sort((a, b) => a.total - b.total)
  return biased
}

/**
 * Resolve which side an edge uses on a given node — prefers stored overrides,
 * otherwise runs the same scorer used for rendering.
 * Per-edge obstacle sets (excluded = that edge's endpoints) match
 * useHandleSlotLayout.resolveScorerSide so handle dots and edge anchors stay aligned.
 */
function resolveEdgeSideOnNode(
  e: Edge,
  nodeId: string,
  nodes: Node[],
  edges: Edge[],
  direction: 'LR' | 'TD',
  _allObstacles?: Map<string, HandlerRect>,
  renderStyleId?: string,
  iconMode?: NodeIconMode,
): Position {
  // Floating-side behavior: handle ids no longer pin a side. Only explicit
  // user overrides are fixed; lane preferences bias the scorer. Otherwise use live
  // geometry every frame so edges hop to the natural side as nodes move.

  const data = e.data as Record<string, unknown> | undefined
  if (e.source !== nodeId && e.target !== nodeId) return Position.Right

  const sourceNode = nodes.find(n => n.id === e.source)
  const targetNode = nodes.find(n => n.id === e.target)
  if (!sourceNode || !targetNode) {
    return Position.Right
  }

  const sourceRect = getNodeRect(sourceNode, nodes, renderStyleId, iconMode)
  const targetRect = getNodeRect(targetNode, nodes, renderStyleId, iconMode)
  const sourceHandlerRect = { x: sourceRect.x, y: sourceRect.y, width: sourceRect.w, height: sourceRect.h }
  const targetHandlerRect = { x: targetRect.x, y: targetRect.y, width: targetRect.w, height: targetRect.h }
  const bidirectionalSides = resolveBidirectionalFacingSides(e, edges, sourceHandlerRect, targetHandlerRect)
  const storedSource = sideToPosition(data?.sourceSide as string)
  const storedTarget = sideToPosition(data?.targetSide as string)
  const lockedSource = data?.sourceSideLocked === true ? storedSource : undefined
  const lockedTarget = data?.targetSideLocked === true ? storedTarget : undefined
  if (e.source === nodeId) {
    const manual = lockedSource
    if (manual !== undefined) return manual
  } else {
    const manual = lockedTarget
    if (manual !== undefined) return manual
  }
  if (bidirectionalSides) {
    return e.source === nodeId ? bidirectionalSides.sourceSide : bidirectionalSides.targetSide
  }
  const excluded = new Set([e.source, e.target])
  // Match useHandleSlotLayout: per-edge obstacles, not the main edge's (groups are never obstacles).
  const passableGroupIds = __passable(e.source, e.target, nodes)
  const obstacles = buildScorerObstacles(nodes, excluded, passableGroupIds, renderStyleId, iconMode)
  let pair = selectBestHandlerPair(
    sourceHandlerRect,
    targetHandlerRect,
    direction,
    obstacles.size > 0 ? obstacles : undefined,
    excluded,
    lockedSource,
    lockedTarget,
    sideToPosition(data?.laneSourceSide as string),
    sideToPosition(data?.laneTargetSide as string),
  )
  const manualSource = lockedSource
  const manualTarget = lockedTarget
  const usesCustomWaypoints = Array.isArray(data?.customWaypoints) && data.customWaypoints.length > 0
  if ((manualSource === undefined || manualTarget === undefined) && !usesCustomWaypoints) {
    if (orthogonalPenetratesTerminal(sourceHandlerRect, targetHandlerRect, pair.sourceSide, pair.targetSide)) {
      let scores = scoreAllHandlerPairs(
        sourceHandlerRect, targetHandlerRect, direction, obstacles, excluded,
      )
      scores = applyLaneBias(
        scores,
        sideToPosition(data?.laneSourceSide as string),
        sideToPosition(data?.laneTargetSide as string),
      )
      if (manualSource !== undefined || manualTarget !== undefined) {
        scores = scores.filter(s =>
          (manualSource === undefined || s.pair.sourceSide === manualSource) &&
          (manualTarget === undefined || s.pair.targetSide === manualTarget),
        )
      }
      const fallback = scores.find(s =>
        (s.pair.sourceSide !== pair.sourceSide || s.pair.targetSide !== pair.targetSide) &&
        !orthogonalPenetratesTerminal(sourceHandlerRect, targetHandlerRect, s.pair.sourceSide, s.pair.targetSide),
      )
      if (fallback) pair = fallback.pair
    }
  }
  return e.source === nodeId ? pair.sourceSide : pair.targetSide
}

export type EdgeRouteDirection = 'LR' | 'TD';

/** Live React Flow handle centers — edges must terminate here, not on a parallel size box. */
export interface EdgeRouteHandleAnchors {
  source: { x: number; y: number };
  target: { x: number; y: number };
  sourceSide?: Position;
  targetSide?: Position;
}

export interface EdgeRouteOptions {
  /** Override the stable per-pair lane when the graph allocator evaluates alternatives. */
  laneOffset?: number;
  /** Bound an individual fallback search; useful to enforce a diagram-wide budget. */
  searchBudget?: { maxExpandedStates?: number };
  /** Shared only within one immutable graph pass, never across edits. */
  context?: EdgeRoutingContext;
  /**
   * Draw the shortest wire between the handles when nothing is in the way.
   * Rendering (canvas / export) turns this on; the layout scorer keeps the
   * orthogonal route so its aesthetic tuning stays unchanged.
   */
  straightEdges?: boolean;
  /** Forced only by the global optimizer while comparing crossing costs. */
  attachmentSides?: { sourceSide: Position; targetSide: Position };
}

export interface EdgeRoutingContext {
  nodeById: Map<string, Node>;
  resolveSide: (edge: Edge, nodeId: string) => Position;
}

export function createEdgeRoutingContext(nodes: Node[], edges: Edge[], direction: EdgeRouteDirection, renderStyleId?: string, iconMode?: NodeIconMode): EdgeRoutingContext {
  const sides = new Map<string, Map<string, Position>>();
  return {
    nodeById: new Map(nodes.map(node => [node.id, node])),
    resolveSide: (edge, nodeId) => {
      let endpoints = sides.get(edge.id);
      if (!endpoints) { endpoints = new Map(); sides.set(edge.id, endpoints); }
      let side = endpoints.get(nodeId);
      if (side === undefined) {
        side = resolveEdgeSideOnNode(edge, nodeId, nodes, edges, direction, new Map(), renderStyleId, iconMode);
        endpoints.set(nodeId, side);
      }
      return side;
    },
  };
}

/**
 * Orthogonal route on a shifted lane (parallel/overlapping edges). Each end
 * leaves and enters straight along its own side — a horizontal stub for a
 * left/right handle, a vertical one for top/bottom — so an edge never hooks
 * into a handle from the side. The lane runs between the two stubs:
 * - both horizontal: a horizontal run at the mid y (+ offset)
 * - both vertical: a vertical run at the mid x (+ offset)
 * - mixed: the run follows the source's exit axis, then turns into the
 *   target's stub.
 */
export function buildLanePath(
  sh: { x: number; y: number },
  th: { x: number; y: number },
  sourcePosition: Position,
  targetPosition: Position,
  laneOffset: number,
  stub: number,
): Array<{ x: number; y: number }> {
  const horizontalSide = (p: Position) => p === Position.Left || p === Position.Right
  const stubFrom = (p: { x: number; y: number }, side: Position) => {
    switch (side) {
      case Position.Right: return { x: p.x + stub, y: p.y }
      case Position.Left: return { x: p.x - stub, y: p.y }
      case Position.Bottom: return { x: p.x, y: p.y + stub }
      default: return { x: p.x, y: p.y - stub }
    }
  }
  const s = stubFrom(sh, sourcePosition)
  const t = stubFrom(th, targetPosition)
  const sourceH = horizontalSide(sourcePosition)
  const targetH = horizontalSide(targetPosition)
  if (sourceH && targetH) {
    const lane = (sh.y + th.y) / 2 + laneOffset
    return [sh, s, { x: s.x, y: lane }, { x: t.x, y: lane }, t, th]
  }
  if (!sourceH && !targetH) {
    const lane = (sh.x + th.x) / 2 + laneOffset
    return [sh, s, { x: lane, y: s.y }, { x: lane, y: t.y }, t, th]
  }
  if (!sourceH) {
    // Leaves top/bottom, enters left/right: horizontal lane between the stubs.
    const lane = (s.y + t.y) / 2 + laneOffset
    return [sh, s, { x: s.x, y: lane }, { x: t.x, y: lane }, t, th]
  }
  // Leaves left/right, enters top/bottom: vertical lane between the stubs.
  const lane = (s.x + t.x) / 2 + laneOffset
  return [sh, s, { x: lane, y: s.y }, { x: lane, y: t.y }, t, th]
}

/**
 * Align a fan's branches to a common channel before trying private lanes or
 * obstacle detours. Measure along the flow axis, so this also works for rows
 * whose cards have different heights.
 * Returns null when the edge is not part of a fan or the fan does not face it.
 */
/** Closest a shared trunk sits to the node it hugs (room for the corner radius), and its share of the gap. */
const FAN_TRUNK_MIN = 32
const FAN_TRUNK_SHARE = 0.3
const TOP_DOWN_FAN_EDGE_LIMIT = 40

function fanChannel(
  edge: Edge,
  nodes: Node[],
  edges: Edge[],
  sh: { x: number; y: number },
  th: { x: number; y: number },
  sourceRect: ObstacleRect,
  targetRect: ObstacleRect,
  axis: 'x' | 'y',
  renderStyleId?: string,
  iconMode?: NodeIconMode,
): number | null {
  const byId = (id: string) => nodes.find(node => node.id === id)
  const rectOf = (id: string) => { const node = byId(id); return node ? getNodeRect(node, nodes, renderStyleId, iconMode) : null }
  const size = axis === 'x' ? 'w' : 'h'
  const sourceGap = sh[axis] - (sourceRect[axis] + sourceRect[size])
  const targetGap = th[axis] - targetRect[axis]

  const sources = [...new Set(edges.filter(e => e.target === edge.target && e.source !== e.target).map(e => e.source))]
  const targets = [...new Set(edges.filter(e => e.source === edge.source && e.source !== e.target).map(e => e.target))]
  const fanIn = sources.length > 1
  const fanOut = targets.length > 1
  if (!fanIn && !fanOut) return null

  // The shared trunk hugs the end that is shared, so that what is left of each edge
  // (its own stub, where its label and arrowhead live) keeps most of the gap. A trunk
  // in the middle left each stub about half the gap: shorter than a label pill plus
  // an arrowhead, so labels ended up touching the marker.
  const trunkOffset = (gap: number) => Math.min(gap / 2, Math.max(FAN_TRUNK_MIN, gap * FAN_TRUNK_SHARE))
  if (fanOut && (!fanIn || targets.length >= sources.length)) {
    const starts = targets.map(id => rectOf(id)).filter((r): r is ObstacleRect => r !== null).map(r => r[axis] + targetGap)
    if (starts.length !== targets.length || starts.some(coord => coord <= sh[axis])) return null
    return sh[axis] + trunkOffset(Math.min(...starts) - sh[axis])
  }
  const ends = sources.map(id => rectOf(id)).filter((r): r is ObstacleRect => r !== null).map(r => r[axis] + r[size] + sourceGap)
  if (ends.length !== sources.length || ends.some(coord => coord >= th[axis])) return null
  return th[axis] - trunkOffset(th[axis] - Math.max(...ends))
}

export function computeEdgeRoute(
  edge: Edge,
  nodes: Node[],
  edges: Edge[],
  direction: EdgeRouteDirection = 'LR',
  renderStyleId?: string,
  handleAnchors?: EdgeRouteHandleAnchors,
  iconMode?: NodeIconMode,
  routeOptions: EdgeRouteOptions = {},
): EdgeRouteResult {
  const context = routeOptions.context ?? createEdgeRoutingContext(nodes, edges, direction, renderStyleId, iconMode)
  // Dense graphs need the full side search to avoid long overlapping trunks.
  const preferTopDownFan = direction === 'TD' &&
    (edges.length < TOP_DOWN_FAN_EDGE_LIMIT || edge.data?.separateSharedStrokes === true)
  const sourceNode = context.nodeById.get(edge.source)
  const targetNode = context.nodeById.get(edge.target)

  const defaultResult: EdgeRouteResult = {
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
    sourcePoint: { x: 0, y: 0 },
    targetPoint: { x: 0, y: 0 },
    waypoints: [],
    svgPath: '',
    path: { kind: 'orthogonal', waypoints: [], cornerRadius: 0 },
    renderedPath: buildEdgePathGeometry({ kind: 'orthogonal', waypoints: [], cornerRadius: 0 }),
    status: 'failed',
    failureReason: 'invalid-terminal',
    violations: [],
  }

  if (!sourceNode || !targetNode) return defaultResult

  const brutal = renderStyleId === 'neubrutalism';
  const curveRadius = brutal ? 10 : 24;

  if (edge.source === edge.target) {
    const sRect = getNodeRect(sourceNode, nodes, renderStyleId, iconMode)
    const cy = sRect.y + sRect.h / 2
    const top = sRect.y
    const left = sRect.x
    const right = sRect.x + sRect.w
    const cx = sRect.x + sRect.w / 2
    const edgeSelfData = edge.data as Record<string, unknown> | undefined
    const loopVariant = (edgeSelfData?.selfLoopStyle as string) || (edgeSelfData?.loopVariant as string) || 'wrap'
    const isSketchSelf = renderStyleId === 'sketch'
    // Handles: SystemNode (FloatingHandles) center 7px outside, edge 12px outside;
    // ShapeNode (NodeHandles) center 12px outside, edge 17px outside.
    // The path must terminate exactly on the handle *edge* (where the donut
    // meets the line), not the center, so the line doesn't start before or
    // end after the handle. Use live handleAnchors (centers) and offset by
    // handle radius (5px) outward to the edge.
    const HANDLE_R = 5
    const isSystemNode = sourceNode.type === 'systemNode'
    // Edge (outer) GAP for fallback when handleAnchors not yet measured
    const GAP_EDGE = isSystemNode ? 12 : 17
    const toEdge = (pt: { x: number; y: number } | undefined, side: Position, fallback: { x: number; y: number }) => {
      if (!pt) return fallback
      switch (side) {
        case Position.Left: return { x: pt.x - HANDLE_R, y: pt.y }
        case Position.Right: return { x: pt.x + HANDLE_R, y: pt.y }
        case Position.Top: return { x: pt.x, y: pt.y - HANDLE_R }
        case Position.Bottom: return { x: pt.x, y: pt.y + HANDLE_R }
        default: return pt
      }
    }
    // For the default wrap we *always* want Left → Right (your sketch),
    // even if the edge was dragged Top → Right. The sketch is Left-mid
    // to Right-mid. Corner variant keeps Top → Right.
    const wrapSrcPt = { x: left - GAP_EDGE, y: cy }
    const wrapTgtPt = { x: right + GAP_EDGE, y: cy }
    // Keep corner anchors handle-aware (Top → Right) for back-compat, but
    // only when the measured center is actually on that handle — stale ids
    // (e.g. after a relayout) would otherwise hinge the loop on empty canvas.
    const srcSide = handleAnchors?.sourceSide ?? Position.Top
    const tgtSide = handleAnchors?.targetSide ?? Position.Right
    const topFallback = { x: cx, y: top - GAP_EDGE }
    const rightFallback = { x: right + GAP_EDGE, y: cy }
    const anchorTop = toEdge(
      handleAnchors?.source && pointsNear(handleAnchors.source, topFallback, GAP_EDGE)
        ? handleAnchors.source
        : undefined,
      srcSide,
      topFallback,
    )
    const anchorRightForCorner = toEdge(
      handleAnchors?.target && pointsNear(handleAnchors.target, rightFallback, GAP_EDGE)
        ? handleAnchors.target
        : undefined,
      tgtSide,
      rightFallback,
    )

    // Sketch-exact path (image 1 → image 2): generous wrap that leaves
    // Left-mid, goes out left, up, across the top, down, enters Right-mid.
    // Matches the hand-drawn loop in the user's sketch — much wider than the
    // old Top→Right corner arc (r=40). Use 'corner' for the old tight variant.
    if (loopVariant === 'corner' || loopVariant === 'arc') {
      const baseLift = isSketchSelf ? 52 : 48
      const baseOut = isSketchSelf ? 36 : 32
      const scale = Math.min(1, Math.max(0.7, sRect.w / 220))
      const lift = Math.round(baseLift * scale)
      const out = Math.round(baseOut * scale)
      // Anchor exactly on handles: Top handle → Right handle
      const srcPt = anchorTop
      const tgtPt = anchorRightForCorner
      const c1x = cx + 8
      const c1y = top - lift
      const c2x = right + out
      const c2y = cy - lift + 8
      const waypoints = [
        { x: srcPt.x, y: srcPt.y },
        { x: c1x, y: c1y },
        { x: c2x, y: c2y },
        { x: tgtPt.x, y: tgtPt.y },
      ]
      const result = {
        sourcePosition: Position.Top,
        targetPosition: Position.Right,
        sourcePoint: srcPt,
        targetPoint: tgtPt,
        waypoints,
        svgPath: `M ${srcPt.x},${srcPt.y} C ${c1x},${c1y} ${c2x},${c2y} ${tgtPt.x},${tgtPt.y}`,
      }
      return completeRoute(result, nodes, new Set([edge.source]), curveRadius)
    }

    // Default: full wrap (sketch) — Left → Right over the top, rounded
    // orthogonal with SmoothStep (22px radius, 10px in neubrutalism). This is
    // what the user's sketch and "left node → right node" wants: a clear
    // feedback loop that doesn't hug the corner. Always Left → Right,
    // ignoring drag handles, so it matches the sketch exactly.
    const baseLift = isSketchSelf ? 62 : 58
    const baseOut = isSketchSelf ? 42 : 38
    const scale = Math.min(1, Math.max(0.68, sRect.w / 220))
    // 'tight' stays close for dense diagrams
    const tight = loopVariant === 'tight'
    const lift = Math.round((tight ? baseLift * 0.55 : baseLift) * scale)
    const out = Math.round((tight ? baseOut * 0.55 : baseOut) * scale)
    const r = brutal ? 10 : (tight ? 14 : 22)

    const srcPt = wrapSrcPt
    const tgtPt = wrapTgtPt
    const waypoints = [
      { x: srcPt.x, y: srcPt.y },
      { x: left - out, y: cy },
      { x: left - out, y: top - lift },
      { x: right + out, y: top - lift },
      { x: right + out, y: cy },
      { x: tgtPt.x, y: tgtPt.y },
    ]
    const result = {
      sourcePosition: Position.Left,
      targetPosition: Position.Right,
      sourcePoint: srcPt,
      targetPoint: tgtPt,
      waypoints,
      svgPath: buildSmoothStepSvg(waypoints, r),
    }
    return completeRoute(result, nodes, new Set([edge.source]), r)
  }

  const sourceRect = getNodeRect(sourceNode, nodes, renderStyleId, iconMode)
  const targetRect = getNodeRect(targetNode, nodes, renderStyleId, iconMode)
  const edgeData = edge.data as Record<string, unknown> | undefined

  // `direction` is now passed in by the caller (the parent component reads
  // activeLayoutPresetId from the store and maps 'layered-tb' -> 'TD'). Keeping
  // this library free of store reads prevents an inverted layering dependency
  // where a geometry utility would import the UI state container.

  let laneSourcePreference = sideToPosition(edgeData?.laneSourceSide as string)
  let laneTargetPreference = sideToPosition(edgeData?.laneTargetSide as string)

  const excludedIds = new Set([edge.source, edge.target])
  // Groups are never obstacles: an edge takes the shortest way and goes around only what is in its
  // way (cards). Treating every group an edge does not belong to as a wall sent long edges around
  // the outside of whole subsystems instead of through their empty space.
  const passableGroupIds = __passable(edge.source, edge.target, nodes)
  // Validation must skip the same groups routing treats as passable, or every
  // edge leaving its own group is reported as crossing it.
  const validationExcludedIds = new Set<string>([...excludedIds, ...passableGroupIds])
  const scorerObstacles = buildScorerObstacles(nodes, excludedIds, passableGroupIds, renderStyleId, iconMode)
  const srcHandlerRect: HandlerRect = {
    x: sourceRect.x, y: sourceRect.y, width: sourceRect.w, height: sourceRect.h,
  }
  const tgtHandlerRect: HandlerRect = {
    x: targetRect.x, y: targetRect.y, width: targetRect.w, height: targetRect.h,
  }

  const bidirectionalSides = resolveBidirectionalFacingSides(edge, edges, srcHandlerRect, tgtHandlerRect)
  const storedSourceSide = sideToPosition(edgeData?.sourceSide as string)
  const storedTargetSide = sideToPosition(edgeData?.targetSide as string)
  // Side values are staleable geometry hints. Only an explicit lock pins a
  // side; ordinary saved sides bias selection but must not block a shorter route.
  const manualSourceSide = edgeData?.sourceSideLocked === true ? storedSourceSide : undefined
  const manualTargetSide = edgeData?.targetSideLocked === true ? storedTargetSide : undefined
  if (bidirectionalSides) {
    laneSourcePreference ??= bidirectionalSides.sourceSide
    laneTargetPreference ??= bidirectionalSides.targetSide
  }

  // Custom waypoints: keep stored sides when present; only score if missing.
  const customWaypoints = edgeData?.customWaypoints as Array<{ x: number; y: number }> | undefined
  if (customWaypoints && customWaypoints.length > 0 && !hasReverseEdge(edge, edges)) {
    let sourcePosition: Position
    let targetPosition: Position

    if (manualSourceSide !== undefined && manualTargetSide !== undefined) {
      sourcePosition = manualSourceSide
      targetPosition = manualTargetSide
    } else {
      const handlerPair = selectBestHandlerPair(
        srcHandlerRect,
        tgtHandlerRect,
        direction,
        scorerObstacles,
        excludedIds,
        manualSourceSide,
        manualTargetSide,
        laneSourcePreference,
        laneTargetPreference,
      )
      sourcePosition = handlerPair.sourceSide
      targetPosition = handlerPair.targetSide
    }

    if (manualSourceSide === undefined && handleAnchors?.sourceSide) sourcePosition = handleAnchors.sourceSide
    if (manualTargetSide === undefined && handleAnchors?.targetSide) targetPosition = handleAnchors.targetSide
    const hasMeasuredSides = handleAnchors?.sourceSide !== undefined || handleAnchors?.targetSide !== undefined
    const resolveSide: typeof context.resolveSide = hasMeasuredSides
      ? (candidate, nodeId) => candidate.id === edge.id
        ? (nodeId === edge.source ? sourcePosition : targetPosition)
        : context.resolveSide(candidate, nodeId)
      : context.resolveSide;

    const nodeMap = context.nodeById
    const sourceShift = getEdgeShiftOffset(
      edge.source, edge.id, sourcePosition, edges, nodeMap, 24,
      undefined, undefined,
      resolveSide,
      renderStyleId, iconMode,
    )
    const targetShift = getEdgeShiftOffset(
      edge.target, edge.id, targetPosition, edges, nodeMap, 24,
      undefined, undefined,
      resolveSide,
      renderStyleId, iconMode,
    )
    const scoredSh = getBoundaryAnchor(
      sourceRect.x, sourceRect.y, sourceRect.w, sourceRect.h,
      sourcePosition, sourceShift,
    )
    const scoredTh = getBoundaryAnchor(
      targetRect.x, targetRect.y, targetRect.w, targetRect.h,
      targetPosition, targetShift,
    )
    const sh = applyMeasuredClearance(scoredSh, handleAnchors?.source, sourcePosition);
    const th = applyMeasuredClearance(scoredTh, handleAnchors?.target, targetPosition);

    const { waypoints, svgPath } = buildCustomWaypointPath(sh, th, customWaypoints, curveRadius)
    const result = {
      sourcePosition,
      targetPosition,
      sourcePoint: sh,
      targetPoint: th,
      waypoints,
      svgPath,
    }
    const validation = routeStatus(result.waypoints, nodes, validationExcludedIds)
    const customPathValid = hasValidCustomWaypointPath(sh, th, sourcePosition, targetPosition, customWaypoints);
    if (!customPathValid) {
      validation.violations.push({ code: 'CUSTOM_PATH_INVALID' })
      validation.status = 'invalid'
    }
    const completed = completeRoute({ ...result, ...validation }, nodes, validationExcludedIds, curveRadius)
    return customPathValid ? completed : { ...completed, status: 'invalid', violations: [...completed.violations, { code: 'CUSTOM_PATH_INVALID' }] }
  }

  if (process.env.NEXT_PUBLIC_DEBUG_EDGES === 'true') {
    logger.debug('[EdgeDebug:3-RouteBuilder] edge=%s  manual=(%s,%s)  lane=(%s,%s)  scoring=%s',
      edge.id,
      edgeData?.sourceSide ?? '-', edgeData?.targetSide ?? '-',
      edgeData?.laneSourceSide ?? '-', edgeData?.laneTargetSide ?? '-',
      (manualSourceSide !== undefined && manualTargetSide !== undefined) ? 'BYPASSED' : 'ACTIVE');
  }

  const handlerPair = selectBestHandlerPair(
    srcHandlerRect,
    tgtHandlerRect,
    direction,
    scorerObstacles,
    excludedIds,
    manualSourceSide,
    manualTargetSide,
    laneSourcePreference,
    laneTargetPreference,
  )

  let sourcePosition = routeOptions.attachmentSides?.sourceSide ?? handlerPair.sourceSide
  let targetPosition = routeOptions.attachmentSides?.targetSide ?? handlerPair.targetSide

  if (process.env.NEXT_PUBLIC_DEBUG_EDGES === 'true') {
    logger.debug('[EdgeDebug:4-Final] edge=%s  src=%s→%s  tgt=%s→%s',
      edge.id, edge.source, sourcePosition, edge.target, targetPosition);
  }

  // Terminal penetration guard on orthogonal path; respect lane prefs when falling back.
  const hasUserOverride = routeOptions.attachmentSides !== undefined
    || (manualSourceSide !== undefined && manualTargetSide !== undefined)
  if (!hasUserOverride && orthogonalPenetratesTerminal(
    srcHandlerRect, tgtHandlerRect, sourcePosition, targetPosition,
  )) {
    let scores = scoreAllHandlerPairs(
      srcHandlerRect, tgtHandlerRect, direction, scorerObstacles, excludedIds,
    )
    scores = applyLaneBias(scores, laneSourcePreference, laneTargetPreference)
    if (manualSourceSide !== undefined || manualTargetSide !== undefined) {
      scores = scores.filter(s => {
        if (manualSourceSide !== undefined && s.pair.sourceSide !== manualSourceSide) return false
        if (manualTargetSide !== undefined && s.pair.targetSide !== manualTargetSide) return false
        return true
      })
    }
    const fallback = scores.find(s => {
      if (s.pair.sourceSide === sourcePosition && s.pair.targetSide === targetPosition) return false
      return !orthogonalPenetratesTerminal(
        srcHandlerRect, tgtHandlerRect, s.pair.sourceSide, s.pair.targetSide,
      )
    })
    if (fallback) {
      if (process.env.NEXT_PUBLIC_DEBUG_EDGES === 'true') {
        logger.debug('[EdgeDebug:Guard] edge=%s  PENETRATION DETECTED (%s→%s), falling back to %s→%s',
          edge.id, sourcePosition, targetPosition,
          fallback.pair.sourceSide, fallback.pair.targetSide)
      }
      sourcePosition = fallback.pair.sourceSide
      targetPosition = fallback.pair.targetSide
    }
  }

  if (!routeOptions.attachmentSides && manualSourceSide === undefined && handleAnchors?.sourceSide) sourcePosition = handleAnchors.sourceSide
  if (!routeOptions.attachmentSides && manualTargetSide === undefined && handleAnchors?.targetSide) targetPosition = handleAnchors.targetSide

  const hasMeasuredSides = handleAnchors?.sourceSide !== undefined || handleAnchors?.targetSide !== undefined
  const routeForSides = (sourcePosition: Position, targetPosition: Position): EdgeRouteResult => {
    const nodeMap = context.nodeById
    const resolveSide: typeof context.resolveSide = hasMeasuredSides
      ? (candidate, nodeId) => candidate.id === edge.id
        ? (nodeId === edge.source ? sourcePosition : targetPosition)
        : context.resolveSide(candidate, nodeId)
      : context.resolveSide;

    const sourceShift = getEdgeShiftOffset(
      edge.source, edge.id, sourcePosition, edges, nodeMap, 24,
      undefined, undefined, resolveSide, renderStyleId, iconMode,
    )
    const targetShift = getEdgeShiftOffset(
      edge.target, edge.id, targetPosition, edges, nodeMap, 24,
      undefined, undefined, resolveSide, renderStyleId, iconMode,
    )
    // Scorer-side anchors are perpendicular to the visible handles by
    // construction. Live measured centers belong to the edge's stored handle
    // ids, which go stale when a side re-floats (React Flow keeps reporting the
    // old handle, hidden but still mounted) — adopting one blindly lands the
    // arrow on empty canvas at an angle. Adopt a measured anchor only when it
    // sits on the scorer winner; otherwise use the scored anchor so the wire
    // meets the handle it is drawn next to, perpendicular to it.
    const scoredSh = getBoundaryAnchor(
      sourceRect.x, sourceRect.y, sourceRect.w, sourceRect.h,
      sourcePosition, sourceShift, 0,
      routeOptions.straightEdges && sourcePosition === targetPosition ? 0 : undefined,
    )
    const scoredTh = getBoundaryAnchor(
      targetRect.x, targetRect.y, targetRect.w, targetRect.h,
      targetPosition, targetShift, 0,
      routeOptions.straightEdges && sourcePosition === targetPosition ? 0 : undefined,
    )
    const measuredSh = handleAnchors?.source
    const measuredTh = handleAnchors?.target
    const sh = applyMeasuredClearance(scoredSh, measuredSh, sourcePosition);
    const th = applyMeasuredClearance(scoredTh, measuredTh, targetPosition);

    // Intermediate nodes only for the obstacle map — source/target are added
    // inside computeDirectWaypoints so detours cannot tunnel through terminals.
    const nodeRects = buildBlockingNodeRects(nodes, excludedIds, passableGroupIds, renderStyleId, iconMode)
    const nodeRectParam = nodeRects.size > 0 ? nodeRects : undefined
    // Opposite-direction edges with vertically (or horizontally) staggered
    // endpoints can otherwise share the same middle stem even though their
    // handles use separate lanes. Give each direction its own middle track
    // once that shared stem would exceed the handle lane gap. Near-aligned
    // endpoints keep the simpler straight route.
    const bidirectionalLane = getBidirectionalLaneOffset(
      edge,
      edge.source,
      edges,
      new Map([
        [edge.source, { x: sourceRect.x, y: sourceRect.y, width: sourceRect.w, height: sourceRect.h }],
        [edge.target, { x: targetRect.x, y: targetRect.y, width: targetRect.w, height: targetRect.h }],
      ]),
    )
    const sourceIsHorizontal = sourcePosition === Position.Left || sourcePosition === Position.Right
    const targetIsHorizontal = targetPosition === Position.Left || targetPosition === Position.Right
    const routeAxisSeparation =
      sourceIsHorizontal && targetIsHorizontal
        ? Math.abs(sh.y - th.y)
        : !sourceIsHorizontal && !targetIsHorizontal
          ? Math.abs(sh.x - th.x)
          : 0
    const edgeOffset = bidirectionalLane !== null && routeAxisSeparation > INCOMING_OUTGOING_GAP * 2
      ? Math.sign(bidirectionalLane) * BIDIRECTIONAL_ROUTE_LANE_OFFSET
      : 0

    const parallelEdges = edges
      .filter(candidate => candidate.source === edge.source && candidate.target === edge.target)
      .sort((a, b) => a.id.localeCompare(b.id))
    const parallelIndex = parallelEdges.findIndex(candidate => candidate.id === edge.id)
    const parallelLaneOffset = routeOptions.laneOffset ?? (parallelEdges.length > 1
      ? (parallelIndex - (parallelEdges.length - 1) / 2) * 28
      : 0)
    // Align the initial fan channel; bidirectional lanes keep their own offset.
    let channelOffset = 0
    const channelAxis = sourcePosition === Position.Right && targetPosition === Position.Left ? 'x'
      : preferTopDownFan && sourcePosition === Position.Bottom && targetPosition === Position.Top ? 'y' : null
    if (channelAxis && edgeOffset === 0 && sh[channelAxis] < th[channelAxis] && routeAxisSeparation >= 8) {
      const channel = fanChannel(edge, nodes, edges, sh, th, sourceRect, targetRect, channelAxis, renderStyleId, iconMode)
      if (channel !== null && channel > sh[channelAxis] && channel < th[channelAxis]) {
        channelOffset = channel - (sh[channelAxis] + th[channelAxis]) / 2
      }
    }
    const directRoute = computeDirectWaypoints(
      sh, th, sourcePosition, targetPosition, edgeOffset + channelOffset,
      nodeRectParam, sourceRect, targetRect,
      curveRadius,
      Boolean(
        measuredSh && pointsNear(measuredSh, scoredSh) &&
        measuredTh && pointsNear(measuredTh, scoredTh),
      ),
      routeOptions.searchBudget?.maxExpandedStates,
      routeOptions.straightEdges === true && edgeOffset === 0,
      // A horizontal fan channel can pass above a taller sibling with the
      // same clearance as a handle. Keep the full padding for arbitrary routes.
      channelAxis === 'y' && channelOffset !== 0 ? HANDLER_ENDPOINT_GAP : DIRECT_FOREIGN_NODE_CLEARANCE,
    )
    let waypoints = directRoute.waypoints
    let svgPath = buildSmoothStepSvg(waypoints, curveRadius)

    // Degenerate case: coincident anchors (overlapping nodes) produce a single
    // point after deduplication → empty SVG. Always return a visible fallback so
    // the edge never disappears while dragging.
    if (!svgPath || waypoints.length < 2) {
      const dx = th.x - sh.x
      const dy = th.y - sh.y
      const dist = Math.hypot(dx, dy)
      if (dist < 12) {
        const isH = sourcePosition === Position.Left || sourcePosition === Position.Right
        const offset = 50
        const perpX = isH ? 0 : offset
        const perpY = isH ? offset : 0
        // Small U-shaped detour perpendicular to the terminal side, offset
        // consistently so parallel edges remain separated.
        const mid1 = { x: sh.x + perpX, y: sh.y + perpY }
        const mid2 = { x: th.x + perpX, y: th.y + perpY }
        const fallback = [sh, mid1, mid2, th]
        waypoints = fallback
        svgPath = buildSmoothStepSvg(fallback, curveRadius) || `M ${sh.x},${sh.y} L ${mid1.x},${mid1.y} L ${mid2.x},${mid2.y} L ${th.x},${th.y}`
      } else if (!svgPath) {
        // Non-coincident but still empty (e.g. duplicate points) → straight line fallback
        waypoints = [sh, th]
        svgPath = `M ${sh.x},${sh.y} L ${th.x},${th.y}`
      }
    }

    const result = {
      sourcePosition,
      targetPosition,
      sourcePoint: sh,
      targetPoint: th,
      waypoints,
      svgPath,
    }
    let validation = routeStatus(result.waypoints, nodes, validationExcludedIds, { source: sourceRect, target: targetRect })
    if (parallelLaneOffset !== 0) {
      // A left-to-right link between different nodes keeps its simple Z and moves its vertical
      // channel, so edges that would share a channel spread into parallel lanes. Parallel edges
      // (same two nodes) keep the stubbed lane path, which separates them end to end.
      const shiftsChannel = parallelEdges.length <= 1 && sourcePosition === Position.Right && targetPosition === Position.Left && sh.x < th.x
      const lanePath = shiftsChannel
        ? buildDefaultOrthogonalWaypoints(sh, th, sourcePosition, targetPosition, edgeOffset + channelOffset + parallelLaneOffset)
        : buildLanePath(sh, th, sourcePosition, targetPosition, parallelLaneOffset, Math.max(24, curveRadius + 8))
      const laneStatus = routeStatus(lanePath, nodes, validationExcludedIds, { source: sourceRect, target: targetRect })
      if (laneStatus.status === 'ok') {
        waypoints = lanePath
        svgPath = buildSmoothStepSvg(waypoints, curveRadius)
        validation = laneStatus
      }
    }
    if (pathEntersTerminalInterior(waypoints, sourceRect, targetRect)) {
      // Terminal penetration is a hard geometry violation; keep the route so
      // the editor can show a diagnostic while the graph remains editable.
      validation.violations.push({ code: 'TERMINAL_INTERSECTION', nodeId: edge.source })
      validation.status = 'failed'
      validation.failureReason = 'no-path-found'
    }
    return completeRoute({ ...result, waypoints, svgPath, ...validation }, nodes, validationExcludedIds, curveRadius, {
      source: sourceRect,
      target: targetRect,
      preserveLane: parallelEdges.length > 1,
    }, directRoute.outcome)
  }

  const primary = routeForSides(sourcePosition, targetPosition)
  // `edge.data.*Side` is an explicit user choice; bidirectional facing sides
  // and measured floating handles are only preferences. Evaluate the actual
  // smooth-step geometry for every legal pair so a short side connection can
  // beat a heuristically preferred but unnecessarily long route.
  const sidesPinned = manualSourceSide !== undefined || manualTargetSide !== undefined
    || routeOptions.attachmentSides !== undefined
  if (sidesPinned) return primary

  // Give forward branches room to separate their strokes on a shared channel
  // before considering shorter side attachments.
  if (preferTopDownFan && !routeOptions.straightEdges && !bidirectionalSides
    && (!laneSourcePreference || laneSourcePreference === Position.Bottom)
    && (!laneTargetPreference || laneTargetPreference === Position.Top)
    && targetRect.y - (sourceRect.y + sourceRect.h) > 2 * HANDLER_ENDPOINT_GAP) {
    const forward = sourcePosition === Position.Bottom && targetPosition === Position.Top
      ? primary : routeForSides(Position.Bottom, Position.Top)
    if (forward.status === 'ok' && forward.waypoints.length <= 4) return forward
  }

  const alternatives = applyLaneBias(
    scoreAllHandlerPairs(srcHandlerRect, tgtHandlerRect, direction, scorerObstacles, excludedIds),
    laneSourcePreference,
    laneTargetPreference,
  )
  const routeCost = (route: EdgeRouteResult, heuristicScore: number, isPrimary: boolean): number => {
    const statusCost = route.status === 'ok' ? 0 : route.status === 'invalid' ? 1_000_000 : 2_000_000
    const bendCount = Math.max(0, route.waypoints.length - 2)
    const stabilityCost = isPrimary ? 0 : SIDE_CHANGE_STABILITY_BIAS
    return statusCost + route.violations.length * 100_000
      + route.renderedPath.length + bendCount * ROUTE_BEND_COST
      + (hasHairpinTurn(route.waypoints, 48) ? 80 : 0)
      + heuristicScore * 0.01 + stabilityCost
  }
  let bestRoute = primary
  const primaryScore = alternatives.find(({ pair }) =>
    pair.sourceSide === primary.sourcePosition && pair.targetSide === primary.targetPosition,
  )
  let bestCost = routeCost(primary, primaryScore?.total ?? 0, true)
  for (const { pair, ...score } of alternatives) {
    if (pair.sourceSide === primary.sourcePosition && pair.targetSide === primary.targetPosition) continue
    if (manualSourceSide !== undefined && pair.sourceSide !== manualSourceSide) continue
    if (manualTargetSide !== undefined && pair.targetSide !== manualTargetSide) continue
    if (orthogonalPenetratesTerminal(srcHandlerRect, tgtHandlerRect, pair.sourceSide, pair.targetSide)) continue
    const alternative = routeForSides(pair.sourceSide, pair.targetSide)
    const cost = routeCost(alternative, score.total, false)
    if (cost < bestCost) {
      bestRoute = alternative
      bestCost = cost
    }
  }
  return bestRoute
}

/**
 * Whether a route still starts and ends at the given handle centres. A route
 * planned for older node positions fails this, so it is not drawn for a node
 * that has since moved.
 */
export function routeEndsAt(
  route: Pick<EdgeRouteResult, 'sourcePoint' | 'targetPoint'>,
  source: { x: number; y: number },
  target: { x: number; y: number },
  tolerance = 1,
): boolean {
  return (
    Math.abs(route.sourcePoint.x - source.x) <= tolerance &&
    Math.abs(route.sourcePoint.y - source.y) <= tolerance &&
    Math.abs(route.targetPoint.x - target.x) <= tolerance &&
    Math.abs(route.targetPoint.y - target.y) <= tolerance
  );
}
