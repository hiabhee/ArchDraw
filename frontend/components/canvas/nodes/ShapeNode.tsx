'use client';

import { readNodeContent } from '@hiabhee/archdraw-mcp-server/node-content';
import { RichNode } from './RichNode';

import { memo, useLayoutEffect, useRef } from 'react';
import { NodeProps, useUpdateNodeInternals } from 'reactflow';
import { useCanvasTheme } from '@/lib/theme/appTheme';
import {
  LIGHT_NODE_STYLES,
  DARK_NODE_STYLES,
  getConcernColor,
} from '@/lib/theme/stylingConstants';
import {
  resolveShapeNodeDimensions,
} from '@/lib/diagram/nodes/shapeNodeDimensions';
import { getShapeLabelMaxWidth } from '@/lib/diagram/nodes/shapeTextLayout';
import { useCanvasView } from '@/lib/diagram/canvas/CanvasHostContext';
import { LiveActivityBadge } from './LiveActivityBadge';
import { findNodeById } from '@/store/diagram/derive';
import { useDiagramStore } from '@/store/diagramStore';
import { wrapperMatchesSize } from '@/lib/diagram/nodes/wrapperSize';
import { resolveNodeIconVisibility } from '@/lib/diagram/nodes/nodeIconVisibility';
import { type ShapeType } from '@/lib/diagram/nodes/shapeRegistry';
import { useDiagramAesthetics } from '@/lib/theme/useDiagramAesthetics';
import { isStudioRenderStyle } from '@/lib/theme/renderStyles';
import './nodeStyles.css';
import type { ShapeNodeData } from './shapes/types';
import { resolveShapeLabelLayout, type ShapeLabelLayout } from './shapes/labelLayout';
import { Rectangle, Diamond, Circle, Parallelogram, CustomShape, CustomLayers } from './shapes/basicShapes';
import { Cylinder, HorizontalPipeCylinder } from './shapes/cylinders';
import {
  Hexagon,
  Cloud,
  Actor,
  Monitor,
  Mobile,
  DashedRectangle,
  Document,
  Documents,
  Queue,
  Cache,
  FunctionShape,
  Container,
  Bucket,
} from './shapes/silhouettes';

export type { ShapeType };
export type { ShapeNodeData, ShapeLabelLayout };
export { resolveShapeLabelLayout };

type UpdateNodeInternals = ReturnType<typeof useUpdateNodeInternals>;
const pendingInternals = new Map<UpdateNodeInternals, Set<string>>();

/**
 * Coalesce handle re-measurement across nodes. Each call rebuilds React
 * Flow's nodeInternals and re-renders every edge and handle, so a diagram
 * mounting 40 nodes must measure once, not 40 times.
 */
function queueNodeInternalsUpdate(update: UpdateNodeInternals, id: string) {
  const ids = pendingInternals.get(update);
  if (ids) { ids.add(id); return; }
  pendingInternals.set(update, new Set([id]));
  queueMicrotask(() => {
    const batch = pendingInternals.get(update);
    pendingInternals.delete(update);
    if (batch?.size) update([...batch]);
  });
}

/** Fit to optical grid; wrap long labels inside the silhouette mid-band. */
function resolveShapeSize(data: ShapeNodeData, showIcon?: boolean, compact = false): { width: number; height: number; labelMaxWidth: number } {
  const { width: resolvedWidth, height: resolvedHeight } = resolveShapeNodeDimensions(
    { ...data, showIcon }, compact ? 'studio-minimal' : undefined,
  );
  return {
    width: resolvedWidth,
    height: resolvedHeight,
    labelMaxWidth: getShapeLabelMaxWidth(data.shape, resolvedWidth, 'title'),
  };
}

function concernHintForShape(data: ShapeNodeData): string {
  if (data.category || data.serviceType) return data.category || data.serviceType || '';
  switch (data.shape) {
    case 'actor':
    case 'monitor':
    case 'mobile':
      return 'client';
    case 'cylinder':
    case 'cache':
    case 'bucket':
      return 'data';
    case 'queue':
      return 'async';
    case 'cloud':
    case 'dashed-rectangle':
      return 'external';
    default:
      return 'compute';
  }
}

