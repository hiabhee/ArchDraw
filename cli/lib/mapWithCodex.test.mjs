import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CODEX_ARGS, runCodexMapping } from './mapWithCodex.mjs';

test('runs Codex in read-only mode and extracts its final JSONL message', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fake-codex-'));
  const fake = join(dir, 'codex');
  writeFileSync(fake, `#!/usr/bin/env node\nconst args = process.argv.slice(2);\nprocess.stdout.write(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:JSON.stringify({args,cwd:process.cwd()})}})+'\\n');\n`);
  chmodSync(fake, 0o755);
  const result = await runCodexMapping(dir, 'draw it', { command: fake });
  assert.equal(result.ok, true);
  const payload = JSON.parse(result.text);
  assert.deepEqual(payload.args.slice(0, CODEX_ARGS.length), CODEX_ARGS);
  assert.equal(payload.args.at(-1), 'draw it');
  assert.equal(payload.cwd, realpathSync(dir));
  assert.ok(CODEX_ARGS.includes('read-only'));
});

test('reports Codex errors when it exits unsuccessfully', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'failed-codex-'));
  const fake = join(dir, 'codex');
  writeFileSync(fake, `#!/usr/bin/env node\nconsole.error('Codex authentication is required.');\nprocess.exit(1);\n`);
  chmodSync(fake, 0o755);
  const result = await runCodexMapping(dir, 'draw it', { command: fake });
  assert.equal(result.ok, false);
  assert.match(result.reason, /Codex authentication is required/);
});
