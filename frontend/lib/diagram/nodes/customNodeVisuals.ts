export type CustomNodeElement =
  | { kind: 'path' | 'rect' | 'circle' | 'line'; x: number; y: number; width: number; height: number; pathData?: string; fill?: string; stroke?: string; strokeWidth?: number }
  | { kind: 'text'; x: number; y: number; width: number; height: number; text: string; color?: string; fontSize?: number; bold?: boolean };

const PATH_DATA = /^[\s,0-9.+\-MmLlHhVvCcSsQqTtAaZz]+$/;
const clamp = (n: number, min: number, max: number) => Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;

export interface CustomNodePrimitive {
  tag: 'path' | 'text';
  attrs: Record<string, string | number>;
  text?: string;
}

function safePath(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 1600 && PATH_DATA.test(value);
}

/** Converts custom node layers into safe, normalized SVG primitives shared by canvas and export. */
export function customNodePrimitives(
  customPath: unknown,
  elements: unknown,
  width: number,
  height: number,
  fill: string,
  stroke: string,
  textColor: string,
  strokeWidth = 2,
): CustomNodePrimitive[] {
  const out: CustomNodePrimitive[] = [];
  if (safePath(customPath)) {
    out.push({ tag: 'path', attrs: { d: customPath, transform: `scale(${width / 100} ${height / 100})`, fill, stroke, 'stroke-width': strokeWidth, 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' } });
  }
  if (!Array.isArray(elements)) return out;
  for (const item of elements.slice(0, 32) as CustomNodeElement[]) {
    const x = clamp(item.x, 0, 100), y = clamp(item.y, 0, 100);
    const w = clamp(item.width, 0, 100), h = clamp(item.height, 0, 100);
    if (item.kind === 'text') {
      if (typeof item.text !== 'string') continue;
      out.push({ tag: 'text', text: item.text.slice(0, 300), attrs: { x: (x + w / 2) * width / 100, y: (y + h / 2) * height / 100, fill: item.color && /^#[0-9a-f]{6}$/i.test(item.color) ? item.color : textColor, 'font-size': clamp(item.fontSize ?? 14, 8, 48), 'font-weight': item.bold ? 600 : 400, 'text-anchor': 'middle', 'dominant-baseline': 'middle' } });
      continue;
    }
    let d: string;
    if (item.kind === 'path') {
      if (!safePath(item.pathData)) continue;
      d = item.pathData;
    } else if (item.kind === 'circle') {
      d = 'M 50 0 A 50 50 0 1 0 50 100 A 50 50 0 1 0 50 0 Z';
    } else if (item.kind === 'line') {
      d = 'M 0 0 L 100 100';
    } else {
      d = 'M 0 0 L 100 0 L 100 100 L 0 100 Z';
    }
    out.push({ tag: 'path', attrs: {
      d,
      transform: `translate(${x * width / 100} ${y * height / 100}) scale(${w * width / 10000} ${h * height / 10000})`,
      fill: item.kind === 'line' ? 'none' : (item.fill && /^#[0-9a-f]{6}$/i.test(item.fill) ? item.fill : 'none'),
      stroke: item.stroke && /^#[0-9a-f]{6}$/i.test(item.stroke) ? item.stroke : stroke,
      'stroke-width': clamp(item.strokeWidth ?? 2, 0, 12),
      'vector-effect': 'non-scaling-stroke',
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
    } });
  }
  return out;
}
