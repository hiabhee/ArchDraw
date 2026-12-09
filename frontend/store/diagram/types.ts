import type { Connection, Edge, Node, NodeChange, EdgeChange } from 'reactflow';
import type { CloudProviderToggle } from '@/lib/icons/cloud/types';
import type { NodeContentBlock, NodeContentView } from '@hiabhee/archdraw-mcp-server/node-content';

export type FitViewOptions = { padding?: number; duration?: number; maxZoom?: number };

export interface GuideLine {
  orientation: 'h' | 'v';
  position: number;
  spacingArrows?: { from: number; to: number };
}

export interface NodeData {
  content?: NodeContentBlock[];
  contentView?: NodeContentView;
  label: string;
  category: string;
  layer?: string;
  componentType?: string;
  typeId?: string;
  color?: string;
  icon?: string;
  iconUrl?: string;
  iconSource?: string;
  description?: string;
  tech?: string;
  status?: 'healthy' | 'warning' | 'error' | 'unknown';
  isExternal?: boolean;
  hideTierTag?: boolean;
  sublabel?: string;
  subtitle?: string;
  hasError?: boolean;
  accentColor?: string;
  technology?: string;
  nodeWidth?: number;
  shape?: string;
  serviceType?: string;
  groupLabel?: string;
  groupColor?: string;
  labelManuallyEdited?: boolean;
  /** Enter inline label edit when the node mounts (edge-drop create). */
  autoStartLabelEdit?: boolean;
  /** When set, overrides the global show-node-icons preference for this node. */
  showIcon?: boolean;
  /** true = icon only, false = always show label, undefined = auto (brand logos hide label). */
  iconOnly?: boolean;
  /** Live projects: repo-relative paths/globs this component owns (agent activity mapping). */
  codePaths?: string[];
}

export interface CanvasTab {
  id: string;
  name: string;
  nodes: Node[];
  edges: Edge[];
  updatedAt?: number;
  /** DB `updatedAt` (ms) of the last version this tab loaded or saved. */
  serverUpdatedAt?: number;
  createdAt?: number;
  isOpen?: boolean;
  isPinned?: boolean;
  isFavorite?: boolean;
  lastAccessedAt?: number;
  thumbnail?: string;
  /** Render-only view preference: AWS/Azure icon set or Off. Not in Mermaid IR. */
  cloudProvider?: CloudProviderToggle;
  /** Server-owned: set when this canvas is a live project linked to coding agents. */
  agenticProjectId?: string | null;
}

export interface UserProfile {
  id: string;
  email?: string;
  name?: string;
  avatar_url?: string;
}

export interface SetUserProfileOptions {
  /** Keep in-memory / persisted canvases (e.g. session expired while editing). */
  preserveCanvases?: boolean;
}

export interface HistoryEntry {
  nodes: Node[];
  edges: Edge[];
  /** Edits sharing a key within the coalesce window collapse into one undo step. */
  key?: string;
  /** When the entry was recorded (ms). */
  at?: number;
}

export interface DiagramState {
  // ── Multi-canvas ──────────────────────────────────────────────────────────
  canvases: CanvasTab[];
  activeCanvasId: string;
  openCanvasIds: string[];
  nodes: Node[];
  edges: Edge[];

  // ── Sequence Diagrams ───────────────────────────────────────────────────
  sequenceDiagrams: Record<string, { mermaidSyntax: string; title: string }>;
  setSequenceDiagram: (canvasId: string, mermaidSyntax: string, title: string) => void;
  clearSequenceDiagram: (canvasId: string) => void;
  importSequenceDiagram: (mermaidSyntax: string, title: string) => void;

