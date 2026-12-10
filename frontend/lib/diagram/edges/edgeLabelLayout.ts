import type { Edge, Node } from 'reactflow'
import { computeEdgeRoute, isGroupNode, type EdgeRouteDirection, type EdgeRouteResult } from './edgeRouteBuilder'
import { DEFAULT_NODE_WIDTH, DEFAULT_NODE_HEIGHT } from '@/lib/diagram/pipeline-shared/layout/layoutConstants'
import type { DiagramRenderStyleId } from '@/lib/theme/renderStyles'
import type { NodeIconMode } from '../nodes/nodeIconVisibility'
import type { RenderedEdgePath } from './edgePathGeometry'
import type { Rect } from '../geometry/geometryTypes'

export interface EdgeLabelAnchor {
  x: number
  y: number
  t: number
}

export function hasFittedPreviewLabels(edges: readonly Edge[]): boolean {
  return edges.some(edge => edge.data?.fitPreviewLabels === true)
}

// ── Label sizing ────────────────────────────────────────────────────────────
//
// Labels are now larger for readability: precision 10.5px, sketch/brutal 11px.
// They use a bounded counter-scale (max ~1.5x) so they stay legible when
// zoomed out without becoming drastically large. To guarantee no overlap we
// reserve world space for the max scaled size.

const LABEL_WIDTH_PER_CHAR = 5.8
const LABEL_HORIZONTAL_PADDING = 14
// The drawn pill: 10.5px text at a 1.35 line height (14px), 3px padding top and bottom and a 1px
// border. Reserving only the text height let two labels on lines 28px apart cover each other.
const LABEL_HEIGHT_CSS = 22
const LABEL_MIN_WIDTH_CSS = 32

// ── Neubrutalism / Sketch pill sizing ───────────────────────────────────────
//
// Brutal uses 12px, 3px 8px padding, 1.5px border + 2px shadow. Sketch uses a 13px handwriting
// face, which reads small, so its pill is a little larger than Precision's.
const BRUTAL_WIDTH_PER_CHAR = 6.7
const BRUTAL_HORIZONTAL_PADDING = 16
const BRUTAL_HEIGHT_CSS = 16
const BRUTAL_MIN_WIDTH_CSS = 38
const SKETCH_WIDTH_PER_CHAR = 6.2
const SKETCH_HORIZONTAL_PADDING = 16
const SKETCH_HEIGHT_CSS = 17
const SKETCH_MIN_WIDTH_CSS = 36
/** Max counter-scale factor. Caps zoom-out growth to keep labels small. */
const LABEL_SAFE_SCALE = 1.5
const BORDER_RADIUS = 24
/**
 * Perpendicular spacing between labels of parallel edges (same source/target
 * pair). Set to 0 so labels sit directly on the edge path per product
 * requirement — edge labels must be on the edge, not offset away by pixels.
 * User-dragged labels (labelT) are also on the path.
 */
const PARALLEL_LABEL_STACK_GAP = 0

export function estimateLabelSize(text: string, renderStyle?: DiagramRenderStyleId): { w: number; h: number } {
  const brutal = renderStyle === 'neubrutalism'
  const sketch = renderStyle === 'sketch'
  const wpc = brutal ? BRUTAL_WIDTH_PER_CHAR : sketch ? SKETCH_WIDTH_PER_CHAR : LABEL_WIDTH_PER_CHAR
  const pad = brutal ? BRUTAL_HORIZONTAL_PADDING : sketch ? SKETCH_HORIZONTAL_PADDING : LABEL_HORIZONTAL_PADDING
  const minW = brutal ? BRUTAL_MIN_WIDTH_CSS : sketch ? SKETCH_MIN_WIDTH_CSS : LABEL_MIN_WIDTH_CSS
  const cssWidth = Math.max(minW, text.length * wpc + pad)
  const heightCss = brutal ? BRUTAL_HEIGHT_CSS : sketch ? SKETCH_HEIGHT_CSS : LABEL_HEIGHT_CSS
  return {
    w: cssWidth * LABEL_SAFE_SCALE,
    h: heightCss * LABEL_SAFE_SCALE,
  }
}

// ── Smooth orthogonal path, mirrored from collisionFreeEdgePath ────────────
//
// computeEdgeRoute produces waypoints that are rendered via buildSmoothStepSvg
// (straight segments + circular corner arcs). To place labels exactly on the
// rendered curve without touching the DOM we rebuild the same geometry as
// segments and sample it by arc length, matching getPointOnPath's behaviour.

interface PathSegment {
  type: 'line' | 'arc'
  x0: number
  y0: number
  x1: number
  y1: number
  len: number
  cx?: number
  cy?: number
  r?: number
  a0?: number
  d?: number
}

