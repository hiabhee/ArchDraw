#!/usr/bin/env node
// archdraw-live — see your coding agents work on a live map of your codebase.
//
//   npx -y archdraw-live              set up the live map and choose Claude Code or Codex to draw it
//   npx -y archdraw-live --map        choose an installed agent to (re)draw the overview map
//   npx -y archdraw-live --detail     draw the detailed map (on demand: the Detailed button asks for this)
//   npx -y archdraw-live update       switch to the newest release
//   npx -y archdraw-live status       where this repository's live map is
//   npx -y archdraw-live stop         disconnect this repository
//
// The map is drawn by your own Claude Code or Codex CLI. ArchDraw receives the
// resulting diagram and paths, plus hook activity metadata; the selected AI
// provider may receive repository context under its own account and policies.

import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { listFiles } from '../lib/files.mjs';
import { bindingFilePath, getBinding, removeBinding, saveBinding } from '../lib/binding.mjs';
import { installClaudeHooks } from '../lib/claudeHooks.mjs';
import { installCodexHooks } from '../lib/codexHooks.mjs';
import { isNewer, latestVersion, runVersion, updateCheckDisabled } from '../lib/update.mjs';
import { detailPrompt, mapAndCheck, mappingPrompt, readMermaid, runClaudeMapping } from '../lib/mapWithClaude.mjs';
import { mapWithCodex } from '../lib/mapWithCodex.mjs';
import { chooseAgent } from '../lib/agentChoice.mjs';

const DEFAULT_API = 'https://archdraw.hiabhee.online';
const VERSION = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8')).version;

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (text) => (color ? `\x1b[${code}m${text}\x1b[0m` : String(text));
const bold = paint(1);
const dim = paint(2);
const green = paint(32);
const yellow = paint(33);
const red = paint(31);
const ok = (text) => console.log(`${green('✓')} ${text}`);
const warn = (text) => console.log(`${yellow('!')} ${text}`);
const fail = (text) => {
  console.error(`${red('✗')} ${text}`);
  process.exit(1);
};

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) out._.push(arg);
    else if (arg.includes('=')) out[arg.slice(2, arg.indexOf('='))] = arg.slice(arg.indexOf('=') + 1);
    else if (['api', 'query', 'agent'].includes(arg.slice(2))) out[arg.slice(2)] = argv[++i];
    else out[arg.slice(2)] = true;
  }
  return out;
}

function repoRoot(cwd) {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return resolve(cwd);
  }
}

