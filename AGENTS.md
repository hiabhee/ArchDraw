# AGENTS.md — ArchDraw

Guide for AI coding agents and contributors working in this repository. Prefer this file over outdated README claims when they conflict with code.

---

## 1. What ArchDraw is

ArchDraw is an **AI-assisted system architecture diagramming** product:

- Users describe a system (or paste a GitHub repo URL) and get a styled **React Flow** diagram.
- Diagrams support groups/subgraphs, floating edges, templates, tutorials, share/embed, and export (JSON / Mermaid / PNG / SVG).
- An **MCP server** exposes diagram tools to external AI assistants.

Primary app lives in `frontend/` (Next.js App Router). Companion package: `mcp-server/`.

**Stack (verify in `frontend/package.json`):** Next.js · React · TypeScript · React Flow v11 · Zustand · Dagre · Groq · Prisma + Supabase · better-auth · Tailwind · Mermaid · Vitest.

---

## 2. Repository layout

```
ArchDraw/
├── frontend/                 # Next.js app (product + most logic)
│   ├── app/                  # Routes & API handlers
│   ├── components/           # UI by area — canvas/, editor/, viewers/, auth/, providers/, landing/, dashboard/, tutorial/, icons/, ui/, jev/
│   ├── lib/                  # Logic by domain — diagram/, ai/, repo-diagram/, server/, client/, quotas/, theme/, icons/, component-library/, tutorial/, site/, jev/
│   ├── store/                # Zustand stores
│   ├── hooks/                # React hooks (handles, label edit, …)
│   ├── data/                 # Templates + tutorials + component catalog
│   ├── scripts/              # eval/, perf/, maintenance scripts
│   └── prisma/               # Schema & migrations
├── mcp-server/               # Standalone MCP protocol server (npm: @hiabhee/archdraw-mcp-server)
├── plugins/archdraw/         # Claude Code + Codex plugin
├── cli/                      # `npx archdraw-live`: one-command live project setup (npm: archdraw-live)
├── docs/                     # architecture/, guides/, plans/ (historical), archive/ — index at docs/README.md
├── .claude-plugin/  .agents/plugins/   # marketplace manifests (fixed paths)
├── SECURITY.md
├── CONTRIBUTING.md           # Contributor map + design-system color tokens
└── AGENTS.md                 # This file
```

Folder maps: `frontend/lib/README.md`, `frontend/components/README.md`, `docs/README.md`. **Placement rules:** new logic goes in the `lib/` domain folder that owns it (never loose at the top of `lib/` or `components/`); `lib/server/` is server-only and must not be imported from `'use client'` modules; `lib/client/` is browser-only.

Work from `frontend/` for almost everything (`npm run dev`, `npm test`, `npx tsc --noEmit`).

## 3. Agent rules (must follow)

### Code change discipline

1. **Only change what the task requires.** No drive-by refactors, unrelated files, or “cleanup” PRs mixed into feature work.
2. **Match existing patterns** (naming, imports `@/…`, stage classes, store APIs) before inventing new abstractions.
3. **Do not invent secrets** or commit `.env`, credentials, or API keys. See `SECURITY.md`.
4. **Do not invent features** in docs or comments that the code does not implement.
5. Prefer **editing existing files** over adding parallel utilities.
6. **Tests:** colocated `__tests__/` or `*.test.ts` next to the module. Run Vitest for touched areas.
7. **Commits / PRs:** only when the user asks. Follow repo commit style; never force-push `main`.

### Design system

- Canvas + SVG export truth: `frontend/lib/theme/stylingConstants.ts` (optical size grid, concerns, themes).
- Chrome / dashboard: use semantic Tailwind tokens from `CONTRIBUTING.md` (`bg-surface-page`, `text-text-primary`, `bg-brand`, …). Never a raw hex or a raw palette class (`bg-slate-500`) in `components/` or `app/`: `lib/theme/__tests__/designSystemGuard.test.ts` ratchets the count per area (lower the baseline when you remove some, never raise it). The dark theme and the landing page share one palette defined once in `app/globals.css` (`--night-*`, `--signal-*`); landing CSS modules reference it, they do not redefine it. Motion follows the tokens in `app/globals.css` (see CONTRIBUTING "Motion"): composite-only properties, no `transition-all`, no blur on large layers. The platform is dark by default (`ThemeProvider defaultTheme="dark"`) and light is the visitor's option. Marketing pages follow the saved theme; the live landing and the status/404 pages are designed night charts and force the night scope with a `dark` class on their root (tokens flip for the subtree). `LandingNav` and `Footer` are token-only (no tone prop, no color branches) so they work in both themes. Avoid ad-hoc purple/indigo landing tropes when building branded UI from scratch; preserve existing product look when editing existing surfaces.

### Render style vs color theme

- **`diagramRenderStyle`** (`precision` | `sketch`, store `uiSlice.ts`) controls **how** shapes/edges/groups are drawn — stroke engine, fonts, shadows. **`diagramStyleTheme`** (default/slate/…, `stylingConstants.ts`) controls **colors**. They are orthogonal: sketch uses the same concern colors as precision. Do not overload `diagramStyleTheme` with render-engine metadata (AI planner + persisted canvases depend on it).
- Canvas geometry truth: `frontend/lib/theme/shapeGeometry/index.ts` → `getShapePrimitives(shape, W, H, axis?)`. Both `ShapeNode.tsx` (canvas) and `svgExport.ts` render the same primitives through a `StrokeRenderer` (`getStrokeRenderer('crisp'|'rough')` in `renderStyles/strokeRenderer/`). Never hand-roll divergent shape paths in one renderer.
- Sketch specifics: rough.js + deterministic `seedFor(id)`; **board-like shape bodies** (rectangle/rounded-rect/parallelogram/hexagon/cloud/monitor/mobile) use **cross-hatch** fills on warm paper (`SKETCH_PAPER_TINT` / `SKETCH_PAPER_DARK` in `sketch.ts`) — the darker paper keeps the hatch visible instead of transparent; small silhouettes + cylinders stay **solid** (sketch SystemNode cards are transparent so their rough body shows through); hachure is reserved for group zones; readable Patrick Hand labels load lazily via `<link>` only when sketch is active; CSS scoping lives in `components/canvas/nodes/nodeStyles.css` under `[data-render-style='sketch']` (descendant selectors — the attribute is on the canvas wrapper, not `.react-flow` itself).
- `setDiagramRenderStyle` is a **view preference** — never push it onto the diagram undo stack (same rule as `diagramStyleTheme` / grid toggles).
- See `docs/plans/diagram-aesthetic-themes-plan.md` for the full contract.

### Layout rule (critical)

**Canonical canvas layout** for templates, AI generation, repo diagrams, and the toolbar layout-style (flow / zones) button is:

`layoutDiagramViaMermaid` → `frontend/lib/diagram/mermaid/relayout.ts`

Path: React Flow → Mermaid → Parse → Validate → Build → **Dagre** (`pipeline-shared/layout`) → Size → map positions back.

Do **not** assume the toolbar uses ELK. There is no frontend ELK path — layout is Dagre-only via `pipeline-shared/layout`, and `mcp-server` also lays out through the web pipeline. See `docs/architecture/layout-toggler.md`.

### Node sizing rule

- Optical grid: **160 / 200 / 240** (`SIZE_S` / `SIZE_M` / `SIZE_L`). Default max is **SIZE_L (240)**.
- Compute sizes with `calculateNodeDimensions` in `frontend/lib/diagram/nodes/nodeSizing.ts`.
- Prefer **wrapping labels** over growing past the grid. Diamonds/circles size from mid-band fractions aligned with `ShapeNode` (`0.48` band).

### Handle behavior rule

- **All shape types** (rectangle, diamond, circle, …) share the same dynamic handle system.
- When a side has only incoming **or** only outgoing edges → handle centered (offset `0`).
- When both directions share a side → ±16px slots ordered by connected-node positions (`useHandleSlotLayout`, `computeDynamicSlotOffsets`).
- Do **not** special-case diamonds to tip-only unless product explicitly reverts that decision.

### Concept-template rule

Short “what is X / describe X architecture” prompts (≤12 words, concept markers, no detail markers) hit **canned Mermaid** via `conceptTemplates.ts` and **skip the LLM planner**. That is intentional. Users who want variety must add specifics, exceed word count, use detail markers (`for`, `with my`, …), use L1 detail, or edit an existing diagram.

### Security

- Never weaken CSP, admin rate limits, or auth checks casually.
- Admin routes use passcode + session secrets (`frontend/lib/server/admin-auth.ts`).
- Embed domains are allowlisted via env.

---

## 4. App routes & APIs

### Pages (`frontend/app/`)

| Area | Path | Role |
|------|------|------|
| Landing | `page.tsx` | Marketing + interactive demo. A returning visitor (cookie `archdraw_returning`, set by the editor once a canvas has content, cleared on sign-out) who opens `/` from outside the site is sent to `/editor`, which reopens their last canvas (`proxy.ts`, `lib/site/returningVisitor.ts`); links inside ArchDraw and `/?home` always show the landing |
| Editor | `editor/` | Main diagramming UI (`components/editor/Editor.tsx`) |
| Dashboard | `dashboard/` | User canvases / learn |
| Tutorials | `tutorials/` | Guided architecture lessons |
| Share / Embed | `share/`, `embed/` | Public / iframe viewers |
| Auth | `auth/`, `login/` | better-auth flows |
| Admin | `admin/` | Internal admin |
| Docs / legal | `docs/`, `privacy/`, `terms/` | Static content |
| Templates | `templates/`, `templates/[slug]/` | Public gallery of `data/templates` (slug = id with hyphens, `lib/site/templateCatalog.ts`); diagram images are static SVGs at `templates/<slug>/diagram-{light,dark}.svg` (`lib/server/templatePreview.ts`, same layout as `/editor?template=`) |

SEO (playbook and change log: `SEO.md` at the repo root; add every new SEO technique there with its PR): public pages build their metadata with `pageMetadata` (`lib/site/seo.ts`: canonical, OG, Twitter). The root layout sets no `alternates.canonical` (it would be inherited and mark every page a duplicate of `/`), and page titles omit the brand (the root template appends `| ArchDraw`). Brand mark: `app/icon.svg`, `app/apple-icon.png`, `app/favicon.ico`, `public/logo.*`, `app/manifest.ts`, all drawn from `components/ui/BrandMark.tsx`.

