'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore, useState, type ReactNode } from 'react';
import { useStore, type Edge, type Node, type ReactFlowState } from 'reactflow';
import { useCanvasView } from '@/lib/diagram/canvas/CanvasHostContext';
import { computeDiagramGeometryPlan, geometrySnapshotKey, type DiagramGeometryPlan } from '@/lib/diagram/geometry/diagramGeometry';
import { computeDiagramGeometryInWorker } from '@/lib/diagram/geometry/diagramGeometryWorkerClient';
import { repairDiagramLayout } from '@/lib/diagram/mermaid/repairLayout';
import { useDiagramStore } from '@/store/diagramStore';
import type { EdgeRouteHandleAnchors } from '@/lib/diagram/edges/edgeRouteBuilder';

type EdgeGeometrySnapshot = { route?: DiagramGeometryPlan['routes'] extends ReadonlyMap<string, infer R> ? R : never; label?: DiagramGeometryPlan['labels'] extends ReadonlyMap<string, infer L> ? L : never; provisional: boolean };
const emptyEdgeGeometry: EdgeGeometrySnapshot = Object.freeze({ provisional: true });
class DiagramGeometryStore {
  plan: DiagramGeometryPlan | null = null;
  edges = new Map<string, EdgeGeometrySnapshot>();
  allListeners = new Set<() => void>();
  edgeListeners = new Map<string, Set<() => void>>();
  dragging = false;
  draggingListeners = new Set<() => void>();
  subscribeDragging = (listener: () => void) => { this.draggingListeners.add(listener); return () => this.draggingListeners.delete(listener); };
  getDragging = () => this.dragging;
  /** Flips once per drag, so edges re-render at drag start and end, not every frame. */
  setDragging(value: boolean) {
    if (value === this.dragging) return;
    this.dragging = value;
    this.draggingListeners.forEach(listener => listener());
  }
  subscribeAll = (listener: () => void) => { this.allListeners.add(listener); return () => this.allListeners.delete(listener); };
  subscribeEdge = (id: string, listener: () => void) => {
    const listeners = this.edgeListeners.get(id) ?? new Set<() => void>(); listeners.add(listener); this.edgeListeners.set(id, listeners);
    return () => { listeners.delete(listener); if (!listeners.size) this.edgeListeners.delete(id); };
  };
  set(plan: DiagramGeometryPlan) {
    const wasProvisional = this.plan?.provisional ?? true;
    this.plan = plan;
    const ids = new Set([...plan.routes.keys(), ...plan.labels.keys(), ...this.edges.keys()]);
    for (const id of ids) {
      const prior = this.edges.get(id) ?? emptyEdgeGeometry;
      const route = plan.routes.get(id), label = plan.labels.get(id);
      if (prior.route === route && prior.label === label && wasProvisional === Boolean(plan.provisional)) continue;
      const next = route || label || plan.provisional ? { route, label, provisional: Boolean(plan.provisional) } : emptyEdgeGeometry;
      if (next === emptyEdgeGeometry) this.edges.delete(id); else this.edges.set(id, next);
      this.edgeListeners.get(id)?.forEach(listener => listener());
    }
    this.allListeners.forEach(listener => listener());
  }
  getEdge = (id: string) => this.edges.get(id) ?? emptyEdgeGeometry;
}
const DiagramGeometryContext = createContext(new DiagramGeometryStore());

/** True while a node is being dragged. Changes only at drag start and end. */
export function useDiagramDragging(): boolean {
  const store = useContext(DiagramGeometryContext);
  return useSyncExternalStore(store.subscribeDragging, store.getDragging, store.getDragging);
}
const settledPlans = new Map<string, DiagramGeometryPlan>();
const settledPlanListeners = new Map<string, Set<() => void>>();
function subscribeToSettledPlan(key: string, listener: () => void): () => void {
  const listeners = settledPlanListeners.get(key) ?? new Set<() => void>();
  listeners.add(listener);
  settledPlanListeners.set(key, listeners);
  return () => { listeners.delete(listener); if (listeners.size === 0) settledPlanListeners.delete(key); };
}
function publishSettledPlan(key: string, plan: DiagramGeometryPlan): void {
  if (settledPlans.get(key) === plan) return;
  settledPlans.set(key, plan);
  if (settledPlans.size > 16) settledPlans.delete(settledPlans.keys().next().value!);
  settledPlanListeners.get(key)?.forEach(listener => listener());
}