function apiBase(value) {
  try {
    const url = new URL(value || process.env.ARCHDRAW_API || DEFAULT_API);
    if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function hasCommand(name) {
  try {
    execFileSync(process.platform === 'win32' ? 'where' : 'which', [name], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function openBrowser(url) {
  try {
    const [cmd, args] = process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', url]]
        : ['xdg-open', [url]];
    spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
    return true;
  } catch {
    return false;
  }
}

/** The page to open: the watch link (with the claim secret in the fragment, never sent to the server) or the editor. */
function liveUrl(binding) {
  if (binding.anonymous && binding.watchUrl) {
    return binding.claimSecret ? `${binding.watchUrl}#claim=${encodeURIComponent(binding.claimSecret)}` : binding.watchUrl;
  }
  return `${binding.apiBase}/editor?canvas=${encodeURIComponent(binding.canvasId)}`;
}

async function request(url, init, timeoutMs = 60_000, { failOnNetworkError = true } = {}) {
  let res;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    if (!failOnNetworkError) return { ok: false, status: 0, body: {} };
    fail(`Couldn't reach ArchDraw at ${new URL(url).origin}. Check your connection and try again.`);
  }
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
}

function connectHooks() {
  const hooks = installClaudeHooks();
  if (hooks.status === 'installed') ok(`Claude Code connected ${dim(`(hooks in ${hooks.path.replace(homedir(), '~')})`)}`);
  else if (hooks.status === 'plugin') ok('Claude Code connected through your ArchDraw plugin');
  else warn(hooks.message);
  const codex = installCodexHooks();
  if (codex.status === 'installed') {
    ok(`Codex hooks configured ${dim(`(review in Settings > Hooks or /hooks)`)}`);
  } else warn(codex.message);
}

function nextSteps(binding, opened) {
  const url = liveUrl(binding);
  console.log('');
  console.log(opened ? `${bold('Your live map is open in the browser.')}` : `${bold('Your live map:')} ${url}`);
  if (opened) console.log(dim(`  ${binding.watchUrl ?? url}`));
  console.log('');
  console.log(`${bold('Next:')} start Claude Code or Codex in this folder. Each session appears with its app icon.`);
  console.log(dim('Restart an existing session to load the hooks. Codex requires hook trust before reporting activity.'));
  if (!hasCommand('claude') && !hasCommand('codex')) warn('Install Codex CLI or Claude Code to draw the overview map.');
  if (binding.anonymous) {
    console.log('');
    console.log(dim('No account needed. To keep the project and edit the diagram, sign in from the live map.'));
  }
  console.log(dim('Tip: run `npx -y archdraw-live --map` to redraw the map with Claude Code or Codex.'));
}

/** Progress line while the selected agent reads, and a note when its answer goes back for fixes. */
function checkedRun(tty, agent) {
  const name = agent === 'codex' ? 'Codex' : 'Claude';
  return {
    onTick: (seconds) => { if (tty) process.stdout.write(`\r  ${dim(`reading… ${seconds}s`)}   `); },
    onRepair: (problems) => {
      if (tty) process.stdout.write('\r\x1b[2K');
      console.log(dim(`Checked the map against your code: ${problems.length} problem${problems.length === 1 ? '' : 's'} (for example: ${problems[0]}). Asking ${name} to fix them.`));
    },
  };
}

/** What the check still found after Claude's second try (the map is published anyway). */
function reportLeftovers(problems) {
  if (!problems.length) return;
  warn(`The map still has ${problems.length} issue${problems.length === 1 ? '' : 's'} it could not fix:`);
  for (const problem of problems.slice(0, 5)) console.log(dim(`  - ${problem}`));
}

/** The selected coding agent reads the code and publishes the map. */
async function mapWithAgent(agent, root, binding, query) {
  const name = agent === 'codex' ? 'Codex' : 'Claude';
  console.log(dim(`${name} is reading your code (read-only) to draw the map. You can watch it on the live map.`));
  const tty = process.stdout.isTTY;
  const prompt = mappingPrompt(query);
  const result = agent === 'codex'
    ? await mapWithCodex(root, prompt, listFiles(root), checkedRun(tty, agent))
    : await mapAndCheck(root, prompt, listFiles(root), { ...checkedRun(tty, agent), run: runClaudeMapping });
  if (tty) process.stdout.write('\r\x1b[2K');
  if (!result.ok) {
    warn(`${result.reason} Try \`npx -y archdraw-live --map\` again.`);
    return false;
  }
  const { mapping } = result;
  reportLeftovers(result.problems);
  const res = await request(`${binding.apiBase}/api/projects/${encodeURIComponent(binding.canvasId)}/diagram`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${binding.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ mermaid: mapping.mermaid, componentPaths: mapping.componentPaths, relayout: true }),
  });
  if (!res.ok) {
    warn(`ArchDraw couldn't use ${name}'s diagram (${res.body.error || res.status}). Try \`npx -y archdraw-live --map\` again.`);
    return false;
  }
  ok(`${name} mapped ${bold(res.body.componentCount)} components ${dim('(the live map has updated)')}`);
  return true;
}

/**
 * The detailed map: Claude opens each overview component up into its
 * modules and files. Shown with the Overview | Detailed switch on the map.
 */
async function mapDetailWithAgent(agent, root, binding, query) {
  const name = agent === 'codex' ? 'Codex' : 'Claude';
  const diagramUrl = `${binding.apiBase}/api/projects/${encodeURIComponent(binding.canvasId)}/diagram`;
  const headers = { Authorization: `Bearer ${binding.token}`, 'Content-Type': 'application/json' };
  const overview = await request(`${diagramUrl}?format=mermaid`, { headers });
  if (!overview.ok || !overview.body.mermaid) {
    warn(`Couldn't read the overview map (${overview.body.error || overview.status}).`);
    return false;
  }
  console.log(dim(`Now the detailed map: ${name} opens each component up into its modules and files. The overview is ready to look at meanwhile.`));
  const tty = process.stdout.isTTY;
  const { nodes, areas } = readMermaid(overview.body.mermaid);
  const prompt = detailPrompt(overview.body, query);
  const runOptions = { ...checkedRun(tty, agent), requiredIds: [...areas.keys(), ...nodes.keys()] };
  const result = agent === 'codex'
    ? await mapWithCodex(root, prompt, listFiles(root), runOptions)
    : await mapAndCheck(root, prompt, listFiles(root), { ...runOptions, run: runClaudeMapping });
  if (tty) process.stdout.write('\r\x1b[2K');
  if (!result.ok) {
    warn(`${result.reason} Try again with ${bold('npx -y archdraw-live --detail')}.`);
    return false;
  }
  const { mapping } = result;
  reportLeftovers(result.problems);
  const res = await request(diagramUrl, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ level: 'detail', mermaid: mapping.mermaid, componentPaths: mapping.componentPaths }),
  });
  if (!res.ok) {
    warn(`ArchDraw couldn't use the detailed map (${res.body.error || res.status}). Try again with ${bold('npx -y archdraw-live --detail')}.`);
    return false;
  }
  ok(`Detailed map: ${bold(res.body.componentCount)} parts ${dim(`(drawn by ${name}; switch to "Detailed" at the top of the live map)`)}`);
  return true;
}

