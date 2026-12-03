import type { ReactFlowInstance } from 'reactflow';

import type { DiagramGeometryPlan } from '@/lib/diagram/geometry/diagramGeometry';

export const reactFlowRef: { instance: ReactFlowInstance | null; exportPlan?: DiagramGeometryPlan } = { instance: null };

export function setEditorExportPlan(plan: DiagramGeometryPlan | null) {
  reactFlowRef.exportPlan = plan ?? undefined;
}
