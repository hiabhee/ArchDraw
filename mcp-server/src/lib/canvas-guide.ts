import { z } from 'zod';
import type { DrawOnCanvasInput } from './schema.js';

export const GROUP_GUIDANCE = 'Use labeled group nodes when clustering related components makes a subsystem or stage easier to follow. For example, a RAG diagram can group PDF loading, splitting and embedding under Document ingestion and keep the shared vector store outside. Leave simple chains ungrouped. In Mermaid, wrap each cluster in subgraph ingestion["Document ingestion"] followed by its components and end. For structured nodes, set isGroup:true on the container and parentId on each child to the container ID. Declare subgraphs in data-flow order. Put each component in at most one group, list parallel branches in matching order, and connect components across groups by their IDs.';

export const DIAGRAM_INSTRUCTIONS = `Choose the ArchDraw tool by what the reader needs to see.
- For architecture, dependency maps and connected flows, start with generate_diagram and compactResponse:true to lay out the topology.
- ${GROUP_GUIDANCE} Let ArchDraw size and position cards and groups. Omit direction unless orientation matters. Use a short action on edges where it adds meaning and a short subtitle only for extra information.
- Read previewQuality and issues. For overlaps, blocked routes or label collisions, reuse workingSessionId with layout_diagram. Try the other direction for a wide or tall graph, zones for a hub, or fold for a long chain. Preserve real connections. Recheck the result before show_diagram and report unresolved issues.
- For a comparison, infographic, timeline, whiteboard, custom illustration or any visual led by text and placement, start with draw_on_canvas. Plan the reading order and use editable text for titles and explanations, shapes for panels and dividers, and cards for connected objects. Use notes for callouts, customPath and customElements for bespoke connected shapes, and content blocks for text, code, images, GIFs and links inside a node.
- For an annotated architecture, generate the topology, then use draw_on_canvas on the same session to add the title, legend, callouts or rich node content the reader needs. Simple flows can stay simple.
- Call get_canvas_guide for working examples of composition, custom nodes and rich content. Use the user's actual labels, data and media.
Omit workingSessionId to start a new hosted canvas. Reuse the exact returned workingSessionId on every follow-up. Read get_diagram_state when editing a canvas you have not inspected. Review draw_on_canvas's reported geometry and issues and fix them in the same session. Call show_diagram after the final drawing edit. Set publish:false on edits when the user requests privacy.`;

const GUIDE_RECIPES = ['comparison', 'custom_node', 'rich_content'] as const;
const GuideRecipeSchema = z.enum(GUIDE_RECIPES);
export const CanvasGuideInputSchema = z.object({ recipe: GuideRecipeSchema.optional() });

export const canvasGuideRecipeInput = {
  type: 'string',
  enum: [...GUIDE_RECIPES],
  description: 'comparison: editable text and panels; custom_node: a connected silhouette with vector/text layers; rich_content: add text, code, and media to a node. Omit for a tool and recipe overview.',
};

type GuideExample = Pick<DrawOnCanvasInput, 'ops' | 'label' | 'publish'>;
const examples: Record<z.infer<typeof GuideRecipeSchema>, { guidance: string; example: GuideExample }> = {
  comparison: {
    guidance: 'Compare alternatives in parallel columns with matching widths and the same reading order. Draw background panels first, then place a full-width heading and separate text boxes for section labels and body copy. Leave room for lines to wrap. Use a note for a callout or a stat when the source includes a metric.',
    example: {
      label: 'Two ways to deliver a webhook',
      publish: false,
      ops: [
        { op: 'shape', kind: 'rectangle', id: 'inline-panel', x: 0, y: 120, width: 336, height: 300 },
        { op: 'shape', kind: 'rectangle', id: 'queue-panel', x: 360, y: 120, width: 336, height: 300 },
        { op: 'text', id: 'title', text: 'Webhook delivery', size: 'large', bold: true, x: 0, y: 0, width: 696 },
        { op: 'text', id: 'inline-title', text: 'Inline delivery', size: 'medium', bold: true, x: 24, y: 144, width: 288 },
        { op: 'text', id: 'inline-body', text: 'Send during the request.\nThe sender waits for a response.', size: 'small', x: 24, y: 260, width: 288 },
        { op: 'text', id: 'queue-title', text: 'Queued delivery', size: 'medium', bold: true, x: 384, y: 144, width: 288 },
        { op: 'text', id: 'queue-body', text: 'Accept the request and send later.\nA worker can retry delivery.', size: 'small', x: 384, y: 260, width: 288 },
      ],
    },
  },
  custom_node: {
    guidance: 'Use shape with pathData for an illustration. Use card with customPath if the silhouette needs connections. The outer path uses a 100×100 viewBox. Each customElements layer uses percentage coordinates inside the card. Draw vector layers in order and add text where it has space inside the silhouette.',
    example: {
      label: 'Release gate',
      publish: false,
      ops: [
        { op: 'text', id: 'heading', text: 'Release gate', size: 'large', bold: true, x: 0, y: 0, width: 584 },
        {
          op: 'card', id: 'gate', x: 0, y: 120, width: 240, height: 144,
          customPath: 'M 0 0 H 84 L 100 50 L 84 100 H 0 Z',
          customElements: [
            { kind: 'circle', x: 14, y: 17, width: 4, height: 7, fill: '#16a34a' },
            { kind: 'text', x: 22, y: 15, width: 60, height: 12, text: 'Release check', fontSize: 14 },
            { kind: 'text', x: 6, y: 38, width: 80, height: 34, text: 'Verify build', fontSize: 24, bold: true },
          ],
        },
        { op: 'card', id: 'release', x: 344, y: 152, title: 'Release' },
        { op: 'connect', from: 'gate', to: 'release', label: 'Passed', fromSide: 'right', toSide: 'left' },
      ],
    },
  },
  rich_content: {
    guidance: 'Send this as a follow-up in the same workingSessionId. Read get_diagram_state for the target node and its block IDs when needed. Append blocks to keep existing content. Use blockEdits to replace, move or remove a specific block. Substitute the user’s media and document URLs or ones returned by a tool. An image block also accepts a GIF. Use expanded view when the body should be visible on the canvas and allow room for the taller node.',
    example: {
      publish: false,
      ops: [{
        op: 'update', id: 'webhook-worker', contentView: 'expanded',
        appendContent: [
          { kind: 'text', text: 'Retry transient failures with exponential backoff.' },
          { kind: 'code', text: 'deliver(event, { retry: true })' },
          { kind: 'image', src: 'https://example.com/delivery-flow.gif', label: 'Webhook retry sequence' },
          { kind: 'link', href: 'https://example.com/runbook', label: 'Delivery runbook' },
        ],
      }],
    },
  },
};

export function getCanvasGuide(recipe?: z.infer<typeof GuideRecipeSchema>) {
  return recipe ? examples[recipe] : {
    guidance: `${DIAGRAM_INSTRUCTIONS}\n\nRecipes available through get_canvas_guide: ${canvasGuideRecipeInput.description}`,
  };
}
