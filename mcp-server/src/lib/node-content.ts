export type NodeContentBlock = { id?: string } & (
  | { kind: 'text'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'image'; src: string; label?: string; height?: number }
  | { kind: 'link'; href: string; label?: string }
);

export type IdentifiedNodeContentBlock = NodeContentBlock & { id: string };
export type NodeContentView = 'compact' | 'expanded';
export const NODE_CONTENT_VIEWS = ['compact', 'expanded'] as const;
export const NODE_CONTENT_IMAGE_HEIGHT = { min: 96, default: 144, max: 360 } as const;
export const NODE_CONTENT_ID = /^[a-zA-Z0-9_-]{1,80}$/;

export const MAX_NODE_CONTENT_BLOCKS = 20;
export const MAX_NODE_CONTENT_TEXT = 12_000;
export const MAX_NODE_IMAGE_BYTES = 180_000;
export const MAX_NODE_GIF_BYTES = 400_000;
export const MAX_NODE_CONTENT_URL = 2_048;
export const MAX_NODE_CONTENT_LABEL = 200;
export const MAX_CANVAS_NODE_IMAGE_DATA = 600_000;
const encodedImageLimit = (bytes: number) => Math.ceil(bytes / 3) * 4 + 32;
const MAX_EMBEDDED_IMAGE_LENGTH = encodedImageLimit(MAX_NODE_IMAGE_BYTES);
const MAX_EMBEDDED_GIF_LENGTH = encodedImageLimit(MAX_NODE_GIF_BYTES);

const componentTypes = new Set([
  'shapeNode', 'systemNode', 'architectureNode', 'baseNode', 'databaseNode', 'cacheNode',
  'serviceNode', 'messageBrokerNode', 'customNode', 'custom',
]);

export function acceptsNodeContent(node: { type?: string; data?: unknown }): boolean {
  return componentTypes.has(node.type ?? 'systemNode') && (node.data as { isGroup?: unknown } | undefined)?.isGroup !== true;
}

function webUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > MAX_NODE_CONTENT_URL || !/^https:\/\//i.test(value) || /\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function isNodeContentBlock(value: unknown): value is NodeContentBlock {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { kind, text, label, href, src, height } = value as Record<string, unknown>;
  if (kind === 'text' || kind === 'code') {
    return typeof text === 'string' && text.length <= MAX_NODE_CONTENT_TEXT && text.trim().length > 0;
  }
  if (label !== undefined && (typeof label !== 'string' || label.length > MAX_NODE_CONTENT_LABEL)) return false;
  if (kind === 'link') return webUrl(href);
  if (height !== undefined && (typeof height !== 'number' || !Number.isInteger(height) || height < NODE_CONTENT_IMAGE_HEIGHT.min || height > NODE_CONTENT_IMAGE_HEIGHT.max)) return false;
  return kind === 'image' && (webUrl(src) || (
    typeof src === 'string' && src.length <= (src.startsWith('data:image/gif;') ? MAX_EMBEDDED_GIF_LENGTH : MAX_EMBEDDED_IMAGE_LENGTH) &&
    /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/]+={0,2}$/.test(src)
  ));
}

export function readNodeContent(value: unknown): NodeContentBlock[] {
  return Array.isArray(value) ? value.slice(0, MAX_NODE_CONTENT_BLOCKS).filter(isNodeContentBlock) : [];
}

/** Assign stable, node-local IDs to existing blocks that predate block IDs. */
export function identifyNodeContent(blocks: readonly NodeContentBlock[]): IdentifiedNodeContentBlock[] {
  const validId = (id: unknown): id is string => typeof id === 'string' && NODE_CONTENT_ID.test(id);
  const reserved = new Set(blocks.map((block) => block.id).filter(validId));
  const used = new Set<string>();
  let ordinal = 0;
  return blocks.map((block) => {
    let id = block.id;
    if (!validId(id) || used.has(id)) {
      do { id = `block-${++ordinal}`; } while (reserved.has(id) || used.has(id));
    }
    used.add(id);
    return block.id === id ? block as IdentifiedNodeContentBlock : { ...block, id };
  });
}

export function nodeContentSummary(block: NodeContentBlock): string {
  if (block.kind === 'text' || block.kind === 'code') return block.text.trim().split(/\s*\n\s*/, 1)[0];
  if (block.kind === 'image') return block.label || 'Image';
  return block.label || block.href;
}

export function embeddedNodeImageLength(blocks: readonly NodeContentBlock[]): number {
  return blocks.reduce((size, block) => size + (block.kind === 'image' && block.src.startsWith('data:') ? block.src.length : 0), 0);
}

export function nodeContentSize(blocks: readonly NodeContentBlock[], view?: NodeContentView): { width: number; height: number } {
  if (view === 'compact') return { width: 240, height: 112 };
  const height = 54 + blocks.reduce((sum, block) => sum + (
    block.kind === 'image' ? (block.height ?? NODE_CONTENT_IMAGE_HEIGHT.default) + 30 : block.kind === 'link' ? 42
      : 22 + Math.min(230, block.text.split('\n').reduce((rows, line) => rows + Math.max(1, Math.ceil(line.length / 39)), 0) * 20)
  ), 0);
  return { width: 320, height: Math.min(410, Math.max(126, height)) };
}
