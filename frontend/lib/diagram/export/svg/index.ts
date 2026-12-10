import type { Node, Edge } from 'reactflow';
import type { NodeData } from '@/store/diagram/types';
import type { EdgeData } from '@/data/edgeTypes';

import { isGroupNode, type EdgeRouteDirection } from '@/lib/diagram/edges/edgeRouteBuilder';
import { composeEdgeDisplayLabel, estimateLabelSize } from '@/lib/diagram/edges/edgeLabelLayout';
import { buildEdgePathGeometry, pointAtRenderedPath } from '@/lib/diagram/edges/edgePathGeometry';
import { getCachedDiagramGeometryPlan, type DiagramGeometryPlan } from '@/lib/diagram/geometry/diagramGeometry';
import { buildShadowFilter } from './cssShadow';
import { resolveCanvasTokens, isStudioRenderStyle, type DiagramRenderStyleId } from '@/lib/theme/renderStyles';
import type { DiagramThemeId } from '@/lib/theme/stylingConstants';
import type { NodeIconMode } from '@/lib/diagram/nodes/nodeIconVisibility';
import { brutalShadowFilter } from '@/lib/theme/renderStyles/neubrutalism';
import { metallicSurfaceGradientSvgDefs } from '@/lib/theme/renderStyles/studioMetallic';
import { getEffectiveNodeDimensions } from '@/lib/diagram/nodes/shapeNodeDimensions';
import { calculateBounds, extendBounds, nodeDepth, resolveAbsolutePosition } from './nodeLayout';
import { renderSystemNode, renderTextLabel, renderImageNode, renderAnnotationNode, renderGroupNode, renderShapeNode, renderDecorNode, renderStatNode } from './renderNodes';
import { isDecorNode, infographicNodeSize, STAT_NODE_TYPE } from '@/lib/diagram/nodes/infographicNodes';
import { renderEdge } from './renderEdges';
import type { SystemNodeRenderData, EdgeRenderData } from './types';
import { escapeXml } from './svgPrimitives';
import { acceptsNodeContent, readNodeContent } from '@/lib/diagram/nodes/nodeContent';
import { renderRichNode } from './renderRichNode';

export interface SvgCanvasBackground {
  variant: 'dots' | 'lines';
  gap: number;
  size: number;
  patternColor: string | null;
  showGrid: boolean;
}