export function DiagramGeometryProvider({
  nodes,
  edges,
  isolated = false,
  useWorker = true,
  enabled = true,
  exportPlan,
  onExportPlan,
  children,
}: {
  nodes: Node[];
  edges: Edge[];
  isolated?: boolean;
  useWorker?: boolean;
  enabled?: boolean;
  exportPlan?: DiagramGeometryPlan;
  onExportPlan?: (plan: DiagramGeometryPlan | null) => void;
  children: ReactNode;
}) {
  const [geometryStore] = useState(() => new DiagramGeometryStore());
  const { direction, planKey: planStoreKey, renderStyleId, iconMode, readOnly } = useCanvasView();
  const [repairing, setRepairing] = useState(false);
  const [repairMessage, setRepairMessage] = useState('');
  const [workerPlan, setWorkerPlan] = useState<DiagramGeometryPlan | null>(null);
  const settledPlan = useSyncExternalStore(
    (listener) => subscribeToSettledPlan(planStoreKey, listener),
    () => settledPlans.get(planStoreKey) ?? null,
    () => null,
  );
  const isDragging = nodes.some((node) => node.dragging === true);
  const heldInternals = useRef<ReactFlowState['nodeInternals'] | null>(null);
  const nodeInternals = useStore((state: ReactFlowState) => {
    if (isDragging && heldInternals.current) return heldInternals.current;
    return state.nodeInternals;
  });
  useEffect(() => { if (!isDragging) heldInternals.current = nodeInternals; }, [isDragging, nodeInternals]);
  const geometryNodes = isDragging ? null : nodes;
  const measuredNodes = useMemo(() => {
    const internal = Array.from(nodeInternals.values()) as Node[];
    return internal.length ? internal : (geometryNodes ?? []);
  }, [nodeInternals, geometryNodes]);
  const handleAnchors = useMemo(() => {
    const result = new Map<string, EdgeRouteHandleAnchors>();
    const byId = new Map(measuredNodes.map((node) => [node.id, node as Node & {
      positionAbsolute?: { x: number; y: number };
      handleBounds?: Record<string, Array<{ id?: string; x: number; y: number; width: number; height: number }>>;
    }]));
    for (const edge of edges) {
      const source = byId.get(edge.source), target = byId.get(edge.target);
      const sourceHandle = source?.handleBounds?.source?.find((handle) => handle.id === edge.sourceHandle);
      const targetHandle = target?.handleBounds?.target?.find((handle) => handle.id === edge.targetHandle);
      if (!source || !target || !sourceHandle || !targetHandle) continue;
      const sourcePosition = source.positionAbsolute ?? source.position;
      const targetPosition = target.positionAbsolute ?? target.position;
      result.set(edge.id, {
        source: { x: sourcePosition.x + sourceHandle.x + sourceHandle.width / 2, y: sourcePosition.y + sourceHandle.y + sourceHandle.height / 2 },
        target: { x: targetPosition.x + targetHandle.x + targetHandle.width / 2, y: targetPosition.y + targetHandle.y + targetHandle.height / 2 },
      });
    }
    return result;
  }, [measuredNodes, edges]);
  // A label drag rewrites `labelT` on every pointer move; keep it out of the plan key so the other edges are not re-planned (and flicker to their fallback routes) mid-drag.
  const options = useMemo(() => ({ direction, renderStyleId, iconMode, handleAnchors, ignoreLabelPosition: true, straightEdges: false, repairReturnCrossings: true }), [direction, renderStyleId, iconMode, handleAnchors]);
  const geometryKey = useMemo(() => geometrySnapshotKey(measuredNodes, edges, options), [measuredNodes, edges, options]);
  useEffect(() => {
    if (!enabled || isDragging || exportPlan) return;
    const currentKey = geometryKey;
    if (!isolated && settledPlans.get(planStoreKey)?.key === currentKey) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      const job = useWorker
        ? computeDiagramGeometryInWorker(measuredNodes, edges, options, !isolated)
        : Promise.resolve().then(() => computeDiagramGeometryPlan(measuredNodes, edges, options));
      void job.then((next) => {
        if (cancelled || next.key !== currentKey) return;
        setWorkerPlan(next);
        if (!isolated) publishSettledPlan(planStoreKey, next);
      }).catch((error: unknown) => {
        if (cancelled || (error instanceof Error && error.name === 'ObsoleteGeometryRequest')) return;
        // The worker may be unavailable in older browser/test hosts.
        const next = computeDiagramGeometryPlan(measuredNodes, edges, options);
        if (next.key !== currentKey) return;
        setWorkerPlan(next);
        if (!isolated) publishSettledPlan(planStoreKey, next);
      });
    }, 60);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [enabled, isDragging, geometryKey, measuredNodes, edges, options, planStoreKey, isolated, useWorker, exportPlan]);

  // During a drag the diagram keeps the last plan it had, instead of rebuilding
  // a preview for every pointer move.
  const plan = useMemo(() => {
    if (exportPlan) return exportPlan;
    if (enabled && workerPlan?.key === geometryKey) return workerPlan;
    if (enabled && !isolated && settledPlan?.key === geometryKey) return settledPlan;
    if (enabled && isDragging) {
      const held = settledPlan ?? geometryStore.plan;
      if (held) return held;
    }
    // Let the canvas paint nodes immediately while the route plan is built in
    // a worker. Edges use their existing deterministic route fallback.
    return {
      key: geometryKey, status: 'degraded' as const, routes: new Map(), paths: new Map(), labels: new Map(),
      sourceSides: new Map(), targetSides: new Map(), bounds: new Map(), violations: [],
      quality: { hardViolations: 0, crossings: 0, weightedCrossings: 0, unexplainedPrivateOverlapLength: 0,
        criticalPathDisconnectCount: 0, bendCount: 0, totalPathLength: 0, area: 0 }, provisional: true,
    };
  }, [exportPlan, enabled, isolated, isDragging, settledPlan, workerPlan, geometryKey, geometryStore]);

  useEffect(() => { geometryStore.set(plan); }, [geometryStore, plan]);
  useEffect(() => {
    onExportPlan?.(plan.provisional || isDragging ? null : plan);
    return () => onExportPlan?.(null);
  }, [onExportPlan, plan, isDragging]);
  useEffect(() => { geometryStore.setDragging(isDragging); }, [geometryStore, isDragging]);

  // Surface collisions and substantial congestion; a single ordinary crossing
  // should not leave a permanent warning on an otherwise readable diagram.
  const hardIssueCount = plan.violations.filter((issue) => issue.severity === 'hard').length;
  const repair = async () => {
    if (readOnly || repairing || isDragging) return;
    const snapshot = useDiagramStore.getState();
    setRepairing(true);
    setRepairMessage('');
    try {
      const result = await repairDiagramLayout(snapshot.nodes, snapshot.edges, direction, { renderStyleId, iconMode });
      const current = useDiagramStore.getState();
      if (current.activeCanvasId !== snapshot.activeCanvasId || current.nodes !== snapshot.nodes || current.edges !== snapshot.edges) {
        setRepairMessage('Diagram changed during repair. Try again.');
        return;
      }
      if (!result.repaired) {
        setRepairMessage('No safer layout found. Try separating the crowded components manually.');
        return;
      }
      current.pushHistory();
      current.setNodes(result.nodes);
      setRepairMessage('Layout improved. You can undo this change.');
    } catch {
      setRepairMessage('Repair could not finish. Your diagram is unchanged.');
    } finally {
      setRepairing(false);
    }
  };
  return (
    <DiagramGeometryContext.Provider value={geometryStore}>
      {children}
      {/* Viewers can't move nodes, so the advice is for the editor only. */}
      {!readOnly && !plan.provisional && (hardIssueCount > 0 || plan.quality.crossings > 2 || plan.quality.unexplainedPrivateOverlapLength > 48) && (
        <div
          role="status"
          aria-live="polite"
          className="absolute bottom-3 left-3 z-20 max-w-xs rounded-md border border-amber-500/40 bg-background/95 px-3 py-2 text-xs text-foreground shadow-sm"
          title={plan.violations.filter((issue) => issue.severity === 'hard').map((issue) => issue.code).join(', ')}
        >
          {hardIssueCount > 0
            ? `${hardIssueCount} layout issue${hardIssueCount === 1 ? '' : 's'}: components, connections or labels collide.`
            : 'Connections share crowded routes. Try repairing the layout.'}
          <button type="button" disabled={repairing || isDragging} onClick={repair} className="mt-2 block text-brand underline disabled:opacity-50">
            {repairing ? 'Repairing layout…' : 'Repair layout'}
          </button>
          {repairMessage && <p className="mt-2">{repairMessage}</p>}
        </div>
      )}
    </DiagramGeometryContext.Provider>
  );
}

export function useDiagramGeometryPlan(): DiagramGeometryPlan | null {
  const store = useContext(DiagramGeometryContext);
  return useSyncExternalStore(store.subscribeAll, () => store.plan, () => null);
}

export function useDiagramGeometryEdge(edgeId: string): EdgeGeometrySnapshot {
  const store = useContext(DiagramGeometryContext);
  return useSyncExternalStore(
    (listener) => store.subscribeEdge(edgeId, listener),
    () => store.getEdge(edgeId),
    () => emptyEdgeGeometry,
  );
}