export function buildPathSegments(points: Array<{ x: number; y: number }>): PathSegment[] {
  const cleaned: Array<{ x: number; y: number }> = []
  for (const pt of points) {
    if (cleaned.length === 0) {
      cleaned.push(pt)
    } else {
      const last = cleaned[cleaned.length - 1]
      if (Math.abs(pt.x - last.x) > 0.01 || Math.abs(pt.y - last.y) > 0.01) {
        cleaned.push(pt)
      }
    }
  }
  if (cleaned.length < 2) return []

  const segs: PathSegment[] = []
  let prev = cleaned[0]

  for (let i = 1; i < cleaned.length - 1; i++) {
    const curr = cleaned[i]
    const next = cleaned[i + 1]

    const dx1 = Math.sign(curr.x - prev.x)
    const dy1 = Math.sign(curr.y - prev.y)
    const dx2 = Math.sign(next.x - curr.x)
    const dy2 = Math.sign(next.y - curr.y)

    if (dx1 === dx2 && dy1 === dy2) {
      segs.push({ type: 'line', x0: prev.x, y0: prev.y, x1: curr.x, y1: curr.y, len: Math.hypot(curr.x - prev.x, curr.y - prev.y) })
      prev = curr
      continue
    }

    const distPrev = Math.abs(curr.x - prev.x) + Math.abs(curr.y - prev.y)
    const distNext = Math.abs(next.x - curr.x) + Math.abs(next.y - curr.y)
    const r = Math.max(0, Math.min(BORDER_RADIUS, distPrev / 2, distNext / 2))

    if (r <= 0) {
      segs.push({ type: 'line', x0: prev.x, y0: prev.y, x1: curr.x, y1: curr.y, len: Math.hypot(curr.x - prev.x, curr.y - prev.y) })
      prev = curr
      continue
    }

    let arcStartX = curr.x
    let arcStartY = curr.y
    let arcEndX = curr.x
    let arcEndY = curr.y

    if (prev.x === curr.x) {
      arcStartY = curr.y + (prev.y > curr.y ? r : -r)
      arcStartX = curr.x
    } else {
      arcStartX = curr.x + (prev.x > curr.x ? r : -r)
      arcStartY = curr.y
    }

    if (next.x === curr.x) {
      arcEndY = curr.y + (next.y > curr.y ? r : -r)
      arcEndX = curr.x
    } else {
      arcEndX = curr.x + (next.x > curr.x ? r : -r)
      arcEndY = curr.y
    }

    segs.push({
      type: 'line',
      x0: prev.x,
      y0: prev.y,
      x1: arcStartX,
      y1: arcStartY,
      len: Math.hypot(arcStartX - prev.x, arcStartY - prev.y),
    })

    const v1x = curr.x - arcStartX
    const v1y = curr.y - arcStartY
    const v2x = arcEndX - curr.x
    const v2y = arcEndY - curr.y
    const sweep = v1x * v2y - v1y * v2x > 0 ? 1 : 0

    // The arc center is the intersection of the perpendicular through the arc
    // start (normal to the incoming leg) and the perpendicular through the arc
    // end (normal to the outgoing leg), not the corner point itself.
    const cx = prev.y === curr.y ? arcStartX : arcEndX
    const cy = prev.x === curr.x ? arcStartY : arcEndY

    const a0 = Math.atan2(arcStartY - cy, arcStartX - cx)
    const a1 = Math.atan2(arcEndY - cy, arcEndX - cx)
    let d = a1 - a0
    while (d <= -Math.PI) d += 2 * Math.PI
    while (d > Math.PI) d -= 2 * Math.PI
    // sweep=1 -> the short arc is drawn with increasing angle; sweep=0 with
    // decreasing angle (verified against buildSmoothStepSvg output).
    if (sweep === 1 && d < 0) d += 2 * Math.PI
    else if (sweep === 0 && d > 0) d -= 2 * Math.PI

    // Degenerate 180° corner (arc start == arc end, e.g. a dragged waypoint
    // that reverses the path). buildSmoothStepSvg emits a zero-length arc, so
    // render it as a sharp corner through arcStart.
    if (Math.hypot(arcEndX - arcStartX, arcEndY - arcStartY) < 1) {
      prev = { x: arcStartX, y: arcStartY }
      continue
    }

    segs.push({
      type: 'arc',
      x0: arcStartX,
      y0: arcStartY,
      x1: arcEndX,
      y1: arcEndY,
      len: Math.abs(d) * r,
      cx,
      cy,
      r,
      a0,
      d,
    })

    prev = { x: arcEndX, y: arcEndY }
  }

  segs.push({
    type: 'line',
    x0: prev.x,
    y0: prev.y,
    x1: cleaned[cleaned.length - 1].x,
    y1: cleaned[cleaned.length - 1].y,
    len: Math.hypot(cleaned[cleaned.length - 1].x - prev.x, cleaned[cleaned.length - 1].y - prev.y),
  })

  return segs
}

function segmentsFromRenderedPath(path: RenderedEdgePath): PathSegment[] {
  const result: PathSegment[] = []
  for (const command of path.commands) {
    if (command.kind === 'line') {
      const len = Math.hypot(command.to.x - command.from.x, command.to.y - command.from.y)
      if (len > 0) result.push({ type: 'line', x0: command.from.x, y0: command.from.y, x1: command.to.x, y1: command.to.y, len })
      continue
    }
    if (command.kind === 'arc') {
      const a0 = Math.atan2(command.from.y - command.center.y, command.from.x - command.center.x)
      let delta = Math.atan2(command.to.y - command.center.y, command.to.x - command.center.x) - a0
      if (command.sweep === 1) while (delta < 0) delta += Math.PI * 2
      else while (delta > 0) delta -= Math.PI * 2
      result.push({
        type: 'arc', x0: command.from.x, y0: command.from.y, x1: command.to.x, y1: command.to.y,
        len: Math.abs(delta) * command.radius, cx: command.center.x, cy: command.center.y,
        r: command.radius, a0, d: delta,
      })
      continue
    }
    const samples = path.samples
    for (let i = 1; i < samples.length; i++) {
      const from = samples[i - 1], to = samples[i]
      const len = Math.hypot(to.x - from.x, to.y - from.y)
      if (len > 0) result.push({ type: 'line', x0: from.x, y0: from.y, x1: to.x, y1: to.y, len })
    }
  }
  return result
}

export function pointAtFraction(segs: PathSegment[], f: number): { x: number; y: number } {
  if (segs.length === 0) return { x: 0, y: 0 }
  const total = segs.reduce((sum, seg) => sum + seg.len, 0)
  if (total <= 0) return { x: segs[0].x0, y: segs[0].y0 }

  let target = total * Math.max(0, Math.min(1, f))
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i]
    if (target <= seg.len || i === segs.length - 1) {
      if (seg.type === 'line') {
        const u = seg.len > 0 ? Math.max(0, Math.min(1, target / seg.len)) : 0
        return { x: seg.x0 + (seg.x1 - seg.x0) * u, y: seg.y0 + (seg.y1 - seg.y0) * u }
      }
      const u = seg.len > 0 ? Math.max(0, Math.min(1, target / seg.len)) : 0
      const theta = (seg.a0 ?? 0) + (seg.d ?? 0) * u
      return { x: (seg.cx ?? 0) + (seg.r ?? 0) * Math.cos(theta), y: (seg.cy ?? 0) + (seg.r ?? 0) * Math.sin(theta) }
    }
    target -= seg.len
  }
  const last = segs[segs.length - 1]
  return { x: last.x1, y: last.y1 }
}

// ── Label text & preferred position (mirrors SimpleFloatingEdge) ───────────

/**
 * Joins a request label with its collapsed response label (`request / response`).
 * Either side may be empty (e.g. a collapsed B→A edge with no forward label) —
 * never emit a dangling leading/trailing `/` in that case.
 */
export function composeEdgeDisplayLabel(
  baseLabel: unknown,
  responseLabel: unknown,
): string {
  const base = typeof baseLabel === 'string' ? baseLabel.trim() : ''
  const resp = typeof responseLabel === 'string' ? responseLabel.trim() : ''
  // Join with a spaced separator only when both halves are present — an empty
  // half must never leave a dangling "/". Inner slashes ("read/write",
  // "/api/users") are content and pass through untouched.
  const raw = base && resp ? `${base} / ${resp}` : base || resp
  // Preserve operation qualifiers and response semantics. Layout reserves the
  // displayed text's full width rather than silently discarding words.
  return raw.replace(/^\s*\/\s+/, '').replace(/\s+\/\s*$/, '').trim()

}

