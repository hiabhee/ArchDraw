import { NODE_CONTENT_IMAGE_HEIGHT, nodeContentSummary, type NodeContentBlock } from '@hiabhee/archdraw-mcp-server/node-content';
import { escapeXml } from './svgPrimitives';
import { wrapText } from './textMeasure';
import type { SystemNodeRenderData } from './types';

export function renderRichNode(node: SystemNodeRenderData, blocks: readonly NodeContentBlock[], isDark: boolean): string {
  const { x, y, width, height, data } = node;
  const title = String(data.label || 'Untitled node').split(/<br\s*\/?>/i)[0];
  const subtitle = String(data.sublabel || data.subtitle || '');
  const ink = isDark ? '#f1f5f9' : '#0f172a';
  const subdued = isDark ? '#a8b6ca' : '#475569';
  const line = isDark ? '#344157' : '#cbd5e1';
  const panel = isDark ? '#182030' : '#ffffff';
  const inset = isDark ? '#101623' : '#f1f5f9';
  const pad = 16;
  const inner = width - pad * 2;
  const headerHeight = subtitle ? 62 : 44;
  const maxY = height - 16;
  const text = (value: string, left: number, top: number, px = 14, color = ink, extra = '') =>
    `<text x="${left}" y="${top}" fill="${color}" font-family="${extra === 'code' ? 'monospace' : 'system-ui,sans-serif'}" font-size="${px}"${extra === 'title' ? ' font-weight="600"' : ''}>${escapeXml(value)}</text>`;
  const firstLine = (value: string, px: number) => wrapText(value.slice(0, 500), inner, { weight: 400, px })[0] ?? '';
  const compact = data.contentView === 'compact';
  const rows: string[] = compact ? [
    text(firstLine(nodeContentSummary(blocks[0]), 14), pad, headerHeight + 20),
    text(`${blocks.length} ${blocks.length === 1 ? 'block' : 'blocks'}`, pad, headerHeight + 36, 11, subdued),
  ] : [];
  let cursor = headerHeight + 12;
  let truncated = false;
  for (const block of compact ? [] : blocks) {
    const room = maxY - cursor;
    if (room < 20) { truncated = true; break; }
    if (block.kind === 'image') {
      const pictureHeight = Math.min(block.height ?? NODE_CONTENT_IMAGE_HEIGHT.default, room - (block.label ? 15 : 0));
      if (pictureHeight < 28) { truncated = true; break; }
      rows.push(`<rect x="${pad}" y="${cursor}" width="${inner}" height="${pictureHeight}" rx="6" fill="${inset}" stroke="${line}" />`);
      const fallback = text(firstLine(block.label || 'Image', 12), pad + 8, cursor + 24, 12, subdued);
      rows.push(block.src.startsWith('https:') ? `<a href="${escapeXml(block.src)}">${fallback}</a>` : fallback);
      rows.push(`<image href="${escapeXml(block.src)}" x="${pad + 1}" y="${cursor + 1}" width="${inner - 2}" height="${pictureHeight - 2}" preserveAspectRatio="xMidYMid meet"><title>${escapeXml(block.label || 'Node image')}</title></image>`);
      cursor += pictureHeight;
      if (block.label) { rows.push(text(firstLine(block.label, 11), pad, cursor + 12, 11, subdued)); cursor += 15; }
    } else if (block.kind === 'link') {
      rows.push(`<a href="${escapeXml(block.href)}">${text(firstLine(block.label || block.href, 13), pad, cursor + 15, 13, isDark ? '#93c5fd' : '#1d4ed8')}</a>`);
      cursor += 20;
    } else {
      const code = block.kind === 'code';
      const fontSize = code ? 12 : 14;
      const fitting = Math.floor(room / 20);
      const value = block.text.slice(0, 1_500);
      const lines = value.split('\n').flatMap((part) => part ? wrapText(part, inner - (code ? 16 : 0), { weight: 400, px: fontSize }) : ['']);
      const visible = lines.slice(0, fitting);
      if (code) rows.push(`<rect x="${pad}" y="${cursor - 2}" width="${inner}" height="${visible.length * 20 + 4}" rx="6" fill="${inset}" />`);
      visible.forEach((value, index) => rows.push(text(value, pad + (code ? 8 : 0), cursor + 15 + index * 20, fontSize, ink, code ? 'code' : '')));
      cursor += visible.length * 20;
      if (lines.length > visible.length || value.length < block.text.length) { truncated = true; break; }
    }
    cursor += 8;
  }
  return `<g transform="translate(${x},${y})"><title>${escapeXml(title)}</title>
    <rect x="0" y="0" width="${width}" height="${height}" rx="12" fill="${panel}" stroke="${line}" />
    ${text(firstLine(title, 16), pad, 27, 16, ink, 'title')}
    ${subtitle ? text(firstLine(subtitle, 12), pad, 46, 12, subdued) : ''}
    <path d="M 0 ${headerHeight} H ${width}" stroke="${line}" />${rows.join('')}
    ${truncated ? text('More content in canvas', pad, height - 6, 9, subdued) : ''}
  </g>`;
}
