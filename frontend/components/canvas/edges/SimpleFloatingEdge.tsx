'use client';

import { BRUTAL_ARROWHEAD_LENGTH, BRUTAL_ARROWHEAD_WIDTH } from '@/lib/theme/renderStyles/neubrutalism';
import { useMemo, useRef, useCallback, useState, useEffect } from 'react';
import { withoutDecorNodes } from '@/lib/diagram/nodes/infographicNodes';
import ReactDOM from 'react-dom';
import { EdgeLabelRenderer, EdgeProps, useReactFlow, useStore, useStoreApi, ReactFlowState, Position, Edge } from 'reactflow';
import { computeEdgeRoute, routeEndsAt } from '@/lib/diagram/edges/edgeRouteBuilder';
import { buildDragPreviewRoute } from '@/lib/diagram/edges/dragPreviewRoute';
import { movesWithDrag } from '@/lib/diagram/edges/dragAttachment';
import { getPointOnPath, findClosestT, shortenSvgPathEnd, SKETCH_ARROWHEAD_TRIM_PX } from '@/lib/diagram/edges/edgeLabelDrag';
import { pathEndTangentAngle } from '@/lib/diagram/edges/pathTangent';
import { buildSmoothStepSvg, trimWaypointsEnd } from '@/lib/diagram/edges/collisionFreeEdgePath';
import { composeEdgeDisplayLabel } from '@/lib/diagram/edges/edgeLabelLayout';
import { useDiagramDragging, useDiagramGeometryEdge } from './DiagramGeometryProvider';
import { buildEdgePathGeometry } from '@/lib/diagram/edges/edgePathGeometry';
import { buildDefaultOrthogonalWaypoints } from '@/lib/diagram/edges/handlerPairScorer';
import type { EdgeRouteResult } from '@/lib/diagram/edges/edgeRouteBuilder';

import { useCanvasHost, useCanvasView } from '@/lib/diagram/canvas/CanvasHostContext';
import { useDiagramStore } from '@/store/diagramStore';
import { DIAGRAM_CONSTANTS } from '@/lib/diagram/constants/diagram';
import { useCanvasTheme } from '@/lib/theme/appTheme';
import { EdgeLabel } from './EdgeLabel';
import { EdgeToolbar } from './EdgeToolbar';
import { EdgeContextMenu } from './EdgeContextMenu';
import { resolveEdgeStrokeDasharray } from '@/lib/diagram/edges/edgeStroke';
import type { EdgeData } from '@/data/edgeTypes';
import { resolveEdgePalette } from '@/lib/theme/edgeColors';
import { isPrimaryEdge } from '@/lib/diagram/edges/edgeHierarchy';
import { getStrokeRenderer, isStudioRenderStyle } from '@/lib/theme/renderStyles';
import { useDiagramAesthetics } from '@/lib/theme/useDiagramAesthetics';

/** Darken a hex color by a fixed amount; leaves non-hex colors untouched. */
function darkenColor(color: string, amount: number): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) return color;
  const n = parseInt(color.slice(1), 16);
  const r = Math.max(0, ((n >> 16) & 0xff) - amount);
  const g = Math.max(0, ((n >> 8) & 0xff) - amount);
  const b = Math.max(0, (n & 0xff) - amount);
  return `rgb(${r}, ${g}, ${b})`;
}

function buildSolidArrowheadPath(
  tip: { x: number; y: number },
  angle: number,
  length = 14,
  width = 12,
): string {
  const backX = tip.x - Math.cos(angle) * length;
  const backY = tip.y - Math.sin(angle) * length;
  const normalX = Math.cos(angle + Math.PI / 2);
  const normalY = Math.sin(angle + Math.PI / 2);
  const halfWidth = width / 2;
  const left = {
    x: backX + normalX * halfWidth,
    y: backY + normalY * halfWidth,
  };
  const right = {
    x: backX - normalX * halfWidth,
    y: backY - normalY * halfWidth,
  };
  return `M ${tip.x} ${tip.y} L ${left.x} ${left.y} L ${right.x} ${right.y} Z`;
}

/**
 * Last route drawn for each edge. It is held while a node is dragged (see
 * `freezeRoute`) and while a new plan is being computed after a change, so
 * edges that did not move do not flash back to the placeholder shape.
 */
const lastRoutePerEdge = new Map<string, EdgeRouteResult>();

