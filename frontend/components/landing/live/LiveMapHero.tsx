'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import ReactFlow, { Background, BackgroundVariant, ReactFlowProvider, getRectOfNodes, useReactFlow, type Node } from 'reactflow';
import 'reactflow/dist/style.css';
import { useHoverFocus } from '@/lib/diagram/canvas/useHoverFocus';
import { SELECTION_FOCUS_CLASS } from '@/lib/diagram/canvas/selectionFocus';
import { NODE_TYPES, EDGE_TYPES } from '@/components/canvas/canvasTypes';
import { DiagramGeometryProvider } from '@/components/canvas/edges/DiagramGeometryProvider';
import { AgentAtlasLayer } from '@/components/canvas/AgentAtlasLayer';
import { LiveAgentMark } from '@/components/canvas/LiveAgentMark';
import { NeedsYouQueue } from '@/components/canvas/NeedsYouQueue';
import { MapLevelToggle } from '@/components/canvas/MapLevelToggle';
import { CANVAS_CONFIG, DEFAULT_EDGE_OPTIONS } from '@/lib/config';
import { CanvasHostProvider, type CanvasHost } from '@/lib/diagram/canvas/CanvasHostContext';
import { buildNodeActivity, mapCoverage, reuseNodeActivity, type LiveAgentSession } from '@/lib/diagram/projects/liveActivity';
import { SVGEdgeMarkerDefs } from '@/lib/theme/edgeColorUtils';
import { assignEdgeColors } from '@/lib/theme/edgeColors';
import { resolveCanvasTokens } from '@/lib/theme/renderStyles';
import { useProjectLiveStore } from '@/store/projectLiveStore';
import '@/components/canvas/nodes/nodeStyles.css';
import type { HeroGraphs } from './heroGraph';
import { MAPPED_AT, loopTime, scriptSignature, sessionsAt } from './heroScript';
import styles from './LiveMapHero.module.css';

/**
 * The hero is a real live map: the product's canvas (Studio Metallic, dark),
 * edges, Agent Atlas and "Needs you" queue, fed by scripted sessions instead
 * of the live API. The header mirrors the watch page's.
 */

const RENDER_STYLE = 'studio-metallic' as const;
const APPEARANCE = resolveCanvasTokens({ renderStyleId: RENDER_STYLE, colorThemeId: 'studio-minimal', isDark: true });

function normalize(nodes: Node[]): Node[] {
  return nodes.map((n) => ({ ...n, selected: false, dragging: false, ...(n.type === 'groupNode' ? { zIndex: -1 } : {}) }));
}

/** Plays the script into the shared live store while the hero is on screen. */
function useScriptedSessions(graphs: HeroGraphs, root: React.RefObject<HTMLDivElement | null>) {
  const [state, setState] = useState<{ sessions: LiveAgentSession[]; mapped: boolean }>({ sessions: [], mapped: false });
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Reduced motion: hold one telling moment (Otter waiting, Fox done, Lynx building).
    const start = Date.now() - (reduce ? 13 : 6) * 1000;
    let signature = '';
    let visible = true;
    const tick = () => {
      if (!visible || document.hidden) return;
      const now = Date.now();
      const t = reduce ? 13 : loopTime(now, start);
      const next = scriptSignature(t);
      if (next === signature) return;
      signature = next;
      const sessions = sessionsAt(t, now, graphs.change);
      useProjectLiveStore.setState({
        level: 'overview',
        nodeActivity: reuseNodeActivity(useProjectLiveStore.getState().nodeActivity, buildNodeActivity(sessions, now)),
        snapshot: {
          canvasId: 'landing-hero',
          canvasName: 'acme-shop',
          isProject: true,
          agenticProjectId: null,
          workspaceId: null,
          repositoryRemote: null,
          canvasUpdatedAt: 0,
          serverTime: now,
          linkedCheckouts: 0,
          watchPath: null,
          detailUpdatedAt: null,
          sessions,
        },
      });
      setState({ sessions, mapped: t >= MAPPED_AT });
    };
    tick();
    const timer = setInterval(tick, 250);
    const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) { signature = ''; tick(); } });
    if (root.current) io.observe(root.current);
    return () => {
      clearInterval(timer);
      io.disconnect();
      useProjectLiveStore.setState({ nodeActivity: {}, snapshot: null, focusedSessionKey: null, level: 'overview' });
    };
  }, [graphs, root]);
  return state;
}

function FitOnce({ graphs, overview }: DemoProps & { overview: boolean }) {
  const flow = useReactFlow();
  useEffect(() => {
    // Frame the map as it is once the new component exists, so nothing moves later.
    const bounds = getRectOfNodes(graphs.mapped.nodes.filter((n) => !n.parentNode));
    // Extra room below for the name tags under the bottom row.
    const framed = { ...bounds, height: bounds.height + 60 };
    const fit = () => {
      // Focus phones on the group containing the approval request.
      const api = graphs.base.nodes.find(node => node.id === 'api');
      const narrow = window.innerWidth < 600;
      flow.fitBounds(narrow && !overview && api ? getRectOfNodes([api]) : framed, { padding: 0.06, duration: 0 });
    };
    fit();
    let first = true;
    const ro = new ResizeObserver(() => {
      if (!first) fit();
      first = false;
    });
    const el = document.querySelector('[data-hero-canvas]');
    if (el) ro.observe(el);
    return () => ro.disconnect();
  }, [flow, graphs, overview]);
  return null;
}