/**
 * Inverse of the join in `composeEdgeDisplayLabel`: split pill text edited by
 * the user back into its request/response halves. A missing separator clears
 * the response (what-you-see-is-what-you-get); content slashes without
 * surrounding spaces ("read/write") never split.
 */
export function splitComposedEdgeLabel(draft: string): { base: string; response: string | undefined } {
  const sep = ' / ';
  const idx = draft.indexOf(sep);
  if (idx === -1) {
    // A trailing " /" with the response deleted is a leftover separator, not
    // content (content slashes like "api/" have no preceding space).
    return { base: draft.trim().replace(/\s+\/$/, '').trim(), response: undefined };
  }
  return {
    base: draft.slice(0, idx).trim(),
    response: draft.slice(idx + sep.length).trim() || undefined,
  };
}

export function getDisplayLabel(edge: Edge): string {
  const data = edge.data as Record<string, unknown> | undefined
  const base =
    typeof edge.label === 'string' && edge.label.trim()
      ? edge.label
      : (data?.label as unknown)
  return composeEdgeDisplayLabel(base, data?.responseLabel as unknown)
}

function isMostlyVertical(segs: PathSegment[]): boolean {
  const total = segs.reduce((sum, seg) => sum + seg.len, 0)
  const vertical = segs.reduce((sum, seg) => sum + (Math.abs(seg.y1 - seg.y0) > Math.abs(seg.x1 - seg.x0) ? seg.len : 0), 0)
  return total > 0 && vertical > total / 2
}

function getPreferredT(edge: Edge, parallelEdges: Edge[], labelOrder: number, vertical = false): number {
  const data = edge.data as Record<string, unknown> | undefined
  if (typeof data?.labelT === 'number') return data.labelT
  if (parallelEdges.length > 1) {
    if (!vertical) {
      // Horizontal parallel lines are a label's height apart, so their labels stack one above the
      // other at the same spot along the line.
      return Math.max(0.2, Math.min(0.8, 0.5 + (labelOrder - (parallelEdges.length - 1) / 2) * 0.15))
    }
    // Vertical parallel lines are much closer than a label is wide, so their labels must be spread
    // along the line. The spot is counted from the first edge's source: a reply runs the other way,
    // so its own t is mirrored. Otherwise a request at 0.4 and its reply at 0.6 (counted from the
    // reply's own source) landed on the same spot and covered each other.
    const t = Math.max(0.2, Math.min(0.8, 0.5 + (labelOrder - (parallelEdges.length - 1) / 2) * 0.5))
    return edge.source === parallelEdges[0].source ? t : 1 - t
  }
  return 0.5
}

/**
 * How close (px) two path samples must be to count as a shared / merged corridor.
 * Orthogonal routes that join into one trunk sit on top of each other within a
 * few pixels after the merge corner.
 */
const SHARED_PATH_DIST = 22
const STEM_SAMPLE_COUNT = 48
/** Keep labels away from other relationship paths, including crossings. */
const LABEL_EDGE_CLEARANCE = 5
/** Minimum unique-stem length (fraction of path) before we treat it as usable. */
const MIN_UNIQUE_STEM = 0.12

interface PathSample {
  x: number
  y: number
  t: number
}

function samplePath(segs: PathSegment[], count: number = STEM_SAMPLE_COUNT): PathSample[] {
  const out: PathSample[] = []
  for (let i = 0; i <= count; i++) {
    const t = i / count
    const p = pointAtFraction(segs, t)
    out.push({ x: p.x, y: p.y, t })
  }
  return out
}

function sampleNearAny(sample: PathSample, others: PathSample[][], dist: number): boolean {
  for (const pts of others) {
    for (const op of pts) {
      if (Math.hypot(op.x - sample.x, op.y - sample.y) <= dist) return true
    }
  }
  return false
}

/** Fraction of path samples that overlap a peer corridor (fan-in / fan-out merge). */
const MIN_SHARED_PATH_FRACTION = 0.08

/**
 * True when this edge's rendered geometry shares a corridor with a peer — not
 * merely when endpoints touch the same node.
 */
export function pathMergesWithPeers(
  mySamples: PathSample[],
  peerSamples: PathSample[][],
  shareDist: number = SHARED_PATH_DIST,
): boolean {
  if (peerSamples.length === 0 || mySamples.length === 0) return false
  let shared = 0
  for (const sample of mySamples) {
    if (sampleNearAny(sample, peerSamples, shareDist)) shared++
  }
  return shared / mySamples.length >= MIN_SHARED_PATH_FRACTION
}

/**
 * Find how far from the source (and from the target) this path stays unique —
 * i.e. not overlapping another edge's geometry. Fan-in routes share a long
 * trunk near the target; labels belong on the unique stem near the source so
 * each edge keeps a 1:1 label association.
 */
export function findUniqueStemRange(
  mySamples: PathSample[],
  peerSamples: PathSample[][],
  shareDist: number = SHARED_PATH_DIST,
): { uniqueEndFromSource: number; uniqueStartFromTarget: number } {
  if (mySamples.length === 0) {
    return { uniqueEndFromSource: 0.5, uniqueStartFromTarget: 0.5 }
  }

  let uniqueEndFromSource = mySamples[0].t
  for (const sample of mySamples) {
    if (!sampleNearAny(sample, peerSamples, shareDist)) {
      uniqueEndFromSource = sample.t
    } else if (sample.t > MIN_UNIQUE_STEM * 0.5) {
      // First shared sample after leaving the source — stem ends here.
      break
    }
  }

  let uniqueStartFromTarget = mySamples[mySamples.length - 1].t
  for (let i = mySamples.length - 1; i >= 0; i--) {
    const sample = mySamples[i]
    if (!sampleNearAny(sample, peerSamples, shareDist)) {
      uniqueStartFromTarget = sample.t
    } else if (sample.t < 1 - MIN_UNIQUE_STEM * 0.5) {
      break
    }
  }

  return { uniqueEndFromSource, uniqueStartFromTarget }
}

/** Minimum length (px) for a unique line segment to host a label. */
const MIN_LABEL_SEGMENT_LEN = 32
/** Straight line kept between a label pill and the start of a bend. */
const LABEL_CORNER_GAP = 6
/**
 * Minimum gap (px) between a label pill and a node bounding box.
 * Increased from 12 → 20 so "publishes order event" doesn't sit
 * on the Message Queue handle (your screenshot). Node clearance uses
 * 1.5x safe scale, so world gap is ~30px.
 */
const NODE_LABEL_GAP = 20
/** Gap between the line and a label stepped beside it (only when every spot on the line covers a card). */
const LABEL_ESCAPE_GAP = 6
/** Multiples of (half the pill height + gap) tried on each side of the line. */
const LABEL_ESCAPE_STEPS = [1, 2, 3]
const BRUTAL_NODE_LABEL_GAP = 22

