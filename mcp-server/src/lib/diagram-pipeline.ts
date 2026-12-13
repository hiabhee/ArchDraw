import layoutModule from './diagram-pipeline-runtime.js';
import type { ReactFlowEdge, ReactFlowNode } from '../types/index.js';

export interface PreviewQuality {
  status: 'ok' | 'degraded' | 'invalid' | 'failed';
  hardViolations: number;
  crossings: number;
  labelCollisions: number;
  criticalPathDisconnectCount: number;
  unexplainedPrivateOverlapLength: number;
}

interface PipelineGraph {
  nodes: ReactFlowNode[];
  edges: ReactFlowEdge[];
  direction?: 'LR' | 'RL' | 'TD' | 'BT';
  warnings?: string[];
  geometrySummary?: PreviewQuality;
}

interface DiagramPipeline {
  mcpCardSize(label: string, subtitle?: string): { width: number; height: number };
  layoutMcpGraph(nodes: ReactFlowNode[], edges: ReactFlowEdge[], direction: 'LR' | 'TD',
    options?: { layoutStyle: 'flow' | 'zones'; foldLongFlows?: boolean; mixGroupDirections?: boolean },
  ): Promise<PipelineGraph>;
  prepareMcpResult(nodes: ReactFlowNode[], edges: ReactFlowEdge[], direction?: 'LR' | 'TD'): Promise<{
    nodes: ReactFlowNode[];
    direction: 'LR' | 'TD';
    collisions: string[][];
  }>;
  runMcpMermaidPipeline?(mermaid: string, autoDirection: boolean): Promise<
    { success: true; data: PipelineGraph } | { success: false; warnings?: string[] }
  >;
}

export const diagramPipeline = layoutModule as DiagramPipeline | undefined;
