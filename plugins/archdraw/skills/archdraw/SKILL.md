---
name: archdraw
description: Use ArchDraw to create or refine architecture diagrams, annotated flows, comparisons, timelines, infographics, and custom canvases with editable text, shapes, and media.
---

# ArchDraw diagrams and custom canvases

Use ArchDraw for plain-language requests to create or refine diagrams. Choose the tools, layout, and default style from the request. The user can give only a subject. Model only components and relationships supported by the user's description. Ask a focused question when a missing constraint would materially change the architecture; otherwise state a small assumption in the result.

## Choose how to build the canvas

- Start an architecture, dependency map, or connected flow with `generate_diagram` using Mermaid (`graph LR` or `graph TD`). Use structured node and edge data when the user already has it or requests it.
- Start a comparison, timeline, infographic, whiteboard, or custom illustration with `draw_on_canvas`. Plan the reading order and decide what deserves its own heading, text area, callout, panel, or shape. A comparison can use side-by-side panels with separate text boxes for headings and body copy.
- For a hybrid, start with the main structure. When the topology leads, generate it first and add titles, a legend, callouts, or rich node content with `draw_on_canvas` in the same working session.
- If available, call `get_canvas_guide` with `comparison`, `custom_node`, or `rich_content` for ready-to-adapt operation JSON. Use `shape` for background panels, dividers, or freestanding paths. Use `card` with `customPath` and `customElements` for a connected symbol with its own vector and text layers. Use `content` or `appendContent` for text, code, images, GIFs, and links inside a card or component. Use actual metrics and supplied or tool-returned media.
- For simple diagrams, aim for 3–6 named nodes and use one generation call with `compactResponse: true`. Reopen the canvas only when the user asks or after a separate edit.
- For broad architecture requests, show the major components and primary flows in an overview. Include the subsystem details and secondary connections the user requests. Use the `direction` argument when the user asks for a specific orientation.
- Include the user's original request in `userPrompt` when available. Pass named technologies through `techStack` and explicitly requested special requirements through `customFeatures`.
- Keep the main flow easy to follow. Put branches beside it and keep return paths clear of the main flow. Use subgraphs for tiers or trust boundaries that help the reader. Keep node and edge labels short.
- Declare subgraphs in data-flow order. Put each component in one boundary, list parallel branches in matching order, then connect groups through their component IDs. Let ArchDraw size and position cards and groups. Omit direction unless orientation matters. Use a short action on edges where it adds meaning and a short subtitle only for extra information.
- Before generation, check each edge against the intended architecture. Keep real replies, feedback, and data delivery to clients. Show a hub when the system has one.
- Keep the exact `workingSessionId` from the first call and pass it on every later call about that canvas. Omit it to start a fresh hosted canvas. In local stdio, a drawing without an ID uses the default canvas. Use `clear` only when intentionally replacing it.

## Refine and validate

- Read previewQuality and issues. For overlaps, blocked routes or label collisions, reuse workingSessionId with layout_diagram. Try the other direction for a wide or tall graph, zones for a hub, or fold for a long chain. Preserve real connections. Recheck the result before show_diagram and report unresolved issues.
- Review the layout quality before displaying the diagram. Fix overlaps and clipped labels in the same working session. For top-down hierarchies such as family trees, use explicit top-down generation and keep each generation in a clear row. If manual placement is necessary, use the reported Studio card sizes and re-layout when the result overlaps. Preserve node identities and connection directions for visual edits.

- Call `get_diagram_state` before editing an existing diagram if its current state is not already available.
- Positions are canvas pixels from the top-left. Size text boxes to the column and allow for wrapping. Draw background panels first. Leave about 60px between rendered cards and more for long edge labels. Give reusable objects an `id` and use the measured dimensions and issues in the `draw_on_canvas` reply for adjustments.
- Use `layout_diagram` to re-arrange a diagram that looks cramped, too wide or too tall, or when the user asks to tidy it, make it top-down or fit a screen. It re-lays out the current diagram (direction, flow or zones, wrapping, per-group direction via `groupDirections`) and changes only positions; follow with `draw_on_canvas` move/align for manual touch-ups.
- Use `update_diagram` for targeted edits. Use `layout_diagram` for direction changes. Regenerate with revised Mermaid only when replacing the topology.
- Use `apply_template` when the user wants a template (its description lists the template ids).
- For an image, point the user to the preview's Download PNG button or the editor link's export.

## Preview links

- Use the canvas returned by `generate_diagram` as the final in-chat diagram when it needs no further edits. Call `show_diagram` after the final drawing edit or when the user asks to reopen the canvas. If a tool reports a missing label or overlap, fix the listed cards in the same working session. Only use blank cards when the user requested a blank card. For family trees, use labeled people in top-down rows and keep source notes in free text.
- Links are unguessable, viewable by anyone who has them, and expire after 7 days. If the user asks to keep a diagram private, pass `publish: false`; then say plainly that no link was created.
- If the result contains `linkError` instead of links, tell the user the diagram was generated but could not be published, and include the reason.
- Never put secrets, credentials, or private hostnames in diagram labels. Anyone with the link can read them.
- When a user submits a description from the inline preview, choose the same creation tools you would for a chat prompt and honor the preview's link choice.
- Do not claim an operation succeeded unless the corresponding tool result confirms it. Summarize material assumptions and validation issues alongside the result.

## Live projects (Claude Code)

- When a session starts in a repository linked to an ArchDraw live project, the ArchDraw hook adds a short "ArchDraw live project" note to your context with the project link, your ArchDraw session id, and the exact `map` / `publish` / `intent` commands. Use those commands; they read the local link, so you never see or pass a credential.
- File paths you edit are reported automatically. Share intent once per distinct task with the `intent` command (one line, no secrets); do not narrate every step.
- To map a codebase, analyse it before drawing: find what runs (manifests, run/deploy files, entry points), follow imports and calls from each entry point, and grep the boundaries between parts (HTTP routes and their callers, queue publish/consume, database and cache clients, third-party SDKs). Draw an edge only for a call or data flow you found in the code, pointing the way data moves, and Glob every path you map to check it exists. Then publish Mermaid with one node per meaningful component, subgraphs for areas such as frontend/backend/infra, and stable ids. Pass a JSON map from node id to the repo-relative paths or globs it owns (for example `{"auth": ["frontend/lib/server/auth.ts", "frontend/app/api/auth/**"]}`). Map every directory that agents commonly edit; prefer directories over long file lists.
- Keep the diagram live: when your change adds, removes, renames or moves a real component (a service, module, worker, store, or integration — not a helper file), export the current diagram with `mermaid --out <dir>`, edit `diagram.mmd` and `paths.json`, and `publish --session <your id>`. Keep existing node ids so components keep their identity; publishing keeps the user's layout and only places new components. Use `--relayout` only when the user asks for a fresh layout.
- The hook may note that a file you created belongs to no component. Update the diagram only if it is genuinely a new component.
- To link a repository, the user runs `npx -y @hiabhee/archdraw-mcp-server link --api <ArchDraw URL>` and enters the printed code in the editor's Live project panel.