### Key API routes (`frontend/app/api/`)

| Route | Purpose |
|-------|---------|
| `generate-diagram/` (+ `streaming/` alias) | Prompt → AI Mermaid pipeline → RF graph |
| `repo-diagram/` | GitHub / tarball → repo pipeline |
| `diagram/` | Load / persist canvases |
| `share/`, `embed/` | Public sharing |
| `auth/` | better-auth handlers |
| `admin/` | Admin login & ops |
| `components/` | Component library / templates |
| `user/`, `track/` | Profile & analytics |

Client helper: `frontend/lib/client/api-client.ts`.

---

## 5. State management

| Store | File | Responsibility |
|-------|------|----------------|
| **diagramStore** | `store/diagramStore.ts` | Nodes, edges, tabs, undo/redo, import/loadTemplate, layout presets, persistence, handle recalculation |
| authStore | `store/authStore.ts` | Session / user |
| tutorialStore | `store/tutorialStore.ts` | Tutorial progress |
| onboardingStore | `store/onboardingStore.ts` | First-run flows |
| modalStore | `store/modalStore.ts` | Modal visibility |
| promptHistory | `store/promptHistory.ts` | Generation prompt history |

### Important `diagramStore` APIs

- `importDiagram(nodes, edges)` — normalize + place graph on canvas (preferred after generation / relayout).
- `loadTemplate(nodes, edges)` — template load (uses same clarity path as toggler / import).
- `toggleLayoutDirection` / layered presets — should call `layoutDiagramViaMermaid`.
- `addNode` / `updateNodeData` / `setNodes` / `recalculateHandles`.

Fit-view registration: `registerFitViewCallback` in the same file.

### Persistence (canvases)

- **Auto-save:** `store/diagram/persistence/autoSave.ts` subscribes to the store and calls `saveCanvasToDB(id)` for any canvas whose `nodes` / `edges` / `name` changed (skipping mid-drag frames). Do **not** add manual `saveCanvasToDB` calls to new mutations. Wrap server-originated updates (DB load / reload) in `withAutoSaveSuppressed`.
- **DB saves** (`persistence/dbSave.ts`) are debounced and serialized **per canvas**, flushed on `pagehide` / hidden visibility (keepalive), and send `baseUpdatedAt` (the server `updatedAt` last seen, tracked as `CanvasTab.serverUpdatedAt`). `PUT /api/user/canvases` rejects stale writes with 409 `CANVAS_CONFLICT`; the client offers "Keep mine" (forced save) / "Load theirs" (`reloadCanvasFromDB`).
- **Guests:** canvases persist only through zustand `persist` (`archdraw-storage`). The legacy `guestCanvases` / `archdraw-guest-canvas` keys are read once for migration in `rehydrate.ts` and then removed; don't write them.

---

## 6. Canvas & node components

### Canvas

`frontend/components/canvas/Canvas.tsx` — React Flow host: node/edge types, selection, connection drawing, template query params, fit view, collision helpers.

Editor chrome: `frontend/components/editor/Editor.tsx`, `Toolbar.tsx`, `FloatingAIBar.tsx`, `CommandPalette.tsx`, `ComponentSidebar.tsx`, `MermaidCodePanel.tsx`. There is no node/edge properties panel: selecting a node or edge opens nothing (exception: on a live project, clicking a component opens its history card — §12b).

### Node types

| Component | Type id (typical) | Behavior |
|-----------|-------------------|----------|
| **SystemNode** | `systemNode` | Card UI (header/footer, accent, status). Uses `FloatingHandles`. Sized via `calculateNodeDimensions` (grid-capped). |
| **ShapeNode** | `shapeNode` | Silhouette shapes: rectangle, rounded-rectangle, **diamond**, cylinder, circle, parallelogram, **hexagon, cloud, shield, actor, monitor, mobile, dashed-rectangle**. Uses `NodeHandles`. Dynamic fit + mid-band label clamp. |
| **GroupNode** | `groupNode` | Subgraph / container; resizable; hosts children with parent ids. |
| **AnnotationNode** | annotation | Callouts / notes |
| **TextLabelNode** | text label | Free text on canvas |

Shape config / palette: `frontend/lib/diagram/constants/nodeShapeConfig.ts`, `ComponentSidebar.tsx`.

Icons: `NodeIcon.tsx`, `components/icons/`, `lib/icons/CustomNodeIcon.tsx` (pure; shared by canvas + SVG export), `lib/icons/nodeIconResolver.ts`.

Node-type registry: `components/canvas/canvasTypes.ts` (`NODE_TYPES` / `EDGE_TYPES`).

### Canvas hosts (editor vs viewers)

Node/edge components are shared by every React Flow host (editor, share, embed, tutorial, landing demo). Each host wraps its canvas in `CanvasHostProvider` (`lib/diagram/canvas/CanvasHostContext.tsx`) to supply its own graph, render style, direction and canvas theme. Only the editor `Canvas.tsx` passes `EDITOR_HOST` (`readOnly: false`); the default is read-only, and node/edge components must never write to `useDiagramStore` when `readOnly`. Read view settings via `useCanvasView()` / `useHostGraph()` / `useCanvasTheme()`, not straight from the store. Viewers must not write persisted preferences (`diagramRenderStyle`, `diagramStyleTheme`) into the store.

### Shape semantics (visual vocabulary)

Single source of truth: `frontend/lib/diagram/nodes/shapeRegistry.ts` (`ShapeType`, `VARIANT_TO_SHAPE`, `shapeForServiceType`). Editor, AI pipeline (`classifyNode` in `planTranslator.ts`), and Mermaid round-trip all resolve through it.

| Silhouette | Role | Mermaid token |
|------------|------|---------------|
| `hexagon` | Load balancer / ingress / gateway / proxy | native `id{{"Label"}}` |
| `cloud` | External / SaaS / third-party (Stripe, CDN, providers) | `%% archdraw-shape` directive |
| `shield` | Auth / WAF / Vault / secrets / TLS | `%% archdraw-shape` directive |
| `monitor` | Web / desktop client, browser, frontend | `%% archdraw-shape` directive |
| `mobile` | iOS / Android client | `%% archdraw-shape` directive |
| `actor` | End user / person / customer / admin | `%% archdraw-shape` directive |
| `dashed-rectangle` | Out-of-system / optional / future scope | `%% archdraw-shape` directive |

Non-native shapes round-trip via `%% archdraw-shape: {"id":"<id>","shape":"<shape>"}` (parse in `lib/diagram/mermaid/parse/`, emit in `mermaidTranslator.ts`). `buildReactFlow.ts` precedence: directive override → native Mermaid token → `classifyNode`. Mermaid native hexagon is `id{{"label"}}` (no directive).

### Node sizing

`frontend/lib/diagram/nodes/nodeSizing.ts`:

- Snaps to 160/200/240 (plus `SIZE_XS = 120` for compact shapes like `actor`/`mobile`); optional soft XL/XXL constants for callers that pass `maxWidth`.
- Per-shape width/height bands: hexagon 160–200 / 88–96, cloud 200–240 / 96–112, shield 160–200 / 96–112, actor 120–160 / 88–100, monitor 200–240 / 100–120, mobile 120–160 / 100–130, dashed-rectangle 160–240 / 88–112.
- Shape text bands must stay aligned with `ShapeNode.resolveShapeSize` (`diamond`/`circle` → `0.48`).
- Used by ShapeNode, SystemNode, Mermaid build, layout utils, repo import.

Visual system comments in `stylingConstants.ts`: thin strokes, muted neutrals, five semantic **concerns** (`client`, `compute`, `data`, `async`, `external`).

---

## 7. Handles & edges

### Handles

| Module | Role |
|--------|------|
| `components/canvas/nodes/NodeHandles.tsx` | ShapeNode / Group / annotations — 2 handles per side (source + target) |
| `components/canvas/nodes/FloatingHandles.tsx` | SystemNode — invisible floating handles (`rh` CSS classes) |
| `hooks/useHandleSlotLayout.ts` | Per-side center vs ±GAP from edges + neighbor positions |
| `lib/diagram/edges/handleSlotOrder.ts` | `computeDynamicSlotOffsets` |
| `lib/diagram/edges/simpleFloatingEdge.ts` | Side resolution, `getEdgeShiftOffset`, `getBoundaryAnchor`, `INCOMING_OUTGOING_GAP = 16` |

**Behavior (all shapes, including diamond):**

1. Resolve which side each edge uses from handle ids (`source-left`, `target-top`, …).
2. If a side has only one direction → offset `0` (centered).
3. If both in + out → dynamic ordering (±16) so attachments don’t share one tip.
4. Edge routing uses the same shift via `getEdgeShiftOffset` in `edgeRouteBuilder.ts`.

Styles: `components/canvas/nodes/nodeStyles.css` (handles often opacity 0 until connection drawing).

### Edges

- Primary renderer: `components/canvas/edges/SimpleFloatingEdge.tsx`.
- Path building: `lib/diagram/edges/edgeRouteBuilder.ts` (orthogonal / collision-aware waypoints, handler pair scoring).
- Labels / toolbar: `EdgeLabel.tsx`, `EdgeToolbar`, edge type data under `data/edgeTypes` (if present).
- Solid vs dashed carries meaning (call vs async). `DEFAULT_EDGE_OPTIONS.animated` is on, and React Flow's `.animated` CSS dashes every edge, so `SimpleFloatingEdge` writes `stroke-dasharray: none` inline for solid edges — keep it.
- Focus: selecting nodes (editor) or hovering a component (every host, `lib/diagram/canvas/useHoverFocus.ts`) keeps it, its edges and their other ends bright and dims the rest (`selectionFocus.ts`). View state only; hover is off while a selection or a connection drag is active.

---

## 8. Layout system

### Canonical path (prefer this)

