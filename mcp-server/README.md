# @hiabhee/archdraw-mcp-server

The MCP server for [ArchDraw](https://archdraw.hiabhee.online). It lets an AI agent make, change, validate, and export software architecture diagrams.

The server uses the same Mermaid → Dagre layout pipeline as the ArchDraw editor. Each new diagram gets a preview link that you can open in a browser.

This document uses ASD-STE100 Simplified Technical English.

## Select a connection type

| Connection type | Value | Use it when |
| --- | --- | --- |
| **Remote (HTTP)** | `https://archdraw.hiabhee.online/api/mcp` | The client can connect to a remote MCP server. This is the recommended type. You do not install this package. |
| **Local (stdio)** | `npx -y @hiabhee/archdraw-mcp-server@1.2.1` | The client can only start a local process. |

For the steps for each client (Claude Code, Claude apps, Codex, Cursor, VS Code, Gemini CLI, OpenCode, and others), refer to the [connection guide](https://archdraw.hiabhee.online/docs/connect-agents).

## Use the local server

### Requirements

- Node.js 18 or later
- Network access to `archdraw.hiabhee.online`

### Configuration

Most clients use this format:

```json
{
  "mcpServers": {
    "archdraw": {
      "command": "npx",
      "args": ["-y", "@hiabhee/archdraw-mcp-server@1.2.1"],
      "env": {
        "API_BASE_URL": "https://archdraw.hiabhee.online"
      }
    }
  }
}
```

> **CAUTION:** You must set `API_BASE_URL`. If you do not set it, the server starts and shows its tools, but `generate_diagram`, `apply_template`, and preview links do not operate.

### Environment variables

| Variable | Necessary | Function |
| --- | --- | --- |
| `API_BASE_URL` | Yes | The ArchDraw web API that does the layout, publishes previews, and keeps sessions. Use `https://archdraw.hiabhee.online`, or the URL of your own deployment. |

## Link a repository to a live project

A live project is an ArchDraw canvas that shows which coding-agent session works on which component. To connect a repository to a live project:

1. In the ArchDraw editor, open the canvas and select **Make live project**.
2. In the repository, run:

   ```bash
   npx -y @hiabhee/archdraw-mcp-server@1.2.1 link --api https://archdraw.hiabhee.online
   ```

3. In the editor, select **Live project → Connect an agent** and enter the code that the command shows.

The command keeps the link in `~/.archdraw/projects.json` (mode `0600`), outside the repository. The file contains a project token. Do not share it. Other commands:

| Command | Result |
| --- | --- |
| `link --api <URL>` | Links the current repository (or its main repository, for a git worktree). |
| `status` | Shows the project that the current repository is linked to. |
| `unlink` | Removes the local link. To revoke the token, select **Stop** in the editor. |

The ArchDraw plugin for Claude Code uses this link to report the files that each session edits. It sends file paths only.

## Tools

| Tool | Function |
| --- | --- |
| `generate_diagram` | Makes a diagram from Mermaid text or from nodes and edges and opens its canvas in compatible chat clients. |
| `update_diagram` | Adds, removes, or changes nodes and edges in the current diagram. |
| `get_diagram_state` | Gives the nodes and edges of the current diagram. |
| `apply_template` | Loads an architecture template. |
| `get_canvas_guide` | Shows when to generate or draw, with runnable `comparison`, `custom_node`, and `rich_content` examples. |
| `draw_on_canvas` | Draws with exact control: places text, blank cards to write in, shapes, notes, components and groups at precise positions, plus infographic pieces (`shape`: panels, circles, dividers and arrows drawn behind everything; `stat`: big-number cards with a label, caption and icon), connects them, and restyles, moves, aligns, distributes or removes them. All operations in a call apply, or none do. Every reply also checks the result and lists layout problems for the agent to fix: overlapping cards or groups, a card outside its group or over another group, and connected cards too close for their label. Works on a blank canvas or on any existing diagram. Takes `style` to match the editor look: `"sketch"` (hand-drawn, the default), `"studio"`, `"studio-metallic"`, `"neubrutalism"` or `"precision"`. |
| `layout_diagram` | Re-arranges the current diagram with ArchDraw's own layout engine (the editor's layout toggle): `direction` LR/TD, `arrangement` flow/zones, `fold` (wrap long flows for 16:9), `mixDirections`, and `groupDirections` to force particular groups. Only positions and sizes change. Combine with `draw_on_canvas` move/align for manual touch-ups. |
| `show_diagram` | Opens the interactive canvas after an edit or reopens an existing diagram, with the same working session ID. |

Start with `generate_diagram` for architecture and connected flows. Start with `draw_on_canvas` for a custom composition, such as a comparison with editable headings and side-by-side panels. For an annotated architecture, generate the flow and then draw the annotations using the same working session ID.

Pass `content` when creating a card or component. On an existing component, `appendContent` adds blocks, while `content` replaces the list. This `draw_on_canvas` operation adds retry details to an API node.

```json
{
  "op": "update",
  "id": "api",
  "appendContent": [
    { "kind": "text", "text": "Retry transient failures with exponential backoff." },
    { "kind": "image", "src": "https://example.com/retry.gif", "label": "Retry flow" }
  ]
}
```

Use `code` blocks for snippets and `link` blocks with `href` for resources such as docs or videos.

Use the IDs listed in `canvas[].contentBlocks` for targeted updates. For example, pass `blockEdits: [{ "action": "move", "id": "code", "before": "notes" }]` on an `update` operation. `replace` keeps the block ID, and `remove` deletes just that block. Use `contentView: "compact"` to show a preview on the canvas or `"expanded"` to display the blocks there.

## Data and privacy

- The server sends the diagram content that the agent gives it to `API_BASE_URL`. This includes component names, labels, connections, and Mermaid text. The server does not read your source files.
- Each new diagram gets a preview link by default, and a link to the same diagram as an image (PNG or SVG, hand-drawn or clean) that you can post anywhere. Anyone with a link can see the diagram. The links expire after 7 days. To prevent a link, tell the agent to keep the diagram private (`publish: false`).
- The local server keeps the working diagram and its checkpoints in memory. It discards them when the process stops.

> **WARNING:** Do not put passwords, API keys, or other secrets in diagram labels.

Refer to the [privacy policy](https://archdraw.hiabhee.online/privacy).

## Use the server in your own code

The package exports a server factory for Streamable HTTP hosts:

```ts
import { createArchDrawMCPServer, handleMcpHttpRequest } from '@hiabhee/archdraw-mcp-server/server';
```

The hosted endpoint at `/api/mcp` uses this export.

## Links

- [Source code](https://github.com/hiabhee/ArchDraw/tree/main/mcp-server)
- [Connection guide](https://archdraw.hiabhee.online/docs/connect-agents)
- [Issues](https://github.com/hiabhee/ArchDraw/issues)

## License

MIT
