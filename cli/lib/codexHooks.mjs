import { homedir } from 'node:os';
import { join } from 'node:path';
import { installScript, readSettings, withArchdrawHooks, writeSettings } from './claudeHooks.mjs';

const CODEX_EVENTS = [
  ['SessionStart', 'startup|resume'],
  ['UserPromptSubmit', null],
  ['PreToolUse', '^Bash$'],
  ['PostToolUse', '^(Bash|apply_patch)$'],
  ['PermissionRequest', null],
  ['Stop', null],
  ['Interrupt', null, 3],
  ['SessionEnd', null, 3],
];

export function installCodexHooks(env = process.env) {
  const path = join(env.CODEX_HOME || join(homedir(), '.codex'), 'hooks.json');
  try {
    const settings = readSettings(path);
    const script = installScript(env);
    const quotedPath = process.platform === 'win32'
      ? `"${script}"`
      : "'" + script.replaceAll("'", "'\\''") + "'";
    const next = withArchdrawHooks(settings, `node ${quotedPath} hook codex`, CODEX_EVENTS);
    if (JSON.stringify(next) !== JSON.stringify(settings)) writeSettings(path, next);
    return { status: 'installed', path };
  } catch {
    return { status: 'error', path, message: `Could not install Codex hooks in ${path}. Check that the file is valid JSON and writable, then rerun setup.` };
  }
}
