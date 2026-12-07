import type { StateCreator } from 'zustand';
import { applyThemeChange } from '@/lib/theme/themeBridge';
import type { DiagramRenderStyleId } from '@/lib/theme/renderStyles';
import type { DiagramState } from '../types';
import { DEFAULT_CANVAS_BACKGROUND } from '@/lib/config';
import { spaceNodesForRenderStyle } from '@/lib/diagram/geometry/spaceNodesForRenderStyle';

export type UiSlice = Pick<
  DiagramState,
  | 'guideLines'
  | 'edgeAnimations'
  | 'showGrid'
  | 'iconMode'
  | 'diagramChromeMode'
  | 'diagramViewMode'
  | 'diagramStyleTheme'
  | 'diagramRenderStyle'
  | 'diagramLayoutStyle'
  | 'darkMode'
  | 'sidebarOpen'
  | 'canvasMode'
  | 'activeLayoutPresetId'
  | 'detailLevel'
  | 'isPenModeActive'
  | 'activeTool'
  | 'canvasBackground'
  | 'setGuideLines'
  | 'toggleEdgeAnimations'
  | 'toggleGrid'
  | 'setIconMode'
  | 'setCloudProvider'
  | 'setDiagramChromeMode'
  | 'setDiagramViewMode'
  | 'setDiagramStyleTheme'
  | 'setDiagramRenderStyle'
  | 'setDiagramLayoutStyle'
  | 'toggleDarkMode'
  | 'setSidebarOpen'
  | 'setCanvasMode'
  | 'setActiveLayoutPresetId'
  | 'setDetailLevel'
  | 'setPenModeActive'
  | 'setActiveTool'
  | 'setCanvasBackground'
>;

const isBrowser = typeof window !== 'undefined';

export const createUiSlice: StateCreator<
  DiagramState,
  [['zustand/persist', unknown]],
  [],
  UiSlice
> = (set, get) => ({
  guideLines: [],
  edgeAnimations: true,
  showGrid: true,
  iconMode: 'off',
  diagramChromeMode: 'edit',
  diagramViewMode: 'details',
  diagramStyleTheme: 'studio-minimal',
  diagramRenderStyle: 'studio-minimal',
  diagramLayoutStyle: 'flow',
  // Dark by default; only an explicit light choice turns it off.
  darkMode: isBrowser ? window.localStorage.getItem('archdraw-theme') !== 'light' : true,
  sidebarOpen: false,
  canvasMode: 'empty',
  activeLayoutPresetId: 'layered-lr',
  detailLevel: 3,
  isPenModeActive: false,
  // View state (never pushed to undo): 'text' arms click-to-place until a node is placed or Esc.
  activeTool: 'select',
  canvasBackground: { ...DEFAULT_CANVAS_BACKGROUND },
  setGuideLines: (lines) => set({ guideLines: lines }),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  setCanvasMode: (mode) => set({ canvasMode: mode }),
  setActiveLayoutPresetId: (id: string) => set({ activeLayoutPresetId: id }),
  setDetailLevel: (level: 1 | 2 | 3) => set({ detailLevel: level }),
  setPenModeActive: (active: boolean) => set({ isPenModeActive: active }),
  setActiveTool: (tool) => set({ activeTool: tool }),
  toggleGrid: () => set({ showGrid: !get().showGrid }),
  setCanvasBackground: (patch) => set({ canvasBackground: { ...get().canvasBackground, ...patch } }),
  setIconMode: (mode) => set({ iconMode: mode }),
  setCloudProvider: (toggle) => {
    const { activeCanvasId, canvases } = get();
    const nextCanvases = canvases.map((c) =>
      c.id === activeCanvasId ? { ...c, cloudProvider: toggle } : c
    );
    set({ canvases: nextCanvases });
  },
  setDiagramChromeMode: (mode) => set({ diagramChromeMode: mode }),
  setDiagramViewMode: (mode) => set({ diagramViewMode: mode }),
  setDiagramStyleTheme: (theme) => set({ diagramStyleTheme: theme }),
  setDiagramRenderStyle: (style: DiagramRenderStyleId) => {
    const { activeCanvasId, canvases, nodes, diagramRenderStyle, iconMode } = get();
    if (style === diagramRenderStyle) return;
    const spaced = spaceNodesForRenderStyle(nodes, style, iconMode, diagramRenderStyle);
    set({
      diagramRenderStyle: style,
      canvases: spaced === nodes ? canvases : canvases.map(canvas =>
        canvas.id === activeCanvasId ? { ...canvas, nodes: spaced, updatedAt: Date.now() } : canvas),
    });
  },
  // A view preference like the render style: never on the undo stack.
  setDiagramLayoutStyle: (style) => set({ diagramLayoutStyle: style }),
  toggleDarkMode: () => {
    applyThemeChange(!get().darkMode);
  },
  toggleEdgeAnimations: () => {
    const next = !get().edgeAnimations;
    const edges = get().edges.map((e) => ({ ...e, animated: next }));
    const canvases = get().canvases.map((c) =>
      c.id === get().activeCanvasId ? { ...c, edges, updatedAt: Date.now() } : c
    );
    set({ edgeAnimations: next, canvases });
  },
});
