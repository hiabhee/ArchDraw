'use client';

import { useEffect, useState, useRef, useCallback, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import { useIsMobile } from '@/hooks/use-mobile';
import type { Node, Edge } from 'reactflow';
import dynamic from 'next/dynamic';
import { Toolbar } from '@/components/editor/toolbar/Toolbar';
import { ComponentSidebar } from '@/components/editor/panels/ComponentSidebar';
import { CanvasSidebar } from '@/components/editor/panels/CanvasSidebar';
import { reactFlowRef } from '@/lib/client/reactFlowRef';
import { LiveProjectPanel } from '@/components/editor/panels/LiveProjectPanel';
import { FloatingAIBar } from '@/components/editor/FloatingAIBar';
import { AnimatePresence } from 'framer-motion';
import { GenerationProgressDisplay } from '@/components/editor/GenerationProgress';
import { useDiagramStore } from '@/store/diagramStore';
import { useShallow } from 'zustand/react/shallow';
import type { ShapeType } from '@/lib/diagram/nodes/shapeRegistry';
import { getViewportCenter } from '@/lib/utils';
import { markReturningVisitor } from '@/lib/client/returningVisitorCookie';
import type { PlacementMemory } from '@/lib/diagram/geometry/quickAddPlacement';
import { quickAddShape } from '@/lib/client/quickAddShape';
import { useAuthStore } from '@/store/authStore';
import { useModelStore } from '@/lib/ai/utils/modelStore';
import { ErrorBoundary } from '@/components/editor/ErrorBoundary';
import { useOnboarding } from '@/components/editor/onboarding/useOnboarding';
import { componentRegistry } from '@/lib/component-library/componentRegistry';
import { toast } from 'sonner';
import { analytics } from '@/lib/client/analytics';
import type { GenerationProgress } from '@/lib/ai/types';

import { isGitHubRepoUrl, coerceGitHubRepoInput } from '@/lib/repo-diagram/githubUrl';
import { generateDiagramFromPrompt, generateDiagramFromRepo, mergeGeneratedNodes, inferDiagramDirection, extractRepoName, GenerationServiceError } from '@/lib/ai/generationService';
import { COMPONENT_TYPES } from '@/components/editor/modals/CreateComponentModal';
import type { CreateComponentData, ComponentToEdit } from '@/components/editor/modals/CreateComponentModal';
import { layoutDiagramViaMermaid } from '@/lib/diagram/mermaid/relayout';
import { isStudioRenderStyle } from '@/lib/theme/renderStyles';
import { CanvasSkeleton } from '@/components/canvas/CanvasSkeleton';
import { hasHighLevelView } from '@/lib/diagram/geometry/highLevelView';

const CommandPalette = dynamic(() => import('@/components/editor/CommandPalette').then(m => ({ default: m.CommandPalette })), { ssr: false });
const MermaidCodePanel = dynamic(() => import('@/components/editor/panels/MermaidCodePanel').then(m => ({ default: m.MermaidCodePanel })), { ssr: false });
const SequenceDiagramViewer = dynamic(() => import('@/components/editor/SequenceDiagramViewer').then(m => ({ default: m.SequenceDiagramViewer })), { ssr: false });
const CreateComponentModal = dynamic(() => import('@/components/editor/modals/CreateComponentModal').then(m => ({ default: m.CreateComponentModal })), { ssr: false });
const RepoDiagramGenerator = dynamic(() => import('@/components/editor/RepoDiagramGenerator').then(m => ({ default: m.RepoDiagramGenerator })), { ssr: false });
const OnboardingOverlay = dynamic(() => import('@/components/editor/onboarding/OnboardingOverlay').then(m => ({ default: m.OnboardingOverlay })), { ssr: false });
const Canvas = dynamic(() => import('@/components/canvas/Canvas').then(m => ({ default: m.Canvas })), {
  ssr: false,
  loading: () => <CanvasSkeleton />,
});

// Quick-add shape shortcuts (plain key, no modifiers) — blank node + inline rename.
const QUICK_SHAPE_KEYS: Record<string, ShapeType> = {
  n: 'rounded-rectangle',
  d: 'diamond',
  c: 'circle',
  y: 'cylinder',
};

function generateCanvasName(prompt: string): string {
  const words = prompt.trim().split(/\s+/);
  const filtered = words.filter(w =>
    !['a', 'an', 'the', 'for', 'with', 'and', 'or', 'to', 'of', 'in', 'on', 'at', 'by', 'is', 'are', 'was', 'were', 'be', 'build', 'design', 'create', 'make', 'generate', 'architecture', 'diagram', 'system'].includes(w.toLowerCase())
  );

  const topic = filtered.slice(0, 3).join(' ');
  return topic ? `${topic.charAt(0).toUpperCase() + topic.slice(1)} diagram` : 'AI Diagram';
}

export default function EditorPage() {
  const {
    nodes, sidebarOpen, setSidebarOpen,
    importDiagram, importSequenceDiagram, fitView, renameCanvas,
    activeCanvasId, sequenceDiagrams,
    startGeneration, markPipelineDone, markPipelineError
  } = useDiagramStore(useShallow((state) => ({
    nodes: state.nodes, sidebarOpen: state.sidebarOpen, setSidebarOpen: state.setSidebarOpen,
    importDiagram: state.importDiagram, importSequenceDiagram: state.importSequenceDiagram, fitView: state.fitView,
    renameCanvas: state.renameCanvas, activeCanvasId: state.activeCanvasId, sequenceDiagrams: state.sequenceDiagrams,
    startGeneration: state.startGeneration, markPipelineDone: state.markPipelineDone,
    markPipelineError: state.markPipelineError,
  })));
  const { user } = useAuthStore();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editComponent, setEditComponent] = useState<ComponentToEdit | null>(null);
  const [progress, setProgress] = useState<GenerationProgress | null>(null);
  const guestCreatedAt = useDiagramStore((state) => state.canvases.find(c => c.id === 'guest-canvas')?.createdAt);
  const showExpirationNudge = useSyncExternalStore(
    () => () => {},
    () => Boolean(guestCreatedAt && Date.now() - guestCreatedAt > 72 * 60 * 60 * 1000),
    () => false,
  ) && !user;
  const [canvasSidebarOpen, setCanvasSidebarOpen] = useState(false);
  const [showRepoIngestModal, setShowRepoIngestModal] = useState(false);
  const [showCodePanel, setShowCodePanel] = useState(false);
  const [lastPrompt, setLastPrompt] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(`archdraw-last-prompt:${activeCanvasId}`);
    }
    return null;
  });

  const isSequenceDiagram = !!sequenceDiagrams[activeCanvasId];
  const isMobile = useIsMobile();
  const searchParams = useSearchParams();
  const landingGenerateStarted = useRef(false);

  // Mobile: close sidebars by default and auto-close on canvas interaction
  useEffect(() => {
    if (isMobile && sidebarOpen) {
      // On mobile, start with sidebar closed for more canvas space
      setSidebarOpen(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMobile]);

  // Sync lastPrompt when switching canvases
  useEffect(() => {
    // localStorage is browser state; sync it when the active canvas changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLastPrompt(localStorage.getItem(`archdraw-last-prompt:${activeCanvasId}`));
  }, [activeCanvasId]);

  // Once the open canvas has something on it, `/` brings this visitor back here.
  const hasContent = useDiagramStore((s) => s.nodes.length > 0);
  useEffect(() => {
    if (hasContent) markReturningVisitor();
  }, [hasContent]);

  // Refs for useEffect to avoid dependency issues
  const sidebarOpenRef = useRef(sidebarOpen);
  const canvasSidebarOpenRef = useRef(canvasSidebarOpen);
  // HMR-safe store binding: Fast Refresh may re-evaluate `diagramStore.ts`
  // and create a new store instance without re-creating this effect closure.
  // A render-time ref always points at the current module binding so the
  // global keydown handler never writes to an orphaned store (symptom:
  // node persisted to localStorage but Canvas never re-renders until refresh).
  const storeRef = useRef(useDiagramStore);
  // Where the last quick-added node went, so the next one keeps stacking the same way.
  const quickPlacementRef = useRef<PlacementMemory | null>(null);
  useEffect(() => {
    sidebarOpenRef.current = sidebarOpen;
    canvasSidebarOpenRef.current = canvasSidebarOpen;
    storeRef.current = useDiagramStore;
  }, [sidebarOpen, canvasSidebarOpen]);

  // Initialize onboarding (auto-open + drag detection)
  useOnboarding();

  // Keyboard shortcuts
  useEffect(() => {
    // Access the store through the render-time ref so HMR never leaves this
    // captured handler talking to an orphaned instance (see `storeRef` above).
    const getStore = () => storeRef.current.getState();
    const handler = (e: KeyboardEvent) => {
      // Prevent all global shortcuts if user is typing in an input or contentEditable
      const active = document.activeElement as HTMLElement;
      const activeTag = active?.tagName?.toLowerCase();
      const isEditingText = activeTag === 'input' || activeTag === 'textarea' || active?.getAttribute('contenteditable') === 'true';

      // Zoom also works in the read-only summary and detailed views.
      const flow = reactFlowRef.instance;
      if (flow?.viewportInitialized && !isEditingText && (e.metaKey || e.ctrlKey) && !e.altKey) {
        switch (e.key) {
          case '+':
          case '=':
            e.preventDefault();
            void flow.zoomIn();
            return;
          case '-':
            e.preventDefault();
            void flow.zoomOut();
            return;
          case '0':
            e.preventDefault();
            void flow.fitView({ padding: 0.1, duration: 300 });
            return;
        }
      }

      // The high-level summary is view-only: editing shortcuts would act on the
      // hidden full diagram (e.g. delete a node selected before switching).
      const store = getStore();
      if (!isEditingText && store.diagramViewMode === 'overview' && hasHighLevelView(store.nodes)) {
        if (e.key === 'f' && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          reactFlowRef.instance?.fitView?.({ padding: 0.0, duration: 200 });
        } else if (e.key === '?') {
          e.preventDefault();
          document.dispatchEvent(new CustomEvent('toggle-shortcuts-modal'));
        } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
          e.preventDefault(); // still swallow the browser's bookmark shortcut
        }
        return;
      }

      // Cmd/Ctrl + A — select all nodes and edges on the canvas
      if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'a' || e.code === 'KeyA')) {
        // Let inputs/editors keep their native select-all; everywhere else select the canvas elements.
        if (!isEditingText) {
          e.preventDefault();
          getStore().selectAll();
        }
        return;
      }

      // Cmd/Ctrl + D — duplicate selected nodes. Always swallow the browser's
      // bookmark shortcut, even while typing; duplication itself only runs on canvas.
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (!isEditingText) {
          const { selectedNodeIds, selectedNodeId, duplicateNode } = getStore();
          const ids = selectedNodeIds.length > 0
            ? selectedNodeIds
            : selectedNodeId
              ? [selectedNodeId]
              : [];
          ids.forEach((id, i) => duplicateNode(id, {
            offset: { x: 30 * (i + 1), y: 30 * (i + 1) },
          }));
        }
        return;
      }

      if (isEditingText) return;

      // f key — fit view
      if (e.key === 'f') {
        (e as unknown as Record<string, unknown>).__archdrawFitView = true;
        e.preventDefault();
        if (reactFlowRef.instance?.fitView) {
          reactFlowRef.instance.fitView({ padding: 0.0, duration: 200 });
        }
        return;
      }

      // ? (Shift+/) — toggle keyboard shortcuts modal
      // Canvas owns the modal state; reach it via the same custom-event
      // pattern used for edit-edge-label.
      if (e.key === '?') {
        e.preventDefault();
        document.dispatchEvent(new CustomEvent('toggle-shortcuts-modal'));
        return;
      }

      // Esc — disarm a tool (text) and return to select.
      if (e.key === 'Escape' && getStore().activeTool !== 'select') {
        e.preventDefault();
        getStore().setActiveTool('select');
        return;
      }

      // t key — toggle the text tool: click the canvas to place a label, then it returns to select.
      if (e.key === 't' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        const store = getStore();
        store.setActiveTool(store.activeTool === 'text' ? 'select' : 'text');
        return;
      }

      // n / d / c / y — quick-add a blank shape at viewport center (inline rename starts)
      const quickShape = QUICK_SHAPE_KEYS[e.key.toLowerCase()];
      if (quickShape && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        quickPlacementRef.current = quickAddShape({
          getStore,
          shape: quickShape,
          memory: quickPlacementRef.current,
          viewportCenter: getViewportCenter(),
        });
        return;
      }

      const { undo, redo, deleteSelected } = getStore();
      // Shift changes e.key to "Z" (and Caps Lock does too), so compare case-insensitively.
      const historyKey = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && historyKey === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      if ((e.metaKey || e.ctrlKey) && (historyKey === 'y' || (historyKey === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelected();
      }

      // Cmd/Ctrl + Shift + N: Create new component
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setEditComponent(null);
        setShowCreateModal(true);
      }

      // Cmd/Ctrl + K: Open command palette (not canvas sidebar)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        // Command palette handles its own Cmd+K, don't open canvas sidebar
      }
    };
    // Capture phase so component-level stopPropagation (inline editors, panels)
    // can never swallow global shortcuts. Text-editing guards live in the handler.
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, []);

  // Unsaved changes warning for guests
  useEffect(() => {
    const isGuest = !user;
    const hasNodes = nodes.length > 0;
    const handler = (e: BeforeUnloadEvent) => {
      if (isGuest && hasNodes) {
        e.preventDefault();
        e.returnValue = 'You have unsaved work. Sign in to save your diagrams.';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [user, nodes.length]);

  // Canvas sidebar event listeners - also close component sidebar when canvas sidebar opens
  useEffect(() => {
    const openHandler = () => {
      if (sidebarOpenRef.current) setSidebarOpen(false);
      setCanvasSidebarOpen(true);
    };
    const closeHandler = () => {
      setCanvasSidebarOpen(false);
    };
    const toggleHandler = () => {
      if (!canvasSidebarOpenRef.current && sidebarOpenRef.current) {
        setSidebarOpen(false);
      }
      setCanvasSidebarOpen(prev => !prev);
    };
    window.addEventListener('open-canvas-sidebar', openHandler);
    window.addEventListener('close-canvas-sidebar', closeHandler);
    window.addEventListener('toggle-canvas-sidebar', toggleHandler);
    return () => {
      window.removeEventListener('open-canvas-sidebar', openHandler);
      window.removeEventListener('close-canvas-sidebar', closeHandler);
      window.removeEventListener('toggle-canvas-sidebar', toggleHandler);
    };
  }, [setSidebarOpen, setCanvasSidebarOpen]);

  useEffect(() => {
    const handleOpen = () => setShowRepoIngestModal(true);
    window.addEventListener('open-repo-ingest', handleOpen);
    return () => window.removeEventListener('open-repo-ingest', handleOpen);
  }, []);

  const handleGenerationComplete = useCallback(async (result: { type?: string; nodes?: unknown[]; edges?: unknown[]; metadata?: Record<string, unknown> }, canvasName: string, cached = false, replace = false) => {
    if (result.type === 'sequence') {
      const mermaidSyntax = result.metadata?.mermaidSyntax as string;
      const title = (result.metadata?.title as string) || canvasName;

      // The result replaces the canvas: never write it into a live project's map.
      if (!useDiagramStore.getState().openTabIfLiveProject()) {
        markPipelineError('Could not open a new tab for this result. The live map was kept.');
        return;
      }
      importSequenceDiagram(mermaidSyntax, title);

      const { activeCanvasId } = useDiagramStore.getState();
      renameCanvas(activeCanvasId, title);

      setProgress({
        phase: 'complete',
        iteration: 0,
        currentAgent: 'complete',
        score: 0,
        message: `Created sequence diagram with ${(result.metadata?.actors as unknown[])?.length || 0} actors`,
        progress: 100,
      });

      toast.success(`Generated sequence diagram: ${title}`);
      return;
    }

    if (result.nodes && result.edges) {
      const processedNodes = (result.nodes as Record<string, unknown>[]).map((node) => {
        const isGroup = node.type === 'groupNode' || (node.data as Record<string, unknown>)?.isGroup;
        return {
          ...node,
          type: isGroup ? 'groupNode' : (node.type as string || 'systemNode'),
        };
      }) as Node[];

      const processedEdges = (result.edges as Record<string, unknown>[]).map((edge) => ({
        ...edge,
        type: 'simpleFloating',
      })) as Edge[];

      const store = useDiagramStore.getState();
      // Apply the same layout transformation the horizontal/vertical layout
      // toggler performs so freshly generated diagrams are laid out properly
      // (parent groups resized to contain nested children) without requiring a
      // manual toggle. Falls back to the AI pipeline's own layout on failure.
      const direction = inferDiagramDirection(result);
      const activePresetId = direction ?? 'layered-lr';
      const mermaidDirection = activePresetId === 'layered-tb' ? 'TD' : 'LR';
      // The server lays out for Studio cards; any other render style needs its own pass.
      const serverLayoutMatches = result.metadata?.layoutEngine === 'mermaid-dagre-v1'
        && result.metadata?.layoutDirection === mermaidDirection
        && isStudioRenderStyle(store.diagramRenderStyle)
        && store.iconMode !== 'off'
        && store.diagramLayoutStyle === 'flow';
      const relayoutResult = serverLayoutMatches
        ? { nodes: processedNodes, edges: processedEdges, success: true, warnings: [] }
        : await layoutDiagramViaMermaid(processedNodes, processedEdges, mermaidDirection, {
            title: canvasName,
            renderStyleId: store.diagramRenderStyle,
            layoutStyle: store.diagramLayoutStyle,
            iconMode: store.iconMode,
          });
      // `store` was a snapshot taken before the await — the user may have
      // edited (or another generation may have landed) meanwhile. Re-read the
      // live state so merges and renames never clobber concurrent changes.
      // Checked after the awaits above: the user may have switched to a live map
      // while the layout ran. A live map is never written to; the result opens in a new tab.
      if (!useDiagramStore.getState().openTabIfLiveProject()) {
        markPipelineError('Could not open a new tab for this result. The live map was kept.');
        return;
      }
      const liveStore = useDiagramStore.getState();
      liveStore.setDiagramViewMode('overview');
      liveStore.setActiveLayoutPresetId(activePresetId);
      const finalNodes = relayoutResult.success ? relayoutResult.nodes : processedNodes;
      const finalEdges = relayoutResult.success ? relayoutResult.edges : processedEdges;

      // A failed auto-layout silently degrading to the raw pipeline layout
      // looks like a "messy diagram" with no explanation — surface it.
      if (!relayoutResult.success && relayoutResult.warnings.length > 0) {
        toast.warning('Diagram placed without auto-layout', {
          description: relayoutResult.warnings[0],
        });
      }

      // Regenerate replaces the canvas with the fresh diagram; a new prompt on
      // a non-empty canvas is appended beside the existing diagram so both stay
      // visible (see mergeGeneratedNodes).
      let usedImportDiagram = false;
      if (replace) {
        importDiagram(finalNodes, finalEdges, { preserveLayout: relayoutResult.success });
        usedImportDiagram = true;
      } else {
        const { nodes: mergedNodes, edges: mergedEdges } = mergeGeneratedNodes(
          liveStore.nodes,
          liveStore.edges,
          finalNodes,
          finalEdges,
        );

        if (liveStore.nodes.length > 0) {
          liveStore.pushHistory();
          liveStore.setNodes(mergedNodes);
          liveStore.setEdges(mergedEdges);
        } else {
          importDiagram(finalNodes, finalEdges, { preserveLayout: relayoutResult.success });
          usedImportDiagram = true;
        }
      }

      renameCanvas(useDiagramStore.getState().activeCanvasId, canvasName);

      // importDiagram already triggers a fit-view animation; firing another
      // here double-animates. Only merge paths (setNodes) need their own.
      if (!usedImportDiagram) {
        setTimeout(() => fitView({ padding: 0.15, duration: 400 }), 50);
      }

      if (cached) {
        toast.success(`Loaded cached diagram: ${result.nodes.length} nodes`);
      } else {
        toast.success(`Generated ${result.nodes.length} nodes and ${result.edges.length} edges`);
      }
    }

    setProgress({
      phase: 'complete',
      iteration: (result.metadata?.iterations as number) || 0,
      currentAgent: 'complete',
      score: (result.metadata?.score as number) || 0,
      message: `Created ${(result.metadata?.totalNodes as number) || result.nodes?.length || 0} nodes`,
      progress: 100,
    });
  }, [fitView, importDiagram, importSequenceDiagram, markPipelineError, renameCanvas]);

  const handleGenerate = async (description: string, detailLevelOrSize?: 1 | 2 | 3 | 'small' | 'medium' | 'large', options?: { replace?: boolean }) => {
    const { replace = false } = options ?? {};
    const selectedModel = useModelStore.getState().selectedModel;
    setProgress(null);
    setLastPrompt(description);
    localStorage.setItem(`archdraw-last-prompt:${activeCanvasId}`, description);
    const generationStart = Date.now();
    const resolvedDetailLevel = typeof detailLevelOrSize === 'number' ? detailLevelOrSize : detailLevelOrSize === 'small' ? 1 : detailLevelOrSize === 'medium' ? 2 : 3;
    const detailLevel = resolvedDetailLevel;
    const diagramSize = detailLevel === 1 ? 'small' : detailLevel === 2 ? 'medium' : 'large';

    const canvasName = isGitHubRepoUrl(description)
      ? `${extractRepoName(description)} Architecture`
      : generateCanvasName(description);

    // startGeneration empties the active canvas, so any generation on a live
    // project's map would wipe it: the result goes to a new tab instead.
    if (!useDiagramStore.getState().openTabIfLiveProject()) return;
    renameCanvas(useDiagramStore.getState().activeCanvasId, canvasName);

    // Default horizontal (LR); user can switch to vertical via the layout toggler.
    if (!isGitHubRepoUrl(description)) {
      const promptLower = description.toLowerCase();
      const isVerticalRequested =
        promptLower.includes('vertical') ||
        promptLower.includes('vertically') ||
        promptLower.includes('top-to-bottom') ||
        promptLower.includes('top to bottom') ||
        promptLower.includes('graph td') ||
        promptLower.includes('graph tb') ||
        promptLower.includes('vertical layout');
      useDiagramStore.getState().setActiveLayoutPresetId(isVerticalRequested ? 'layered-tb' : 'layered-lr');
    } else {
      useDiagramStore.getState().setActiveLayoutPresetId('layered-lr');
    }

    startGeneration();

    try {
      if (isGitHubRepoUrl(description)) {
        const { diagramRenderStyle, diagramLayoutStyle, iconMode } = useDiagramStore.getState();
        const parsed = await generateDiagramFromRepo(description, detailLevel, (p) => setProgress(p), {
          renderStyleId: diagramRenderStyle,
          layoutStyle: diagramLayoutStyle,
          iconMode,
        });
        // The user may have switched to a live map while the repo was analysed.
        if (!useDiagramStore.getState().openTabIfLiveProject()) {
          throw new Error('Could not open a new tab for this result. The live map was kept.');
        }
        useDiagramStore.getState().setActiveLayoutPresetId('layered-lr');
        importDiagram(parsed.nodes, parsed.edges, { preserveLayout: true });
        renameCanvas(useDiagramStore.getState().activeCanvasId, canvasName);
        markPipelineDone();
        toast.success(`Generated repo diagram: ${parsed.nodeCount} nodes, ${parsed.edgeCount} edges`);
        analytics.track({
          event_type: 'diagram_generated',
          page_path: window.location.pathname,
          payload: {
            model: 'repo-ingest',
            diagram_size: 'medium',
            duration_ms: Date.now() - generationStart,
            is_repo_url: true,
            node_count: parsed.nodeCount,
            edge_count: parsed.edgeCount,
          },
        });
        return;
      }

      const responseData = await generateDiagramFromPrompt(
        { description, detailLevel, model: selectedModel },
        (p) => setProgress(p),
      );

      markPipelineDone();
      await handleGenerationComplete(responseData.data, canvasName, !!responseData.cached, replace);
      window.dispatchEvent(new CustomEvent('archdraw:credits-updated'));

      analytics.track({
        event_type: 'diagram_generated',
        page_path: window.location.pathname,
        payload: {
          model: selectedModel,
          detail_level: detailLevel,
          diagram_size: diagramSize,
          duration_ms: Date.now() - generationStart,
          is_repo_url: false,
          node_count: responseData.data?.nodes?.length,
          edge_count: responseData.data?.edges?.length,
        },
      });

    } catch (err) {
      const message = err instanceof GenerationServiceError ? err.message : (err instanceof Error ? err.message : 'Generation failed');
      markPipelineError(message);
      setProgress({
        phase: 'error',
        iteration: 0,
        currentAgent: 'error',
        score: 0,
        message,
        progress: 0,
      });
      toast.error(message);

      analytics.track({
        event_type: 'diagram_generated',
        page_path: window.location.pathname,
        payload: {
          model: selectedModel || 'unknown',
          detail_level: detailLevel,
          diagram_size: diagramSize,
          duration_ms: Date.now() - generationStart,
          success: false,
          error: message,
        },
      });
    } finally {
      setTimeout(() => {
        setProgress(null);
      }, 2000);
    }
  };

  const handleGenerateRef = useRef(handleGenerate);
  useEffect(() => {
    handleGenerateRef.current = handleGenerate;
  });

  useEffect(() => {
    const raw = searchParams.get('generate');
    if (!raw?.trim() || landingGenerateStarted.current) return;
    landingGenerateStarted.current = true;
    const description = coerceGitHubRepoInput(raw);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('generate');
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    }
    void handleGenerateRef.current(description, 2, { replace: true });
  }, [searchParams]);

  // Mobile: close properties when tapping canvas on mobile
  useEffect(() => {
    if (!isMobile) return;
    const handlePaneClick = () => {
      // On mobile, tapping canvas closes sidebars to give more space
      if (sidebarOpen) setSidebarOpen(false);
      if (canvasSidebarOpen) setCanvasSidebarOpen(false);
    };
    // Listen for custom pane click from Canvas
    window.addEventListener('pane-click-mobile-close', handlePaneClick);
    return () => window.removeEventListener('pane-click-mobile-close', handlePaneClick);
  }, [isMobile, sidebarOpen, canvasSidebarOpen, setSidebarOpen]);

  return (
    <ErrorBoundary>
      <div className="fixed inset-0 overflow-hidden editor-chrome bg-[hsl(var(--canvas-bg))] supports-[height:100dvh]:h-[100dvh] h-[100vh]" style={{ touchAction: 'manipulation', overscrollBehaviorX: 'contain' }} data-mobile={isMobile ? 'true' : 'false'}>

        {sequenceDiagrams[activeCanvasId] ? (
          <SequenceDiagramViewer />
        ) : (
          <Canvas />
        )}

        <Toolbar />

        {showExpirationNudge && (
          <div className="absolute top-[calc(env(safe-area-inset-top,0px)+64px)] sm:top-[80px] left-1/2 -translate-x-1/2 z-40 w-full max-w-md px-2 sm:px-4">
            <div className="flex items-center justify-between gap-3 px-3 sm:px-4 py-3 bg-[#1e293b]/95 backdrop-blur border border-amber-500/30 rounded-xl shadow-xl">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-amber-500 text-base shrink-0">⚠️</span>
                <p className="text-xs text-[#f1f5f9] font-medium leading-normal">
                  Guest work expires soon. <strong>Sign in</strong> to save.
                </p>
              </div>
              <button
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('trigger-share'));
                }}
                className="px-3 py-1.5 bg-[#f1f5f9] text-[#0f172a] text-xs font-semibold rounded-lg hover:bg-[#e2e8f0] transition-colors shrink-0"
              >
                Sign in
              </button>
            </div>
          </div>
        )}

        {canvasSidebarOpen && (
          <CanvasSidebar onClose={() => setCanvasSidebarOpen(false)} />
        )}

        {sidebarOpen && (
          <ComponentSidebar
            onOpenCreateModal={() => setShowCreateModal(true)}
          />
        )}

        <LiveProjectPanel />
        <CommandPalette />
        <OnboardingOverlay />
          <FloatingAIBar
          onGenerate={handleGenerate}
          onToggleCode={() => setShowCodePanel(prev => !prev)}
          codeAction={isSequenceDiagram ? 'hidden' : showCodePanel ? 'hide' : 'show'}
          isCanvasEmpty={nodes.length === 0}
          onRegenerate={lastPrompt ? (level) => handleGenerate(lastPrompt, level, { replace: true }) : undefined}
          hasLastPrompt={!!lastPrompt}
        />
        <AnimatePresence>
          {showCodePanel && !isSequenceDiagram && (
            <MermaidCodePanel onClose={() => setShowCodePanel(false)} />
          )}
        </AnimatePresence>
        <GenerationProgressDisplay
          progress={progress}
          onCancel={() => {
            setProgress(null);
          }}
        />
        <CreateComponentModal
          isOpen={showCreateModal}
          onClose={() => { setShowCreateModal(false); setEditComponent(null); }}
          onCreate={(data: CreateComponentData) => {
            const typeInfo = COMPONENT_TYPES.find(t => t.id === data.type);
            const id = `custom-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
            componentRegistry.addCustomComponent({
              id,
              label: data.name,
              category: typeInfo?.label || 'Other',
              color: typeInfo?.color || '#6B7280',
              description: data.description,
              technology: 'custom',
            });
            setShowCreateModal(false);
            setEditComponent(null);
            window.dispatchEvent(new CustomEvent('custom-component-added'));
          }}
          onUpdate={(id: string, data: CreateComponentData) => {
            const typeInfo = COMPONENT_TYPES.find(t => t.id === data.type);
            componentRegistry.updateCustomComponent(id, {
              label: data.name,
              category: typeInfo?.label || 'Other',
              color: typeInfo?.color || '#6B7280',
              description: data.description,
            });
            setShowCreateModal(false);
            setEditComponent(null);
            window.dispatchEvent(new CustomEvent('custom-component-added'));
          }}
          existingNames={componentRegistry.getAll().map(c => c.label.toLowerCase())}
          editComponent={editComponent}
        />
        {showRepoIngestModal && (
          <RepoDiagramGenerator onClose={() => setShowRepoIngestModal(false)} />
        )}
      </div>
    </ErrorBoundary>
  );
}
