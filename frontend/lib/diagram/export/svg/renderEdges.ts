import { BRUTAL_ARROWHEAD_LENGTH, BRUTAL_ARROWHEAD_WIDTH } from '@/lib/theme/renderStyles/neubrutalism';
import type { EdgeType, PathType } from '@/data/edgeTypes';
import { getEffectivePathType } from '@/data/edgeTypes';
import { resolveEdgeStrokeDasharray } from '@/lib/diagram/edges/edgeStroke';
import { resolveEdgeVisual } from '@/lib/diagram/edges/edgeHierarchy';
import { getPointOnPath, shortenSvgPathEnd, SKETCH_ARROWHEAD_TRIM_PX } from '@/lib/diagram/edges/edgeLabelDrag';
import { getShapePrimitives } from '@/lib/theme/shapeGeometry';
import {
  getRenderStyle,
  getStrokeRenderer,
  renderSketchBodyMarkup,
  sketchEdgeInk,
  SKETCH_PAPER_TINT,
  SKETCH_PAPER_DARK,
  SKETCH_PAPER_DARK_BORDER,
  SKETCH_INK_LIGHT_BORDER,
  SKETCH_INK_DARK_TITLE,
  SKETCH_INK_LIGHT_TITLE,
  BRUTAL_BORDER,
  BRUTAL_BORDER_DARK,
  BRUTAL_FILL_LIGHT,
  BRUTAL_FILL_DARK,
  isStudioRenderStyle,
  type DiagramRenderStyleId,
} from '@/lib/theme/renderStyles';
import { buildSolidArrowheadPath, escapeXml, svgFontFamily } from './svgPrimitives';
import { pathEndTangentAngle } from '@/lib/diagram/edges/pathTangent';
import { getPath } from './edgePaths';
import { measureText } from './textMeasure';
import { mixHex } from '@/lib/theme/mixHex';
import { edgeThemeInk } from '@/lib/theme/edgeInk';
import { composeEdgeDisplayLabel } from '@/lib/diagram/edges/edgeLabelLayout';
import type { EdgeRenderData } from './types';

