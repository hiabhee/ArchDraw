import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { chooseAgent } from './agentChoice.mjs';

test('offers installed agents and the user can choose Codex', async () => {
  const input = new PassThrough();
  input.isTTY = true;
  const output = new PassThrough();
  output.isTTY = true;
  let transcript = '';
  output.on('data', (chunk) => { transcript += chunk; });
  const choice = chooseAgent(['claude', 'codex'], 'claude', { input, output });
  input.write('1\n');
  assert.equal(await choice, 'codex');
  assert.match(transcript, /Codex/);
  assert.match(transcript, /Claude Code/);
  input.destroy();
  output.destroy();
});

test('uses the available agent as the default and allows skipping', async () => {
  const input = new PassThrough();
  input.isTTY = true;
  const output = new PassThrough();
  output.isTTY = true;
  const choice = chooseAgent(['codex'], null, { input, output });
  input.write('2\n');
  assert.equal(await choice, null);
  input.destroy();
  output.destroy();
});