/** The overview only. The detailed map is drawn on demand with --detail. */
async function mapAll(agent, root, binding, flags) {
  return mapWithAgent(agent, root, binding, flags.query);
}

function availableAgents() {
  return ['codex', 'claude'].filter((name) => hasCommand(name));
}

async function selectAgent(flags, binding) {
  if (flags.agent && !['codex', 'claude'].includes(flags.agent)) fail('Choose --agent codex or --agent claude.');
  const available = availableAgents();
  if (flags.agent) {
    if (!available.includes(flags.agent)) fail(`${flags.agent === 'codex' ? 'Codex CLI' : 'Claude Code'} is not installed or not on PATH.`);
    return flags.agent;
  }
  if (binding?.mapper && available.includes(binding.mapper)) return binding.mapper;
  if (!available.length) {
    warn(`Install Codex CLI or Claude Code to draw the map. Then run ${bold('npx -y archdraw-live --map')}.`);
    return null;
  }
  return chooseAgent(available, binding?.mapper);
}

async function setup(flags) {
  const requestedApi = flags.api || process.env.ARCHDRAW_API;
  const defaultBase = apiBase(requestedApi);
  if (!defaultBase) fail('Pass an https URL with --api (or http://localhost for development).');
  const root = repoRoot(process.cwd());
  if (root === homedir() || root === '/' || dirname(root) === root) {
    fail('Run this inside your project folder (the one with your code), not your home folder.');
  }
  const repoName = basename(root);
  let existing = getBinding(root);
  const base = existing?.apiBase ?? defaultBase;
  if (existing && requestedApi && apiBase(existing.apiBase) !== defaultBase) {
    fail(`This checkout is linked to ${existing.apiBase}. Use that server to reopen its map, or run setup from a different checkout to link to ${defaultBase}.`);
  }

  if (existing) {
    let healthUrl = `${existing.apiBase}/api/projects/${encodeURIComponent(existing.canvasId)}/diagram`;
    if (existing.watchUrl) {
      const watchUrl = new URL(existing.watchUrl);
      watchUrl.pathname = watchUrl.pathname.replace(/^\/live\//, '/api/live/');
      watchUrl.hash = '';
      healthUrl = watchUrl.toString();
    }
    const health = await request(healthUrl, existing.watchUrl ? {} : {
      headers: { Authorization: `Bearer ${existing.token}` },
    }, 60_000, { failOnNetworkError: false });
    if (health.status === 0) {
      fail(`Couldn't reach the saved ArchDraw server at ${base}. Check the server and try again.`);
    }
    if (health.status === 401 || health.status === 404) {
      existing = null;
      if (!flags.detail) warn('The saved ArchDraw project was deleted or stopped. Creating a new project for this checkout.');
    } else if (!health.ok) {
      fail(`Couldn't verify the saved ArchDraw project (${health.body.error || health.status}). Try again in a minute.`);
    }
  }

  if (existing && flags.map) {
    const agent = await selectAgent(flags, existing);
    if (!agent) {
      warn('No agent was selected. Run this command in a terminal to choose one.');
      process.exitCode = 1;
      return;
    }
    existing.mapper = agent;
    saveBinding(root, existing);
    connectHooks();
    if (!flags['no-open']) openBrowser(liveUrl(existing));
    if (!(await mapAll(agent, root, existing, flags))) process.exitCode = 1;
    return;
  }

  if (flags.detail) {
    if (!existing) fail(`This repository isn't connected yet. Run ${bold('npx -y archdraw-live')} first.`);
    const agent = await selectAgent(flags, existing);
    if (!agent || !(await mapDetailWithAgent(agent, root, existing, flags.query))) process.exitCode = 1;
    return;
  }

  if (existing) {
    console.log(`${bold(repoName)} is already connected.`);
    connectHooks();
    nextSteps(existing, flags['no-open'] ? false : openBrowser(liveUrl(existing)));
    return;
  }

  if (flags.agent && !['codex', 'claude'].includes(flags.agent)) fail('Choose --agent codex or --agent claude.');
  // Interactive first setup asks which signed-in local agent should draw the map.
  const shouldOfferMap = !flags['no-map'] && !process.env.CI;
  const agent = flags.map || shouldOfferMap ? await selectAgent(flags, null) : null;
  if (flags.map && !agent) fail('No agent was selected. Run this command in a terminal to choose one.');
  const draw = Boolean(agent) && (Boolean(flags.map) || shouldOfferMap);

  console.log(`Setting up a live map for ${bold(repoName)}…`);

  const res = await request(`${base}/api/projects/quickstart`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': `archdraw-live/${VERSION}` },
    body: JSON.stringify({ repoName }),
  });
  if (!res.ok) fail(res.body.error || `ArchDraw could not create the project (${res.status}).`);
  const { canvasId, agenticProjectId, workspaceId, token, watchPath, claimSecret } = res.body;
  if (!canvasId || !token || !watchPath) fail('ArchDraw returned an incomplete project. Try again in a minute.');

  const binding = {
    apiBase: base,
    canvasId,
    agenticProjectId,
    workspaceId,
    token,
    linkedAt: new Date().toISOString(),
    anonymous: true,
    watchUrl: `${base}${watchPath}`,
    ...(agent ? { mapper: agent } : {}),
    ...(claimSecret ? { claimSecret } : {}),
  };
  saveBinding(root, binding);
  ok(`Project created ${dim(`(link saved in ${bindingFilePath().replace(homedir(), '~')}, outside your repo)`)}`);
  connectHooks();
  const opened = flags['no-open'] ? false : openBrowser(liveUrl(binding));
  console.log('');
  if (draw) {
    console.log(dim(`${agent === 'codex' ? 'Codex' : 'Claude Code'} will read your code in read-only mode and draw the overview. The detailed map is drawn only when you ask for it.`));
    const mapped = await mapAll(agent, root, binding, flags);
    if (flags.map && !mapped) process.exitCode = 1;
  } else if (!flags['no-map'] && !process.env.CI) {
    console.log(dim(`The map is empty for now. Run ${bold('npx -y archdraw-live --map --agent codex')} or choose Claude Code with ${bold('--agent claude')}.`));
  }
  nextSteps(binding, opened);
}

