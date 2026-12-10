# ArchDraw — architecture diagrams for Claude Code and Codex

Turn a system description into a clean software architecture diagram without leaving your coding session. Ask your agent for "an architecture diagram of a checkout service with Stripe, Postgres and a Kafka event bus", and the ArchDraw plugin lays it out with the same Mermaid → Dagre pipeline as the [ArchDraw](https://archdraw.hiabhee.online) editor and replies with a **preview link** you can open in your browser and share — in the same response, with no extra request.

## Install

**Claude Code**

```
/plugin marketplace add hiabhee/ArchDraw
/plugin install archdraw@archdraw
```

Or from your shell: `claude plugin marketplace add hiabhee/ArchDraw` then `claude plugin install archdraw@archdraw`.

**Codex**

```
codex plugin marketplace add hiabhee/ArchDraw
codex plugin add archdraw@archdraw
```

You can also install it from the Plugins Directory in the ChatGPT desktop app after adding the marketplace.

Requirements: network access to `archdraw.hiabhee.online`. Claude needs nothing else; Codex also needs Node.js 18 or later with `npx` (see below).

## What you get

- **Hooks (optional live projects)** — report which files each Claude Code session reads and edits to a linked ArchDraw project canvas, so each session appears as a figure working on the diagram. Inactive until you link a repository (see below).
- **Skill `archdraw`** — tells the agent when and how to use the ArchDraw tools, to prefer Mermaid input, and to always show you the preview link.
- **MCP server `archdraw`** for generating and editing diagrams, drawing custom canvases, and previewing results. `get_canvas_guide` provides examples for editable comparisons, custom shapes, and rich nodes.

Try: "Draw the architecture of this repo", "Add a Redis cache in front of the API", "Switch the layout to top-down", or "Start from the chatgpt template".

## Where it works

| Surface | Status |
| --- | --- |
| Claude Code (terminal, IDE, desktop Code tab) | Skill and MCP tools |
| Codex (CLI, IDE, desktop app) | Skill and MCP tools. For live activity, set up hooks with `npx -y archdraw-live` and trust them in Codex. |
| Cowork | Skill and MCP tools |
| Claude apps (claude.ai web, desktop, mobile) | Skill and MCP tools (hosted server) |

## What the plugin runs, sends, and stores

Please read this before installing.

- **Connects to (Claude):** the hosted ArchDraw MCP server at `https://archdraw.hiabhee.online/api/mcp` over HTTPS. Nothing is installed or run on your machine.
- **Runs (Codex):** `npx -y @hiabhee/archdraw-mcp-server@1.2.1`, which downloads that exact, pinned version of the same open-source server ([source](https://github.com/hiabhee/ArchDraw/tree/main/mcp-server)) from the public npm registry and runs it locally over stdio.
- **Sends:** the diagram content the agent passes to the tools — component names, labels, connections, and the Mermaid text — to `https://archdraw.hiabhee.online` (`/api/mcp` for Claude; `/api/diagram/load`, `/api/diagram/session/<id>`, `/api/diagram/export` for Codex) to lay out, publish, sync, and export diagrams. The hosted server sees your IP address, which it uses only for rate limiting. It does not read your source files itself, send credentials, or collect telemetry. Whatever the agent puts in a diagram is what is sent, so avoid putting secrets in diagram labels.
- **Publishes by default:** each generated diagram is saved as a preview link on ArchDraw so you can see it. Links are unguessable, viewable by anyone who has the URL, and expire after 7 days. Ask the agent to keep a diagram private (the tools' `publish: false`) and no link is created; the diagram then stays only in its working session.
- **Stores:** the current diagram and any checkpoints for a working session. On the hosted server they are kept for 24 hours under an unguessable working-session ID, then deleted; with the local Codex server they live in memory and are discarded when the session ends.

### Live projects (optional, Claude Code only)

The plugin also ships Claude Code **hooks** (`hooks/hooks.json`) that run `node scripts/archdraw-project.mjs hook` on SessionStart, on UserPromptSubmit, before Bash, after Edit/Write/MultiEdit/NotebookEdit/Read/Grep/Glob and the to-do tools (TodoWrite/TaskCreate/TaskUpdate), on Notification, on Stop, and on SessionEnd. They need Node.js 18+.

- **Off unless you link a repository.** Without a link in `~/.archdraw/projects.json` (created only by `npx archdraw-live` or by `npx -y @hiabhee/archdraw-mcp-server link` after you approve a pairing code in the ArchDraw editor) the hook exits immediately and sends nothing.
- **Sends (when linked):** to your linked ArchDraw project at `<ArchDraw URL>/api/projects/<canvas id>/activity` — the Claude Code session id, event type, the repository-relative path of each edited file and of each file or directory it reads or searches (at most one read report per 1.5 seconds), the git branch, a label (`repo (branch) #abcd`), the repository folder name, that a shell command is starting (at most one report per 1.5 seconds; never the command, its arguments or its output), the agent's in-progress to-do item (its own one-line description such as "Adding retry to the uploader", at most 120 characters, sent only when it changes), and any one-line intent the agent shares. At the end of a turn, when the session waits for permission, and when its to-do item changes, it also sends the session's running token counts (input, output and cache tokens) and the model name, read on your machine from the session's own transcript file (`transcript_path`); the transcript's content is never read out or sent, only those counts. The server uses them for spend per session and per component, shown to you in the editor and not on watch links. On UserPromptSubmit the prompt is compared on your machine with the diagram's component names (cached for the session in your temp directory); only the matching component id is sent, never the prompt. Notification sends only that the session is waiting for your permission (an "idle, waiting for input" notification sends nothing). Never file contents, diffs, prompts, search patterns, commands, or command output.
- **Stores:** the link (ArchDraw URL, canvas and project ids, and a revocable project-scoped token) in `~/.archdraw/projects.json` with `0600` permissions, outside your repository. "Stop" in the editor's Live project panel revokes the token; `archdraw-mcp-server unlink` removes the local link.
- **Your terminal:** on SessionStart the server gives the session a short name (for example "Otter"), the same one the live map shows. The hook names the Claude Code session after it (like `/rename`, only for new sessions without a title), shows a one-line message with the map link, and sets the terminal window title through Claude Code's `terminalSequence` (`Otter · repo`, `● Otter needs you` on a permission prompt, `✓ Otter · your turn` when it finishes). The name and title state are kept in small files in your temp directory.
- **Agent context:** on SessionStart in a linked repository the hook adds a short note with the project link, the `map` / `intent` / `guide` commands and where the code is (each component's folders, from the map). `guide` prints the diagram change and re-map steps (`mermaid` / `publish`) only when the agent asks for them. When a prompt names a component, the hook adds a brief only if the map knows more than the note (the component's parts or another session working there). When the agent creates a source file that no component owns (not tests, scripts, docs or data files), the hook may add a one-line note suggesting a diagram update (at most once per directory per session; it remembers which directories in a small file in your temp directory). `publish` sends the Mermaid diagram, the component → path map the agent writes, and the session id.

To point the plugin at your own ArchDraw deployment, change the `url` in `.mcp.json` (Claude) or `API_BASE_URL` in `mcp.json` (Codex).

## Support

Questions and bug reports: [GitHub issues](https://github.com/hiabhee/ArchDraw/issues). Documentation: [archdraw.hiabhee.online/mcp](https://archdraw.hiabhee.online/mcp). Setup for other clients (Cursor, VS Code, Gemini CLI, OpenCode, Claude apps): [connection guide](https://archdraw.hiabhee.online/docs/connect-agents). [Privacy policy](https://archdraw.hiabhee.online/privacy) · [Terms](https://archdraw.hiabhee.online/terms).

Licensed under MIT.

## Public OpenAI directory submission

The public ChatGPT/Codex directory uses a separate hosted-only ZIP. Build it
with `node plugins/openai/package.mjs` from the repository root. See
[the public package guide](../openai/README.md) for validation and submission.
This keeps the local Codex MCP server and Claude live-project hooks available
through the existing repository marketplaces.
