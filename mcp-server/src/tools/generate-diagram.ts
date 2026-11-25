import type { ReactFlowNode, ReactFlowEdge } from '../types/index.js';
import type { GenerateDiagramInput } from '../lib/schema.js';
import { DEFAULT_MCP_IMAGE_STYLE, describeSaveFailure, previewOptions } from '../lib/preview-links.js';
import { DIAGRAM_LAYOUT_TIMEOUT_MS, fetchWithTimeout, getApiBase } from '../lib/http.js';
import { validateGraph } from './validate-diagram.js';
import { diagramPipeline, type PreviewQuality } from '../lib/diagram-pipeline.js';

function structuredInputToMermaid(nodes: NonNullable<GenerateDiagramInput['nodes']>, edges: NonNullable<GenerateDiagramInput['edges']>, direction: GenerateDiagramInput['direction']): string {
  const graphDirection = direction === 'DOWN' || direction === 'UP' ? 'TD' : 'LR';
  const lines = [`graph ${graphDirection}`];
  const byId = new Map(nodes.map(node => [node.id, node]));
  const childrenByParent = new Map<string | undefined, NonNullable<GenerateDiagramInput['nodes']>>();
  const escapeLabel = (label: string) => label.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replace(/[\r\n]+/g, ' ');
  const delimiters: Record<string, [string, string]> = {
    diamond: ['{', '}'],
    ellipse: ['((', '))'],
    hexagon: ['{{', '}}'],
  };

  if (byId.size !== nodes.length) throw new Error('Node ids must be unique.');

  for (const node of nodes) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9_-]*$/.test(node.id)) {
      throw new Error(`Invalid Mermaid node id "${node.id}".`);
    }
    if (node.parentId && !byId.get(node.parentId)?.isGroup) {
      throw new Error(`Parent "${node.parentId}" of "${node.id}" must be a group.`);
    }
    const siblings = childrenByParent.get(node.parentId) ?? [];
    siblings.push(node);
    childrenByParent.set(node.parentId, siblings);
  }

  let emitted = 0;
  const emitNodes = (parent?: string) => {
    for (const node of childrenByParent.get(parent) ?? []) {
      emitted++;
      const label = escapeLabel(node.label || node.id || 'Component');
      if (node.isGroup) {
        lines.push(`  subgraph ${node.id}["${label}"]`);
        emitNodes(node.id);
        lines.push('  end');
      } else {
        const [open, close] = delimiters[node.shape ?? ''] ?? ['[', ']'];
        const subtitle = node.subtitle ? `<br/>${escapeLabel(node.subtitle)}` : '';
        lines.push(`  ${node.id}${open}"${label}${subtitle}"${close}`);
      }
    }
  };
  emitNodes();
  if (emitted !== nodes.length) throw new Error('Node groups contain a circular parent relationship.');

  for (const edge of edges) {
    if (!byId.has(edge.source) || !byId.has(edge.target)) {
      throw new Error(`Unknown endpoint on connection "${edge.source}" to "${edge.target}".`);
    }
    const arrow = edge.communicationType === 'sync' ? '-->' : '-.->';
    lines.push(`  ${edge.source} ${arrow}|"${escapeLabel(edge.label)}"| ${edge.target}`);
  }
  return lines.join('\n');
}

interface DiagramPreview {
  nodes: ReactFlowNode[];
  edges: ReactFlowEdge[];
  warnings?: string[];
  previewSvg?: string;
  previewQuality?: PreviewQuality;
  direction?: 'LR' | 'TD';
}

const MERMAID_DIRECTION = { RIGHT: 'LR', DOWN: 'TD', LEFT: 'RL', UP: 'BT' } as const;