type DemoProps = { graphs: HeroGraphs };

function HeroCanvas({ graphs }: DemoProps) {
  const root = useRef<HTMLDivElement>(null);
  const { sessions, mapped } = useScriptedSessions(graphs, root);
  const [overview, setOverview] = useState(false);
  const graph = mapped ? graphs.mapped : graphs.base;
  const nodes = useMemo(() => normalize(graph.nodes), [graph]);
  const edges = useMemo(() => assignEdgeColors(graph.edges, true), [graph]);
  const host = useMemo<CanvasHost>(() => ({
    readOnly: true,
    showLiveActivity: true,
    nodes,
    edges,
    isDark: true,
    renderStyleId: RENDER_STYLE,
    colorThemeId: 'studio-minimal',
    planKey: `landing:${mapped ? 'mapped' : 'base'}`,
  }), [nodes, edges, mapped]);
  const labels = useMemo(() => new Map(nodes.map((n) => [n.id, String((n.data as { label?: unknown })?.label ?? n.id)])), [nodes]);
  const hoverFocus = useHoverFocus(nodes, edges);
  const coverage = mapCoverage(sessions);
  const active = sessions.filter((s) => s.status !== 'ended');

  return (
    <div ref={root} className={styles.window}>
      {/* Mirrors the watch page header (LiveWatchViewer). */}
      <header className={styles.header}>
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" aria-hidden />
            Live
          </span>
          <span className="truncate text-sm font-semibold text-foreground">acme-shop</span>
          <span className="shrink-0 text-xs text-muted-foreground">· demo</span>
          {/* A picture of the watch page's toggle: inert, so its buttons are neither focusable nor in the accessibility tree. */}
          <span className="hidden sm:inline-flex pointer-events-none ml-1 shrink-0" aria-hidden="true" inert>
            <MapLevelToggle level="overview" onChange={() => {}} hasDetail />
          </span>
        </div>
        <div className={styles.chips} aria-label="Agent sessions">
          {sessions.map((s) => {
            const where = s.site ? 'new code' : s.currentComponentId ? labels.get(s.currentComponentId) : null;
            return (
              <span key={s.id} className="inline-flex max-w-[16rem] items-center gap-1.5 rounded-full border border-border/70 px-2.5 py-1 text-[11px] text-foreground">
                <LiveAgentMark session={s} size={12} />
                <span className="truncate font-medium">{s.name}</span>
                {where && <span className="truncate text-muted-foreground">· {where}</span>}
              </span>
            );
          })}
        </div>
        <button className="ml-auto text-xs text-foreground underline underline-offset-4 min-[600px]:hidden" onClick={() => setOverview(!overview)}>
          {overview ? 'Focus payments' : 'Show full map'}
        </button>
        <span className="hidden min-[600px]:inline shrink-0 text-[11px] tabular-nums text-muted-foreground">
          {active.length} active{coverage && <> · map covers {coverage.percent}%</>}
        </span>
      </header>
      <div className={styles.scroll}>
      <div className={`archdraw-live-hero ${styles.canvas}${hoverFocus.css ? ` ${SELECTION_FOCUS_CLASS}` : ''}`} data-hero-canvas>
        {hoverFocus.css && <style>{hoverFocus.css}</style>}
        <CanvasHostProvider value={host}>
          <DiagramGeometryProvider nodes={nodes} edges={edges}>
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={NODE_TYPES}
              edgeTypes={EDGE_TYPES}
              onNodeMouseEnter={hoverFocus.onNodeMouseEnter}
              onNodeMouseLeave={hoverFocus.onNodeMouseLeave}
              nodesDraggable={false}
              nodesConnectable={false}
              elementsSelectable={false}
              panOnDrag={false}
              panOnScroll={false}
              zoomOnScroll={false}
              zoomOnPinch={false}
              zoomOnDoubleClick={false}
              preventScrolling={false}
              proOptions={{ hideAttribution: true }}
              minZoom={0.2}
              maxZoom={CANVAS_CONFIG.maxZoom}
              defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
            >
              <FitOnce graphs={graphs} overview={overview} />
              <Background variant={BackgroundVariant.Dots} gap={CANVAS_CONFIG.background.gap} size={CANVAS_CONFIG.background.size} color="#475569" style={{ opacity: 0.6 }} />
              <SVGEdgeMarkerDefs />
              <AgentAtlasLayer />
              <NeedsYouQueue className="!top-3" />
            </ReactFlow>
          </DiagramGeometryProvider>
        </CanvasHostProvider>
      </div>
      </div>
    </div>
  );
}

/** The diagram store rehydrates from localStorage, so the canvas mounts after hydration. */
export function LiveMapHero({ graphs }: DemoProps) {
  const hydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  return (
    <div
      className={`dark ${styles.frame}`}
      data-render-style={RENDER_STYLE}
      data-color-theme="studio-minimal"
      role="region"
      aria-label="Live architecture map demo for an online shop"
      style={{ ...APPEARANCE.cssVars, ['--arch-canvas-bg' as string]: APPEARANCE.cssVars['--arch-canvas-bg'] } as CSSProperties}
    >
      {hydrated ? (
        <ReactFlowProvider><HeroCanvas graphs={graphs} /></ReactFlowProvider>
      ) : (
        <div className={styles.window}><div className={styles.header} /><div className={styles.canvas} /></div>
      )}
    </div>
  );
}
