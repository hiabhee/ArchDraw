import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installCodexHooks } from './codexHooks.mjs';

test('installs Codex activity hooks without replacing existing hooks', () => {
  const home = mkdtempSync(join(tmpdir(), 'archdraw-codex-'));
  const codexHome = join(home, '.codex');
  const archdrawHome = join(home, '.archdraw');
  const result = installCodexHooks({ CODEX_HOME: codexHome, ARCHDRAW_HOME: archdrawHome });
  assert.equal(result.status, 'installed');
  const settings = JSON.parse(readFileSync(result.path, 'utf8'));
  assert.equal(settings.hooks.SessionStart[0].hooks[0].command.endsWith(' hook codex'), true);
  assert.equal(settings.hooks.PostToolUse[0].matcher, '^(Bash|apply_patch)$');
  assert.equal(readFileSync(join(archdrawHome, 'hooks', 'archdraw-project.mjs'), 'utf8').includes("agent === 'codex'"), true);
});