```
layoutDiagramViaMermaid(nodes, edges, 'LR' | 'TD')
  → reactFlowToMermaid
  → runMermaidPipeline (Parse → Validate → Build → Layout → Size → FinalValidate)
  → restore original types/data + new positions/sizes
```

Files:

- `lib/diagram/mermaid/relayout.ts`
- `lib/diagram/mermaid/pipeline.ts` + `lib/diagram/mermaid/pipeline-stages/*`
- `lib/diagram/pipeline-shared/layout/IntegratedLayout.ts` (`applyRfLayout`)
- `lib/diagram/pipeline-shared/layout/DagreLayout.ts`
- `lib/diagram/pipeline-shared/layout/LayoutEngine.ts` — `defaultCompoundLayoutOptions`

**Default Dagre compound spacing (current):**

- TB: `nodeSep` 140, `rankSep` 220  
- LR: `nodeSep` 160, `rankSep` 220  
- Subgraph padding: 28 sides / 48 top (label) / 28 bottom — shared via `lib/diagram/pipeline-shared/layout/layoutConstants.ts`; the engine and the subgraph sizer (`recomputeSubgraphBounds.ts`) must never diverge.
- `layoutProfile: 'studio-minimal'` (editor relayout in Studio styles, project `PUT …/diagram` and `quickstart`) also sizes shape nodes as Studio cards (`studioContentNodeSize`, in `BuildStage`), so groups fit the cards the canvas draws.
- Compound pass (`CompoundLayout.ts`): sidecar groups move beside the main flow only when they are not pure upstream sources (a group whose edges all flow into the main group stays upstream); members of a group with no edges among themselves are ordered by their outside neighbours (barycenter) to avoid crossings.
- Area flow order (`areaOrder` pipeline option, project `PUT …/diagram` and `quickstart`): top-level subgraphs are stages in data-flow order (`'flow'` = declaration order; or ids, e.g. the overview's left-to-right order for the detailed map). `areaFlowOrder.ts` marks edges back to an earlier area as explicit `feedback` (weight 0.5 in `getLayoutEdgeWeight`, so loops between stages never reorder them), and `flowAreas` skips sidecar lanes.
- **Alignment and symmetry** (run for every diagram, in this order): `orderColumnGroupsByNeighbours` (groups stacked in one column swap only when that strictly lowers forced crossings between the neighbours that feed them, so the order follows the sources, not declaration order) → `orderUnlinkedSiblingsByNeighbours` → `alignCrossGroupEdges` (straightens **one-to-one** cross-group links only, ≤ 64px; a node in a fan-out/fan-in is never pulled onto one branch) → `symmetrizeFans` (`pipeline-shared/layout/symmetry.ts`, called from `DagreLayoutEngine.layoutSync` for flat and grouped layouts: centers a node on the middle of its branches when they share one group, moving its straight one-to-one chain with it; never overlaps, reorders a column or leaves the group's current range). `layoutAesthetics.ts` scores a layout (fan centering, column spacing, straight-link ratio); `heroRoutes.test.ts` and `layoutAesthetics.test.ts` hold the landing hero and the shipped templates to it — raise the floors, never lower them.
- **Column order search** (`columnOrder.ts`, last step of `settleLayout`, so it runs for every diagram): Dagre fixes each column's order for crossings only, which can leave a fan unable to centre. The search tries swaps of same-sized neighbours in one group's column, re-solves each with `symmetrizeFans`, and keeps a swap only if it adds no crossing and lowers a score (fan misses + worst fan + column evenness + straight links + 150px per crossing). It only tries nodes in an off-centre fan or on a crossing, and its work is capped by diagram size, so an orderly layout costs nothing. The scorer's notion of a fan matches the solver's: edges that skip a column inside one group are not branches, and the parent is centred on the **mean** of its branches.
- **Readability and 16:9** (`foldLongFlows.ts`, `LayoutStage.ts`, `studioMetrics.ts`): a long LR flow is wide and thin and a TD flow tall and thin, so a fitted diagram shrinks its text to a few px. `LayoutStage` therefore also routes folded variants of every candidate (default **on**; `foldLongFlows: false` turns it off, which the symmetry/alignment tests do on purpose since they measure the engine's own layout). The fold works on whole **rank columns** (units sharing a rank stay together, so fans keep their shape), packs them into 2–6 serpentine rows (LR) or lanes (TD) by an optimal min-max partition (or one that breaks the flow where the fewest edges span it, `MAX_UNEVENNESS`), keeps the gaps Dagre gave the columns (they hold the edge labels) and each column's cross-axis offsets, and offers each row count with 96/150/220px between rows. Up to `foldTries(nodeCount)` (6/3/1) best-fitting folds are routed and the first is used only if it adds no hard violation or disconnected main path and at most `foldCrossingAllowance(fitGain)` weighted crossings (2 + 5 per extra unit of fit, capped at 12), so a wrap that cannot be routed cleanly leaves the flow unfolded. `layoutReadability.test.ts` ratchets the on-screen title size at fit per template (`titlePxAtFit`, raise floors, never lower) and checks that folding never shrinks a diagram, overlaps nodes, or pushes one out of its group. Known limit: a fold that stacks a multi-node column under a node whose edge must cross it cannot be routed (`OBSTACLE_INTERSECTION`), so `mvc:LR` stays one wide row.
- **Mixed left-to-right and top-down flow** (`groupDirectionSearch.ts`, `groupDirections.ts`, `LayoutStage.ts`): one direction for everything makes a grouped diagram a very wide strip (a row of stages, each a chain that is wide the same way). After the normal candidates, `LayoutStage` searches which top-level groups to lay out the **other** way (top-down in an LR diagram, or the reverse) using the engine's existing per-group direction (`LayoutNode.direction`, from `data.direction`): a greedy search flips one group at a time on **quick layouts** (`LayoutOptions.settle: false` skips the settle passes), scored by the **unfolded** fit (a fold only counts once routed, so the search scores the shape and the fold is tried afterwards on the mix it picks). The mix must beat the plain layout by `MIN_MIX_GAIN` (1.15×) and then passes the same routing guard as a fold (no extra hard violation or disconnected main path, `foldCrossingAllowance` crossings), otherwise it is dropped. Groups the author gave a direction are never searched, and the directions the layout chose are **removed from the result** (they are the layout's choice, not the diagram's, so a later layout decides afresh). Passes that assume one direction (the symmetry solve, `equalizeColumns`, the column order search) leave **foreign nodes** (inside a group running the other way; `foreignNodeIds`) where the layout put them. `mixGroupDirections: false` turns it off. Flat diagrams have no groups to mix; folding is their equivalent.
- **Studio card metrics** (`lib/diagram/nodes/studioMetrics.ts`, no imports): the Studio card's width/height/icon/type sizes are scaled from the original 192×64 design by `STUDIO_SCALE = 1.25` (240 plain, 300 with icon, 80 high, titles 23px, subtitles 15.5px). Layout sizing, `SystemNode`, `shapeShell`, the SVG export (`S()` scales its pixel offsets), `layoutAesthetics.STUDIO_TITLE_CANVAS_PX` and the CSS (`nodeStyles.css`, mirrors the two type sizes) all read from it: change the scale there, not in each place. Gaps (edge labels, handle clearance) are not scaled, so a bigger card takes a bigger share of the screen. Saved canvases keep their positions, but each card re-syncs its own box to the new size on load (`ShapeNode` / `SystemNode` compare the node's `width`/`height`, which React Flow draws and routes edges to, via `wrapperMatchesSize`, not just `data.nodeWidth`: a node reloaded from the server can come back with the old wrapper size while `data` is current, which clipped text inside an old-size box), so old diagrams may touch or collide until re-laid out (hit the layout toggle / regenerate); a saved width of 240 is read as the old icon width only when the node shows an icon.
- **Levelling after measurement** (`lib/diagram/geometry/levelNearAligned.ts`, run from `Canvas.tsx` when measured sizes/positions settle and nothing is dragged): a card renders at its own size (a wrapped subtitle makes it taller), so nodes the layout lined up by their tops can end up with centres a few px apart and a kinked edge. Nodes joined by an edge off-centre by 0.5–12px are levelled, moving the lighter end, only when that strictly reduces the misalignment of the edges touching it, never into another node and never out of a group. It is idempotent, skips groups and cross-group edges, and records no undo step (`setNodes`).
- **Principles for any diagram** (`layoutUniformity.test.ts`, seeded random diagrams, flat/grouped, sparse/dense, LR/TD): the hard ones hold for every diagram (layout succeeds, no node overlaps, every node inside its group's frame); fan centring and straight links are best effort and ratcheted on means, because interlocking fans contradict each other and no layout can centre them all (known limits: `mvc`, `repo_to_diagram`, `archdraw_self`). `symmetrizeFans` keeps the group range as a bound only as a second attempt (when the plain solve applies nothing). `settleLayout` keeps its final result only if it beats the raw layout (more than 2px off the worst fan or the total miss) or loses no level edge (`levelEdges`: an edge whose ends are level is drawn without a bend); the landing hero is sensitive to a few px of nudging, so never apply the passes unconditionally. All scorers go through `measureLayoutResult`, which turns the engine's absolute child positions into canvas-relative ones; scoring raw engine nodes as canvas nodes double-counts group origins and misleads every grouped score.
- **Final straightening passes** (end of `LayoutStage`, each step kept only when it adds no hard violation, main-path failure, crossing, label collision or bend, keeps fans centred and straight links straight): `alignMainSpine` (`spineAlign.ts`) lines the top-level main path up on one line; `packGroupColumns` (`columnPacking.ts`) closes wide gaps inside a group column so a tier reads as one stack; `alignGroupCentres` (same file) moves whole top-level groups onto a shared centre line, all at once and then one at a time. On dense diagrams the routing usually rejects the group moves (edges between tiers would cut through other tiers), which is intended.
- **Edge channels:** edges of one fan are routed to one vertical channel (`fanChannelX` in `edgeRouteBuilder.ts`) and then drawn on separate lanes 14px apart, nested so the fan never crosses itself (`separateFanLanes` in `fanLaneSeparation.ts`, last step of `optimizeEdgeRoutes`; a lane is used only when it clears every card and adds no crossing); the optimizer (`edgeRouteOptimizer.ts`) treats a shared trunk from a common source/target as a merge, not an overlap (`sharedRun`, anchors < 8px apart count as one point), and a lane offset on an ordinary left-to-right edge moves its channel instead of building a stubbed path.
- Edge sides (`handlerPairScorer.ts`): a target at least 40px downstream (LR: later column, TD: later row) prefers the flow sides Right→Left / Bottom→Top; same-rank and backward edges use the facing sides.

### Alternate path

- There is no ELK path anywhere — the ELK stack was removed from the frontend and `mcp-server`; layout is Dagre-only via `pipeline-shared/layout`. Store presets all route through `layoutDiagramViaMermaid`.

### Landing hero

`components/landing/live/LiveMapHero.tsx` — hero map built in `heroGraph.ts` (hand-written Mermaid through `runMermaidPipeline`) with agent figures scripted by `heroScript.ts`.

---

## 9. AI generation pipeline

Entry: `lib/ai/pipeline/mermaid-pipeline/pipeline-v2.ts` (`runAiMermaidPipelineV2`), orchestrated from `lib/ai/generationService.ts` / `lib/ai/services/orchestrator.ts`, exposed by `app/api/generate-diagram/`.

### Stages (high level)

1. **ConceptDetection** — `ConceptDetectionStage` + `detectImplicitConceptPrompt` (`conceptTemplates.ts`).
2. **ArchitecturePlanning** — LLM planner **or** concept template Mermaid (`ArchitecturePlanningStage`).
3. **LayoutOverride** — direction / concept logging.
4. **MermaidMaterialize** — parse/build/layout into RF objects (shared Mermaid path).
5. **Score** — diagram quality score.
6. **Validation** — structural checks.

Shared engine: `lib/diagram/pipeline-core/` (`Pipeline`, `BaseStage`, typed results).

Planner prompts: `architecturePlanner.ts`. Models / keys: `lib/ai/models.ts`, `lib/ai/utils/apiKeyManager.ts`, `modelStore.ts`.

### Concept templates (same diagram every time)

`lib/ai/pipeline/mermaid-pipeline/conceptTemplates.ts`:

- Triggers on markers like “describe / explain / architecture”, ≤12 words, no detail markers.
- Domains: api-edge (load balancer, nginx, …), messaging, database, cache, docker/kafka/linux named templates, etc.
- `getConceptTemplatePlan` returns fixed Mermaid; detail L1/L2 may trim OPS bands via `trimMermaidByDetailLevel`.
- Edit mode (`existingContext` with nodes/edges) **always** uses the LLM.

---

## 10. Repo diagram pipeline

Entry: `lib/repo-diagram/pipeline-v2.ts`, API `app/api/repo-diagram/`.

Stages under `lib/repo-diagram/pipeline-stages/`:

Ingestion → Cache check → Analysis / Baseline → Classify → Extract → Relationships → Verify → **DocsReview** → Finalization → Cache write.

- **DocsReviewStage** (GH2R-024) runs after the deterministic VerifyStage and BEFORE Finalization: it re-checks the surviving graph against the repo's own README/docs (phase 1.5 `snapshot.metaFiles`) via one LLM pass (`lib/repo-diagram/agents/repo-docs-validator.ts`), applying the dormant `ReviewResult`/`ReviewCorrection` shapes through `applyReviewCorrections` (`graph-quality.ts`). It adds doc-described components/canvas/edges, drops doc-empty low-confidence hallucinations, and renames nodes to the docs' canonical naming. Best-effort: on LLM failure it passes the verified graph through and flags `docsReviewFailed` into `reviewNotes`. Budget toggles: `REPO_DOCS_MAX_TOKENS` / `REPO_DOCS_PROMPT_CHARS` in `repoModels.ts`.

Ingestion is **meta-first** (GH2R-024): a phase-1.5 "architecture-meta read" captures ALL architecture-signaling files across the tree — every README, every `package.json`, docker-compose, terraform, CI workflows, prisma schema, docs — REGARDLESS of the source file/content budget, then de-prioritizes raw source-code sampling. Meta files imply the architecture directly; the extractor derives services/infra/workers from them (component cap is level-scaled, not capped at 25). Budgets live in `skip-rules.ts` (`MAX_META_FILES`/`MAX_META_CONTENT_BYTES`/`MAX_README_FILES`).

Supporting:

- `tarball-ingestion.ts` — fetch/unpack GitHub tarball  
- `skip-rules.ts` — **single source** for `MAX_FILE_SIZE/BINARY_RE/SKIPPED_DIRECTORIES` + `DEFAULT_FILE_BUDGET {400,900,1800}` + `DEFAULT_CONTENT_BUDGET_KB {1500,8000,12000}` (GH2R-007,006; do not re-introduce duplicate skip logic in `github-ingestion.ts`/`tarball-ingestion.ts`)
- `import-graph.ts`, `import-resolvers.ts` (Python roots `app/backend/server/api/services`, TS alias `baseUrl="."`, Go fallback, Spring `value=/path`) , `graph-quality.ts`, `evidence-from-graph.ts`  
- Agents in `lib/repo-diagram/agents/`: classifier, component extractor, relationship analyst, schema compiler, verifier (sparse keep), prompt utils  

Ingestion budgets are **level-aware** (`IngestionStage` maps `detailLevel` → `DEFAULT_*` from `skip-rules.ts`; `github-ingestion.ts` fallback also level-aware). Cache keys are **level-scoped** `PIPELINE_VERSION(v8)::url::sha::L{level}` (see §19). Archive 404/403 logs `x-ratelimit-remaining` (tarball fallback is honest).

UI: `components/editor/RepoDiagramGenerator.tsx`.

---

## 11. Features (product behavior)

| Feature | Where it lives | Notes |
|---------|----------------|-------|
| **Prompt → diagram** | FloatingAIBar, generate-diagram API, AI pipeline | Detail levels L1–L3; streaming route available |
| **Repo → diagram** | RepoDiagramGenerator, repo pipeline | Needs network; quality gated by graph/agents |
| **Templates** | `data/templates/*`, TemplateModal | Load via `loadTemplate` + Mermaid layout |
| **Tutorials** | `data/tutorials/*`, `components/tutorial/*` | Step-guided component placement |
| **Mermaid panel** | MermaidCodePanel | Round-trip RF ↔ Mermaid |
| **Layout style** | Toolbar (`LayoutStyleButton`) + `relayout.ts` | Mermaid→Dagre, not ELK. There is no horizontal/vertical toggle in the editor toolbar or the share/embed viewer (removed); zones is kept only when it routes at least as cleanly as flow |
| **High-level / In-depth** | Toolbar toggle (`diagramViewMode`), `lib/diagram/geometry/highLevelView.ts`, `Canvas.tsx` | High-level collapses each top-level group into one component, merges edges between groups, lays the summary out via `layoutDiagramViaMermaid`; view-only (read-only host, no store writes) |
| **Command palette** | CommandPalette | Quick-add components (⌘K) |
| **Multi-canvas tabs** | diagramStore | Undo/redo, auto-saved DB sync with conflict detection |
| **Auth** | better-auth (`lib/server/auth.ts`, AuthProvider) | Google / GitHub OAuth (email+password disabled) |
| **Share / embed** | ShareModal, SharedCanvasViewer, embed routes | Domain allowlist |
| **Export** | `lib/diagram/export/svgExport.ts`, toolbar actions | PNG/SVG/JSON/Mermaid |
| **MCP** | `mcp-server/src/tools/*` | generate, update, get state, template |
| **Admin** | `app/admin`, admin-auth | Passcode + rate limits |
| **Landing** | `components/landing/live/LiveLanding.tsx` | Live-map landing; hero map in `LiveMapHero.tsx` |

---

## 12. MCP server

Package: `mcp-server/` (self-contained `node_modules`, zod 3 + SDK 1.29). Dev: `npm run dev:mcp` from `frontend/` (runs `tsx src/index.ts`). Tests: `cd mcp-server && npm test` (vitest, colocated `__tests__/`; excluded from the published `dist/`). CI builds + tests it independently of `frontend/`.

`mcp-server/tsconfig.json` has **no** `paths`/`typeRoots` aliases — imports resolve through real package exports so `tsx` and `node dist/` stay in sync. Do not reintroduce `../frontend/node_modules` path maps (they break `tsx` at runtime by loading `.d.ts` as modules).

Canonical MCP constants (tier colors/order, comm styles, fallback positions): `mcp-server/src/lib/constants.ts`. Session-aware working state + `sessionId` fallback: `mcp-server/src/lib/diagram-state.ts` (syncs via `/api/diagram/session/[sessionId]`). HTTP calls use `fetchWithTimeout` (`mcp-server/src/lib/http.ts`).

Tools (under `mcp-server/src/tools/`):

`generate-diagram`, `update-diagram`, `apply-template`, plus `get_diagram_state` (in `server.ts`). Five tools: the four above plus `draw_on_canvas` (below). `read_me`, `validate_diagram`, `fix_layout`, `list_node_types`, `list_templates`, checkpoints and `export_diagram` were removed in 1.0.8 (their work is covered by `generate_diagram` and the preview's Download PNG).

`layout_diagram` (`mcp-server/src/tools/layout-diagram.ts`, schema `LayoutDiagramInputSchema`) lets the agent re-arrange the current diagram without redrawing it: it POSTs the working graph to `/api/diagram/load` with `dryRun: true` and `layout: { direction, style, foldLongFlows, mixGroupDirections, profile }`, which runs `layoutDiagramViaMermaid` (so it is the same canonical layout as the toolbar), then saves through the shared `publishCanvas` (in-place `mcp-update` with token and revision, or session only). `groupDirections` sets `data.direction` on named groups before the layout, so those groups are authored and never overridden by the mix search. Only positions and sizes change.

`draw_on_canvas` (`mcp-server/src/tools/draw-on-canvas.ts`, engine `src/lib/canvas-ops.ts`, schema `DrawOnCanvasInputSchema`) is the **exact-control** path: an ordered list of operations (`text`, `card`, `note`, `component`, `group`, `connect`, `update`, `move`, `align`, `distribute`, `remove`, `clear`) at explicit canvas coordinates, so nothing is re-laid out (unlike `generate_diagram`). All operations apply or none do (`DrawError` names the failing one). Each reply (and `layout_diagram`'s) also carries a layout check (`mcp-server/src/lib/layout-check.ts`, `checkLayout`): overlapping cards or groups, a card sticking out of its group or sitting over another group, and connected cards whose gap is too small for their label (pill width ≈ 6.2px a character + 16, plus 40px for the arrowhead); the agent is told to fix them with move / update / distribute. It works on a blank canvas or on the current diagram, publishes like the others (new canvas: raw `nodes`/`edges` POSTed to `/api/diagram/load` with `source:'mcp'`; published canvas: `mcp-update` in place; `clear` starts a new published canvas), and returns a `canvas` list of every node's canvas position and size so the agent can place the next things. Emitted node kinds are the canvas's own: `textLabelNode` (`text`, `fontSize`, `bold`, `color`), `shapeNode` (a card; an empty `label` is the blank card the editor drops on a double-click), `annotationNode` (`title`/`body`), `systemNode`, `groupNode`; edges use `data.laneSourceSide`/`laneTargetSide` for a side preference. **Infographic pieces:** `shape` emits a `decorNode` (rectangle / circle / line / arrow; panels, badges, dividers, pointers) and `stat` a `statNode` (big value, label, caption, icon). Both are described once in `frontend/lib/diagram/nodes/infographicNodes.ts` and drawn from it by the canvas (`DecorNode.tsx`, `StatNode.tsx`) and the SVG export, so the image matches. Decoration sits under the connections (export group `decor`, canvas `zIndex: -1`), takes no connections, is ignored by edge routing (`withoutDecorNodes` in `diagramGeometry.ts` and the edge fallbacks), by the layout check and by Mermaid round-trips (a relayout leaves it in place). The stat sizing is copied in `canvas-ops.ts` (`estimateStatSize`; change both). Node data mirrors the editor's: the text-size estimates in `canvas-ops.ts` copy `frontend/lib/diagram/nodes/textSizing.ts` (change both). Groups cannot be nested (`validateGraph`), a node in a group stores its position relative to the group (the engine converts), and parents come before children. Because raw graphs are stored as sent and rendered on public pages, `/api/diagram/load` runs `checkRawGraph` (`frontend/lib/server/rawGraphGuard.ts`: known node types only, 500 nodes / 1500 connections / 2 MB, finite bounded coordinates) on every raw create and `mcp-update`; keep `RAW_NODE_TYPES` in step with `components/canvas/canvasTypes.ts`. **Shareable images:** every published diagram is also an image at `GET /api/diagram/image/<sessionId>?style=sketch|studio|precision&theme=light|dark&format=png|svg&scale=1..3` (`app/api/diagram/image/[sessionId]/route.ts`, rendering in `lib/server/diagramImage.ts`): the editor's SVG export, hand-drawn (`sketch`, the default) or clean, and a PNG via `sharp` for places that do not show SVG (chat, docs, slides). Public like the share page (sessions are world-readable) and throttled to 120/hour per client IP; PNG width is capped at 4096px; the ETag carries the session revision. `@resvg/resvg-js` is imported on demand and a missing install answers 501 (`format=svg` still works). The MCP tools add the image links to every published reply (`imageUrlsFor` in `preview-links.ts` derives them from the share link), and `draw_on_canvas` takes `style: 'sketch' | 'studio'` (default sketch) for the preview and the links (`previewStyle` on `/api/diagram/load`). The image follows the editor's look: `style` is any render style (`sketch`, `studio`, `studio-metallic`, `neubrutalism`, `precision`; `IMAGE_STYLES` in `lib/server/diagramImage.ts`), `theme=light|dark`, optional `colorTheme`. PNGs are rasterised by `@resvg/resvg-js` with the TTFs bundled in `frontend/assets/fonts` (Inter, Patrick Hand, Caveat, Space Grotesk, JetBrains Mono, SIL OFL; `outputFileTracingIncludes` in `next.config.ts` ships them), so each style draws with its own faces. **Pasting into the editor:** `Canvas.tsx` turns a pasted ArchDraw preview/image link into an `imageNode` (`components/canvas/nodes/ImageNode.tsx`: the diagram drawn in the editor's current render style and mode, with an Open link back to the preview), a plain image URL or a clipboard image (≤ 1.5 MB, stored as a data URL) into the same node (`lib/diagram/nodes/pastedImage.ts`); `imageNode` is also in `RAW_NODE_TYPES` and the SVG export.

The hosted `/api/mcp` serves the npm package, so a new tool reaches it only after the release steps below.

`generate_diagram` is Mermaid-first: pass `mermaid` (graph LR/TD, subgraphs) to run the web pipeline via `/api/diagram/load`; JSON `nodes`/`edges` is still accepted but is converted to Mermaid (`structuredInputToMermaid`) and runs the same pipeline. (The old ELK runner and `elkjs` were removed; `elkPositions` stays in `generate_diagram` output for compatibility and is always empty.) Prefer keeping tool contracts stable; change frontend pipelines carefully when tools depend on them.

**Preview links are on by default.** `generate_diagram`, `apply_template` (and `update_diagram` for already-published diagrams) return `shareUrl` (read-only preview) and `diagramUrl` (editor) in the same response — `publish` defaults to `true`; `publish:false` is the private opt-out. Tool text puts the link block first via `formatPreviewLinks` (`mcp-server/src/lib/preview-links.ts`) with an explicit "show these links to the user" line, because text-only agents can't render the widget. A failed publish returns the diagram plus `linkError`; it must never fail the generation.

**Inline preview (MCP App).** `mcp-server/src/ui/diagram-widget.html` (`ui://archdraw/diagram-v3.html`) is a canvas only: title, Open in ArchDraw, Expand, zoom, Download PNG. It shows the diagram drawn by `generatePureSVG` (light Studio style, as the share page shows it), which `POST /api/diagram/load` returns as `previewSvg` when called with `preview: true`; `generate_diagram` / `apply_template` pass it to the preview in the tool result's `_meta['archdraw/previewSvg']`, which hosts keep out of the model's context. The preview must report its height (`ui/notifications/size-changed`) or hosts render it at zero height. Never draw diagrams with a separate renderer in the widget. Bump the `ui://` URI when the widget changes, since hosts may cache it.

Because every MCP generation now creates a `SharedCanvas` row: `POST /api/diagram/load` is throttled per user / client IP (create 30 anon · 60 signed-in, dry-run preview 300, mcp-update 300 per hour) via `checkRateLimitWithFallback` (Redis, in-memory fallback — never use it for AI/billing quotas, those fail closed), and `/api/cron/cleanup-expired-shares` deletes expired shares daily.

**Hosted endpoint (`/api/mcp`).** The same tools are served over Streamable HTTP (stateless, JSON responses) at `https://archdraw.hiabhee.online/api/mcp` for clients that only reach remote servers (claude.ai / Claude apps, OpenAI directory). `mcp-server/src/server.ts` is the shared factory (`createArchDrawMCPServer`, `handleMcpHttpRequest`); `src/index.ts` is only the stdio bootstrap. The frontend consumes it as the npm dependency `@hiabhee/archdraw-mcp-server` (export `./server`, listed in `serverExternalPackages`) — never import `../mcp-server` directly. Hosted specifics:
- Working sessions persist via a `WorkingSessionStore` (`frontend/lib/server/mcp/sessionStore.ts`: Upstash, 24h TTL, in-memory fallback). With a store, `workingSessionId` must be an explicit UUID — there is no shared `'default'` session; stateful tools without one return an error.
- Tools reach the API through `runWithMcpContext({ apiBase, fetch })` (AsyncLocalStorage in `mcp-server/src/lib/http.ts`; read the base with `getApiBase()`, never `process.env.API_BASE_URL` directly). The route passes `createInProcessFetch` (`lib/server/mcp/inProcessFetch.ts`), which calls the `/api/diagram/*` handlers in-process and forwards only edge-set client-IP headers, so the `/api/diagram/load` throttles apply per real client IP.
- `/api/mcp` itself: 120 requests/min per IP, 1 MB body cap, GET/DELETE → 405.

---

## 12a. Claude plugin & marketplace

- Plugin folder: `plugins/archdraw/` — `.claude-plugin/plugin.json` (Claude Code / Anthropic directory), `.mcp.json` (Claude: connects to the hosted `https://archdraw.hiabhee.online/api/mcp` over HTTP, so it works in Claude apps too and needs no Node), `skills/archdraw/SKILL.md`, `README.md` (must disclose everything the plugin runs/sends — the directory's security scan checks this). The root `plugin.json`, `mcp.json` and `.codex-plugin/` (whose `mcpServers` points at `./mcp.json`) are the Codex / agent-plugins.org packaging; Codex still runs `npx -y @hiabhee/archdraw-mcp-server@<exact version>` over stdio.
- Marketplaces (same repo, one plugin folder for both agents):
  - Claude Code: `.claude-plugin/marketplace.json` → `/plugin marketplace add hiabhee/ArchDraw`, `/plugin install archdraw@archdraw`.
  - Codex: `.agents/plugins/marketplace.json` (entries need `policy` + `category`) → `codex plugin marketplace add hiabhee/ArchDraw`, `codex plugin add archdraw@archdraw`. Codex reads the portable root `plugin.json` (settings under `extensions.com.openai`) and `mcp.json`; `.codex-plugin/plugin.json` is its fallback.
  - Keep `version` and description identical across `.claude-plugin/plugin.json`, `plugin.json` and `.codex-plugin/plugin.json`; the npm pin lives only in `mcp.json`.
  - OpenAI's public plugin directory requires a remote HTTPS MCP server, so the npx/stdio server only distributes through the self-hosted Codex marketplace.
- **Release order:** bump `mcp-server/package.json` + `SERVER_VERSION` in `mcp-server/src/server.ts` → `npm publish` → bump the exact `@hiabhee/archdraw-mcp-server` version in `frontend/package.json` (+ `npm install` for the lockfile; this is what `/api/mcp` runs) → update the exact pin in `plugins/archdraw/mcp.json` → bump `plugins/archdraw/.claude-plugin/plugin.json` `version` → `claude plugin validate --strict ./plugins/archdraw` and `claude plugin validate .` → push → in the sibling repo `hiabhee/archdraw-skill`, update `MCP_PACKAGE` in `bin/archdraw-agent.mjs` plus the pins in `skills/archdraw-diagram/SKILL.md` / `README.md` (`npm test` fails on drift), bump its version and `npm publish` (`archdraw-agent`). The stdio server has **no** default `API_BASE_URL` (removed in `bb0a80be` so it never silently calls production) — every documented stdio command must pass it. Never pin an unpublished version (installs fail) and never use a range or `@latest` (directory validation blocks it).

## 12b. Live projects (canvas = project)

A **live project is a canvas** (`UserCanvas`) linked to coding agents: `UserCanvas.agenticProjectId` points at an `AgenticProject`, which exists only to anchor the existing `adp_` agent credentials and `/api/agentic/pairing` flow. Several diagrams on one project canvas are top-level groups. The Agentic revision/proposal/view tables are not used by this feature.

- **Mapping:** node `data.codePaths` (repo-relative paths/globs). `lib/diagram/projects/pathMatcher.ts` picks the most specific match (leaf beats group on ties). Set by the agent when it publishes (`componentPaths`); there is no manual editor.
- **APIs** (`frontend/app/api/projects/[canvasId]/`): `POST`/`DELETE` (owner: make/stop project; stop deletes the agentic project → revokes credentials, clears sessions), `activity` (agent token: session events with file paths only → `AgentSession` rows), `live` (owner: polled snapshot), `diagram` (agent token: `GET` component map, `PUT` Mermaid + `componentPaths` through `runMermaidPipeline`, CAS via `baseUpdatedAt`). Auth helpers: `lib/server/projects/projectCanvas.ts` (agent routes reject browser sessions and require the credential owner to own the canvas).
- **Editor:** `store/projectLiveStore.ts` polls `live` while visible (2 s while a session is active, 5 s when all are idle — `livePollBaseMs`; the watch page uses the same rate) and is deliberately separate from `diagramStore` (no undo/autosave writes); it calls `reloadCanvasFromDB` when the server copy is newer and `hasPendingCanvasSave` is false. Overlay: `components/canvas/nodes/LiveActivityBadge.tsx` (editor hosts only; `live-activity-overlay` is filtered from image export). Panel: `components/editor/panels/LiveProjectPanel.tsx` (toolbar radio button / `open-live-project` event).
- **Structure updates:** `PUT …/diagram` merges by default (`lib/diagram/projects/publishGraph.ts` → `lib/diagram/mermaid/mergePreservingLayout.ts`, the same merge the Mermaid code panel uses): existing components keep positions/sizes/data incl. `codePaths`, new leaves are placed off existing ones, removed ones drop, group bounds are recomputed; `relayout: true` (or an empty canvas) takes the fresh Dagre layout. The write is CAS'd on the `updatedAt` it merged from. `structureDiff.ts` computes added/removed/renamed; with `sessionKey` it is stored as `AgentSession.lastChange` and shown as a "New" ring/badge (2 min) plus a per-session summary. `GET …/diagram?format=mermaid` returns the current Mermaid + componentPaths for edit-and-republish.
- **Agent side:** `archdraw-mcp-server link|unlink|status` (`mcp-server/src/cli/project-link.ts`) pairs a checkout and writes `~/.archdraw/projects.json` (0600, `version: 1`, format owned by `mcp-server/src/lib/project-binding.ts`). The plugin's Claude Code hooks (`plugins/archdraw/hooks/hooks.json` → `scripts/archdraw-project.mjs`, zero-dependency, `node --test plugins/archdraw/scripts/*.test.mjs`) no-op unless linked, resolve worktrees to the main repo's link, send paths only (activity reports go out from a detached `send` process so a slow server neither blocks the agent nor drops the report), and inject a short SessionStart note (the `map`/`intent`/`guide` commands and where the code is, `architectureContext`) so the token never enters model context. The note is re-read on every API call, so keep it small: the change/re-map steps live behind `guide`, and a prompt brief (`taskContext`) is sent only when it adds parts or other sessions. Measure context changes with `npm run eval:agent-tokens` (`frontend/scripts/eval/agent-tokens/`, on/off A/B of headless Claude Code).
- **Agent Atlas (figures):** `components/canvas/AgentAtlasLayer.tsx` draws every live session as a figure on one `<canvas>` over React Flow (editor and watch page; per-frame from refs, no React renders; never exported). Figures stand under their current component, walk along diagram edges (BFS) when it changes, emit code glyphs into a node while editing / out of it while reading, raise a flag for `waiting` (permission) or `done` (your turn); the name tag says what the agent is doing (`sessionActivity` / `ACTIVITY_LABEL` in `liveActivity.ts`: "reading files…", "running commands…", "writing code…", "thinking…", shared with the live panel and watch page) with its task line underneath, and `>_` glyphs rise while a command runs, and wait in an Arrivals column until located; an `aim` (task matched to a component) shows a hollow figure and dashed line. Driven by `AgentSession.lastAction`/`lastActionAt`/`aimComponentId` (migration `20261013120000_agent_session_actions`) from hook events `read` (Read/Grep/Glob, throttled 1.5 s), `run` (PreToolUse Bash, throttled; never the command), `task` (the agent's in-progress to-do item from TodoWrite/TaskUpdate, sent as `intent` when it changes), `aim` (UserPromptSubmit matched locally to component names; the prompt never leaves the machine), `wait` (Notification) and `stop`. Session colours are made distinct per snapshot (`assignDistinctColors`). **Names and attention:** each session gets a distinct short name (`AgentSession.name`, `sessionNameFor`/`pickSessionName`, returned by `POST …/activity`); the hook shows it at SessionStart (`systemMessage`, `sessionTitle`) and keeps the terminal title in step via Claude Code's `terminalSequence` (`● Otter needs you` / `✓ Otter · your turn`; `idle_prompt` notifications are not permission requests and send nothing). `components/canvas/NeedsYouQueue.tsx` (editor + watch page) lists sessions needing the user via `attentionQueue` (permission first, longest waiting first) with optional browser notifications. **Construction sites:** an edit of source code no component owns sets `AgentSession.siteArea` (outermost uncovered folder, `lib/diagram/projects/constructionSite.ts`) and `siteAnchorId` (component with the nearest code); the atlas draws a dashed plot beside the anchor and the star works there; a mapped edit clears it and a published diagram that covers it settles it onto the new component (`PUT …/diagram`). Watchers get the site without its path. **Coverage:** `mappedHits`/`unmappedHits` count edited source files on/off the map; `mapCoverage` shows "map covers N%" in the panel and watch header. Columns from migration `20261014090000_agent_session_names_sites`. A node an agent just added renders under construction (`.live-construction`). Demo/QA driver: `node frontend/scripts/demo-live-agents.mjs --agents 6 [--api URL]` (uses the local link).
- **Token spend and rework signals:** the hook (`readTranscriptUsage` in the plugin script, copied to `cli/hooks/`) reads the session transcript locally and sends only cumulative token counts plus the model name on `stop` / `wait` / `task` reports (`usage`, `model` in the activity body). `POST …/activity` stores them on `AgentSession` (`usage`, `model`, `usageByComponent`: the growth since the last report is booked on the component the session is at, `_unplaced` before that; migration `20261023120000_agent_session_usage`). Pure logic lives in `lib/diagram/projects/sessionUsage.ts` (counts, list-price estimate: dollars are an estimate, unknown models get tokens only) and `sessionInsights.ts` (high-spend flag, spend per component); `collisions` / `NodeLiveActivity.contested` (two working sessions editing one component) live in `liveActivity.ts`. UI: spend on live-panel rows and footer, an amber "N editing" chip on contested nodes, high-spend chips in `NeedsYouQueue`, "spent here" in `ComponentHistoryCard`. The public watch endpoint strips usage and model.
- **Watch link (no sign-in):** `/live/<canvasId>.<hmac>` (`lib/server/projects/watchLink.ts`, HMAC of canvas + agentic project id with `BETTER_AUTH_SECRET`, no storage; stopping the project revokes it). Public `GET /api/live/[token]` (rate-limited per IP) returns the graph without `codePaths` and sessions without `unmappedPaths`; `?since=` skips an unchanged graph. Viewer: `components/viewers/LiveWatchViewer.tsx` (read-only host with `showLiveActivity`). The owner copies it from the Live project panel.
- **One-command setup, no account (`npx archdraw-live`):** package `cli/` (zero-dependency Node, tests `node --test cli/lib/*.test.mjs`, published by hand from `cli/`). There is no local folder scan: the CLI sends only the repository name, `POST /api/projects/quickstart` (public, 10/hour per IP; the `mermaid` body is optional and omitted by the CLI, so the canvas starts empty) creates the project under a placeholder user `anon_…` (`lib/server/projects/anonymousProjects.ts`, pure check in `anonymousUser.ts`) and returns an agent token, watch path and claim secret (HMAC in `watchLink.ts`). The CLI saves the link (`anonymous`, `watchUrl`, `claimSecret` extra fields in `projects.json`), installs the hooks into `~/.claude/settings.json` (script copied to `~/.archdraw/hooks/`; skipped when the ArchDraw plugin is enabled) and opens `<watchUrl>#claim=<secret>`. The watch page moves the secret to localStorage; a signed-in visitor holding it saves the project automatically (otherwise "Keep this project" offers Google/GitHub sign-in, and the return from sign-in saves it): `POST /api/projects/[canvasId]/claim` moves canvas, agentic project and credentials to the user (agents keep working). The daily cron deletes unclaimed projects idle for 30 days. After setup the CLI lets the user's own Claude draw the map without a question (running the command is the consent; `--no-map` or `CI` skips), so Claude alone draws it (`--map` redraws; `cli/lib/files.mjs` only lists repo files for the check; `cli/lib/update.mjs` asks the npm registry for the newest version on every run and re-launches on it, since npx reuses cached copies — `update` command, `ARCHDRAW_NO_UPDATE_CHECK=1` opts out): `claude -p` (Read/Grep/Glob only, `cli/lib/mapWithClaude.mjs`) analyses the repo (what runs, imports/calls from entry points, HTTP/queue/DB/SDK boundaries) and returns Mermaid + `{paths, evidence}` (a file:line proof per edge, never sent). `checkMapping` checks the answer against the repo's files (undeclared ids, paths matching no file, < 85% source coverage, edges without evidence, missing overview ids on the detailed map) and `mapAndCheck` sends the problems back once and keeps the better answer; the map is published with `relayout: true`. `cli/hooks/archdraw-project.mjs` is a copy of the plugin script (a test fails on drift).
- **Overview and detailed map:** the canvas is the overview (HLD: 8–16 components with a `<br/>` detail line, labelled main flows, data stores as nodes). The detailed map lives in `ProjectDetailMap` (table `project_detail_maps`, one row per canvas, so writing it never bumps the canvas `updatedAt` and canvas lists stay small): the overview's areas and components as nested groups with the same ids, holding each component's parts (`<component>__<part>`, own `codePaths`). Published with `PUT …/diagram` `{ level: 'detail', mermaid, componentPaths }` (always a fresh layout). `live` and `/api/live/[token]` report `detailUpdatedAt` and return the graph with `?detail=<ms the client has>` when newer. Activity also matches files against it (`AgentSession.detailComponentId`); `sessionsForLevel` places stars on parts, falling back to the component box. UI: `components/canvas/MapLevelToggle.tsx` (Overview | Detailed, editor toolbar for live projects and watch header; `projectLiveStore.level`, always opens on Overview); the editor shows the detailed map as a view-only projection in `Canvas.tsx` (like the high-level summary). The CLI does not draw it on setup or `--map` (overview only). It is on demand: the Detailed button shows `npx -y archdraw-live --detail`, which Claude draws locally from the repo (`detailPrompt` in `cli/lib/mapWithClaude.mjs`). Migration `20261014120000_project_detail_maps`.
- **Component history ("who touched this and why"):** table `component_activity` (`ComponentActivity`, migration `20261017120000_component_activity`) holds one row per work bout — one session's edits on one component (and detailed-map part), extended while edits are < 15 min apart (`BOUT_GAP_MS`) — with the session name, its `intent` at the time, edit count and the last 12 paths; plus a `kind: 'added'` row per component a session publishes. Written best-effort by `POST …/activity` (mapped edits only, never reads) and `PUT …/diagram` (`lib/server/projects/componentHistory.ts`); pruned after 30 days on session start, so it outlives sessions (7 days). Read with `GET /api/projects/[canvasId]/history?component=<id>&level=overview|detail` (owner, with paths) or `GET /api/live/[token]/history` (watchers, paths replaced by `fileCount`, 60/min per IP); an area returns its components' history (`componentScope`). UI: `components/canvas/ComponentHistoryCard.tsx` (editor live projects + watch page), opened by clicking a component (`projectLiveStore.historyComponentId`), closed by ×, Escape or a pane click; refetches every 8 s while open.
- Quota: `maxProjects` in `userQuotas.ts` (guest 0, signed-in 2); claiming counts against it.

## 13. Testing & quality

```bash
cd frontend
npm test                 # vitest --run
npm run lint
npx tsc --noEmit
```

- Unit tests next to code: `**/__tests__/**`, `*.test.ts`.
- Pipeline shared tests: `lib/diagram/pipeline-shared/__tests__/`.
- Handle/edge: `lib/diagram/edges/__tests__/handleSlot*.ts`, `edgeRouteBuilder*.ts`.
- Eval scripts (repo quality): `frontend/scripts/eval/`.

When changing layout defaults, update `pipeline-shared` tests that assert `nodeSep` / `rankSep`.

When changing sizing, update `lib/diagram/nodes/__tests__/nodeSizing.test.ts`.

---

## 14. Gotchas checklist

1. **Same load-balancer diagram** → concept template, not a broken RNG. See §9.
2. **Toolbar layout ≠ ELK** → Mermaid→Dagre via `relayout.ts`.
3. **Nodes too large** → check `nodeSizing` / ShapeNode band; stay on 160–240 grid.
4. **Nodes too cramped** → compound Dagre spacing in `LayoutEngine.defaultCompoundLayoutOptions`.
5. **Handles “wrong” on diamonds** → dynamic ±16 is shared with rectangles; do not tip-lock unless asked.
6. **Group positions** → children use parent-relative coords; relayout preserves `parentNode` / `parentId`.
7. **Dual layout eras** → some docs in `docs/plans/pipeline-refactor-plan.md` describe WIP; trust `relayout.ts` + `pipeline-shared/layout` for current truth.
8. **README pipeline “8 stages”** → AI path is the stage list in `pipeline-v2.ts`; Mermaid path is separate (`lib/diagram/mermaid/pipeline.ts`).

---

## 15. Where to change what

| Task | Start here |
|------|------------|
| Node look / shape | `ShapeNode.tsx`, `SystemNode.tsx`, `nodeStyles.css`, `stylingConstants.ts` |
| Node size | `nodeSizing.ts` |
| Render style (precision/sketch) | `shapeGeometry/index.ts`, `renderStyles/*`, `ShapeNode.tsx`, `nodeStyles.css`, `Toolbar.tsx` |
| Handles | `NodeHandles.tsx`, `FloatingHandles.tsx`, `useHandleSlotLayout.ts` |
| Edge path | `edgeRouteBuilder.ts`, `SimpleFloatingEdge.tsx` |
| Auto layout | `relayout.ts`, `DagreLayout.ts`, `LayoutEngine.ts` |
| AI prompt quality | `architecturePlanner.ts`, `conceptTemplates.ts` |
| Skip/fix concept templates | `conceptTemplates.ts`, `ArchitecturePlanningStage.ts` |
| Repo quality | `lib/repo-diagram/*`, `lib/repo-diagram/agents/*` |
| Persist / tabs | `diagramStore.ts`, `lib/server/db.ts` |
| Auth | `lib/server/auth.ts`, `components/providers/AuthProvider.tsx` |
| Landing hero map | `components/landing/live/LiveMapHero.tsx`, `heroGraph.ts` |

---

## 16. Working agreement with humans

- Ask before large architectural rewrites or deleting pipelines.
- Prefer small, reviewable diffs.
- After behavior changes, note user-visible effects (regenerate the diagram or use the layout-style button to refresh old canvases).
- Keep this file updated when canonical paths move (layout owner, sizing rules, concept-template contract).

---

## 17. Environment & local setup

Copy `frontend/.env.example` → `frontend/.env.local`.

| Variable | Required? | Role |
|----------|-----------|------|
| `GROQ_API_KEY` (or `GROQ_API_KEY_FOR_DESC_*`) | **Yes for AI** | LLM generations; multi-key load balancing supported |
| `OPENROUTER_API_KEY*` | Optional | Fallback LLM provider |
| `DATABASE_URL` | Needed for auth, save, quotas | Prisma → Supabase Postgres |
| `BETTER_AUTH_SECRET` / `BETTER_AUTH_URL` | Needed for auth | Session crypto + canonical URL |
| `NEXT_PUBLIC_APP_URL` | Recommended | Public origin / trusted origins |
| `UPSTASH_REDIS_REST_*` | Optional | Rate limits + some caches; guests fall back to DB if Redis down |
| `GOOGLE_*` / `GITHUB_*` OAuth | Optional | Social login (omit → that provider disabled) |
| `ADMIN_PASSCODE` / `ADMIN_SESSION_SECRET` / `ALLOWED_ADMIN_EMAIL` | Optional | Admin panel |
| `CRON_SECRET` | Needed for crons | Bearer secret Vercel Cron sends to `/api/cron/*` (daily expired-share cleanup, `frontend/vercel.json`). Unset → cron routes return 401 and expired shares accumulate. |
| `ALLOWED_EMBED_DOMAINS` | Optional | Embed CSP `frame-ancestors` (default `*`) |
| `GITHUB_TOKEN` | Optional | Repo diagram / eval (higher GitHub rate limits) |
| `REPO_*` model/token knobs | Optional | Repo agent tuning |

**Degradation without infra**

- No Groq → AI generation fails.
- No DB → auth/persistence/quota paths break; canvas may still work via localStorage for guests.
- No Redis → guest AI quota uses DB `usage_logs` fail-closed; if DB also fails, guests are denied (not unlimited).
- No OAuth env → Google/GitHub sign-in disabled with a log warning.

Validation helpers: `frontend/lib/server/env-validation.ts`.

---

## 18. Data model (Prisma)

Schema: `frontend/prisma/schema.prisma`. Client generated to `frontend/src/generated/prisma`.

| Model | Purpose |
|-------|---------|
| `User` / `Account` / `Session` / `Verification` | better-auth identity |
| `Profile` | Display profile linked 1:1 to User |
| `UserCanvas` | Persisted canvases (`nodes`/`edges` JSON) for signed-in users |
| `SharedCanvas` | Public share payloads; default expiry ~30 days |
| `TutorialProgress` | Per-user tutorial step/canvas snapshot |
| `TutorialResponseCache` | Cached tutorial Q&A by hash |
| `UsageLog` | AI/generation telemetry for quota + analytics (`userId` or `guestId`) |
| `Visitor` / `VisitorSession` / `Event` | Anonymous analytics funnel |
| `ComponentCategory` / `ComponentTemplate` | DB-backed component library (synced into registry) |

**Guest vs persisted**

- Guests: primarily `localStorage` via `lib/client/localStorage.ts` + `STORAGE_KEYS` in `lib/config.ts` (e.g. `guestCanvases`). Caps enforced in `diagramStore`.
- Authenticated: debounced save to `UserCanvas` through diagramStore / API.

Do not hand-edit production DB; use Prisma migrations under `frontend/prisma/migrations/`.

---

## 19. Caching

| Cache | File | Behavior |
|-------|------|----------|
| In-memory diagram / repo | `lib/ai/services/diagramCache.ts` | Prompt/repo+sha keyed; TTL 5m dev / 30m prod; `PIPELINE_VERSION(v8)` busts entries; repo keys are `::L{1,2,3}` level-scoped (GH2R-003) with legacy fallback for rolling deploy |
| Repo Redis (optional) | `lib/ai/services/repoDiagramRedisCache.ts` | Cross-instance repo results when Upstash configured; same level-scoped keys (`repo-diagram:v8:url:sha:Lx`) |
| Blob SHA cache | `lib/repo-diagram/blobCache.ts` | Per-file parse/summary reuse for repo re-diagram — **reserved / not wired** (GH2R-019) |
| Tutorial responses | DB `TutorialResponseCache` | Hash → answer |
| Rate limit counters | `lib/server/redis.ts` + Upstash | Guest hourly AI quota |

When changing pipeline semantics, bump `PIPELINE_VERSION` (or equivalent) so stale graphs are not served.

---

## 20. Auth flows

- Library: **better-auth** (`lib/server/auth.ts`), Prisma adapter, 7-day sessions.
- **Email/password is disabled** (`emailAndPassword.enabled: false`).
- Social: Google and/or GitHub when env validates; otherwise those providers are off.
- Client: `lib/client/auth-client.ts`, `components/providers/AuthProvider.tsx`, `SignInButtons.tsx`, `AuthModal.tsx`.
- API route: `app/api/auth/[...all]` (better-auth catch-all).
- Session on server routes: `auth.api.getSession({ headers })` (see `quotaCheck.ts`).
- `NEXT_PUBLIC_AUTH_ENABLED` can gate UI; production must set real `BETTER_AUTH_*`.

Trusted origins include localhost variants + `NEXT_PUBLIC_APP_URL` / `BETTER_AUTH_URL`.

---

## 21. Quotas, tiers & UpgradeModal

Source of truth: `frontend/lib/quotas/userQuotas.ts`. Enforcement: `lib/server/quotaCheck.ts` on generate / repo routes.

Metering invariants (generate route; repo route uses quota only):

- Signed-in daily quota is **claimed atomically** in `checkAIGenerationQuota` (conditional `updateMany`); routes must call `releaseAIGeneration(claimedUserId)` on failure / cache hit so only successful generations count. `incrementAIGeneration` now only bumps `totalGenerations`.
- Credits are **reserved before** generation with `reserveCredits` (advisory-locked transaction) and refunded with `refundCredits(reservationId)` on failure — never charge after the fact.
- `acquireAiCapacity` adds a cross-instance TPM/RPM admission via Upstash (`ai-capacity:{tpm,rpm}:<minute>`), falling back to the in-process limiter when Redis is absent.

| | Guest | Authenticated |
|--|-------|-----------------|
| AI generations | **3 / hour** (IP) | **10 / day** (`User.dailyGenerations`) |
| Canvases | 1 | 5 |
| Nodes / canvas | 50 | 150 |
| Export | json, png (watermarked PNG) | json, png, svg, pdf, html-embed |
| Share / SVG / dashboard / tutorials progress | No | Yes |
| Templates | Basic allowlist only | All advanced |

UI upsell: `components/editor/modals/UpgradeModal.tsx` (Toolbar, TemplateModal, etc.) when guests hit gated actions.

429 responses include `code: 'QUOTA_EXCEEDED'` and optional `upgradePrompt`.

Detail levels L1–L3 map to diagram size small/medium/large in `generationService.ts` and trim concept templates / planner guidance — not a separate paid tier today.

---

## 22. CI

Workflow: `.github/workflows/ci.yml`.

- Triggers: push/PR to `main`.
- Working directory: `frontend/`.
- Steps: `npm ci` → `prisma generate` → `tsc --noEmit` → lint (`|| true`, non-blocking) → `npm test`.
- Injects dummy `DATABASE_URL`, `BETTER_AUTH_SECRET`, `GROQ_API_KEY` for compile/test.

Agents: keep typecheck + tests green. Do not rely on lint failing the build until CI makes lint strict.

---

## 23. Hooks catalog

Under `frontend/hooks/`:

| Hook | Role |
|------|------|
| `useHandleSlotLayout` | Dynamic in/out handle offsets per side |
| `useInlineLabelEdit` | Double-click rename on nodes |
| `useCanvasInteractions` | Canvas pointer / interaction helpers |
| `useGrouping` | Group / ungroup selection |
| `useSnapping` | Snap-to-grid / guide alignment |
| `useBodyScrollLock` | Lock page scroll for modals |
| `usePageTracking` | Analytics page views |
| `use-mobile` | Responsive breakpoint helper |

Prefer extending these over duplicating interaction logic in components.

---

## 24. Component registry & ports

- **Registry:** `lib/component-library/componentRegistry.ts` — merges static JSON (`data/components.json`, `aws-components.json`, `db-components.json`, `services-components.json`) + custom localStorage + optional DB templates via `api-client`.
- **Ports (I/O hints):** `lib/component-library/componentPorts.ts` — declarative input/output counts per component key (gateway, LB, DB, …). Used for validation / connection guidance, not React Flow handle counts (handles are still 2×4 sides).
- **Palette mapping:** `ComponentSidebar.tsx`, `CommandPalette.tsx` map library ids → node `serviceType` / shapes (e.g. load balancer → diamond).
- **Factory:** `lib/component-library/factory.ts` — creates RF nodes from type ids.

When adding a palette item: update JSON or DB template, ports if needed, shape mapping, and icons.

---

## 25. Streaming generation, progress, abort & fallback

**Client:** `lib/ai/generationService.ts` → `POST /api/generate-diagram` with `stream: true`, optional `AbortSignal`.

**Routes:**

- `app/api/generate-diagram/route.ts` — primary (supports stream flag).
- `app/api/generate-diagram/streaming/route.ts` — thin alias that defaults `stream: true` and delegates to the primary handler, so quota, credits, capacity and model validation live in one place. Do not reintroduce a separate generation path there.

**Progress:** `GenerationProgress` in `lib/ai/types` (`phase`, `message`, `progress`, …). UI: `GenerationProgress.tsx` / FloatingAIBar / Editor.

**Abort:** pass `signal` into `generateDiagramFromPrompt`; maps to `GenerationServiceError` code `aborted`.

**Planner failure:** `ArchitecturePlanningStage` errors; materialize may retry planner; `FallbackPlan.ts` / `generateFallbackPlan` for degraded Mermaid when needed.

**Orchestrator:** `lib/ai/services/orchestrator.ts` is the server-side generation entry used by API routes.

---

## 26. Import / export formats

| Format | Mechanism | Notes |
|--------|-----------|-------|
| React Flow JSON | Store + share payloads | `nodes` / `edges` arrays; preserve `type`, `data`, `parentNode` |
| Mermaid | `mermaidTranslator` / MermaidCodePanel / pipeline | Prefer `graph LR` / `graph TD` + `subgraph`; round-trip via relayout |
| PNG | Toolbar export | Guests watermarked (`shouldWatermark`) |
| SVG | `lib/diagram/export/svgExport.ts` (`generatePureSVG`) | Authenticated; mirrors visual system colors |
| PDF / html-embed | Quota allowlist | Gated for authenticated |

Repo import helper: `lib/repo-diagram/importRepoDiagram.ts` (sizes nodes, maps API → RF).

Do not invent export fields; match existing node `data` shapes (`label`, `subtitle`, `shape`, `category`, `color`, …).

---

## 27. Eval & golden scripts

Under `frontend/scripts/eval/`:

| Script / npm | Purpose |
|--------------|---------|
| `npm run eval:repo` | Run corpus repos through repo pipeline, score vs golden |
| `npm run eval:repo:report` | Markdown report table |
| `npm run eval:golden` | Generate/update golden graphs |
| `score.ts` | Composite accuracy scoring |
| `repo-corpus.json` + `golden/` | Fixtures |

Needs `GITHUB_TOKEN` + Groq keys. Use before/after repo-pipeline changes. Default composite threshold ~90% (`--threshold`).

---

## 28. React / Next conventions

- **App Router** under `frontend/app/`. Server Components by default; interactive UI needs `"use client"` (Canvas, stores, most editor chrome).
- **API routes** are Route Handlers (`route.ts`) with `runtime = 'nodejs'` and often high `maxDuration` for AI/repo.
- Path alias: `@/` → `frontend/`.
- Prefer existing Radix / shadcn under `components/ui/` for chrome; canvas nodes are custom.
- Zustand stores are client-only; do not import `diagramStore` into server route modules.
- Security headers / CSP set in `next.config.ts` (stricter in production; embed route has separate `frame-ancestors`).
- Prisma client: `lib/server/prisma` / generated client — generate after schema changes.

---

## 29. Known WIP / dual-era debt

See `docs/plans/pipeline-refactor-plan.md` and `docs/architecture/layout-toggler-learnings.md`.

Still be aware of:

- Historical “multiple layout owners” — **canonical** is Mermaid→Dagre via `relayout.ts` + `pipeline-shared/layout`; there is no frontend ELK path.
- AI pipeline stage classes vs thin adapters in `pipeline-v2.ts` — prefer typed stages + `pipeline-core`.
- Some docs/README stage counts lag code — trust `pipeline-v2.ts` and `lib/diagram/mermaid/pipeline.ts`.
- Lint is non-blocking in CI today.

Do not “finish the refactor” in an unrelated PR unless asked.

---

## 30. Do-not-touch / dangerous areas

Unless the task explicitly requires it:

1. **Auth secrets, CSP, embed headers, admin rate limits** — easy to open XSS or auth bypass.
2. **Prisma migrations / production schema** — no casual destructive migrations.
3. **Quota fail-closed guest path** — never “fix” Redis absence by allowing unlimited AI.
4. **Handle/edge slot contracts** (±16 dynamic offsets) — changes ripple through routing tests.
5. **Concept template triggers** — changing markers alters product behavior for short prompts.
6. **MCP tool schemas** — external agents depend on stable names/args.
7. **`PIPELINE_VERSION` / cache keys** — bump intentionally when invalidating.
8. **Generated Prisma client** — regenerate, don’t hand-edit `src/generated/`.

When in doubt, ask before changing security, billing/quota, or public API/MCP contracts.