export async function generateDiagram(input: GenerateDiagramInput): Promise<{
  success: boolean;
  nodes: ReactFlowNode[];
  edges: ReactFlowEdge[];
  elkPositions: Array<{ id: string; x: number; y: number; width: number; height: number }>;
  metadata: {
    nodeCount: number;
    edgeCount: number;
    layoutAlgorithm: string;
    direction: string;
    groupCount: number;
  };
  diagramUrl?: string;
  sessionId?: string;
  updateToken?: string;
  shareUrl?: string;
  embeddedDiagram?: { nodes: ReactFlowNode[]; edges: ReactFlowEdge[] };
  message?: string;
  /** The diagram drawn by ArchDraw's SVG export, for the inline preview only. */
  previewSvg?: string;
  previewQuality?: PreviewQuality;
  /** Why a requested preview link could not be created. */
  linkError?: string;
  errors?: string[];
}> {
  try {
    const direction = input.direction ?? 'RIGHT';

    // Handle Mermaid input directly
    if (input.mermaid) {
      const API_BASE = getApiBase();
      const label = input.label || 'AI Diagram';
      // Short inputs can share the bundled editor pipeline. Keep the remote
      // layout budget and limits for larger inputs and API-only installations.
      const localLayout = input.mermaid.length <= 4096 ? diagramPipeline?.runMcpMermaidPipeline : undefined;
      if (!API_BASE && !localLayout) {
        return { success: false, nodes: [], edges: [], elkPositions: [], metadata: { nodeCount: 0, edgeCount: 0, layoutAlgorithm: 'Mermaid Pipeline', direction: input.direction || 'RIGHT', groupCount: 0 }, errors: ['Mermaid generation requires API_BASE_URL to run the ArchDraw pipeline.'] };
      }
      
      const mermaid = input.direction
        ? input.mermaid.replace(/^(\s*(?:graph|flowchart)\s+)(?:LR|RL|TB|TD|BT)\b/im, `$1${MERMAID_DIRECTION[input.direction]}`)
        : input.mermaid;
      const graph = {
        mermaid,
        label,
        layout: { autoDirection: input.direction === undefined },
        previewStyle: DEFAULT_MCP_IMAGE_STYLE,
      };
      let preview: DiagramPreview;
      if (localLayout) {
        const laid = await localLayout(mermaid, graph.layout.autoDirection);
        if (!laid.success) throw new Error(['Failed to parse Mermaid code', ...(laid.warnings ?? [])].join('. '));
        const { nodes, edges, warnings, geometrySummary, direction } = laid.data;
        preview = {
          nodes, edges, warnings, previewQuality: geometrySummary,
          direction: direction === 'TD' || direction === 'BT' ? 'TD' : 'LR',
        };
      } else {
        const previewResponse = await fetchWithTimeout(`${API_BASE}/api/diagram/load`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...graph,
            dryRun: true,
            ...previewOptions(),
          }),
        }, DIAGRAM_LAYOUT_TIMEOUT_MS);

        if (!previewResponse.ok) {
          const errText = await previewResponse.text();
          let errData;
          try {
            errData = JSON.parse(errText);
          } catch {}
          const errorMsg = errData?.error || errText || 'Failed to save diagram to API';
          const warnings = errData?.warnings ? ` Warnings: ${errData.warnings.join(', ')}` : '';
          return {
            success: false, nodes: [], edges: [], elkPositions: [],
            metadata: { nodeCount: 0, edgeCount: 0, layoutAlgorithm: 'Mermaid Pipeline', direction: input.direction || 'RIGHT', groupCount: 0 },
            errors: [`${errorMsg}${warnings}`],
          };
        }

        preview = await previewResponse.json() as DiagramPreview;
      }
      const validation = validateGraph(preview.nodes, preview.edges);
      const structuralErrors = validation.issues.filter(issue => issue.severity === 'error').map(issue => issue.message);
      if (structuralErrors.length > 0) {
        return { success: false, nodes: [], edges: [], elkPositions: [], metadata: { nodeCount: 0, edgeCount: 0, layoutAlgorithm: 'Mermaid Pipeline', direction: input.direction || 'RIGHT', groupCount: 0 }, errors: structuralErrors };
      }

      let sessionId: string | undefined;
      let updateToken: string | undefined;
      let diagramUrl: string | undefined;
      let shareUrl: string | undefined;
      let linkError: string | undefined;
      if (input.publish && API_BASE) {
        // A failed publish must not throw away a successfully generated
        // diagram — return it and report why there is no link.
        try {
          const publishGraph = (payload: object) => fetchWithTimeout(`${API_BASE}/api/diagram/load`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...payload, label, source: 'mcp', publish: true }),
          });
          // Reuse the accepted preview layout. If an older API or the raw-graph
          // limits reject it, keep the existing Mermaid publication path.
          let saveResponse = await publishGraph({ nodes: preview.nodes, edges: preview.edges });
          if (saveResponse.status === 400 && !localLayout) saveResponse = await publishGraph(graph);
          if (saveResponse.ok) {
            const saved = await saveResponse.json() as { sessionId: string; updateToken: string };
            sessionId = saved.sessionId;
            updateToken = saved.updateToken;
            diagramUrl = `${API_BASE}/editor?session=${sessionId}`;
            shareUrl = `${API_BASE}/share/${sessionId}`;
          } else {
            linkError = describeSaveFailure(saveResponse.status);
          }
        } catch (error) {
          linkError = error instanceof Error ? error.message : 'ArchDraw could not save the preview';
        }
      } else if (input.publish) {
        linkError = 'API_BASE_URL is not set';
      }
      const saveData = preview;
      const nodeCount = saveData.nodes.filter(n => !n.data?.isGroup).length;
      const groupCount = saveData.nodes.filter(n => n.data?.isGroup).length;

      const techStack = input.techStack || [];
      const customFeatures = input.customFeatures || [];
      const techLine = techStack.length > 0
        ? `\n\n🔧 **Tech Stack Applied**: ${techStack.join(', ')}`
        : '';
      const featuresLine = customFeatures.length > 0
        ? `\n⚡ **Features Included**: ${customFeatures.join(', ')}`
        : '';
      const promptLine = input.userPrompt
        ? `\n\n💬 **From prompt**: "${input.userPrompt.substring(0, 100)}${input.userPrompt.length > 100 ? '...' : ''}"` : '';

      // Links are rendered first by the tool handler (formatPreviewLinks).
      const message = `✅ Diagram ready — ${nodeCount} nodes, ${groupCount} groups, ${saveData.edges.length} edges.${techLine}${featuresLine}${promptLine}`;

      return {
        success: true,
        nodes: saveData.nodes,
        edges: saveData.edges,
        elkPositions: [],
        metadata: {
          nodeCount: saveData.nodes.length,
          edgeCount: saveData.edges.length,
          layoutAlgorithm: 'Mermaid Pipeline',
          direction: input.direction ?? (saveData.direction === 'TD' ? 'DOWN' : direction),
          groupCount,
        },
        diagramUrl,
        sessionId,
        updateToken,
        shareUrl,
        linkError,
        embeddedDiagram: { nodes: saveData.nodes, edges: saveData.edges },
        message,
        previewSvg: preview.previewSvg,
        previewQuality: preview.previewQuality,
        errors: [...(saveData.warnings || []), ...validation.issues.filter(issue => issue.severity !== 'error').map(issue => issue.message)],
      };
    }

    if (!input.nodes || input.nodes.length === 0) {
      return {
        success: false, nodes: [], edges: [], elkPositions: [],
        metadata: { nodeCount: 0, edgeCount: 0, layoutAlgorithm: 'Mermaid Pipeline', direction, groupCount: 0 },
        errors: ['No nodes or mermaid string provided.'],
      };
    }

    // JSON remains supported for existing agents, but is deliberately adapted
    // into Mermaid so every generated diagram uses the editor's canonical
    // Mermaid → Dagre pipeline rather than a competing ELK layout.
    return generateDiagram({
      ...input,
      mermaid: structuredInputToMermaid(input.nodes, input.edges || [], input.direction),
    });

  } catch (error) {
    return {
      success: false, nodes: [], edges: [], elkPositions: [],
      metadata: { nodeCount: 0, edgeCount: 0, layoutAlgorithm: 'Mermaid Pipeline', direction: input.direction ?? 'RIGHT', groupCount: 0 },
      errors: [error instanceof Error ? error.message : 'Unknown error'],
    };
  }
}
