import { MAX_NODE_CONTENT_LABEL, MAX_NODE_CONTENT_TEXT, MAX_NODE_GIF_BYTES, MAX_NODE_IMAGE_BYTES, isNodeContentBlock, type NodeContentBlock } from '@hiabhee/archdraw-mcp-server/node-content';
import { prepareImage } from './imageDownscale';

const textFile = /\.(txt|md|log|csv|json|ya?ml|js|jsx|ts|tsx|py|sql|xml|css|html)$/i;
const proseFile = /\.(txt|md|log)$/i;

export async function nodeContentFromFile(file: File): Promise<NodeContentBlock> {
  if (file.type.startsWith('image/')) {
    const isGif = file.type === 'image/gif';
    if (isGif && file.size > MAX_NODE_GIF_BYTES) throw new Error('Use a GIF up to 400 KB or enter its HTTPS image URL.');
    const { src } = await prepareImage(file, {
      maxSide: isGif ? 4096 : 1000,
      targetBytes: isGif ? MAX_NODE_GIF_BYTES : MAX_NODE_IMAGE_BYTES,
      forceRaster: !/^image\/(?:png|jpeg|gif|webp|avif)$/.test(file.type),
    });
    if (isGif && !src.startsWith('data:image/gif;')) throw new Error('This GIF is too large to keep animated. Use its HTTPS image URL.');
    const image = { kind: 'image', src, label: file.name.slice(0, MAX_NODE_CONTENT_LABEL) } as const;
    if (isNodeContentBlock(image)) return image;
    throw new Error('Use a PNG, JPEG, WebP, AVIF or GIF image.');
  }

  if (file.type.startsWith('text/') || textFile.test(file.name)) {
    if (file.size > MAX_NODE_CONTENT_TEXT * 4) throw new Error('Use a text or code file with up to 12,000 characters.');
    const text = await file.text();
    const block = { kind: proseFile.test(file.name) ? 'text' : 'code', text } as const;
    if (isNodeContentBlock(block)) return block;
    throw new Error('Use a nonempty text or code file with up to 12,000 characters.');
  }
  throw new Error('Add this file as an HTTPS link.');
}