export function renderEdge(
  edge: EdgeRenderData,
  isDark: boolean,
  renderStyleId: DiagramRenderStyleId = 'precision',
  aesthetics?: import('@/lib/theme/renderStyles').ResolvedCanvasTokens,
  /** Counter-scale of the label, as the canvas applies it from the zoom. */
  labelScale = 1,
  /** The diagram's background, which the label box knocks out of the edge (the canvas uses its own background). */
  canvasFill?: string,
): string {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, style, selected, isFloating } = edge;

  const isSketch = renderStyleId === 'sketch';
  const isBrutal = renderStyleId === 'neubrutalism';
  const isStudio = isStudioRenderStyle(renderStyleId);
  const edgeType: EdgeType | undefined = data?.edgeType;
  const customPathType: PathType | undefined = data?.pathType;
  const pathType = getEffectivePathType(edgeType, customPathType);

  const themeInk = aesthetics ? edgeThemeInk(aesthetics.colors) : undefined;
  const visual = resolveEdgeVisual(
    data as Record<string, unknown> | undefined,
    isDark,
    isSketch,
    isSketch ? sketchEdgeInk(isDark) : themeInk,
  );
  let strokeColor = data?.color || visual.stroke;
  if (selected) {
    strokeColor = aesthetics?.colors.edgePrimary ?? (isDark ? '#e2e8f0' : '#1e293b');
  }

  let strokeWidth = isBrutal
    ? (visual.isPrimary ? 3 : 2.75)
    : (selected ? visual.strokeWidth + 0.75 : visual.strokeWidth);
  const edgeVariant = data?.edgeVariant;

  if (edgeVariant === 'feedback') {
    strokeWidth = selected ? 3 : 2;
  }

  const dashArray = resolveEdgeStrokeDasharray(data as Record<string, unknown> | undefined, style);
  const strokeDashAttr = dashArray ? `stroke-dasharray="${dashArray}"` : '';
  const opacity = selected ? 1 : visual.opacity;

  let d = edge.svgPath;
  let labelX = edge.labelX ?? (sourceX + targetX) / 2;
  let labelY = edge.labelY ?? (sourceY + targetY) / 2;

  if (!d) {
    const pathResult = getPath(pathType, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, isFloating);
    d = pathResult.path;
    if (edge.labelX === undefined) {
      labelX = pathResult.labelX;
      labelY = pathResult.labelY;
    }
  } else if (edge.labelX === undefined) {
    try {
      const labelPos = getPointOnPath(d, 0.5);
      labelX = labelPos.x;
      labelY = labelPos.y;
    } catch {
      // Fallback
    }
  }

  const rough = getStrokeRenderer('rough');
  const seed = rough.seedFor(id);

  let labelSVG = '';
  // Same display text as the canvas pill (collapsed "req / resp" + 3-word
  // cap) — exporting raw data.label dropped the response half.
  const labelText = composeEdgeDisplayLabel(data?.label, data?.responseLabel);
  if (labelText && !data?.hideLabel) {
    // Sketch labels are warm ink — a hand-picked edge color stays (like the
    // canvas EdgeLabel); precision blends the edge color with slate.
    const customColor = data?.color && /^#[0-9a-fA-F]{6}$/.test(data.color) ? data.color : undefined;
    // The canvas label (EdgeLabel): text blended from the edge colour when it is a hex colour, else
    // slate; the box is the canvas background with a fixed hairline border.
    const lineColor = /^#[0-9a-fA-F]{6}$/.test(strokeColor ?? '') ? strokeColor : undefined;
    const plainInk = lineColor
      ? (isDark ? mixHex(lineColor, '#e2e8f0', 0.55) : mixHex(lineColor, '#334155', 0.45))
      : (isDark ? '#94a3b8' : '#64748b');
    const fg = customColor && (isSketch || isBrutal)
      ? customColor
      : isSketch
        ? (isDark ? SKETCH_INK_DARK_TITLE : SKETCH_INK_LIGHT_TITLE)
        : isBrutal
          ? (strokeColor || (isDark ? '#CBD5E1' : '#64748b'))
          : plainInk;
    const knockout = canvasFill && canvasFill !== 'none' ? canvasFill : (aesthetics?.colors.nodeFill ?? (isDark ? '#0f1117' : '#f8fafc'));
    const border = isSketch || isBrutal
      ? (aesthetics?.colors.nodeStroke ?? (isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(15, 23, 42, 0.12)'))
      : (isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(15, 23, 42, 0.12)');
    const sketchBorder = isDark ? SKETCH_PAPER_DARK_BORDER : SKETCH_INK_LIGHT_BORDER;
    const paddingX = isBrutal ? 6 : 7;
    const paddingY = isSketch || isBrutal ? 2 : 3;
    const charWidth = isSketch ? 6.4 : isBrutal ? 6.2 : isStudio ? 5.75 : 6.0;
    // Sketch and brutal keep their estimates; the clean styles size the box from the measured text
    // plus padding and the 1px border, as the canvas pill does.
    const plainFontSize = isStudio ? 10.5 : 11;
    const labelWidth = isSketch || isBrutal
      ? Math.max(38, labelText.length * charWidth + paddingX * 2)
      : Math.max(38, measureText(labelText, 500, plainFontSize, plainFontSize * 0.015) + paddingX * 2 + 2);
    const labelHeight = (isSketch ? 17 : isBrutal ? 14 : 16) + paddingY * 2;

    let labelBox = '';
    if (isSketch) {
      // Quiet paper pill — solid fill + wobbly outline, no hatch.
      const boxBody = renderSketchBodyMarkup(
        getShapePrimitives('rounded-rectangle', labelWidth, labelHeight),
        {
          fill: isDark ? SKETCH_PAPER_DARK : SKETCH_PAPER_TINT,
          stroke: sketchBorder,
          strokeWidth: 0.95,
        },
        seed,
        isDark,
        'rounded-rectangle',
      );
      labelBox = `<g transform="translate(${-labelWidth / 2}, ${-labelHeight / 2})">${boxBody}</g>`;
    } else if (isBrutal) {
      // Hard-shadow pill — solid fill + heavy border.
      const brutalShadowId = isDark ? 'brutal-shadow-dark' : 'brutal-shadow';
      labelBox = `
        <g transform="translate(${-labelWidth / 2}, ${-labelHeight / 2})" filter="url(#${brutalShadowId})">
        <rect
          x="0"
          y="0"
          width="${labelWidth}"
          height="${labelHeight}"
          fill="${isDark ? BRUTAL_FILL_DARK : BRUTAL_FILL_LIGHT}"
          stroke="${isDark ? BRUTAL_BORDER_DARK : BRUTAL_BORDER}"
          stroke-width="1.5"
          rx="4"
        />
        </g>`;
    } else {
      labelBox = `
        <rect
          x="-${labelWidth / 2}"
          y="-${labelHeight / 2}"
          width="${labelWidth}"
          height="${labelHeight}"
          fill="${knockout}"
          stroke="${border}"
          stroke-width="1"
          rx="4"
        />`;
    }

    labelSVG = `
      <g transform="translate(${labelX}, ${labelY}) scale(${labelScale})">
        ${labelBox}
        <text
           x="0" y="4"
           fill="${fg}"
           font-family="${svgFontFamily(isSketch ? getRenderStyle('sketch').fonts.edgeLabel : isBrutal ? getRenderStyle('neubrutalism').fonts.edgeLabel : 'Inter, IBM Plex Sans, system-ui, -apple-system, sans-serif')}"
           font-size="${isBrutal ? 10 : isSketch ? 13 : isStudio ? 10.5 : 11}"
           font-weight="${isBrutal ? 600 : 500}"
           text-anchor="middle"
           letter-spacing="${isSketch ? '0' : '0.015em'}"
         >${escapeXml(labelText)}</text>
      </g>
    `.trim();
  }

  const sketchDrawPath = isSketch ? shortenSvgPathEnd(d, SKETCH_ARROWHEAD_TRIM_PX) : d;

  const pathSVG = isSketch
    ? rough.renderEdgePath(
        sketchDrawPath,
        { d: sketchDrawPath, stroke: strokeColor, strokeWidth, dasharray: dashArray ?? undefined, opacity },
        seed,
      )
    : `
    <path
      d="${d}"
      fill="none"
      stroke="${strokeColor}"
      stroke-width="${strokeWidth}"
      stroke-opacity="${opacity}"
      stroke-linecap="${isBrutal ? 'butt' : 'round'}"
      stroke-linejoin="round"
      ${strokeDashAttr}
    />`.trim();

  let arrowheadSVG = '';
  if (d) {
    try {
      const end = { x: targetX, y: targetY };
      // The path's own end tangent: measuring a rendered element only works in a
      // browser, and a point a fixed share back misreads a short last run.
      const pathEnd = isSketch ? getPointOnPath(sketchDrawPath, 1) : getPointOnPath(d, 0.98);
      const angle = pathEndTangentAngle(d) ?? Math.atan2(end.y - pathEnd.y, end.x - pathEnd.x);
      arrowheadSVG = isSketch
        ? rough.renderArrowhead(end, angle, strokeColor, seed)
        : `<path data-edge-marker="solid-arrowhead" d="${buildSolidArrowheadPath(end, angle, isBrutal ? BRUTAL_ARROWHEAD_LENGTH : undefined, isBrutal ? BRUTAL_ARROWHEAD_WIDTH : undefined)}" fill="${strokeColor}" stroke="${strokeColor}" stroke-width="0" opacity="${opacity}"/>`;
    } catch {
      // ignore — fall back to no arrowhead
    }
  }

  return `
    ${pathSVG}
    ${arrowheadSVG}
    ${labelSVG}
  `.trim();
}
