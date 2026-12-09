'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Copy, GripVertical, Plus, Trash2, Upload } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useDiagramStore } from '@/store/diagramStore';
import { nodeContentFromFile } from '@/lib/client/nodeContentFiles';
import { identifyNodeContent, isNodeContentBlock, readNodeContent, MAX_NODE_CONTENT_BLOCKS, MAX_NODE_CONTENT_LABEL, MAX_NODE_CONTENT_TEXT, MAX_NODE_CONTENT_URL, NODE_CONTENT_IMAGE_HEIGHT, type IdentifiedNodeContentBlock, type NodeContentBlock } from '@hiabhee/archdraw-mcp-server/node-content';

const field = 'w-full rounded-md border border-border bg-surface-page px-3 py-2 text-sm text-text-primary';
const names = { text: 'Text', code: 'Code', image: 'Image or GIF', link: 'Link' } as const;
const blockDragType = 'application/x-archdraw-content-block';

export function NodeContentDialog({ nodeId, onClose, save }: {
  nodeId: string;
  onClose: () => void;
  save: (content: NodeContentBlock[]) => boolean;
}) {
  const node = useDiagramStore((state) => state.nodes.find((item) => item.id === nodeId));
  const [originalContent] = useState(() => JSON.stringify(readNodeContent(node?.data?.content)));
  const [blocks, setBlocks] = useState(() => identifyNodeContent(readNodeContent(node?.data?.content)));
  const [kind, setKind] = useState<NodeContentBlock['kind']>('text');
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dropTarget, setDropTarget] = useState<{ id: string; after: boolean } | null>(null);
  const atLimit = blocks.length >= MAX_NODE_CONTENT_BLOCKS;

  function insert(block: NodeContentBlock, after?: string) {
    const item = { ...block, id: crypto.randomUUID() };
    setBlocks((current) => {
      if (current.length >= MAX_NODE_CONTENT_BLOCKS) return current;
      const index = after ? current.findIndex((entry) => entry.id === after) + 1 : current.length;
      return [...current.slice(0, index), item, ...current.slice(index)];
    });
  }

  const replace = (block: IdentifiedNodeContentBlock) => setBlocks((current) => current.map((item) => item.id === block.id ? block : item));

  function move(id: string, targetId: string, after: boolean) {
    if (id === targetId) return;
    setBlocks((current) => {
      const block = current.find((entry) => entry.id === id);
      const remaining = current.filter((entry) => entry.id !== id);
      const target = remaining.findIndex((entry) => entry.id === targetId);
      if (!block || target < 0) return current;
      const index = target + (after ? 1 : 0);
      return [...remaining.slice(0, index), block, ...remaining.slice(index)];
    });
  }

  function addBlock() {
    insert(kind === 'image' ? { kind, src: '' } : kind === 'link' ? { kind, href: '' } : { kind, text: '' });
  }

  async function upload(file: File) {
    setUploading(true);
    setError('');
    try {
      insert(await nodeContentFromFile(file));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The file could not be added.');
    } finally {
      setUploading(false);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const current = useDiagramStore.getState().nodes.find((item) => item.id === nodeId);
    if (!current || JSON.stringify(readNodeContent(current.data?.content)) !== originalContent) {
      setError('This node changed while it was open. Reopen it to edit the latest content.');
      return;
    }
    const invalid = blocks.findIndex((block) => !isNodeContentBlock(block));
    if (invalid >= 0) {
      setError(`Check block ${invalid + 1}. Enter some text or a valid HTTPS URL.`);
      return;
    }
    if (save(blocks)) onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[85dvh] max-w-2xl overflow-y-auto">
        <DialogTitle>Node content</DialogTitle>
        <DialogDescription>{String(node?.data?.label || 'Untitled node').split(/<br\s*\/?>/i)[0]}</DialogDescription>
        <form onSubmit={submit} className="space-y-4">
          {blocks.map((block, index) => (
            <fieldset key={block.id} className={`space-y-2 rounded-lg border p-3 ${dropTarget?.id === block.id ? (dropTarget.after ? 'border-b-brand' : 'border-t-brand') : 'border-border'}`}
              onDragOver={(event) => {
                if (!event.dataTransfer.types.includes(blockDragType)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                const rect = event.currentTarget.getBoundingClientRect();
                const after = event.clientY > rect.top + rect.height / 2;
                setDropTarget((current) => current?.id === block.id && current.after === after ? current : { id: block.id, after });
              }}
              onDrop={(event) => {
                const id = event.dataTransfer.getData(blockDragType);
                if (!id) return;
                event.preventDefault();
                event.stopPropagation();
                const rect = event.currentTarget.getBoundingClientRect();
                move(id, block.id, event.clientY > rect.top + rect.height / 2);
                setDropTarget(null);
              }}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <span draggable className="cursor-grab text-text-secondary active:cursor-grabbing" title="Drag to reorder" aria-hidden
                    onDragStart={(event) => { event.dataTransfer.setData(blockDragType, block.id); event.dataTransfer.effectAllowed = 'move'; }}
                    onDragEnd={() => setDropTarget(null)}><GripVertical size={16} /></span>
                  {names[block.kind]}
                </div>
                <div className="flex items-center">
                  <Button type="button" size="sm" variant="ghost" disabled={index === 0} aria-label={`Move block ${index + 1} up`} onClick={() => move(block.id, blocks[index - 1].id, false)}><ArrowUp size={15} aria-hidden /></Button>
                  <Button type="button" size="sm" variant="ghost" disabled={index === blocks.length - 1} aria-label={`Move block ${index + 1} down`} onClick={() => move(block.id, blocks[index + 1].id, true)}><ArrowDown size={15} aria-hidden /></Button>
                  <Button type="button" size="sm" variant="ghost" disabled={atLimit} aria-label={`Duplicate block ${index + 1}`} onClick={() => insert(block, block.id)}><Copy size={15} aria-hidden /></Button>
                  <Button type="button" size="sm" variant="ghost" aria-label={`Remove block ${index + 1}`} onClick={() => setBlocks((current) => current.filter((item) => item.id !== block.id))}><Trash2 size={15} aria-hidden /></Button>
                </div>
              </div>
              {block.kind === 'text' || block.kind === 'code' ? (
                <textarea className={`${field} ${block.kind === 'code' ? 'font-mono' : ''}`} aria-label={`${names[block.kind]} ${index + 1}`} rows={4} maxLength={MAX_NODE_CONTENT_TEXT} value={block.text} onChange={(event) => replace({ ...block, text: event.target.value })} />
              ) : (
                <>
                  <input className={field} aria-label={`Label ${index + 1}`} placeholder={block.kind === 'image' ? 'Image description' : 'Link title'} maxLength={MAX_NODE_CONTENT_LABEL} value={block.label ?? ''} onChange={(event) => replace({ ...block, label: event.target.value })} />
                  {block.kind === 'image' && block.src.startsWith('data:') ? <p className="text-xs text-text-secondary">Embedded image</p> : (
                    <input className={field} type="url" aria-label={`URL ${index + 1}`} placeholder="https://" maxLength={MAX_NODE_CONTENT_URL} value={block.kind === 'image' ? block.src : block.href} onChange={(event) => replace(block.kind === 'image' ? { ...block, src: event.target.value.trim() } : { ...block, href: event.target.value.trim() })} />
                  )}
                  {block.kind === 'image' && isNodeContentBlock(block) && (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={block.src} alt={block.label || 'Image preview'} draggable={false} referrerPolicy="no-referrer" className="w-full rounded-md bg-surface-page object-contain" style={{ height: block.height ?? NODE_CONTENT_IMAGE_HEIGHT.default }} />
                      <label className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
                        Image height
                        <input type="range" min={NODE_CONTENT_IMAGE_HEIGHT.min} max={NODE_CONTENT_IMAGE_HEIGHT.max} value={block.height ?? NODE_CONTENT_IMAGE_HEIGHT.default} onChange={(event) => replace({ ...block, height: event.target.valueAsNumber })} />
                        <span>{block.height ?? NODE_CONTENT_IMAGE_HEIGHT.default} px</span>
                      </label>
                    </>
                  )}
                </>
              )}
            </fieldset>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Content type" className={`${field} w-auto`} value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
              {Object.entries(names).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <Button type="button" variant="outline" disabled={atLimit} onClick={addBlock}><Plus size={16} aria-hidden /> Add block</Button>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm focus-within:ring-2 focus-within:ring-ring">
              <Upload size={16} aria-hidden /> Add file
              <input type="file" className="sr-only" disabled={atLimit || uploading} accept="image/*,text/*,.md,.json,.yaml,.yml,.js,.jsx,.ts,.tsx,.py,.sql,.xml" onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
                event.target.value = '';
              }} />
            </label>
          </div>
          {atLimit && <p className="text-xs text-text-secondary">This node has reached its 20-block limit.</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={uploading || !node}>Save content</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
