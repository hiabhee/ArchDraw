import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('./archdraw-live.mjs', import.meta.url));

async function runSetup(projectStatus, { quickstartStatus = 201, explicitApi = true, detail = false } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'archdraw-live-reinit-')));
  const home = join(root, 'home');
  const archdrawHome = join(home, '.archdraw');
  const repo = join(root, 'repo');
  const fixtureBin = join(root, 'bin');
  mkdirSync(archdrawHome, { recursive: true });
  mkdirSync(repo);
  mkdirSync(fixtureBin);
  writeFileSync(join(fixtureBin, process.platform === 'win32' ? 'codex.cmd' : 'codex'),
    process.platform === 'win32' ? '@exit /b 1\n' : '#!/bin/sh\nexit 1\n', { mode: 0o700 });
  execFileSync('git', ['init', '-q'], { cwd: repo });
  let quickstarts = 0;
  const server = createServer((request, response) => {
    response.setHeader('content-type', 'application/json');
    if (request.url === '/api/live/watch-token') {
      if (projectStatus === 0) {
        request.socket.destroy();
        return;
      }
      response.statusCode = projectStatus;
      response.end(JSON.stringify(projectStatus === 200 ? { canvasId: 'old-canvas' } : { error: 'This live project link is invalid or was stopped.' }));
      return;
    }
    if (request.url === '/api/projects/quickstart' && request.method === 'POST') {
      quickstarts++;
      response.statusCode = quickstartStatus;
      response.end(JSON.stringify({
        canvasId: 'new-canvas', agenticProjectId: 'new-project', workspaceId: 'new-workspace',
        token: 'adp_newtoken', watchPath: '/live/new-watch-token', claimSecret: 'new-claim',
      }));
      return;
    }
    if (request.url === '/api/projects/old-canvas/diagram?format=mermaid') {
      response.statusCode = 503;
      response.end(JSON.stringify({ error: 'Overview unavailable' }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const api = `http://127.0.0.1:${server.address().port}`;
  const preload = join(root, 'local-fetch-only.cjs');
  writeFileSync(preload, `
    const fetch = globalThis.fetch;
    globalThis.fetch = (url, ...args) => {
      if (new URL(url).origin !== ${JSON.stringify(api)}) throw new Error('Unexpected external request');
      return fetch(url, ...args);
    };
  `);
  writeFileSync(join(archdrawHome, 'projects.json'), JSON.stringify({ version: 1, projects: {
    [repo]: {
      apiBase: api, canvasId: 'old-canvas', agenticProjectId: 'old-project', workspaceId: 'old-workspace',
      token: 'adp_oldtoken', linkedAt: '2026-01-01T00:00:00.000Z', anonymous: true,
      watchUrl: `${api}/live/watch-token`, claimSecret: 'old-claim',
    },
  } }));

  try {
    const result = await new Promise((resolve, reject) => {
      const args = [CLI, '--no-open', '--no-map'];
      if (explicitApi) args.push('--api', api);
      if (detail) args.push('--detail', '--agent', 'codex');
      const child = spawn(process.execPath, ['--require', preload, ...args], {
        cwd: repo,
        env: { ...process.env, PATH: `${fixtureBin}${delimiter}${process.env.PATH}`, ARCHDRAW_API: '', ARCHDRAW_HOME: archdrawHome, CODEX_HOME: join(home, '.codex'), CLAUDE_CONFIG_DIR: join(home, '.claude'), ARCHDRAW_NO_UPDATE_CHECK: '1', CI: '1' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk) => { stdout += chunk; });
      child.stderr.on('data', (chunk) => { stderr += chunk; });
      child.on('error', reject);
      child.on('close', (code) => resolve({ code, stdout, stderr }));
    });
    const saved = JSON.parse(readFileSync(join(archdrawHome, 'projects.json'), 'utf8')).projects[repo];
    return { ...result, saved, quickstarts };
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    rmSync(root, { recursive: true, force: true });
  }
}

test('recreates a checkout project after its saved live project was deleted', async () => {
  const result = await runSetup(404, { explicitApi: false });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /saved ArchDraw project was deleted or stopped/i);
  assert.equal(result.quickstarts, 1);
  assert.equal(result.saved.canvasId, 'new-canvas');
  assert.equal(result.saved.token, 'adp_newtoken');
});

test('keeps the existing project when its watch link is still active', async () => {
  const result = await runSetup(200);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /already connected/i);
  assert.equal(result.quickstarts, 0);
  assert.equal(result.saved.canvasId, 'old-canvas');
});

test('keeps the binding when the saved server cannot be reached', async () => {
  const result = await runSetup(0, { explicitApi: false });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /couldn't reach the saved ArchDraw server/i);
  assert.equal(result.quickstarts, 0);
  assert.equal(result.saved.canvasId, 'old-canvas');
});

test('keeps the old binding until the replacement project is created', async () => {
  const result = await runSetup(404, { quickstartStatus: 503 });
  assert.equal(result.code, 1);
  assert.equal(result.quickstarts, 1);
  assert.equal(result.saved.claimSecret, 'old-claim');
});

test('exits with an error when the detailed map could not be generated', async () => {
  const result = await runSetup(200, { detail: true });
  assert.equal(result.code, 1);
  assert.match(result.stdout, /overview unavailable/i);
  assert.equal(result.saved.canvasId, 'old-canvas');
});