function totalPathLength(segs: PathSegment[]): number {
  return segs.reduce((sum, seg) => sum + seg.len, 0)
}

function lineDirection(seg: PathSegment): { dx: number; dy: number } | null {
  if (seg.type !== 'line' || seg.len < 1e-6) return null
  return { dx: Math.sign(seg.x1 - seg.x0), dy: Math.sign(seg.y1 - seg.y0) }
}

/**
 * Collapse consecutive collinear line segments into one run. Orthogonal routes
 * often insert a midpoint waypoint on a straight shot (A → mid → B); treating
 * that as two "first segments" pinned labels against the source node.
 */
function coalesceCollinearLineRuns(
  segs: PathSegment[],
): Array<{ start: number; end: number; len: number }> {
  const runs: Array<{ start: number; end: number; len: number }> = []
  let acc = 0
  let i = 0
  while (i < segs.length) {
    const seg = segs[i]
    const dir = lineDirection(seg)
    if (!dir) {
      acc += seg.len
      i += 1
      continue
    }
    const start = acc
    let end = acc + seg.len
    let j = i + 1
    while (j < segs.length) {
      const next = segs[j]
      const nextDir = lineDirection(next)
      if (!nextDir || nextDir.dx !== dir.dx || nextDir.dy !== dir.dy) break
      end += next.len
      j += 1
    }
    runs.push({ start, end, len: end - start })
    acc = end
    i = j
  }
  return runs
}

/**
 * Arc-length fraction range of the first long unique collinear run after the
 * source (fan-in) or before the target (fan-out). Collinear mid-waypoints are
 * merged so a straight edge is one run (labels sit mid-gap, not flush to the
 * node). L-shaped fan-in still uses the private vertical/horizontal drop.
 */
export function uniqueSegmentTRange(
  segs: PathSegment[],
  stem: { uniqueEndFromSource: number; uniqueStartFromTarget: number },
  preferSourceStem: boolean,
): { lo: number; hi: number; mid: number } | null {
  const total = totalPathLength(segs)
  if (total <= 0) return null
  const runs = coalesceCollinearLineRuns(segs)

  if (preferSourceStem) {
    const uniqueEndLen = stem.uniqueEndFromSource * total
    for (const run of runs) {
      if (run.start >= uniqueEndLen - 1) break
      if (run.len < MIN_LABEL_SEGMENT_LEN) continue
      const usableEnd = Math.min(run.end, uniqueEndLen)
      const usableLen = usableEnd - run.start
      if (usableLen >= MIN_LABEL_SEGMENT_LEN * 0.6) {
        const lo = run.start / total
        const hi = usableEnd / total
        // Center the run; slight source bias only when the unique stem is a
        // short private drop (fan-in), not the whole edge.
        const bias = stem.uniqueEndFromSource < 0.85 ? 0.45 : 0.5
        const mid = (run.start + usableLen * bias) / total
        return { lo: lo + 0.01, hi: Math.max(lo + 0.02, hi - 0.02), mid }
      }
    }
    return null
  }

  const uniqueStartLen = stem.uniqueStartFromTarget * total
  let best: { lo: number; hi: number; mid: number } | null = null
  for (const run of runs) {
    if (run.end <= uniqueStartLen + 1) continue
    if (run.len < MIN_LABEL_SEGMENT_LEN) continue
    const usableStart = Math.max(run.start, uniqueStartLen)
    const usableLen = run.end - usableStart
    if (usableLen >= MIN_LABEL_SEGMENT_LEN * 0.6) {
      const lo = usableStart / total
      const hi = run.end / total
      const bias = 1 - stem.uniqueStartFromTarget < 0.85 ? 0.55 : 0.5
      const mid = (usableStart + usableLen * bias) / total
      best = { lo: lo + 0.01, hi: Math.max(lo + 0.02, hi - 0.02), mid }
    }
  }
  return best
}

/**
 * Prefer a label on the first private path segment (fan-in) or last private
 * segment (fan-out). Falls back to the parallel/midpoint heuristic.
 */
export function preferredTForUniqueStem(
  edge: Edge,
  parallelEdges: Edge[],
  labelOrder: number,
  stem: { uniqueEndFromSource: number; uniqueStartFromTarget: number },
  segs?: PathSegment[],
): number {
  const data = edge.data as Record<string, unknown> | undefined
  if (typeof data?.labelT === 'number') return data.labelT

  const fromSourceLen = stem.uniqueEndFromSource
  const fromTargetLen = 1 - stem.uniqueStartFromTarget

  if (segs && fromSourceLen >= MIN_UNIQUE_STEM && fromSourceLen >= fromTargetLen) {
    const range = uniqueSegmentTRange(segs, stem, true)
    if (range) return Math.max(0.06, Math.min(0.85, range.mid))
  }

  if (segs && fromTargetLen >= MIN_UNIQUE_STEM) {
    const range = uniqueSegmentTRange(segs, stem, false)
    if (range) return Math.max(0.15, Math.min(0.94, range.mid))
  }

  // Legacy stem midpoint if segment picking failed.
  if (fromSourceLen >= MIN_UNIQUE_STEM && fromSourceLen >= fromTargetLen) {
    const lo = 0.08
    const hi = Math.max(lo + 0.04, stem.uniqueEndFromSource * 0.5)
    return Math.max(0.08, Math.min(0.5, (lo + hi) / 2))
  }

  if (fromTargetLen >= MIN_UNIQUE_STEM) {
    const lo = Math.min(0.92, 0.5 + stem.uniqueStartFromTarget * 0.5)
    const hi = 0.92
    return Math.max(0.5, Math.min(0.92, (lo + hi) / 2))
  }

  return getPreferredT(edge, parallelEdges, labelOrder)
}

// ── Collision resolution ───────────────────────────────────────────────────

interface PlacedRect {
  x: number
  y: number
  w: number
  h: number
}