/** The live route for an edge on a dragged node, from the two nodes' current boxes (undefined until both are measured). */
function liveDragRoute(
  internals: ReactFlowState['nodeInternals'],
  source: string,
  target: string,
  direction: 'LR' | 'TD',
) {
  const rectOf = (id: string) => {
    const node = internals.get(id);
    if (!node || !node.width || !node.height) return undefined;
    const at = node.positionAbsolute ?? node.position;
    return { x: at.x, y: at.y, width: node.width, height: node.height };
  };
  const from = rectOf(source);
  const to = rectOf(target);
  return from && to ? buildDragPreviewRoute(from, to, direction) : undefined;
}
const routeKey = (id: string, source: string, target: string) => `${id}\u0000${source}\u0000${target}`;

export default function SimpleFloatingEdge({
  id,
  source,
  target,
  label,
  data,
  selected,
  style: edgeStyle,
  sourceX: _sourceX = 0,
  sourceY: _sourceY = 0,
  targetX: _targetX = 0,
  targetY: _targetY = 0,
  sourcePosition: _sourcePosition = Position.Right,
  targetPosition: _targetPosition = Position.Left,
  sourceHandleId,
  targetHandleId,
  markerEnd,
}: EdgeProps<EdgeData>) {
  // Node positions are read on demand, never subscribed to: a subscription would
  // re-render every edge on every drag frame.
  const rfStore = useStoreApi();
  const edges = useStore((s: ReactFlowState) => s.edges);
  const zoom = useStore((s: ReactFlowState) => s.transform[2]);
  const labelZoom = useCanvasHost().labelZoom ?? zoom;
  const nodeDragging = useDiagramDragging();
  const { getViewport } = useReactFlow();
  const { readOnly, direction, iconMode } = useCanvasView();
  const updateEdgeDataInStore = useDiagramStore((s) => s.updateEdgeData);
  // Viewers render someone else's diagram: never write waypoint/label fixes
  // into the editor's active canvas.
  const updateEdgeData = useCallback<typeof updateEdgeDataInStore>(
    (edgeId, patch) => { if (!readOnly) updateEdgeDataInStore(edgeId, patch); },
    [readOnly, updateEdgeDataInStore],
  );
  const { renderStyleId, colors } = useDiagramAesthetics();
  const geometry = useDiagramGeometryEdge(id);
  const [labelEditing, setLabelEditing] = useState(false);

  // Extract primitive data values for stable memoization
  const edgeVariant = data?.edgeVariant;
  const isBundle = data?.isBundle;
  const isAsync = edgeVariant === 'dashed' || data?.async || data?.connectionType === 'async';
  const _customWaypoints = data?.customWaypoints as Array<{ x: number; y: number }> | undefined;
  const responseLabel = data?.responseLabel;
  const isReturn = data?.isReturn || false;
  const bundledEdges = data?.bundledEdges;
  const isDenseBundle = (data as Record<string, unknown>)?.isDenseBundle === true;

  // While a node is dragged: edges that don't touch it keep their route (no work,
  // no re-render); edges that do touch it draw the cheap placeholder. Every edge
  // is routed once, when the drag ends.
  // A node inside a dragged group counts too: React Flow flags only the group, but
  // everything in it moves, so its edges must follow instead of staying behind.
  const touchesDraggedNode = useStore((s: ReactFlowState) => {
    const get = (id: string) => s.nodeInternals.get(id);
    return movesWithDrag(get, source) || movesWithDrag(get, target);
  });
  const freezeRoute = nodeDragging && !touchesDraggedNode;
  const attachedToDrag = nodeDragging && touchesDraggedNode;
  // Changes once, when the drag ends, so routing re-runs then and not per frame.
  const layoutStamp = useStore((s: ReactFlowState) => (nodeDragging ? null : s.nodeInternals));

  const route = useMemo(() => {
    // Re-route once the drag ends: this dependency changes only then.
    void layoutStamp;
    const held = lastRoutePerEdge.get(routeKey(id, source, target));
    if (freezeRoute && held) return held;
    const planned = attachedToDrag ? undefined : geometry.route;
    if (planned) return planned;
    // The plan is being recomputed (after a drop or an edit). An edge whose
    // handles did not move keeps the route it had; only edges that did move
    // fall back to the placeholder.
    if (
      geometry.provisional && !attachedToDrag && held &&
      routeEndsAt(held, { x: _sourceX, y: _sourceY }, { x: _targetX, y: _targetY })
    ) return held;
    if (geometry.provisional || attachedToDrag) {
      // The diagram-wide plan is still being computed (off the main thread).
      // Don't route here: every node measurement re-renders every edge, and a
      // full obstacle-aware route per edge per render froze the page on
      // diagrams of ~50 nodes. Draw a smoothstep placeholder — never a
      // straight diagonal — until the plan replaces it.
      const s = { x: _sourceX, y: _sourceY };
      const t = { x: _targetX, y: _targetY };
      let waypoints = [s, t];
      let sourceSide = _sourcePosition;
      let targetSide = _targetPosition;
      try {
        // An edge on the node being dragged follows it live, and re-picks its sides
        // from the two boxes as they move (so it swings round to the facing side
        // instead of waiting for the drop). Others use the handle positions.
        // Preview edges can omit handle IDs. Until the route plan is ready,
        // use the measured boxes instead of React Flow's default handles.
        const useMeasuredBoxes = attachedToDrag || (readOnly && geometry.provisional);
        const live = useMeasuredBoxes && source !== target
          ? liveDragRoute(rfStore.getState().nodeInternals, source, target, direction)
          : undefined;
        if (live) {
          waypoints = live.waypoints;
          sourceSide = live.sourcePosition;
          targetSide = live.targetPosition;
        } else {
          const built = buildDefaultOrthogonalWaypoints(
            s,
            t,
            _sourcePosition as unknown as Parameters<typeof buildDefaultOrthogonalWaypoints>[2],
            _targetPosition as unknown as Parameters<typeof buildDefaultOrthogonalWaypoints>[3],
            0,
          );
          if (built.length >= 2) waypoints = built;
        }
      } catch {
        // fall through with the direct endpoints
      }
      const radius = renderStyleId === 'neubrutalism' ? 10 : 24;
      const path = { kind: 'orthogonal' as const, waypoints, cornerRadius: radius };
      const renderedPath = buildEdgePathGeometry(path);
      return {
        sourcePosition: sourceSide, targetPosition: targetSide,
        // The route's ends are its first and last points. The last is not waypoints[1]:
        // that is the first bend, and the arrowhead and label sit at the target point.
        sourcePoint: waypoints[0], targetPoint: waypoints[waypoints.length - 1], waypoints,
        svgPath: renderedPath.d, path, renderedPath, status: 'ok', violations: [], expandedStates: 0,
      } as EdgeRouteResult;
    }
    const nodes = withoutDecorNodes(Array.from(rfStore.getState().nodeInternals.values()));
    const edgeObj: Edge = {
      id,
      source,
      target,
      sourceHandle: sourceHandleId,
      targetHandle: targetHandleId,
      data,
    } as Edge;
    return computeEdgeRoute(
      edgeObj,
      nodes,
      edges,
      direction,
      renderStyleId,
      {
        // React Flow already gives custom edges the measured handle centers.
        // Recomputing these from node bounds can disagree with dynamic handle
        // slots (and with CSS-positioned handles), producing visible gaps.
        source: { x: _sourceX, y: _sourceY },
        target: { x: _targetX, y: _targetY },
      },
      iconMode,
      { straightEdges: false },
    );
  }, [
    id, source, target, sourceHandleId, targetHandleId, data,
    layoutStamp, rfStore, edges, direction, renderStyleId, iconMode,
    _sourceX, _sourceY, _targetX, _targetY, _sourcePosition, _targetPosition, readOnly,
    geometry.route, geometry.provisional, freezeRoute, attachedToDrag,
  ]);

  useEffect(() => {
    if (!freezeRoute) lastRoutePerEdge.set(routeKey(id, source, target), route);
  }, [id, source, target, route, freezeRoute]);
  useEffect(() => () => { lastRoutePerEdge.delete(routeKey(id, source, target)); }, [id, source, target]);

  const {
    sourcePosition: _sourcePos,
    targetPosition: _targetPos,
    sourcePoint: { x: sx, y: sy },
    targetPoint: { x: tx, y: ty },
    svgPath: edgePath,
    waypoints: routeWaypoints,
  } = route;

  // React Flow can briefly render an edge before both terminals are in
  // nodeInternals; keep the last good path so sketch overlays don't blink out.
  // Storing prior-render info via a conditional setState during render is the
  // React-sanctioned pattern (docs: "storing information from previous renders").
  const [lastGoodEdgePath, setLastGoodEdgePath] = useState('');
  if (edgePath && edgePath !== lastGoodEdgePath) {
    setLastGoodEdgePath(edgePath);
  }
  const stableEdgePath = edgePath || lastGoodEdgePath;
  const routeDiagnostic = route.status === 'ok'
    ? undefined
    : route.status === 'failed'
      ? `Route unresolved: ${route.failureReason ?? 'no valid path found'}`
      : `Route intersects geometry: ${route.violations.map((violation) => violation.code.replaceAll('_', ' ').toLowerCase()).join(', ') || 'review connection'}`;

  const [isHovered, setIsHovered] = useState(false);

  const intermediateWaypoints = useMemo(() => {
    const stored = data?.customWaypoints as Array<{ x: number; y: number }> | undefined;
    if (stored && stored.length > 0) return stored;
    // An auto-routed edge has no stored bends yet: offer its current bends as
    // handles (the first drag stores them via ensureCustomWaypoints, which
    // slices the same route), or the edge could never be reshaped.
    if (readOnly) return [];
    return route.waypoints.slice(1, -1);
  }, [data?.customWaypoints, readOnly, route.waypoints]);

  const ensureCustomWaypoints = useCallback(() => {
    const currentCustom = useDiagramStore.getState().edges.find(e => e.id === id)?.data?.customWaypoints;
    if (currentCustom && (currentCustom as Array<{ x: number; y: number }>).length > 0) {
      return currentCustom as Array<{ x: number; y: number }>;
    }
    const computed = route.waypoints.slice(1, -1);
    if (computed.length > 0) {
      updateEdgeData(id, { customWaypoints: computed });
      return computed;
    }
    return [];
  }, [id, route.waypoints, updateEdgeData]);

  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);

  const handleWaypointDrag = useCallback((waypointIndex: number) => {
    return (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const startCustom = ensureCustomWaypoints() as Array<{ x: number; y: number }>;
      const startIndex = waypointIndex;

      const onMouseMove = (ev: MouseEvent) => {
        const { x: vpX, y: vpY, zoom } = getViewport();
        const flowX = (ev.clientX - vpX) / zoom;
        const flowY = (ev.clientY - vpY) / zoom;
        const snappedX = Math.round(flowX / 20) * 20;
        const snappedY = Math.round(flowY / 20) * 20;

        const updated = [...startCustom];
        updated[startIndex] = { x: snappedX, y: snappedY };
        updateEdgeData(id, { customWaypoints: updated });
      };

      const onMouseUp = () => {
        dragCleanupRef.current = null;
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
      dragCleanupRef.current = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };
    };
  }, [ensureCustomWaypoints, getViewport, id, updateEdgeData]);

  const handleEdgeDoubleClick = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setLabelEditing(true);
  }, []);

  // React to the store "edit label" command (raised by EdgeContextMenu /
  // Canvas). This is an external-store event, so subscribe to the store rather
  // than setting state synchronously inside an effect.
  useEffect(() => {
    return useDiagramStore.subscribe((state, prevState) => {
      if (state.pendingLabelEdgeId === id && prevState.pendingLabelEdgeId !== id) {
        setLabelEditing(true);
        useDiagramStore.getState().setPendingLabelEdgeId(null);
      }
    });
  }, [id]);

  const handleWaypointRemove = useCallback((waypointIndex: number) => {
    return (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const currentCustom = (data?.customWaypoints as Array<{ x: number; y: number }> | undefined) || route.waypoints.slice(1, -1);
      if (currentCustom.length <= 1) {
        updateEdgeData(id, { customWaypoints: undefined });
        return;
      }
      const newCustom = [...currentCustom];
      newCustom.splice(waypointIndex, 1);
      updateEdgeData(id, { customWaypoints: newCustom });
    };
  }, [data?.customWaypoints, id, route.waypoints, updateEdgeData]);

  const { isDark } = useCanvasTheme();
  const sketch = renderStyleId === 'sketch';
  const brutal = renderStyleId === 'neubrutalism';
  // Global label placement: pass render style so the neubrutalism pill (larger
  // + hard shadow + larger arrowhead) reserves more room from nodes/marker.
  // A label placed on a route that is being dragged is stale until the drag ends.
  const labelLayout = attachedToDrag ? undefined : geometry.label;
  const sketchInk = useMemo(
    () => (sketch || isStudioRenderStyle(renderStyleId))
      ? { primary: colors.edgePrimary, default: colors.edgeDefault, supporting: colors.edgeDefault, dep: colors.edgeDefault, async: colors.edgeAsync, stream: colors.edgePrimary, event: colors.edgeAsync }
      : undefined,
    [sketch, renderStyleId, colors.edgePrimary, colors.edgeDefault, colors.edgeAsync],
  );

  const strokeStyle: React.CSSProperties = useMemo(() => {
    const palette = resolveEdgePalette(data as Record<string, unknown> | undefined, isDark, sketch, sketchInk);
    let stroke = edgeStyle?.stroke || palette.stroke;
    // Summary edges (high-level view) stand for several calls: thicker per call.
    const connectionCount = Number((data as Record<string, unknown> | undefined)?.connectionCount) || 1;
    const weight = Math.min(connectionCount - 1, 4) * 0.6;
    const baseWidth = (brutal
      ? (palette.isPrimary ? 3 : 2.75)
      : (palette.strokeWidth ?? DIAGRAM_CONSTANTS.edge.strokeWidth)) + weight;

    if (isBundle) {
      stroke = isDenseBundle ? '#475569' : '#94a3b8';
    }

    const isPrimary =
      palette.isPrimary === true ||
      isPrimaryEdge(data as Record<string, unknown> | undefined) ||
      edgeVariant === 'thick';
    const isHoverState = selected || isHovered;
    const strokeWidth =
      isHoverState
        ? baseWidth + 0.75
        : baseWidth;

    // Color bump on hover/focus: darken non-accent connectors so they read
    // more strongly when the user is inspecting them.
    if (isHoverState && !isPrimary && !isBundle) {
      stroke = darkenColor(stroke, isDark ? 10 : 20);
    }

    const strokeDasharray = route.status === 'failed'
      ? '5 4'
      : route.status === 'invalid'
        ? '8 3 2 3'
        : resolveEdgeStrokeDasharray(
      data as Record<string, unknown> | undefined,
      edgeStyle,
    );

    if (route.status === 'failed') stroke = '#ef4444';
    else if (route.status === 'invalid') stroke = '#f59e0b';

    const opacity = isHoverState
      ? 1
      : isBundle
        ? 0.85
        : (palette.opacity ?? (isAsync ? 0.92 : 0.9));

    return {
      stroke,
      strokeWidth,
      strokeDasharray,
      transition: 'stroke 0.2s, stroke-width 0.2s, opacity 0.2s',
      opacity,
    };
  }, [edgeStyle, isAsync, selected, isHovered, isDark, isBundle, edgeVariant, isDenseBundle, data, sketch, sketchInk, brutal, route.status]);

  const resolvedStroke = typeof strokeStyle.stroke === 'string' ? strokeStyle.stroke : undefined;
  const arrowheadColor = resolvedStroke ?? '#94a3b8';

  // Always show arrowhead — every edge keeps its marker even when
  // multiple edges share a terminal side. Previously only the first
  // edge in a merged group drew the tip, which looked like markers
  // disappearing during rearrange.
  const showMergedTargetMarker = true;

  const sketchDrawPath = useMemo(() => {
    if (!stableEdgePath) return '';
    if (routeWaypoints.length >= 2) {
      return buildSmoothStepSvg(
        trimWaypointsEnd(routeWaypoints, SKETCH_ARROWHEAD_TRIM_PX),
        24,
      );
    }
    return shortenSvgPathEnd(stableEdgePath, SKETCH_ARROWHEAD_TRIM_PX);
  }, [stableEdgePath, routeWaypoints]);

  const precisionArrowheadPath = useMemo(() => {
    if (sketch || !showMergedTargetMarker || !markerEnd || !stableEdgePath) return '';
    try {
      const pathEnd =
        routeWaypoints.length >= 2
          ? routeWaypoints[routeWaypoints.length - 2]
          : getPointOnPath(stableEdgePath, 0.98);
      const endAngle = pathEndTangentAngle(stableEdgePath) ?? Math.atan2(ty - pathEnd.y, tx - pathEnd.x);
      // Neubrutalism keeps the heavy pill + hard shadow large, so a smaller
      // arrowhead keeps the target marker from being swallowed under the label.
      const arrowhead = brutal ? buildSolidArrowheadPath({ x: tx, y: ty }, endAngle, BRUTAL_ARROWHEAD_LENGTH, BRUTAL_ARROWHEAD_WIDTH) : buildSolidArrowheadPath({ x: tx, y: ty }, endAngle);
      return arrowhead;
    } catch {
      return '';
    }
  }, [sketch, showMergedTargetMarker, markerEnd, stableEdgePath, routeWaypoints, tx, ty, brutal]);

  const sketchMarkup = useMemo(() => {
    if (!sketch || !sketchDrawPath) return '';
    const rough = getStrokeRenderer('rough');
    const seed = rough.seedFor(id);
    // Sketch palette: warm hand-ink spine + thinned strokes (from resolved tokens).
    const palette = resolveEdgePalette(data as Record<string, unknown> | undefined, isDark, true, sketchInk);
    // In sketch mode, always use the palette stroke (not data.color) to ensure consistent hand-drawn ink
    const strokeColor = palette.stroke;
    const width = palette.strokeWidth ?? DIAGRAM_CONSTANTS.edge.strokeWidth;
    const dasharray = strokeStyle.strokeDasharray ? String(strokeStyle.strokeDasharray) : undefined;
    const pathSVG = rough.renderEdgePath(
      sketchDrawPath,
      { d: sketchDrawPath, stroke: strokeColor, strokeWidth: width, dasharray, opacity: 1 },
      seed,
    );
    const parts = [pathSVG];
    if (showMergedTargetMarker) {
      try {
        const pathEnd =
          routeWaypoints.length >= 2
            ? trimWaypointsEnd(routeWaypoints, SKETCH_ARROWHEAD_TRIM_PX).at(-1)!
            : getPointOnPath(sketchDrawPath, 1);
        const endAngle = pathEndTangentAngle(stableEdgePath) ?? Math.atan2(ty - pathEnd.y, tx - pathEnd.x);
        parts.push(rough.renderArrowhead({ x: tx, y: ty }, endAngle, strokeColor, seed));
      } catch {
        // ignore — fall back to no arrowhead
      }
    }
    return parts.join('\n');
  }, [
    sketch, sketchDrawPath, stableEdgePath, strokeStyle.strokeDasharray, showMergedTargetMarker,
    routeWaypoints, tx, ty, id, data, isDark, sketchInk,
  ]);

  const baseForLabel =
    responseLabel && typeof responseLabel === 'string' && responseLabel.trim()
      ? (typeof label === 'string' && label.trim() ? label : data?.label)
      : (typeof data?.label === 'string' && (data.label as string).trim() ? data.label : label);
  const displayLabel = composeEdgeDisplayLabel(baseForLabel, responseLabel);

  const parallelEdges = useMemo(
    () => edges.filter((edge) =>
      (edge.source === source && edge.target === target) ||
      (edge.source === target && edge.target === source)
    ).sort((a, b) => a.id.localeCompare(b.id)),
    [edges, source, target]
  );
  const labelOrder = Math.max(0, parallelEdges.findIndex((edge) => edge.id === id));
  // Read-only hosts (watch page, detailed map, high-level view) can't save a
  // moved label, so the move is kept locally for this view instead.
  const [localLabelT, setLocalLabelT] = useState<number | null>(null);
  const labelT = localLabelT ?? data?.labelT ?? (parallelEdges.length > 1 ? Math.max(0.2, Math.min(0.8, 0.5 + ((labelOrder - (parallelEdges.length - 1) / 2) * 0.15))) : 0.5);

  const labelPos = useMemo(() => {
    if (!displayLabel) return { x: (sx + tx) / 2 || 0, y: (sy + ty) / 2 || 0, angle: 0 };
    // Marketing previews intentionally value a balanced composition over the
    // production canvas's collision-avoidance heuristics.
    if (data?.labelPlacement === 'midpoint') {
      try {
        return getPointOnPath(stableEdgePath, 0.5);
      } catch {
        return { x: (sx + tx) / 2 || 0, y: (sy + ty) / 2 || 0, angle: 0 };
      }
    }
    const resolved = labelLayout;
    // A label the user placed (`labelT`) is read straight from the edge: the plan is not rebuilt while it is dragged.
    if (resolved && localLabelT === null && typeof data?.labelT !== 'number') {
      // The settled route and label share a plan. Keep the offset when the
      // planner moved the pill beside the wire to clear a card.
      if (route !== geometry.route && stableEdgePath) {
        return getPointOnPath(stableEdgePath, resolved.t);
      }
      return { x: resolved.x, y: resolved.y, angle: 0 };
    }
    try {
      return getPointOnPath(stableEdgePath, labelT);
    } catch {
      return { x: (sx + tx) / 2 || 0, y: (sy + ty) / 2 || 0, angle: 0 };
    }
  }, [labelLayout, localLabelT, displayLabel, stableEdgePath, labelT, sx, sy, tx, ty, data?.labelPlacement, data?.labelT, route, geometry.route]);

  // Labels stay small but readable: bounded counter-scale keeps them
  // legible when zoomed out without becoming drastically large. Base pill
  // is now compact (8px brutal / 6.5px precision) and max scale is capped
  // at 1.4 so zoomed-out world size never balloons.
  const rawScale = labelZoom ? 1 / labelZoom : 1;
  const labelScale = Math.min(1.4, Math.max(0.85, rawScale));
  const labelTransform = (x: number, y: number, centering: string) =>
    `translate(${x}px, ${y}px) scale(${labelScale}) ${centering}`;

  const isDragging = useRef(false);
  const [dragging, setDragging] = useState(false);

  const labelDragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      labelDragCleanupRef.current?.();
    };
  }, []);

  const handleLabelMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (labelEditing) return;
      e.preventDefault();
      e.stopPropagation();
      isDragging.current = true;
      setDragging(true);

      const onMouseMove = (ev: MouseEvent) => {
        if (!isDragging.current) return;
        const { x: vpX, y: vpY, zoom } = getViewport();
        const flowX = (ev.clientX - vpX) / zoom;
        const flowY = (ev.clientY - vpY) / zoom;
        const newT = findClosestT(stableEdgePath, flowX, flowY);
        if (readOnly) setLocalLabelT(newT);
        else if (useDiagramStore.getState().activeCanvasId) {
          updateEdgeData(id, { labelT: newT });
        }
      };

      const onMouseUp = () => {
        isDragging.current = false;
        setDragging(false);
        labelDragCleanupRef.current = null;
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
      labelDragCleanupRef.current = () => {
        isDragging.current = false;
        setDragging(false);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };
    },
    [stableEdgePath, getViewport, id, labelEditing, readOnly, updateEdgeData]
  );

  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ x: e.clientX, y: e.clientY });
  }, []);

  const closeMenu = useCallback(() => setContextMenu(null), []);

  useEffect(() => {
    if (!contextMenu) return;
    const handleClick = () => setContextMenu(null);
    window.addEventListener('click', handleClick);
    window.addEventListener('contextmenu', handleClick);
    return () => {
      window.removeEventListener('click', handleClick);
      window.removeEventListener('contextmenu', handleClick);
    };
  }, [contextMenu]);

  return (
    <>
      <path
        d={stableEdgePath}
        fill="none"
        strokeWidth={20}
        stroke="transparent"
        className="react-flow__edge-interaction"
        style={{ cursor: 'pointer' }}
        onContextMenu={handleContextMenu}
        onDoubleClick={handleEdgeDoubleClick}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      />
      <path
        id={id}
        d={stableEdgePath}
        aria-label={routeDiagnostic}
        data-geometry-status={route.status}
        fill="none"
        strokeDasharray={sketch && route.status === 'ok' ? undefined : strokeStyle.strokeDasharray}
        // Only dashed edges flow (globals.css): moving a solid edge's dash
        // offset shows nothing but repaints the edge layer every frame.
        className={!(sketch && route.status === 'ok') && strokeStyle.strokeDasharray && strokeStyle.strokeDasharray !== 'none' ? 'react-flow__edge-path arch-edge-flow' : 'react-flow__edge-path'}
        // Inline `none` for solid edges: React Flow's `.animated` rule would otherwise dash every edge,
        // hiding the solid (call) vs dashed (async) distinction.
        style={sketch && route.status === 'ok' ? { stroke: 'transparent', strokeWidth: 0, opacity: 0, pointerEvents: 'none' } : { ...strokeStyle, strokeLinecap: precisionArrowheadPath ? 'butt' : undefined, strokeDasharray: strokeStyle.strokeDasharray ?? 'none' }}
        onContextMenu={handleContextMenu}
        onDoubleClick={handleEdgeDoubleClick}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {routeDiagnostic && <title>{routeDiagnostic}</title>}
      </path>

      {precisionArrowheadPath ? (
        <path
          d={precisionArrowheadPath}
          fill={arrowheadColor}
          stroke={arrowheadColor}
          strokeWidth={0}
          style={{
            opacity: strokeStyle.opacity,
            pointerEvents: 'none',
            transition: 'fill 0.2s, stroke 0.2s, opacity 0.2s',
          }}
        />
      ) : null}

      {sketch && sketchMarkup ? (
        <g className="arch-sketch-edge" dangerouslySetInnerHTML={{ __html: sketchMarkup }} />
      ) : null}

      {selected && intermediateWaypoints.length > 0 && intermediateWaypoints.map((wp, idx) => (
        <g key={`wp-${idx}`} style={{ pointerEvents: 'all' }}>
          <circle
            cx={wp.x}
            cy={wp.y}
            r={16}
            fill="rgba(59, 130, 246, 0.1)"
            stroke="none"
            style={{ cursor: 'grab' }}
            onMouseDown={handleWaypointDrag(idx)}
            onDoubleClick={handleWaypointRemove(idx)}
          />
          <circle
            cx={wp.x}
            cy={wp.y}
            r={5}
            fill="#3b82f6"
            stroke="white"
            strokeWidth={2}
            style={{ cursor: 'grab', pointerEvents: 'none' }}
          />
        </g>
      ))}
      {(displayLabel || labelEditing) && (
        <EdgeLabelRenderer>
          <div
            data-edge-label={id}
            onMouseDown={handleLabelMouseDown}
            onDoubleClick={(e) => {
              e.stopPropagation();
            }}
            style={{
              position: 'absolute',
              transform: labelTransform(labelPos.x, labelPos.y, 'translate(-50%, -50%)'),
              transformOrigin: '0 0',
              pointerEvents: 'all',
              cursor: labelEditing ? 'text' : dragging ? 'grabbing' : 'grab',
              zIndex: 1000,
              userSelect: 'none',
              marginTop: '0px',
            }}
            title={labelEditing ? undefined : 'Double-click to edit'}
          >
            <EdgeLabel
              edgeId={id}
              label={displayLabel}
              responseLabel={typeof responseLabel === 'string' ? responseLabel : undefined}
              labelX={labelPos.x}
              labelY={labelPos.y}
              color={resolvedStroke}
              editing={labelEditing}
              onEditingChange={setLabelEditing}
            />
          </div>
        </EdgeLabelRenderer>
      )}

      {isBundle && isHovered && bundledEdges && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: labelTransform(labelPos.x, labelPos.y - 16, 'translate(-50%, -100%)'),
              transformOrigin: '0 0',
              pointerEvents: 'none',
              zIndex: 9999,
            }}
          >
            <div className="bg-popover text-popover-foreground border border-border rounded-lg shadow-xl px-3 py-2 text-xs max-w-xs flex flex-col gap-1 backdrop-blur-md bg-opacity-95">
              <div className="font-bold text-[10px] uppercase tracking-wider text-muted-foreground border-b border-border pb-1 mb-1">
                Bundled Flows ({bundledEdges.length})
              </div>
              {bundledEdges.map((e: Edge, idx: number) => (
                <div key={e.id || idx} className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                  <span className="font-semibold text-xs">{e.data?.label || e.label || 'request'}</span>
                  {e.data?.protocol && (
                    <span className="text-[9px] px-1 bg-muted text-muted-foreground rounded font-mono">
                      {e.data.protocol}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </EdgeLabelRenderer>
      )}

      {!isReturn && selected && (
        <EdgeToolbar
          edgeId={id}
          currentLabel={data?.label}
          labelX={labelPos.x}
          labelY={labelPos.y}
        />
      )}

      {!isReturn && contextMenu && ReactDOM.createPortal(
        <EdgeContextMenu
          edgeId={id}
          position={contextMenu}
          onClose={closeMenu}
        />,
        document.body
      )}
    </>
  );
}
