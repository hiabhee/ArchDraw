import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installCodexHooks } from './codexHooks.mjs';

test('installs stable Codex hooks alongside existing hooks in CODEX_HOME', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'archdraw-codex-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = { CODEX_HOME: dir, ARCHDRAW_HOME: join(dir, 'archdraw') };
  const path = join(dir, 'hooks.json');
  const existing = { description: 'Local hooks', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] } };
  writeFileSync(path, JSON.stringify(existing));

  assert.equal(installCodexHooks(env).status, 'installed');
  const added = readFileSync(path, 'utf8');
  assert.equal(installCodexHooks(env).status, 'installed');
  assert.equal(readFileSync(path, 'utf8'), added);
  assert.deepEqual(JSON.parse(readFileSync(`${path}.archdraw-backup`, 'utf8')), existing);
  const config = JSON.parse(added);
  assert.equal(config.description, existing.description);
  assert.deepEqual(config.hooks.Stop[0], existing.hooks.Stop[0]);
  assert.equal(config.hooks.Stop.length, 2);
  assert.match(config.hooks.PermissionRequest[0].hooks[0].command, / hook codex$/);
  assert.equal(config.hooks.PostToolUse[0].matcher, '^(Bash|apply_patch)$');
  assert.ok(existsSync(join(env.ARCHDRAW_HOME, 'hooks', 'archdraw-project.mjs')));

  writeFileSync(path, '{bad');
  assert.equal(installCodexHooks(env).status, 'error');
  assert.equal(readFileSync(path, 'utf8'), '{bad');
});