function rectsOverlap(a: PlacedRect, b: PlacedRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

interface LabelCandidate {
  t: number
  x: number
  y: number
}

interface LabelWorkItem {
  edgeId: string
  preferredT: number
  size: { w: number; h: number }
  segs: PathSegment[]
  basePerp: number
  /** Shares its two nodes with another labelled edge (a request and its reply, or parallel calls). */
  paired?: boolean
  candidates: LabelCandidate[]
  sortX: number
  sortY: number
}

function offsetPerpendicular(segs: PathSegment[], t: number, offset: number): { x: number; y: number } {
  if (Math.abs(offset) < 1e-6) return { x: 0, y: 0 }
  const ta = pointAtFraction(segs, Math.max(0, t - 0.002))
  const tb = pointAtFraction(segs, Math.min(1, t + 0.002))
  const dx = tb.x - ta.x
  const dy = tb.y - ta.y
  const len = Math.hypot(dx, dy)
  if (len < 1e-6) return { x: 0, y: 0 }
  return { x: (-dy / len) * offset, y: (dx / len) * offset }
}

function buildCandidates(
  segs: PathSegment[],
  preferredT: number,
  perpOffset: number,
  /** When set, prefer / search this range first (unique stem). */
  preferredRange: { lo: number; hi: number } | undefined,
  renderStyle: DiagramRenderStyleId | undefined,
  /** Width of the pill in world px, so it can be kept clear of the arrowhead. */
  labelWidth: number,
  /** A label the user dragged stays exactly where they put it. */
  userPlaced = false,
  /** Height of the pill in world px: its extent along a vertical edge. */
  labelHeight = labelWidth,
  paired = false,
  /**
   * Keep the pill off bends: spots where the whole pill sits on one straight run come first, and
   * each end's clearance is measured along the run there (see computeEdgeLabelLayout).
   */
  avoidCorners = false,
): LabelCandidate[] {
  const mk = (t: number): LabelCandidate => {
    const base = pointAtFraction(segs, t)
    const off = offsetPerpendicular(segs, t, perpOffset)
    return { t, x: base.x + off.x, y: base.y + off.y }
  }
  const candidates: LabelCandidate[] = []
  const STEP = 0.01
  // Keep the pill clear of both ends, measured from its own edges rather than its
  // centre: half the pill, plus room for the arrowhead and its handle on the target
  // end, plus a gap. A fixed share of the edge let a wide pill touch the arrowhead
  // on a short edge.
  const brutal = renderStyle === 'neubrutalism'
  const totalLen = segs.reduce((s, seg) => s + seg.len, 0)
  // The pill's extent along the edge: its width on a mostly horizontal edge, its height on a
  // mostly vertical one. Using the width everywhere left no room on a short vertical edge, so
  // labels of parallel edges were all forced to the middle and covered each other.
  const half = (isMostlyVertical(segs) ? labelHeight : labelWidth) / 2
  // The straight runs of the edge and the pill's extent along each (its width along a horizontal
  // run, its height along a vertical one).
  const runs = coalesceCollinearLineRuns(segs).map(run => {
    let start = 0
    let horizontal = true
    for (const seg of segs) {
      if (seg.type === 'line' && start >= run.start - 1e-6 && start < run.end) {
        horizontal = Math.abs(seg.x1 - seg.x0) >= Math.abs(seg.y1 - seg.y0)
        break
      }
      start += seg.len
    }
    const extent = (horizontal ? labelWidth : labelHeight) / 2
    return { ...run, extent, half: extent + LABEL_CORNER_GAP }
  })
  // The short vertical leg out of a node in a mostly horizontal edge holds the pill by its height.
  const halfAtStart = avoidCorners && runs.length ? runs[0].extent : half
  const halfAtEnd = avoidCorners && runs.length ? runs[runs.length - 1].extent : half
  // Measured on the canvas: the arrowhead plus its handle dot take about 24px of the end,
  // and labels are drawn up to 1.5x larger when zoomed out. Leave a visible stretch of
  // line between the pill and the arrowhead (about 24px) on top of that.
  const sourceGap = brutal ? 30 : paired ? 12 : 24
  const targetGap = brutal ? 60 : 48
  const marginOf = (px: number, floor: number, extent: number) => (totalLen > 1 ? Math.min(0.45, Math.max(floor, (extent + px) / totalLen)) : 0.45)
  // The target end carries the arrowhead and its handle, so it keeps a firmer floor; the
  // source end may sit closer (a private leg out of a shared trunk needs a label near it).
  const lo0 = marginOf(sourceGap, 0.06, halfAtStart)
  const hi0 = 1 - marginOf(targetGap, 0.12, halfAtEnd)
  // An edge too short for either margin keeps its label in the middle.
  const [loBound, hiBound] = lo0 <= hi0 ? [lo0, hi0] : [0.5, 0.5]
  // The unique stem is a preference inside the clearance, never a way around it.
  let lo = preferredRange ? Math.max(loBound, preferredRange.lo) : loBound
  let hi = preferredRange ? Math.min(hiBound, preferredRange.hi) : hiBound
  if (lo > hi) {
    lo = loBound
    hi = hiBound
  }
  // The preferred spot is the first choice, but never inside the clearance around the ends.
  candidates.push(mk(userPlaced ? preferredT : Math.min(hi, Math.max(lo, preferredT))))

  // Prefer unique-stem samples first, then fall back to the full path so
  // collision resolution can still escape a crowded stem.
  for (let t = lo; t <= hi + 1e-9; t += STEP) {
    candidates.push(mk(t))
  }
  if (preferredRange) {
    for (let t = loBound; t <= hiBound + 1e-9; t += STEP) {
      if (t >= lo && t <= hi) continue
      candidates.push(mk(t))
    }
  }

  const onStraight = (t: number) => {
    const at = t * totalLen
    const run = runs.find(item => at >= item.start - 1e-6 && at <= item.end + 1e-6)
    return Boolean(run && at - run.start >= run.half && run.end - at >= run.half)
  }
  candidates.sort((a, b) => {
    if (avoidCorners && !userPlaced) {
      const aClean = onStraight(a.t)
      const bClean = onStraight(b.t)
      if (aClean !== bClean) return aClean ? -1 : 1
    }
    const inRange = (t: number) =>
      !preferredRange || (t >= lo - 1e-9 && t <= hi + 1e-9)
    const aIn = inRange(a.t)
    const bIn = inRange(b.t)
    if (aIn !== bIn) return aIn ? -1 : 1
    const da = Math.abs(a.t - preferredT)
    const db = Math.abs(b.t - preferredT)
    if (da !== db) return da - db
    return Math.abs(a.t - 0.5) - Math.abs(b.t - 0.5)
  })
  return candidates
}

interface RoutedEdge {
  edge: Edge
  segs: PathSegment[]
  samples: PathSample[]
  bounds: PlacedRect
  label: string
}

function computeLayout(
  edges: Edge[],
  nodeInternals: ReadonlyMap<string, Node>,
  direction: EdgeRouteDirection,
  renderStyle?: DiagramRenderStyleId,
  routes?: ReadonlyMap<string, EdgeRouteResult>,
  iconMode?: NodeIconMode,
  avoidCorners = false,
): Map<string, EdgeLabelAnchor> {
  const nodes = Array.from(nodeInternals.values())
  const fitPreviewLabels = hasFittedPreviewLabels(edges)
  const brutal = renderStyle === 'neubrutalism'
  const nodeGap = brutal ? BRUTAL_NODE_LABEL_GAP : NODE_LABEL_GAP

  // Inflate node boxes so label pills keep a visible gap from node borders.
  // Group containers are not label obstacles: edges and their labels legally
  // cross subgraph boundaries, so a label may sit on/over a group box.
  const nodeObstacles: PlacedRect[] = nodes
    .filter((n) => !isGroupNode(n))
    .map((n) => {
      // The corner-free pass reads sizes as the geometry check does (a laid-out card may carry its
      // size only in data); it moves labels along their edges, so it must see the real cards.
      const data = avoidCorners ? (n.data as { nodeWidth?: number; nodeHeight?: number } | undefined) : undefined
      const w = n.width ?? data?.nodeWidth ?? DEFAULT_NODE_WIDTH
      const h = n.height ?? data?.nodeHeight ?? DEFAULT_NODE_HEIGHT
      const x = (n.positionAbsolute?.x ?? n.position.x) - nodeGap
      const y = (n.positionAbsolute?.y ?? n.position.y) - nodeGap
      return { x, y, w: w + 2 * nodeGap, h: h + 2 * nodeGap }
    })
  const cardBoxes: PlacedRect[] = nodeObstacles.map((r) => ({
    x: r.x + nodeGap, y: r.y + nodeGap, w: r.w - 2 * nodeGap, h: r.h - 2 * nodeGap,
  }))

  // Pass 1: route every edge so fan-in/fan-out sharing can be detected even
  // against unlabeled siblings that occupy the same corridor.
  const routed: RoutedEdge[] = []
  for (const edge of edges) {
    // Match the canvas route exactly. Studio Minimal changes the effective
    // node height, so omitting its render style here places labels on the
    // route for a different-sized graph.
    const route = routes?.get(edge.id) ?? computeEdgeRoute(edge, nodes, edges, direction, renderStyle, undefined, iconMode)
    if (!route.waypoints || route.waypoints.length < 2) continue
    const segs = segmentsFromRenderedPath(route.renderedPath)
    if (segs.length === 0) continue
    const pathLength = segs.reduce((sum, seg) => sum + seg.len, 0)
    const samples = samplePath(segs, Math.max(STEM_SAMPLE_COUNT, Math.min(256, Math.ceil(pathLength / 8))))
    const bounds = samples.reduce<PlacedRect>((rect, sample, index) => {
      if (index === 0) return { x: sample.x, y: sample.y, w: 0, h: 0 }
      const right = Math.max(rect.x + rect.w, sample.x)
      const bottom = Math.max(rect.y + rect.h, sample.y)
      const x = Math.min(rect.x, sample.x)
      const y = Math.min(rect.y, sample.y)
      return { x, y, w: right - x, h: bottom - y }
    }, { x: 0, y: 0, w: 0, h: 0 })
    routed.push({
      edge,
      segs,
      // Use a finer sampling grid for both shared-corridor detection and label
      // clearance. Sparse samples let long orthogonal legs slip under a pill.
      samples,
      bounds,
      label: getDisplayLabel(edge),
    })
  }

  const workItems: LabelWorkItem[] = []
  for (const item of routed) {
    if (!item.label) continue
    const { edge, segs } = item

    const parallelEdges = edges
      .filter(
        (e) =>
          (e.source === edge.source && e.target === edge.target) ||
          (e.source === edge.target && e.target === edge.source),
      )
      .sort((a, b) => a.id.localeCompare(b.id))

    const labelOrder = Math.max(0, parallelEdges.findIndex((e) => e.id === edge.id))
    const data = edge.data as Record<string, unknown> | undefined
    const perpOffset =
      parallelEdges.length > 1 && typeof data?.labelT !== 'number'
        ? (labelOrder - (parallelEdges.length - 1) / 2) * PARALLEL_LABEL_STACK_GAP
        : 0

    // Peers for sharing: other routed edges (especially same target / source).
    // Prefer same-endpoint peers so unrelated crossings don't end the stem early.
    const sameEndpointPeers = routed
      .filter(
        (r) =>
          r.edge.id !== edge.id &&
          (r.edge.target === edge.target ||
            r.edge.source === edge.source ||
            r.edge.target === edge.source ||
            r.edge.source === edge.target),
      )
      .map((r) => r.samples)
    const peerSamples =
      sameEndpointPeers.length > 0
        ? sameEndpointPeers
        : routed.filter((r) => r.edge.id !== edge.id).map((r) => r.samples)

    const pathMerges = pathMergesWithPeers(item.samples, peerSamples)
    const stem = pathMerges
      ? findUniqueStemRange(item.samples, peerSamples)
      : { uniqueEndFromSource: 0.5, uniqueStartFromTarget: 0.5 }
    // A request and its reply should use opposite stretches of the shared
    // route. Unique-stem detection sees their offset terminal lanes as private
    // and can put both pills back at the midpoint, where they collide.
    const reversePair = parallelEdges.some((peer) => peer.id !== edge.id && peer.source === edge.target && peer.target === edge.source)
    const preferredT = pathMerges && !reversePair
      ? preferredTForUniqueStem(edge, parallelEdges, labelOrder, stem, segs)
      : getPreferredT(edge, parallelEdges, labelOrder, isMostlyVertical(segs))

    let preferredRange: { lo: number; hi: number } | undefined
    if (pathMerges && !reversePair && typeof data?.labelT !== 'number') {
      const fromSourceLen = stem.uniqueEndFromSource
      const fromTargetLen = 1 - stem.uniqueStartFromTarget
      if (fromSourceLen >= MIN_UNIQUE_STEM && fromSourceLen >= fromTargetLen) {
        const segRange = uniqueSegmentTRange(segs, stem, true)
        preferredRange = segRange
          ? { lo: segRange.lo, hi: segRange.hi }
          : { lo: 0.06, hi: Math.max(0.12, Math.min(0.45, stem.uniqueEndFromSource * 0.55)) }
      } else if (fromTargetLen >= MIN_UNIQUE_STEM) {
        const segRange = uniqueSegmentTRange(segs, stem, false)
        preferredRange = segRange
          ? { lo: segRange.lo, hi: segRange.hi }
          : {
              lo: Math.min(0.88, Math.max(0.55, stem.uniqueStartFromTarget + 0.02)),
              hi: 0.94,
            }
      }
    }

    const preferredBase = pointAtFraction(segs, preferredT)
    const preferredOff = offsetPerpendicular(segs, preferredT, perpOffset)
    const preferred = { x: preferredBase.x + preferredOff.x, y: preferredBase.y + preferredOff.y }

    workItems.push({
      edgeId: edge.id,
      preferredT,
      size: estimateLabelSize(item.label, renderStyle),
      segs,
      basePerp: perpOffset,
      paired: parallelEdges.length > 1,
      candidates: buildCandidates(segs, preferredT, perpOffset, preferredRange, renderStyle, estimateLabelSize(item.label, renderStyle).w, typeof data?.labelT === 'number', estimateLabelSize(item.label, renderStyle).h, parallelEdges.length > 1, avoidCorners),
      sortX: preferred.x,
      sortY: preferred.y,
    })
  }

  // Deterministic processing order: reading order (top-to-bottom, left-to-right).
  workItems.sort((a, b) => a.sortY - b.sortY || a.sortX - b.sortX)

  const placed: PlacedRect[] = []
  const result = new Map<string, EdgeLabelAnchor>()
  /**
   * Labels must sit directly on the edge path — no perpendicular escape.
   * Previous ladder [0,22,-22,...,128,-128] offset labels away from the wire
   * to avoid node overlaps, but product requirement is edge labels on the edge.
   */
  const NODE_ESCAPE_PERPS = [0]

  for (const item of workItems) {
    const pointFor = (t: number, perp: number): LabelCandidate => {
      const base = pointAtFraction(item.segs, t)
      const off = offsetPerpendicular(item.segs, t, item.basePerp + perp)
      return { t, x: base.x + off.x, y: base.y + off.y }
    }
    const cssRectAt = (cand: LabelCandidate): PlacedRect => ({
      x: cand.x - item.size.w / 2,
      y: cand.y - item.size.h / 2,
      w: item.size.w,
      h: item.size.h,
    })
    const clearOfNodes = (cand: LabelCandidate) =>
      !nodeObstacles.some((n) => rectsOverlap(n, cssRectAt(cand)))
    const drawnW = item.size.w / LABEL_SAFE_SCALE
    const drawnH = item.size.h / LABEL_SAFE_SCALE
    const clearOfDrawnCards = (cand: LabelCandidate) => {
      const rect = { x: cand.x - drawnW / 2, y: cand.y - drawnH / 2, w: drawnW, h: drawnH }
      return !cardBoxes.some((n) => rectsOverlap(n, rect))
    }
    // A fitted preview needs room for the scaled pill even when we drop the margin.
    const clearOfCards = (cand: LabelCandidate) => fitPreviewLabels
      ? !cardBoxes.some((n) => rectsOverlap(n, cssRectAt(cand)))
      : clearOfDrawnCards(cand)
    const clearOfLabels = (cand: LabelCandidate) => {
      const rect = { x: cand.x - item.size.w / 2, y: cand.y - item.size.h / 2, w: item.size.w, h: item.size.h }
      return !placed.some((p) => rectsOverlap(p, rect))
    }
    const clearOfOtherEdges = (cand: LabelCandidate) => {
      const rect = cssRectAt(cand)
      const padded = {
        x: rect.x - LABEL_EDGE_CLEARANCE,
        y: rect.y - LABEL_EDGE_CLEARANCE,
        w: rect.w + LABEL_EDGE_CLEARANCE * 2,
        h: rect.h + LABEL_EDGE_CLEARANCE * 2,
      }
      return !routed.some((other) => {
        if (other.edge.id === item.edgeId) return false
        // Fast reject paths outside this label's bounding box, then test the
        // sampled rendered route against the padded pill rectangle.
        const bounds = other.bounds
        if (
          bounds.x + bounds.w < padded.x || bounds.x > padded.x + padded.w ||
          bounds.y + bounds.h < padded.y || bounds.y > padded.y + padded.h
        ) return false
        return other.samples.some((sample) =>
          sample.x >= padded.x && sample.x <= padded.x + padded.w &&
          sample.y >= padded.y && sample.y <= padded.y + padded.h,
        )
      })
    }

    let chosen: LabelCandidate | null = null
    for (const escape of NODE_ESCAPE_PERPS) {
      for (const base of item.candidates) {
        const cand = escape === 0 ? base : pointFor(base.t, escape)
        if (clearOfLabels(cand) && clearOfNodes(cand) && clearOfOtherEdges(cand)) {
          chosen = cand
          break
        }
      }
      if (chosen) break
    }
    // When no candidate clears everything. For parallel edges between the same two nodes (a request
    // and its reply) the labels compete for one stretch of line, and a label hiding its partner is
    // the worst outcome, so stay off nodes and other labels even if the pill sits over the partner
    // line (it knocks the line out, so both stay legible). Otherwise stay off nodes and edges first;
    // only then accept touching another label.
    if (!chosen && item.paired) {
      for (const cand of item.candidates) {
        if (clearOfNodes(cand) && clearOfLabels(cand)) {
          chosen = cand
          break
        }
      }
    }
    // No label may cover a card or another label. On the line first: crossing another line is
    // fine, then so is sitting inside a card's clearance margin, as long as the card itself is clear.
    const firstOnLine = (accept: (cand: LabelCandidate) => boolean) => item.candidates.find(accept) ?? null
    if (!chosen) chosen = firstOnLine((cand) => clearOfNodes(cand) && clearOfLabels(cand))
    if (!chosen) chosen = firstOnLine((cand) => clearOfCards(cand) && clearOfLabels(cand))
    // Only when every spot on the line covers something, step the pill beside the line
    // (either side, nearest first).
    // Try the rest of the wire before detaching a pill from it. The
    // preferred window may be too narrow on short or crowded connections.
    if (!chosen && typeof edges.find(edge => edge.id === item.edgeId)?.data?.labelT !== 'number') {
      const extra = Array.from({ length: 19 }, (_, i) => pointFor((i + 1) / 20, 0))
        .sort((a, b) => Math.abs(a.t - item.preferredT) - Math.abs(b.t - item.preferredT))
      chosen = extra.find(cand => clearOfCards(cand) && clearOfLabels(cand) && clearOfOtherEdges(cand)) ?? null
    }
    if (!chosen) {
      const step = drawnH / 2 + LABEL_ESCAPE_GAP
      const escapes = LABEL_ESCAPE_STEPS.flatMap((k) => [k * step, -k * step])
      const beside = (accept: (cand: LabelCandidate) => boolean) => {
        for (const perp of escapes) {
          for (const base of item.candidates) {
            const cand = pointFor(base.t, perp)
            if (accept(cand)) return cand
          }
        }
        return null
      }
      chosen = beside((cand) => clearOfNodes(cand) && clearOfLabels(cand) && clearOfOtherEdges(cand))
        ?? beside((cand) => clearOfCards(cand) && clearOfLabels(cand))
        ?? (fitPreviewLabels ? beside((cand) => clearOfDrawnCards(cand) && clearOfLabels(cand)) : null)
    }
    if (!chosen) {
      for (const cand of item.candidates) {
        if (clearOfNodes(cand) && clearOfOtherEdges(cand)) {
          chosen = cand
          break
        }
      }
    }
    if (!chosen) {
      for (const cand of item.candidates) {
        if (clearOfLabels(cand)) {
          chosen = cand
          break
        }
      }
    }
    if (!chosen) chosen = item.candidates[0]

    placed.push({ x: chosen.x - item.size.w / 2, y: chosen.y - item.size.h / 2, w: item.size.w, h: item.size.h })
    result.set(item.edgeId, { x: chosen.x, y: chosen.y, t: chosen.t })
  }

  return result
}

/** Label pills must clear every card, group title, and other pill. */
export function findEdgeLabelCollisions(
  anchors: ReadonlyMap<string, EdgeLabelAnchor>,
  edges: Edge[],
  nodeInternals: ReadonlyMap<string, Node>,
  renderStyle?: DiagramRenderStyleId,
  bounds?: ReadonlyMap<string, Rect>,
) {
  const fitPreviewLabels = hasFittedPreviewLabels(edges)
  const boxes = [...nodeInternals.values()].map((node) => {
    const data = node.data as { nodeWidth?: number; nodeHeight?: number } | undefined
    const at = node.positionAbsolute ?? node.position
    const size = bounds?.get(node.id)
    const group = isGroupNode(node)
    const height = size?.height ?? node.height ?? data?.nodeHeight ?? 88
    return {
      id: node.id,
      group,
      x: at.x, y: at.y,
      w: size?.width ?? node.width ?? data?.nodeWidth ?? 200,
      h: group ? Math.min(40, height) : height,
    }
  })
  const rects: Array<PlacedRect & { edgeId: string }> = []
  const onNodes: Array<{ edgeId: string; withId: string }> = []
  const onLabels: Array<{ edgeId: string; withId: string }> = []
  for (const edge of edges) {
    const anchor = anchors.get(edge.id)
    const label = getDisplayLabel(edge)
    if (!anchor || !label) continue
    const { w, h } = estimateLabelSize(label, renderStyle)
    const rect = { x: anchor.x - w / 2, y: anchor.y - h / 2, w, h }
    const obstructions = boxes.filter(box => (fitPreviewLabels || box.group || (box.id !== edge.source && box.id !== edge.target))
      && rectsOverlap(rect, box))
    const hits = fitPreviewLabels ? obstructions : [obstructions.find(box => !box.group), obstructions.find(box => box.group)]
    for (const box of hits) {
      if (box) onNodes.push({ edgeId: edge.id, withId: box.id })
    }
    for (const placed of rects) {
      if (rectsOverlap(rect, placed)) onLabels.push({ edgeId: edge.id, withId: placed.edgeId })
    }
    rects.push({ ...rect, edgeId: edge.id })
  }
  return { onNodes, onLabels }
}

// ── Shared memoisation ─────────────────────────────────────────────────────
//
// Every SimpleFloatingEdge computes label positions during the same render.
// Routing is the expensive part, so we run the layout once per diagram state
// and reuse it for all edges. Keyed by reference identity: the diagram store
// (and React Flow's nodeInternals) allocate fresh objects on any mutation, so
// matching references means identical geometry.

interface CacheEntry {
  nodeInternals: ReadonlyMap<string, Node>
  direction: EdgeRouteDirection
  renderStyle?: DiagramRenderStyleId
  routes?: ReadonlyMap<string, EdgeRouteResult>
  iconMode?: NodeIconMode
  result: Map<string, EdgeLabelAnchor>
}

const layoutCache = new Map<Edge[], CacheEntry>()
const CACHE_MAX = 8
const draggingCache = new WeakMap<ReadonlyMap<string, Node>, boolean>()

function hasDraggingNode(nodeInternals: ReadonlyMap<string, Node>): boolean {
  const cached = draggingCache.get(nodeInternals)
  if (cached !== undefined) return cached
  const dragging = Array.from(nodeInternals.values()).some((node) => Boolean((node as Node & { dragging?: boolean }).dragging))
  draggingCache.set(nodeInternals, dragging)
  return dragging
}

export function computeEdgeLabelLayout(
  edges: Edge[],
  nodeInternals: ReadonlyMap<string, Node>,
  direction: EdgeRouteDirection,
  renderStyle?: DiagramRenderStyleId,
  routes?: ReadonlyMap<string, EdgeRouteResult>,
  iconMode?: NodeIconMode,
): ReadonlyMap<string, EdgeLabelAnchor> {
  const hit = layoutCache.get(edges)
  if (hit && hit.nodeInternals === nodeInternals && hit.direction === direction && hit.renderStyle === renderStyle
    && hit.routes === routes && hit.iconMode === iconMode) {
    return hit.result
  }
  // During a node drag, edge paths already move every frame. Keep the last
  // label fractions and project them onto those live paths; rerun the global
  // obstacle-aware label planner once the drag ends.
  if (hit && hit.direction === direction && hit.renderStyle === renderStyle && hit.iconMode === iconMode && hasDraggingNode(nodeInternals)) {
    return hit.result
  }

  // Labels are kept off the bends of their edges when that costs nothing: the corner-free placement
  // is used only when it puts no more labels on cards, group titles or other labels than the plain
  // one (measured as the layout check measures them), so layout choices never get worse for it.
  const fitPreviewLabels = hasFittedPreviewLabels(edges)
  const plain = computeLayout(edges, nodeInternals, direction, renderStyle, routes, iconMode, false)
  let result = plain
  const hasBends = [...(routes?.values() ?? [])].some(route => route.waypoints.length > 2) || !routes
  if (hasBends && edges.some(edge => getDisplayLabel(edge))) {
    const cornerFree = computeLayout(edges, nodeInternals, direction, renderStyle, routes, iconMode, true)
    const a = findEdgeLabelCollisions(cornerFree, edges, nodeInternals, renderStyle)
    const b = findEdgeLabelCollisions(plain, edges, nodeInternals, renderStyle)
    // No label may end up covering something it did not cover before.
    if (a.onNodes.every(hit => b.onNodes.some(before => before.edgeId === hit.edgeId && (!fitPreviewLabels || before.withId === hit.withId)))
      && a.onLabels.length <= b.onLabels.length) result = cornerFree
  }
  layoutCache.set(edges, { nodeInternals, direction, renderStyle, routes, iconMode, result })
  if (layoutCache.size > CACHE_MAX) {
    const oldest = layoutCache.keys().next().value
    if (oldest !== undefined) layoutCache.delete(oldest)
  }
  return result
}