  getRandomAnimalName: () => string;
  addCanvas: (customName?: string, canvasId?: string) => string;
  /** True when the active canvas is linked to a live project (its agents keep working on it). */
  isActiveCanvasLiveProject: () => boolean;
  /**
   * Before an action replaces the active canvas's diagram: a live project is
   * never replaced in place, so this opens a new tab and makes it active.
   * Returns false when no tab could be opened; the caller must then stop.
   */
  openTabIfLiveProject: () => boolean;
  duplicateCanvas: (id: string) => string | undefined;
  removeCanvas: (id: string) => void;
  switchCanvas: (id: string) => void;
  renameCanvas: (id: string, name: string) => void;
  openCanvas: (id: string) => void;
  closeCanvas: (id: string) => void;
  togglePinCanvas: (id: string) => void;
  toggleFavorite: (id: string) => void;
  getOpenCanvases: () => CanvasTab[];
  getVisibleCanvases: () => CanvasTab[];
  getOverflowCanvases: () => CanvasTab[];
  getActiveCanvasId: () => string;

  // ── User / Auth ───────────────────────────────────────────────────────────
  userProfile: UserProfile | null;
  setUserProfile: (profile: UserProfile | null, options?: SetUserProfileOptions) => void;
  loadCanvasesFromDB: () => Promise<void>;
  saveCanvasToDB: (canvasId: string) => void;
  savingState: 'idle' | 'saving' | 'saved';
  setSavingState: (s: 'idle' | 'saving' | 'saved') => void;
  /** Record the server version after a save; does not bump `updatedAt`. */
  setCanvasServerVersion: (canvasId: string, serverUpdatedAt: number) => void;
  /** Record the server's project link for a canvas (not undoable, not auto-saved). */
  setCanvasProjectLink: (canvasId: string, agenticProjectId: string | null) => void;
  /** Replace a canvas with the DB copy (discarding local edits). */
  /**
   * Replace a canvas with the server copy. `skipIfDirty`: abandon the reload if
   * the user made an edit while it was fetching (background sync).
   */
  reloadCanvasFromDB: (canvasId: string, options?: { skipIfDirty?: boolean }) => Promise<void>;

  // ── Selection ─────────────────────────────────────────────────────────────
  selectedNodeId: string | null;
  selectedNodeIds: string[];
  selectedEdgeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedNodeIds: (ids: string[]) => void;
  setSelectedEdgeId: (id: string | null) => void;

  // ── UI state ──────────────────────────────────────────────────────────────
  guideLines: GuideLine[];
  edgeAnimations: boolean;
  showGrid: boolean;
  iconMode: import('@/lib/diagram/nodes/nodeIconVisibility').NodeIconMode;
  diagramChromeMode: 'edit' | 'present';
  diagramViewMode: 'overview' | 'details';
  diagramStyleTheme: string;
  diagramRenderStyle: import('@/lib/theme/renderStyles').DiagramRenderStyleId;
  /** How a relayout places things: rank columns (`flow`) or around the most connected component (`zones`). */
  diagramLayoutStyle: 'flow' | 'zones';
  darkMode: boolean;
  sidebarOpen: boolean;
  canvasMode: 'empty' | 'editing' | 'template';
  activeLayoutPresetId: string;
  detailLevel: 1 | 2 | 3;
  isPenModeActive: boolean;
  setPenModeActive: (active: boolean) => void;
  activeTool: 'select' | 'text';
  setActiveTool: (tool: 'select' | 'text') => void;
  setGuideLines: (lines: GuideLine[]) => void;
  toggleEdgeAnimations: () => void;
  toggleGrid: () => void;
  setIconMode: (mode: import('@/lib/diagram/nodes/nodeIconVisibility').NodeIconMode) => void;
  cloudProvider: CloudProviderToggle;
  setCloudProvider: (toggle: CloudProviderToggle) => void;
  setDiagramChromeMode: (mode: 'edit' | 'present') => void;
  setDiagramViewMode: (mode: 'overview' | 'details') => void;
  setDiagramStyleTheme: (theme: string) => void;
  setDiagramRenderStyle: (style: import('@/lib/theme/renderStyles').DiagramRenderStyleId) => void;
  setDiagramLayoutStyle: (style: 'flow' | 'zones') => void;
  toggleDarkMode: () => void;
  setSidebarOpen: (open: boolean) => void;
  setCanvasMode: (mode: 'empty' | 'editing' | 'template') => void;
  setActiveLayoutPresetId: (id: string) => void;
  setDetailLevel: (level: 1 | 2 | 3) => void;
  clarityReport?: import('@/lib/diagram/features/clarityCompiler').ClarityReport;
  canvasBackground: CanvasBackgroundConfig;
  setCanvasBackground: (patch: Partial<CanvasBackgroundConfig>) => void;