export function generatePureSVG(
  nodes: Node[],
  edges: Edge[],
  isDark: boolean = true,
  backgroundColor: string = '#0f172a',
  layoutDirection: EdgeRouteDirection = 'LR',
  renderStyleId: DiagramRenderStyleId = 'precision',
  colorThemeId: DiagramThemeId | string | null = 'default',
  iconMode: NodeIconMode = 'all',
  canvasBackground?: SvgCanvasBackground,
  /** The canvas zoom the diagram is seen at; edge labels are scaled by it as the canvas scales them. */
  viewZoom?: number,
  exportPlan?: DiagramGeometryPlan,
): string {
  const aesthetics = resolveCanvasTokens({ renderStyleId, colorThemeId, isDark });
  const rawNodeMap = new Map(nodes.map((n) => [n.id, n]));
  const visibleNodes = nodes.filter((node) => !node.hidden);

  const preparedNodes = visibleNodes.map((node) => {
    const isGroup = isGroupNode(node);
    // Text and infographic pieces are drawn at their own box, not a card's effective size.
    const isText = node.type === 'textLabelNode' || node.type === 'annotationNode' || isDecorNode(node) || node.type === STAT_NODE_TYPE;

    let w: number;
    let h: number;

    if (isText) {
      const measuredWidth = (node as Node & { measured?: { width?: number } }).measured?.width;
      const measuredHeight = (node as Node & { measured?: { height?: number } }).measured?.height;
      const own = infographicNodeSize(node, { width: measuredWidth ?? (node.type === 'textLabelNode' ? 120 : 200), height: measuredHeight ?? (node.type === 'textLabelNode' ? 40 : 120) });
      w = node.width ?? (node.data as { nodeWidth?: number })?.nodeWidth ?? own.width;
      h = node.height ?? (node.data as { nodeHeight?: number })?.nodeHeight ?? own.height;
      if (isDecorNode(node) || node.type === STAT_NODE_TYPE) { w = own.width; h = own.height; }
    } else if (isGroup) {
      w = node.width ?? (node.data as { nodeWidth?: number })?.nodeWidth ?? 300;
      h = node.height ?? (node.data as { nodeHeight?: number })?.nodeHeight ?? 200;
    } else {
      // Use the same effective dimensions as canvas (uniform 100px height) so export matches what user sees
      const eff = getEffectiveNodeDimensions(node, renderStyleId, iconMode);
      w = eff.width;
      h = eff.height;
    }

    const abs = resolveAbsolutePosition(node, rawNodeMap);

    return {
      ...node,
      width: w,
      height: h,
      position: abs,
      // Clear parent so computeEdgeRoute's getAbsolutePosition doesn't double-add the group's offset (canvas uses relative positions, export now uses absolute)
      parentNode: undefined,
      parentId: undefined,
    };
  });

  const nodeMap = new Map(preparedNodes.map((n) => [n.id, n]));
  const sortedNodes = [...preparedNodes].sort(
    (a, b) => nodeDepth(rawNodeMap.get(a.id)!, rawNodeMap) - nodeDepth(rawNodeMap.get(b.id)!, rawNodeMap),
  );

  // Every connection is drawn, as on the canvas: a request and its response (A to B and B to A)
  // are two edges with their own labels and lanes, not one merged edge.
  const processedEdges: Edge[] = [];
  const processedEdgeIds = new Set<string>();
  for (const edge of edges) {
    if (edge.hidden || processedEdgeIds.has(edge.id) || !nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue;
    processedEdgeIds.add(edge.id);
    const data = (edge.data ?? {}) as EdgeData;
    const label = data.responseLabel ? edge.label || data.label : data.label || edge.label;
    processedEdges.push({ ...edge, data: { ...data, label: typeof label === 'string' ? label : undefined } });
  }

  // Routing must use nodes with parent relationships intact so passable groups
  // (ancestors of source/target) are correctly identified. preparedNodes has
  // parents cleared and absolute positions - using it makes every group look
  // like an obstacle, causing the export to route around Compute Tier etc.
  // Build routingNodes that keep parents but have correct effective dimensions.
  const routingNodes: Node[] = visibleNodes.map((node, index) => ({
    ...node,
    width: preparedNodes[index].width,
    height: preparedNodes[index].height,
    positionAbsolute: preparedNodes[index].position,
  }));

  const geometry = exportPlan ?? getCachedDiagramGeometryPlan(routingNodes, processedEdges, {
    direction: layoutDirection,
    renderStyleId,
    iconMode,
    revision: 'svg-export',
    straightEdges: false,
    repairReturnCrossings: true,
  });

  const nodeBounds = calculateBounds(preparedNodes);
  // The image has to hold every connection and label as well as the cards: a route that detours
  // around the diagram (long edges between distant groups) would otherwise be cut off at the edge.
  const routePoints: Array<{ x: number; y: number }> = [];
  for (const route of geometry.routes.values()) {
    if (route.path.kind === 'orthogonal') routePoints.push(...route.path.waypoints);
    else routePoints.push(route.path.start, route.path.control1, route.path.control2, route.path.end);
  }
  const labels = new Map(geometry.labels);
  for (const { id, data } of processedEdges) {
    const text = composeEdgeDisplayLabel(data.label, data.responseLabel);
    if (!text || data.hideLabel) continue;
    let label = labels.get(id);
    const renderedPath = geometry.paths.get(id);
    const labelT = data.labelPlacement === 'midpoint' ? 0.5 : data.labelT;
    if (renderedPath && typeof labelT === 'number') {
      label = { ...pointAtRenderedPath(renderedPath, labelT), t: labelT };
      labels.set(id, label);
    }
    if (!label) continue;
    const { w, h } = estimateLabelSize(text, renderStyleId);
    routePoints.push({ x: label.x - w / 2, y: label.y - h / 2 }, { x: label.x + w / 2, y: label.y + h / 2 });
  }
  const bounds = extendBounds(nodeBounds, routePoints, 24);
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;

  const gridGap = Math.max(1, canvasBackground?.gap ?? 24);
  const gridPhaseX = ((-bounds.minX % gridGap) + gridGap) % gridGap;
  const gridPhaseY = ((-bounds.minY % gridGap) + gridGap) % gridGap;
  const gridColor = canvasBackground?.patternColor ?? aesthetics.cssVars['--arch-canvas-grid'] ?? (isDark ? '#94a3b8' : '#e2e8f0');
  const safeGridColor = escapeXml(gridColor);
  const dotRadius = Math.max(0.5, canvasBackground?.size ?? 1);
  const backgroundPattern = canvasBackground?.showGrid
    ? canvasBackground.variant === 'dots'
      ? `<defs><pattern id="archdraw-background-pattern" x="${gridPhaseX - dotRadius}" y="${gridPhaseY - dotRadius}" width="${gridGap}" height="${gridGap}" patternUnits="userSpaceOnUse"><circle cx="${dotRadius}" cy="${dotRadius}" r="${dotRadius}" fill="${safeGridColor}" /></pattern></defs><rect x="0" y="0" width="${width}" height="${height}" fill="url(#archdraw-background-pattern)" opacity="${isDark ? 0.35 : 0.5}" />`
      : `<defs><pattern id="archdraw-background-pattern" x="${gridPhaseX}" y="${gridPhaseY}" width="${gridGap}" height="${gridGap}" patternUnits="userSpaceOnUse"><path d="M ${gridGap} 0 H 0 V ${gridGap}" fill="none" stroke="${safeGridColor}" stroke-width="1" /></pattern></defs><rect x="0" y="0" width="${width}" height="${height}" fill="url(#archdraw-background-pattern)" opacity="${isDark ? 0.25 : 1}" />`
    : '';

  const studioSurfaceDefs = isStudioRenderStyle(renderStyleId) && aesthetics.render.nodeMaterial !== 'metallic'
    ? `<defs>${buildShadowFilter('archdraw-studio-shadow', aesthetics.colors.shadow)}</defs>`
    : '';
  // The canvas counter-scales edge labels by the zoom, clamped to 0.85 to 1.4 (SimpleFloatingEdge),
  // so they stay readable when the diagram is zoomed out. Without a known zoom, assume the diagram is
  // fitted to a 1280x720 view, which is how a shared or exported diagram is usually seen.
  const fitZoom = viewZoom && viewZoom > 0 ? viewZoom : Math.max(0.1, Math.min(1, 1280 / Math.max(1, width), 720 / Math.max(1, height)));
  const labelScale = Math.min(1.4, Math.max(0.85, 1 / fitZoom));
  const nodeElements: string[] = [];
  const groupElements: string[] = [];
  // Decoration sits under the connections, as on the canvas (zIndex below the edges).
  const decorElements: string[] = [];
  const edgeElements: string[] = [];
  const metallicSurfaceDefs = aesthetics.render.nodeMaterial === 'metallic'
    ? metallicSurfaceGradientSvgDefs(isDark)
    : '';

  for (const node of sortedNodes) {
    const nodeData: SystemNodeRenderData = {
      id: node.id,
      type: node.type || 'systemNode',
      x: node.position.x - bounds.minX,
      y: node.position.y - bounds.minY,
      width: node.width!,
      height: node.height!,
      data: node.data as NodeData,
      selected: node.selected,
    };

    const content = acceptsNodeContent(node) ? readNodeContent(node.data?.content) : [];
    if (content.length) {
      nodeElements.push(renderRichNode(nodeData, content, isDark));
    } else if (isDecorNode(node)) {
      decorElements.push(renderDecorNode(nodeData, isDark));
    } else if (node.type === STAT_NODE_TYPE) {
      nodeElements.push(renderStatNode(nodeData, isDark));
    } else if (node.type === 'imageNode') {
      nodeElements.push(renderImageNode(nodeData, isDark));
    } else if (node.type === 'textLabelNode') {
      nodeElements.push(renderTextLabel(nodeData, isDark));
    } else if (node.type === 'annotationNode') {
      nodeElements.push(renderAnnotationNode(nodeData, isDark));
    } else if (isGroupNode(node)) {
      groupElements.push(renderGroupNode(nodeData, isDark, renderStyleId, aesthetics));
    } else if (node.type === 'shapeNode') {
      nodeElements.push(renderShapeNode(nodeData, isDark, renderStyleId, aesthetics, iconMode));
    } else {
      nodeElements.push(renderSystemNode(nodeData, isDark, renderStyleId, aesthetics, iconMode));
    }
  }

  for (const edge of processedEdges) {
    const route = geometry.routes.get(edge.id);
    if (!route) continue;

    const sourceX = route.sourcePoint.x - bounds.minX;
    const sourceY = route.sourcePoint.y - bounds.minY;
    const targetX = route.targetPoint.x - bounds.minX;
    const targetY = route.targetPoint.y - bounds.minY;
    const sourcePos = route.sourcePosition;
    const targetPos = route.targetPosition;
    const isFloating = edge.type === 'simpleFloating' || (!edge.sourceHandle && !edge.targetHandle);

    const shifted = (point: { x: number; y: number }) => ({ x: point.x - bounds.minX, y: point.y - bounds.minY });
    const shiftedInput = route.path.kind === 'orthogonal'
      ? { ...route.path, waypoints: route.path.waypoints.map(shifted) }
      : { kind: 'cubic' as const, start: shifted(route.path.start), control1: shifted(route.path.control1), control2: shifted(route.path.control2), end: shifted(route.path.end) };
    const svgPath = buildEdgePathGeometry(shiftedInput).d;

    const labelAnchor = labels.get(edge.id);
    const labelX = labelAnchor ? labelAnchor.x - bounds.minX : undefined;
    const labelY = labelAnchor ? labelAnchor.y - bounds.minY : undefined;

    const edgeData: EdgeRenderData = {
      id: edge.id,
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourcePosition: sourcePos,
      targetPosition: targetPos,
      data: edge.data as EdgeData | undefined,
      style: edge.style,
      selected: edge.selected,
      isFloating,
      svgPath: svgPath || undefined,
      labelX,
      labelY,
    };

    edgeElements.push(renderEdge(edgeData, isDark, renderStyleId, aesthetics, labelScale, backgroundColor));
  }

  const geometryMetadata = escapeXml(JSON.stringify({
    status: geometry.status,
    violations: geometry.violations,
    routeStatuses: [...geometry.routes].map(([edgeId, route]) => ({ edgeId, status: route.status, violations: route.violations })),
  }));

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" preserveAspectRatio="xMidYMid meet" shape-rendering="geometricPrecision" text-rendering="geometricPrecision" data-geometry-status="${geometry.status}">
  <metadata id="archdraw-geometry">${geometryMetadata}</metadata>
  ${renderStyleId === 'neubrutalism' ? brutalShadowFilter(isDark) : ''}
  ${metallicSurfaceDefs}
  ${studioSurfaceDefs}
  ${backgroundColor === 'none' ? '' : `<rect x="0" y="0" width="${width}" height="${height}" fill="${escapeXml(backgroundColor)}"/>`}
  ${backgroundPattern}
  <g id="groups">
${groupElements.map((g) => '    ' + g.replace(/\n/g, '\n    ')).join('\n')}
  </g>
  <g id="decor">
${decorElements.map((d) => '    ' + d.replace(/\n/g, '\n    ')).join('\n')}
  </g>
  <g id="edges">
${edgeElements.map((e) => '    ' + e.replace(/\n/g, '\n    ')).join('\n')}
  </g>
  <g id="nodes">
${nodeElements.map((n) => '    ' + n.replace(/\n/g, '\n    ')).join('\n')}
  </g>
</svg>`.trim();
}
