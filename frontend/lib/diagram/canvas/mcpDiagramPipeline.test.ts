import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { runMcpMermaidPipeline } from './mcpDiagramPipeline';
import { measureLayoutAesthetics } from '../pipeline-shared/layout/layoutAesthetics';

it('fits a long chain without changing topology or folding a locked direction', async () => {
  const text = 'graph LR\n' + Array.from({ length: 11 }, (_, i) => `n${i} --> n${i + 1}`).join('\n');
  const fixed = await runMcpMermaidPipeline(text, false);
  const auto = await runMcpMermaidPipeline(text, true);
  if (!fixed.success || !auto.success) throw new Error('Chain failed to lay out');
  expect(new Set(fixed.data.nodes.map(n => n.position.y)).size).toBe(1);
  const fit = (data: typeof fixed.data) => measureLayoutAesthetics(data.nodes, data.edges, data.direction === 'TD' ? 'TD' : 'LR').fitScale;
  expect(fit(auto.data)).toBeGreaterThan(2 * fit(fixed.data));
  expect(auto.data.edges.map(e => [e.source, e.target])).toEqual(fixed.data.edges.map(e => [e.source, e.target]));
  expect(auto.data.geometrySummary).toMatchObject({ hardViolations: 0, crossings: 0, criticalPathDisconnectCount: 0 });
});

it('levels folded lanes when one card wraps', async () => {
  const names = ['Commit', 'Lint', 'Unit tests', 'Build image', 'Scan', 'Sign image',
    'Registry', 'Staging', 'Integration tests', 'Approval', 'Production', 'Monitor'];
  const text = 'graph LR\n' + names.map((name, i) => `n${i}[${name}]`).join(' --> ');
  const result = await runMcpMermaidPipeline(text, true);
  if (!result.success) throw new Error('Release flow failed to lay out');
  expect(result.data.nodes).toHaveLength(names.length);
  expect(result.data.geometrySummary).toMatchObject({ bendCount: 0, crossings: 0, hardViolations: 0 });
});

it('spreads long grouped retrieval flows across both axes with visible card gaps', async () => {
  const text = readFileSync('../docs/mcp-review/retrieval.mmd', 'utf8');
  const result = await runMcpMermaidPipeline(text, true);
  if (!result.success) throw new Error('Retrieval layout failed');
  const { nodes, edges, geometrySummary } = result.data;
  expect(nodes).toHaveLength(20);
  expect(edges).toHaveLength(19);
  expect(geometrySummary).toMatchObject({ hardViolations: 0, labelCollisions: 0, crossings: 0 });
  const frames = nodes.filter(n => n.type === 'groupNode');
  const width = Math.max(...frames.map(n => n.position.x + n.width!)) - Math.min(...frames.map(n => n.position.x));
  const height = Math.max(...frames.map(n => n.position.y + n.height!)) - Math.min(...frames.map(n => n.position.y));
  expect(width / height).toBeGreaterThan(1);
  expect(width / height).toBeLessThan(3);
  for (const frame of frames) {
    const children = nodes.filter(n => n.parentNode === frame.id);
    for (const [i, a] of children.entries()) {
      for (const b of children.slice(i + 1)) {
        const gap = Math.max(b.position.x - a.position.x - a.width!, a.position.x - b.position.x - b.width!,
          b.position.y - a.position.y - a.height!, a.position.y - b.position.y - b.height!);
        expect(gap).toBeGreaterThanOrEqual(56);
      }
    }
  }
}, 30000);

it('leaves breathing room between rows and parallel branches in a flat preview', async () => {
  const result = await runMcpMermaidPipeline(`graph TD
    pdf[PDF loader] --> split[Split text] --> embed[Mini LM embeddings]
    embed -->|Store chunks| db[(Chroma DB)]
    q[User question] --> query[Mini LM query embedding] --> r[Retriever]
    r -->|Search| db
    q -->|Original question| prompt[Build prompt]
    r -->|Top 3 chunks| prompt
    prompt --> chat[Chat Groq] --> answer[Answer]`, false);
  if (!result.success) throw new Error('Preview layout failed');
  const { nodes, geometrySummary } = result.data;
  expect(geometrySummary).toMatchObject({ hardViolations: 0, labelCollisions: 0 });
  for (const [i, a] of nodes.entries()) {
    for (const b of nodes.slice(i + 1)) {
      const dx = Math.max(b.position.x - a.position.x - a.width!, a.position.x - b.position.x - b.width!);
      const dy = Math.max(b.position.y - a.position.y - a.height!, a.position.y - b.position.y - b.height!);
      if (dx < 0) expect(dy).toBeGreaterThanOrEqual(64);
      if (dy < 0) expect(dx).toBeGreaterThanOrEqual(80);
    }
  }
});