function colorWash(color: string, alpha: number): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) return color;
  const r = parseInt(color.slice(1, 3), 16);
  const g = parseInt(color.slice(3, 5), 16);
  const b = parseInt(color.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// ── Main component ────────────────────────────────────────────────────────────

function ShapeNodeComponent({ id, data, selected }: NodeProps<ShapeNodeData>) {
  const { isDark } = useCanvasTheme();
  const aesthetics = useDiagramAesthetics();
  const { renderStyleId } = aesthetics;
  const studio = isStudioRenderStyle(renderStyleId);
  const studioDarkSelected = studio && isDark && selected;
  const baseStyles = isDark ? DARK_NODE_STYLES : LIGHT_NODE_STYLES;
  const styles = {
    ...baseStyles,
    background: aesthetics.colors.nodeFill,
    border: aesthetics.colors.nodeStroke,
    titleColor: aesthetics.colors.title,
    subtitleColor: aesthetics.colors.subtitle,
    shadow: aesthetics.colors.shadow,
  };
  const backplates = styles.backplates;
  const { iconMode, readOnly } = useCanvasView();
  // Resolve icon visibility for dynamic sizing — nodes shrink when icons are off.
  const nodeShowIcon = resolveNodeIconVisibility(iconMode, data.showIcon, false);
  // Studio uses one compact card vocabulary instead of the normal semantic
  // silhouettes. The node's persisted shape remains untouched; this is visual only.
  const studioData = studio ? { ...data, shape: 'rounded-rectangle' as const } : data;
  const themeAccent = data.accentColor || getConcernColor(concernHintForShape(data), aesthetics.concerns);
  const themedData: ShapeNodeData = {
    ...studioData,
    // Legacy/generated `data.color` is not a user override. Resolve its
    // semantic concern through the active palette, matching SystemNode.
    accentColor: themeAccent,
    ...(studio
      ? {
          fillColor: studioDarkSelected ? '#f7f9fc' : aesthetics.colors.nodeFill,
          strokeColor: selected
            ? themeAccent
            : isDark ? 'rgba(148, 163, 184, 0.22)' : colorWash(themeAccent, 0.36),
        }
      : {}),
  };
  const { width, height, labelMaxWidth } = resolveShapeSize(themedData, nodeShowIcon, studio);
  const sized = { width, height, labelMaxWidth };
  const updateNodeInternals = useUpdateNodeInternals();
  const updateNodeSize = useDiagramStore((s) => s.updateNodeSize);
  // Guard against React Flow's measured node.width/node.height (floats from
  // getBoundingClientRect / subpixel + border box-sizing) never exactly
  // equaling our integer-computed width/height. Comparing stored node.width
  // vs the computed width ping-pongs forever (RF re-measures, reports a float
  // dimension change, applyNodeChanges overwrites node.width, effect refires →
  // "Maximum update depth exceeded"). Compare against our OWN persisted
  // data.nodeWidth/nodeHeight integers instead, which settle exactly once we
  // write them.
  // Size write-back only happens in the editor; viewers keep the size the
  // diagram was saved with and must not touch the editor's canvas.
  const storedNodeWidth = useDiagramStore((s) => {
    if (readOnly) return undefined;
    const n = findNodeById(s.nodes, id);
    return (n?.data as { nodeWidth?: number } | undefined)?.nodeWidth;
  });
  const storedNodeHeight = useDiagramStore((s) => {
    if (readOnly) return undefined;
    const n = findNodeById(s.nodes, id);
    return (n?.data as { nodeHeight?: number } | undefined)?.nodeHeight;
  });

  // Guard against synchronous update loops: width/height are derived from data,
  // and updateNodeSize writes back to data. Without a ref guard, a float vs int
  // mismatch (React Flow measured vs grid-snapped) or a stale closure can cause
  // useLayoutEffect to fire every commit and hit "Maximum update depth exceeded".
  // Track the last size we pushed to the store and only push when it truly changes.
  // The wrapper's own size (what React Flow draws, measures and routes edges to). A saved or
  // reloaded node can carry an older size here while `data` is already current.
  const wrapperWidth = useDiagramStore((s) => (readOnly ? undefined : findNodeById(s.nodes, id)?.width));
  const wrapperHeight = useDiagramStore((s) => (readOnly ? undefined : findNodeById(s.nodes, id)?.height));
  const lastPushedSizeRef = useRef<{ w: number; h: number; ww?: number | null; wh?: number | null } | null>(null);

  useLayoutEffect(() => {
    if (readOnly) return;
    const wrapperOk = wrapperMatchesSize({ width: wrapperWidth, height: wrapperHeight }, width, height);
    if (storedNodeWidth === width && storedNodeHeight === height && wrapperOk) {
      lastPushedSizeRef.current = { w: width, h: height };
      return;
    }
    // Already pushed this size for this very wrapper size: pushing again cannot help (and would loop).
    if (
      lastPushedSizeRef.current &&
      lastPushedSizeRef.current.w === width &&
      lastPushedSizeRef.current.h === height &&
      (wrapperOk || (lastPushedSizeRef.current.ww === wrapperWidth && lastPushedSizeRef.current.wh === wrapperHeight))
    ) {
      return;
    }
    lastPushedSizeRef.current = { w: width, h: height, ww: wrapperOk ? undefined : wrapperWidth, wh: wrapperOk ? undefined : wrapperHeight };
    // Defer store write to next microtask so React Flow's internal
    // commit finishes before we trigger a Zustand set(). This breaks the
    // synchronous loop: effect -> set -> render -> effect -> set ...
    queueMicrotask(() => {
      // Re-check after defer — another effect may have already synced.
      const cur = useDiagramStore.getState().nodes.find((nd) => nd.id === id);
      const curW = (cur?.data as { nodeWidth?: number } | undefined)?.nodeWidth;
      const curH = (cur?.data as { nodeHeight?: number } | undefined)?.nodeHeight;
      if (curW === width && curH === height && wrapperMatchesSize(cur, width, height)) return;
      updateNodeSize(id, { width, height });
    });
  }, [id, width, height, storedNodeWidth, storedNodeHeight, wrapperWidth, wrapperHeight, updateNodeSize, readOnly]);

  // updateNodeInternals is a React Flow imperative handle; calling it
  // synchronously on every size change can trigger onNodesChange -> set
  // -> effect loop. Defer and coalesce (across all nodes).
  useLayoutEffect(() => {
    queueNodeInternalsUpdate(updateNodeInternals, id);
  }, [id, width, height, updateNodeInternals]);

  const shellProps = {
    id,
    data: themedData,
    selected: !!selected,
    backplates,
    isDark,
    styles,
    sketch: renderStyleId === 'sketch',
    brutal: renderStyleId === 'neubrutalism',
    studio,
    metallic: aesthetics.render.nodeMaterial === 'metallic',
    ...sized,
  };

  const renderShape = () => {
    if (data.customPath) return <CustomShape {...shellProps} />;
    if (studio) return <Rectangle {...shellProps} rounded />;
    switch (data.shape) {
      case 'diamond':          return <Diamond {...shellProps} />;
      case 'cylinder': {
        // Legacy horizontal cylinder (pipe) vs vertical drum — check axis
        const axis = (data as { cylinderAxis?: string }).cylinderAxis;
        if (axis === 'horizontal') return <HorizontalPipeCylinder {...shellProps} />;
        return <Cylinder {...shellProps} />;
      }
      case 'queue':            return <Queue {...shellProps} />;
      case 'cache':            return <Cache {...shellProps} />;
      case 'function':         return <FunctionShape {...shellProps} />;
      case 'container':        return <Container {...shellProps} />;
      case 'bucket':           return <Bucket {...shellProps} />;
      case 'circle':           return <Circle {...shellProps} />;
      case 'parallelogram':    return <Parallelogram {...shellProps} />;
      case 'hexagon':          return <Hexagon {...shellProps} />;
      case 'cloud':            return <Cloud {...shellProps} />;
      case 'actor':            return <Actor {...shellProps} />;
      case 'monitor':          return <Monitor {...shellProps} />;
      case 'mobile':           return <Mobile {...shellProps} />;
      case 'dashed-rectangle': return <DashedRectangle {...shellProps} />;
      case 'document':         return <Document {...shellProps} />;
      case 'documents':        return <Documents {...shellProps} />;
      case 'rounded-rectangle':
      case 'rectangle':         return <Rectangle {...shellProps} rounded />;
      default:                 return <Rectangle {...shellProps} rounded />;
    }
  };

  return (
    <>
      {renderShape()}
      {!data.customPath && data.customElements?.length ? <CustomLayers {...shellProps} /> : null}
      <LiveActivityBadge nodeId={id} />
    </>
  );
}

export const ShapeNode = memo(function ShapeNode(props: NodeProps<ShapeNodeData>) {
  const blocks = readNodeContent(props.data.content);
  return blocks.length ? <RichNode {...props} blocks={blocks} /> : <ShapeNodeComponent {...props} />;
});