/** npx reuses a cached copy, so ask the registry and re-launch on the newest release when this one is old. */
async function useLatest(args) {
  if (updateCheckDisabled()) return;
  const latest = await latestVersion();
  if (!latest || !isNewer(latest, VERSION)) return;
  console.log(dim(`Updating archdraw-live ${VERSION} → ${latest}…`));
  const status = runVersion(latest, args);
  if (status !== null) process.exit(status);
  warn(`Couldn't start ${latest}; continuing with ${VERSION}.`);
}

async function update() {
  const latest = await latestVersion({ timeoutMs: 8000 });
  if (!latest) fail("Couldn't reach the npm registry. Check your connection and try again.");
  if (!isNewer(latest, VERSION)) {
    ok(`archdraw-live ${VERSION} is the latest.`);
    return;
  }
  if (runVersion(latest, ['--version'], { stdio: 'ignore' }) !== 0) fail(`Couldn't download ${latest}. Try again in a minute.`);
  ok(`Updated ${VERSION} → ${latest}. The next ${bold('npx -y archdraw-live')} runs it.`);
}

function status() {
  const root = repoRoot(process.cwd());
  const binding = getBinding(root);
  if (!binding) {
    console.log(`${basename(root)} is not connected. Run ${bold('npx -y archdraw-live')} to set it up.`);
    process.exitCode = 1;
    return;
  }
  // The watch link without the claim secret: safe to paste or share.
  console.log(`${bold(basename(root))} → ${binding.anonymous && binding.watchUrl ? binding.watchUrl : liveUrl(binding)}`);
  console.log(dim(`connected ${binding.linkedAt}`));
}

function stop() {
  const root = repoRoot(process.cwd());
  const removed = removeBinding(root);
  console.log(removed
    ? `Disconnected ${bold(basename(root))}. Agent sessions here no longer report activity.`
    : `${basename(root)} was not connected.`);
}

const HELP = `${bold('archdraw-live')} ${VERSION} — watch your coding agents on a live map of your codebase

  npx -y archdraw-live              set up the live map and choose Claude Code or Codex to draw the overview
  npx -y archdraw-live --map        choose an installed agent to (re)draw the overview
  npx -y archdraw-live --map --agent codex   use Codex CLI directly
  npx -y archdraw-live --detail     draw the detailed map with the selected agent
  npx -y archdraw-live update       switch to the newest release (it also checks on every run)
  npx -y archdraw-live status       show this repository's live map link
  npx -y archdraw-live stop         disconnect this repository

Options: --api <url> (default ${DEFAULT_API}), --agent codex|claude, --query <text>, --no-open, --no-map
The chosen agent reads files locally and sends the diagram and component paths to ArchDraw. It never sends code.`;

const flags = parseArgs(process.argv.slice(2));
const [command] = flags._;
if (flags.help || command === 'help') console.log(HELP);
else if (flags.version) console.log(VERSION);
else if (command === 'status') status();
else if (command === 'stop') stop();
else if (command === 'update') await update();
else if (!command) {
  await useLatest(process.argv.slice(2));
  await setup(flags).catch((error) => fail(error instanceof Error ? error.message : String(error)));
} else {
  console.error(HELP);
  process.exit(2);
}
