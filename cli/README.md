# archdraw-live

See your coding agents work on a live map of your codebase. Run one command in
your project folder:

```bash
npx -y archdraw-live
```

The `-y` makes npm download the tool without asking "Ok to proceed?".

It opens the live map in your browser, configures Claude Code and Codex hooks,
and asks whether Claude Code or Codex should draw the architecture diagram.
No ArchDraw account is needed. Start Claude Code or Codex in the same folder.
Each session uses its app icon. Both can raise a
flag when they need you.

For Codex, review and trust the ArchDraw hooks in **Settings > Hooks** in the
desktop app or with `/hooks` in the CLI. Open a new session if Codex was already
running during setup. The session must run where it can access the linked
checkout and hook script. Codex reports turn activity, shell activity, approvals,
and file paths from `apply_patch` edits. Those edits move its marker to the
matching component. The selected agent draws the initial map.

To keep the project and edit the diagram, sign in from the live map. Projects that
nobody signs in to are deleted after 30 days without activity.

## Commands

| Command | What it does |
|---|---|
| `npx -y archdraw-live` | Set up (or reopen) this repository's live map; create a fresh one if its old project was deleted |
| `npx -y archdraw-live --map` | Choose Claude Code or Codex to read the code and (re)draw the overview map |
| `npx -y archdraw-live --map --agent codex` | Use Codex CLI directly |
| `npx -y archdraw-live --map --agent claude` | Use Claude Code directly |
| `npx -y archdraw-live --detail` | Draw the detailed map with the saved or selected agent (the Detailed button shows this command) |
| `npx -y archdraw-live update` | Switch to the newest release (every run also checks, see below) |
| `npx -y archdraw-live status` | Show this repository's live map link |
| `npx -y archdraw-live stop` | Disconnect this repository |

Options: `--api <url>` (another ArchDraw server), `--no-open`, `--no-map` (set up without drawing the map).
An existing checkout keeps its saved server. Use a different checkout to test
another server or port and keep your existing link.

## The map

On first setup, choose Claude Code, Codex, or skip mapping for now. The selected
CLI reads repository files in read-only mode and returns a diagram and the
folders each component owns. The selected AI provider may receive repository
context under its own account and policies. ArchDraw receives only the diagram
and component paths. Run mapping again with
`npx -y archdraw-live --map`. Choose a provider explicitly with
`--agent codex` or `--agent claude`.

The selected agent can draw two maps, switched with **Overview | Detailed** at the top of the live map:

- **Overview** (always first): the high-level design. 8–16 components, each with what it is
  built with or does ("Scene prep · rasterio · s2cloudless"), arrows labelled with what moves
  ("aligned scenes"), and each data store as its own box.
- **Detailed**: every component opened up into its modules, classes and key files, with the
  calls and data flow between them. The selected agent draws it on request (a minute or
  two more); redraw it with `npx -y archdraw-live --detail`. Agents show up on the part they
  are working in.

## Which session needs you

Each Claude Code session gets a name (Otter, Fox, …) shown on its star, in the
session's terminal title and in the **Needs you** list on the map, longest
waiting first. The terminal title changes to `● Otter needs you` when that
session is waiting for your permission. Turn on the bell in the list for desktop
notifications.

## Staying up to date

`npx` reuses a copy it has already downloaded, so on every run the command asks the npm
registry for the newest version and, if yours is older, restarts itself on the newest one
("Updating archdraw-live 0.3.1 → 0.3.2…"). Re-running also refreshes the hook script in
`~/.archdraw/hooks/`. `npx -y archdraw-live update` does the same on demand. Set
`ARCHDRAW_NO_UPDATE_CHECK=1` to turn the check off (it is also skipped in CI). The only
request is a public GET to `registry.npmjs.org`; nothing about you or your repository is sent.
Versions older than 0.3.2 do not have the automatic update check; run
`npx -y archdraw-live@latest` once. Starting with 0.3.6, setup also checks whether
the saved project still exists and creates a new one if it was stopped or deleted.
Starting with 0.3.8, a saved link to an unavailable local server is replaced with
a fresh project on `https://archdraw.hiabhee.online`.
Starting with 0.3.9, Claude Code errors are shown in the terminal even when the
Claude CLI writes them to stdout. Starting with 0.4.0, first setup lets you
choose Claude Code or Codex for mapping; Codex runs through `codex exec` with
the read-only sandbox.

## What it does on your machine

- Reads the file list (`git ls-files`, respecting `.gitignore`) to check the generated map
  against your files. Code never leaves the machine.
- Saves the project link (an access token for this one project) in
  `~/.archdraw/projects.json` (mode 0600), outside your repository.
- Copies a small hook script to `~/.archdraw/hooks/` and adds hooks for it to
  `~/.claude/settings.json` (a backup is kept at `settings.json.archdraw-backup`).
  The hooks do nothing in repositories that are not connected. If the ArchDraw
  Claude Code plugin is enabled, its hooks are used instead.
- Adds Codex hooks to `~/.codex/hooks.json` (or `$CODEX_HOME/hooks.json`).
  It preserves other hooks and backs up the file before a change.

## What is sent to ArchDraw

- At setup: the repository folder name.
- When Claude Code or Codex draws the map (right after setup, or with `--map`): the diagrams (overview and optional detailed map) and their component → file map. The selected AI provider may receive code context; the code is not sent to ArchDraw.
- Live activity includes the agent type so the map can show its app icon.
- While Claude Code runs: the session id, branch, and the repository-relative path of
  each file the session reads or edits; that it is running a shell command (not the
  command); the step it is on, from its own to-do list ("Adding retry to the
  uploader"); when it waits for permission or finishes.
  A task is matched to a component name locally; only the component id is sent.
  The session's token counts (input, output, cache) and its model name, read on your machine from the session's own transcript file; never the transcript's content. They feed the spend figures in your editor (not shown on watch links).
- While Codex runs: the session ID, branch, activity type and relative paths from
  patch edits through the same project connection.
- Never: file contents, diffs, prompts, commands or their output, or your git remote.
