# ArchDraw — Overview

## 1. What is ArchDraw?

ArchDraw is an **AI-assisted system architecture diagramming tool**. Instead of manually dragging and aligning boxes, users **describe a system in plain English (or paste Mermaid / a GitHub repo URL)** and ArchDraw turns that description into a **professional, auto-laid-out React Flow diagram** with styled nodes, subgraph grouping, edges, and export.

The primary app lives in `frontend/` (a Next.js App Router application); a companion MCP server (`mcp-server/`) exposes diagram tools to external AI coding assistants.

The homepage leads with ArchDraw Live, a live architecture map for Claude Code and Codex sessions. The broader product also provides AI-assisted architecture diagramming and a visual editor.

### Positioning in one line

> See where your coding agents are working — and which ones need you.

---

## 2. Features

### AI generation
- **Prompt → diagram**: describe a system in plain English and a multi-stage AI pipeline (intent detection → planning → Mermaid materialization → validation → layout → score) produces a styled diagram.
- **Repo → diagram**: paste a GitHub repo URL and the pipeline ingests, analyzes, classifies, and extracts components/relationships to generate a diagram of the codebase.
- **Mermaid input**: paste raw Mermaid syntax with auto-validation and round-tripping.
- **Concept templates**: short "what is X / describe X architecture" prompts hit canned, curated Mermaid templates (no LLM) for consistent results.

### Diagramming & canvas
- **Interactive canvas**: drag, pan, zoom, select, connect nodes with collision resolution.
- **Rich visual vocabulary**: silhouette shapes (rectangle, diamond, cylinder, circle, hexagon, cloud, shield, actor, monitor, mobile, etc.), system cards, groups/subgraphs, annotations, and text labels.
- **Semantic styling**: five visual concerns (client, compute, data, async, external) with a consistent, muted design system.
- **Dynamic handles**: per-side in/out handle slots (±16px) so edges stay clean on every shape type.
- **Auto-layout**: canonical Mermaid → Dagre layout with LR/TB toggling.
- **Smart node sizing**: optical grid (160/200/240) with per-shape bands and label wrapping.

### Product features
- **Multi-canvas tabs** with undo/redo and debounced persistence.
- **Templates**: 15+ pre-built architectures (Netflix, Uber, Instagram, etc.).
- **Tutorials**: 22+ guided tutorials teaching system architecture.
- **Command palette (⌘K)**: quick-add components.
- **Mermaid panel**: view/edit the underlying Mermaid code.

### Sharing, export & integration
- **Export**: JSON, Mermaid, PNG, SVG (PDF/HTML-embed for authenticated users).
- **Share & embed**: public share links and embeddable viewers with domain allowlist.
- **MCP server**: 10+ tools (`generate-diagram`, `update-diagram`, `validate-diagram`, `fix-layout`, `apply-template`, `export-diagram`, etc.) so AI coding assistants can manipulate diagrams.

### Platform
- **Auth**: better-auth with Google/GitHub OAuth.
- **Persistence**: Prisma + Supabase (PostgreSQL); guests work via localStorage.
- **Quotas/tiers**: guest vs. authenticated limits (AI generations, canvases, node counts, export formats) with upsell modal.
- **Stack**: Next.js · React · TypeScript · React Flow v11 · Zustand · Dagre · Groq · Mermaid.js · Tailwind.

---

## 3. What the landing page says

The homepage currently leads with ArchDraw Live, a CLI-installed live architecture map for people running parallel Claude Code or Codex sessions.

- **Hero:** “See which coding agent needs you.” The supporting line describes the live architecture map and shows where each Claude Code or Codex session is working, what it is doing, and which needs attention.
- **Primary action:** copy and run `npx -y archdraw-live`. It is free to start and does not require an ArchDraw account.
- **Core problem:** parallel agents still require serial attention; the map and session status reduce tab switching and make approvals visible.
- **Setup:** one command opens the map, configures Claude Code and Codex hooks, then asks which CLI should read the repository in read-only mode and draw the overview. Detailed mapping is on request.
- **Privacy:** code is not sent to ArchDraw. ArchDraw receives the diagram, component paths, and session activity data. The selected AI provider may receive code context under its own account and policies. Prompts, commands, command output, file contents, and diffs are not sent to ArchDraw.
- **Secondary paths:** system design tutorials and architecture templates; the FAQ also routes visitors to the visual editor, public-repository mapper, and MCP integration.

The homepage should not be summarized with the retired “ChatGPT for architecture diagrams” hero or older beta pricing claims. Product pages for the editor and diagram generator can still position those capabilities directly.

---

## 4. Positioning of ArchDraw so far

**Homepage category**: live architecture map for Claude Code and Codex sessions.

**Homepage wedge / differentiator**: see where parallel coding-agent sessions are working and which need your attention, on a map of the codebase. The live map is installed from the repository with one command and uses the user's chosen CLI to read the code and draw the map.

**Broader product category**: AI-assisted system architecture diagramming, including prompt-to-diagram, repo-to-diagram, Mermaid, a visual canvas, templates, tutorials, exports, sharing, and MCP tools. Those capabilities are now secondary routes from the homepage, not its lead promise.

**Diagramming-page framing**: "accurate diagrams in seconds — not hours", "10× faster than draw.io", "ready in 30 seconds". These are not the homepage's current lead claims.

**Homepage audience**: developers running multiple Claude Code or Codex sessions in a repository. **Diagramming audience**: engineers & teams (docs, onboarding, design reviews), students (system-design interview prep), technical writers, founders & researchers.

**Live map onboarding**: Free to start without an ArchDraw account. Signing in lets users keep a project and edit its diagram; project limits and retention are explained in the FAQ. Avoid carrying over older "free during beta" or "unlimited" claims without checking the current pricing and product pages.

**Differentiation axes emphasized on the landing page**:
1. Live session activity mapped to codebase components.
2. Claude Code and Codex support, including session approvals and turn status.
3. Read-only mapping through the user's own CLI, with a clear explanation of what ArchDraw receives.
4. One-command setup with no ArchDraw account required to start.

**Differentiation in the codebase beyond the landing page**:
- Repo-to-diagram pipeline (GitHub URL → architecture diagram).
- MCP server for AI coding assistants.
- Architecture tutorials (22+) as a learning/onboarding asset.
- Multi-canvas tabs, command palette, component registry/ports.