  // ── History ───────────────────────────────────────────────────────────────
  past: HistoryEntry[];
  future: HistoryEntry[];
  /** Records the current graph as an undo step. A coalesceKey merges a burst of the same edit (typing, drags). */
  pushHistory: (opts?: { coalesceKey?: string }) => void;
  undo: () => void;
  redo: () => void;

  // ── Node/edge operations ──────────────────────────────────────────────────
  onNodesChange: (changes: NodeChange[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  onConnect: (connection: Connection) => void;
  addNode: (
    node: Node<NodeData> | string,
    label?: string,
    category?: string,
    color?: string,
    icon?: string,
    technology?: string,
    position?: { x: number; y: number }
  ) => void;
  removeNode: (id: string) => void;
  duplicateNode: (nodeId: string, options?: {
    offset?: { x: number; y: number };
    labelSuffix?: string;
  }) => string | undefined;
  updateNodeData: (id: string, data: Partial<NodeData>) => void;
  updateNodeSize: (id: string, size: { width?: number; height?: number }) => void;
  updateEdgeData: (id: string, data: Record<string, unknown>) => void;
  deleteEdge: (edgeId: string) => void;
  onReconnect: (oldEdge: Edge, newConnection: Connection) => void;
  addNodeOnEdgeDrop: (params: {
    originNodeId: string;
    originHandleType: 'source' | 'target' | null;
    position: { x: number; y: number };
  }) => string;
  importDiagram: (nodes: Node[], edges: Edge[], options?: { preserveTopology?: boolean; preserveLayout?: boolean }) => void;
  clearDiagram: () => void;
  deleteSelected: () => void;
  selectAll: () => void;
  createGroup: (parentId?: string) => void;
  ungroupNodes: (groupId: string) => void;
  moveToGroup: (nodeId: string, groupId: string | null) => void;
  loadTemplate: (nodes: Node[], edges: Edge[]) => void;
  loadDefaultArchitecture: () => void;
  alignConnectedNodes: () => void;
  recalculateHandles: (nodesOverride?: Node[]) => void;
  fixMissingLabels: () => void;

  // ── Fit view ──────────────────────────────────────────────────────────────
  fitView: (options?: FitViewOptions) => void;

  // ── Edge editing ──────────────────────────────────────────────────────────
  editingEdgeId: string | null;
  setEditingEdgeId: (id: string | null) => void;
  pendingEditEdgeId: string | null;
  setPendingEditEdgeId: (id: string | null) => void;
  pendingLabelEdgeId: string | null;
  setPendingLabelEdgeId: (id: string | null) => void;
  updateEdgeLabel: (edgeId: string, label: string) => void;

  // ── AI Streaming ──────────────────────────────────────────────────────────
  setNodes: (nodes: Node[]) => void;
  setEdges: (edges: Edge[]) => void;
  appendNode: (node: Node) => void;
  appendEdge: (edge: Edge) => void;

  // ── AI Pipeline Generation Status ──────────────────────────────────────────
  pipelineStatus: 'idle' | 'generating' | 'done' | 'error';
  pipelineError: string | null;
  startGeneration: () => void;
  markPipelineDone: () => void;
  markPipelineError: (message: string) => void;
  clearPipelineStatus: () => void;
}

export type CanvasBackgroundVariant = 'dots' | 'lines';
export interface CanvasBackgroundConfig {
  variant: CanvasBackgroundVariant;
  bgColor: string | null;
  patternColor: string | null;
  gap: number;
  size: number;
}
