import { MCP_STUDIO } from './recoverMcpLayout';
import { runCompactMermaidPipeline, runMermaidPipeline } from '../mermaid/pipeline';

import { studioContentNodeSize } from '../nodes/shapeNodeDimensions';
import { layoutDiagramViaMermaid, type RelayoutOptions } from '../mermaid/relayout';
import type { Node, Edge } from 'reactflow';

export function mcpCardSize(label: string, subtitle?: string) {
  return studioContentNodeSize(label, subtitle, true);
}

/** Reuse the editor's topology-preserving layout for templates and structural edits. */
export async function layoutMcpGraph(nodes: Node[], edges: Edge[], direction: 'LR' | 'TD',
  options: Pick<RelayoutOptions, 'layoutStyle' | 'foldLongFlows' | 'mixGroupDirections'> = {},
) {
  const result = await layoutDiagramViaMermaid(nodes, edges, direction, {
    ...MCP_STUDIO, layoutProfile: 'studio-minimal', layoutStyle: 'auto', areaOrder: 'flow', ...options,
  });
  if (!result.success || result.nodes.length !== nodes.length) throw new Error('Could not lay out all components.');
  return result;
}

export { prepareMcpResult } from './recoverMcpLayout';

export function runMcpMermaidPipeline(mermaid: string, autoDirection: boolean, foldLongFlows?: boolean) {
  const run = autoDirection ? runCompactMermaidPipeline : runMermaidPipeline;
  return run(mermaid, {
    layoutProfile: 'studio-minimal',
    layoutStyle: 'auto',
    ...MCP_STUDIO,
    areaOrder: 'flow',
    separateSharedStrokes: true,
    fitPreviewLabels: true,
    foldLongFlows,
  });
}
