'use client';

import { memo, useRef, useState } from 'react';
import { ChevronsDownUp, ChevronsUpDown, ExternalLink, Pencil, SquareArrowOutUpRight } from 'lucide-react';
import { identifyNodeContent, nodeContentSize, nodeContentSummary, readNodeContent, MAX_NODE_CONTENT_TEXT, NODE_CONTENT_IMAGE_HEIGHT, type NodeContentBlock, type NodeContentView } from '@hiabhee/archdraw-mcp-server/node-content';
import { NodeHandles } from './NodeHandles';
import { LiveActivityBadge } from './LiveActivityBadge';
import { useInlineLabelEdit } from '@/hooks/useInlineLabelEdit';
import { useCanvasHost } from '@/lib/diagram/canvas/CanvasHostContext';
import { useDiagramStore } from '@/store/diagramStore';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

const iconButton = 'nodrag nopan inline-flex size-6 shrink-0 items-center justify-center rounded text-text-secondary hover:bg-surface-page hover:text-text-primary focus-visible:outline-2 focus-visible:outline-ring';

export const RichNode = memo(function RichNode({ id, data, blocks, selected }: {
  id: string;
  data: { label?: string; subtitle?: string; sublabel?: string; contentView?: NodeContentView };
  blocks: readonly NodeContentBlock[];
  selected?: boolean;
}) {
  const { openNodeContent, readOnly } = useCanvasHost();
  const editable = !readOnly && Boolean(openNodeContent);
  const compact = data.contentView === 'compact';
  const { width, height } = nodeContentSize(blocks, data.contentView);
  const identified = identifyNodeContent(blocks);
  const first = identified[0];
  const [edit, setEdit] = useState<{ id: string; original: string; draft: string } | null>(null);
  const title = String(data.label || '').split(/<br\s*\/?>/i)[0] || 'Untitled node';
  const card = useRef<HTMLDivElement>(null);
  const labelEdit = useInlineLabelEdit({ nodeId: id, currentLabel: data.label || '', containerRef: card });

  function saveInline() {
    if (!edit || !editable || !edit.draft.trim()) return;
    const store = useDiagramStore.getState();
    const node = store.nodes.find((item) => item.id === id);
    const latest = identifyNodeContent(readNodeContent(node?.data?.content));
    const block = latest.find((item) => item.id === edit.id);
    if (!block || (block.kind !== 'text' && block.kind !== 'code') || block.text !== edit.original) {
      toast.error('This block changed. Open the node to edit the latest content.');
      setEdit(null);
      return;
    }
    if (edit.draft !== edit.original) store.updateNodeData(id, { content: latest.map((item) => item.id === edit.id ? { ...block, text: edit.draft } : item) });
    setEdit(null);
  }
  return (
    <div ref={card} className={`relative flex flex-col rounded-xl border bg-surface-panel text-text-primary shadow-sm ${selected ? 'border-brand' : 'border-border'}`} style={{ width, height }}>
      <div className="flex shrink-0 items-start gap-2 border-b border-border px-4 py-2.5">
        <div className="min-w-0 flex-1">
          {labelEdit.isEditing
            ? <input {...labelEdit.inputProps} aria-label="Node title" className="nodrag w-full rounded bg-surface-page px-1 text-base font-semibold" />
            : <div className="truncate text-base font-semibold" title={title} onDoubleClick={labelEdit.startEdit}>{title}</div>}
          {(data.sublabel || data.subtitle) && <div className="truncate text-xs text-text-secondary">{data.sublabel || data.subtitle}</div>}
        </div>
        {editable && (
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" className={iconButton} title={compact ? 'Expand node' : 'Compact node'} aria-label={compact ? 'Expand node' : 'Compact node'} aria-expanded={!compact}
              onClick={(event) => { event.stopPropagation(); setEdit(null); useDiagramStore.getState().updateNodeData(id, { contentView: compact ? 'expanded' : 'compact' }); }}>
              {compact ? <ChevronsUpDown size={15} aria-hidden /> : <ChevronsDownUp size={15} aria-hidden />}
            </button>
            <button type="button" className={iconButton} title="Open node" aria-label="Open node"
              onClick={(event) => { event.stopPropagation(); openNodeContent?.(id); }}><SquareArrowOutUpRight size={14} aria-hidden /></button>
          </div>
        )}
      </div>
      {compact ? (
        <div className="flex min-h-0 flex-1 items-center gap-2 px-4 py-2 text-xs text-text-secondary">
          {first.kind === 'image' && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={first.src} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false} className="size-8 shrink-0 rounded border border-border object-cover" />
          )}
          <div className="min-w-0">
            <div className="truncate text-sm text-text-primary">{nodeContentSummary(first)}</div>
            <div>{identified.length} {identified.length === 1 ? 'block' : 'blocks'}</div>
          </div>
        </div>
      ) : <div className="nodrag nopan nowheel min-h-0 flex-1 space-y-2 overflow-auto px-4 py-3 text-sm" tabIndex={0} aria-label={`${title} content`}>
        {identified.map((block, index) => {
          if (block.kind === 'text' || block.kind === 'code') {
            if (editable && edit?.id === block.id) return (
              <div className="space-y-1" key={block.id}>
                <textarea aria-label={`Edit ${block.kind} block ${index + 1}`} autoFocus value={edit.draft} rows={3} maxLength={MAX_NODE_CONTENT_TEXT}
                  className={`nowheel w-full resize-y rounded-md border border-border bg-surface-page p-2 ${block.kind === 'code' ? 'font-mono' : ''}`}
                  onChange={(event) => setEdit({ ...edit, draft: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') { event.stopPropagation(); setEdit(null); }
                    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); event.stopPropagation(); saveInline(); }
                  }} />
                <div className="flex justify-end gap-1">
                  <Button type="button" size="sm" variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
                  <Button type="button" size="sm" disabled={!edit.draft.trim()} onClick={saveInline}>Save</Button>
                </div>
              </div>
            );
            return (
              <div key={block.id} className="group relative">
                {block.kind === 'code'
                  ? <pre className="overflow-auto rounded-md border border-border bg-surface-page p-2 pr-7 font-mono text-xs leading-5"><code>{block.text}</code></pre>
                  : <p className="whitespace-pre-wrap break-words pr-7 leading-5">{block.text}</p>}
                {editable && <button type="button" className={`${iconButton} absolute right-0 top-0 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 ${selected ? 'opacity-100' : ''}`} aria-label={`Edit ${block.kind} block ${index + 1}`} title="Edit block"
                  onClick={() => setEdit({ id: block.id, original: block.text, draft: block.text })}><Pencil size={13} aria-hidden /></button>}
              </div>
            );
          }
          if (block.kind === 'link') return <a key={block.id} className="flex items-center gap-2 break-all text-brand-text hover:underline" href={block.href} target="_blank" rel="noreferrer"><ExternalLink size={14} className="shrink-0" aria-hidden />{block.label || block.href}</a>;
          return (
            <figure key={block.id}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={block.src} alt={block.label || 'Node image'} loading="lazy" referrerPolicy="no-referrer" draggable={false} className="w-full rounded-md border border-border bg-surface-page object-contain" style={{ height: block.height ?? NODE_CONTENT_IMAGE_HEIGHT.default }} />
              {block.label && <figcaption className="truncate text-xs text-text-secondary">{block.label}</figcaption>}
            </figure>
          );
        })}
      </div>}
      <NodeHandles nodeId={id} />
      <LiveActivityBadge nodeId={id} />
    </div>
  );
});
