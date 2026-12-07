import { spawn } from 'node:child_process';
import { mapAndCheck } from './mapWithClaude.mjs';

export const CODEX_ARGS = ['exec', '--json', '--sandbox', 'read-only', '--ephemeral', '--skip-git-repo-check', '--color', 'never'];
export const CODEX_TIMEOUT_MS = 8 * 60 * 1000;

function lastMessage(output) {
  const messages = [];
  for (const line of output.split('\n')) {
    try {
      const event = JSON.parse(line);
      if (event.type === 'item.completed' && event.item?.type === 'agent_message') messages.push(event.item.text);
    } catch {
      // Codex can print a one-line startup notice before its JSONL events.
    }
  }
  return messages.at(-1) ?? '';
}

export function runCodexMapping(root, prompt, { onTick, timeoutMs = CODEX_TIMEOUT_MS, command = 'codex' } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, [...CODEX_ARGS, prompt], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    } catch {
      resolve({ ok: false, reason: 'Codex could not be started.' });
      return;
    }
    const stop = (signal) => {
      try { process.kill(-child.pid, signal); } catch { child.kill(signal); }
    };
    let out = '';
    let err = '';
    const started = Date.now();
    const ticker = setInterval(() => onTick?.(Math.round((Date.now() - started) / 1000)), 1000);
    let timedOut = false;
    let killer;
    const timer = setTimeout(() => {
      timedOut = true;
      stop('SIGTERM');
      killer = setTimeout(() => stop('SIGKILL'), 5000);
    }, timeoutMs);
    const done = (result) => {
      clearInterval(ticker);
      clearTimeout(timer);
      clearTimeout(killer);
      resolve(result);
    };
    child.stdout.on('data', (data) => { out += data; });
    child.stderr.on('data', (data) => { err += data; });
    child.on('error', () => done({ ok: false, reason: 'Codex CLI is not installed. Install Codex CLI and sign in, then run `npx -y archdraw-live --map --agent codex`.' }));
    child.on('close', (code, signal) => {
      if (signal || timedOut) done({ ok: false, reason: 'Codex took too long; kept the quick map.' });
      else if (code !== 0) done({ ok: false, reason: (err.trim().split('\n').pop() || out.trim().split('\n').pop() || `Codex exited with code ${code}`).slice(0, 300) });
      else {
        const text = lastMessage(out);
        done(text ? { ok: true, text } : { ok: false, reason: 'Codex finished without returning a map. Try `npx -y archdraw-live --map --agent codex` again.' });
      }
    });
  });
}

export async function mapWithCodex(root, prompt, files, options = {}) {
  return mapAndCheck(root, prompt, files, { ...options, run: runCodexMapping });
}
