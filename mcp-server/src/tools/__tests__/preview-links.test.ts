import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatPreviewLinks, publishedPreviewLinks } from '../../lib/preview-links.js';
import { GenerateDiagramInputSchema } from '../../lib/schema.js';

const API = 'https://archdraw.test';
const MERMAID = 'graph LR\n  Web[Web App] --> API[API]\n  API --> DB[("Postgres")]';
const previewBody = {
  nodes: [
    { id: 'Web', type: 'shapeNode', position: { x: 0, y: 0 }, data: { label: 'Web App' } },
    { id: 'API', type: 'shapeNode', position: { x: 300, y: 0 }, data: { label: 'API' } },
  ],
  edges: [{ id: 'e1', source: 'Web', target: 'API' }],
  warnings: [],
};

function json(body: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => body, text: async () => JSON.stringify(body) } as unknown as Response;
}

describe('formatPreviewLinks', () => {
  it('uses the same style and layout direction in preview and edit URLs', () => {
    const { shareUrl, diagramUrl } = publishedPreviewLinks(API, 's1', 'studio-metallic', 'TD');
    expect(new URL(shareUrl).searchParams.get('style')).toBe('studio-metallic');
    expect(new URL(diagramUrl).searchParams.get('style')).toBe('studio-metallic');
    expect(new URL(diagramUrl).searchParams.get('direction')).toBe('TD');
  });

  it('puts the preview and open-in-ArchDraw links first with an instruction to show them', () => {
    const text = formatPreviewLinks({ shareUrl: `${API}/share/s1`, diagramUrl: `${API}/editor?session=s1` });
    expect(text.split('\n')[0]).toMatch(/Show these links to the user/);
    expect(text).toContain(`Preview: ${API}/share/s1`);
    expect(text).toContain(`Open in ArchDraw: ${API}/editor?session=s1`);
  });

  it('keeps the preview and open links without an image URL or Markdown image', () => {
    const text = formatPreviewLinks({ shareUrl: `${API}/share/s1`, diagramUrl: `${API}/editor?session=s1` });
    expect(text).toContain(`${API}/share/s1`);
    expect(text).toContain(`Open in ArchDraw: ${API}/editor?session=s1`);
    expect(text).not.toContain('/api/diagram/image/');
    expect(text).not.toContain('![');
  });

  it('explains private (publish:false) and failed-link cases instead of staying silent', () => {
    expect(formatPreviewLinks({ privateByRequest: true })).toMatch(/publish:false/);
    expect(formatPreviewLinks({ linkError: 'HTTP 500' })).toMatch(/No preview link could be created: HTTP 500/);
  });
});

describe('generate_diagram preview links', () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.API_BASE_URL = API;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.API_BASE_URL;
  });

  it('defaults publish to true so the link comes back in the same response', () => {
    expect(GenerateDiagramInputSchema.parse({ mermaid: MERMAID }).publish).toBe(true);
  });

  it('returns preview + edit URLs from a single generate call', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(previewBody))
      .mockResolvedValueOnce(json({ sessionId: 's1', updateToken: 't1' }));
    vi.stubGlobal('fetch', fetchMock);
    const { generateDiagram } = await import('../generate-diagram.js');

    const result = await generateDiagram(GenerateDiagramInputSchema.parse({ mermaid: MERMAID }));
    expect(result.success).toBe(true);
    expect(result.shareUrl).toBe(`${API}/share/s1`);
    expect(result.diagramUrl).toBe(`${API}/editor?session=s1`);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [preview, save] = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
    expect(preview).toMatchObject({
      layout: { autoDirection: true },
      previewStyle: 'studio',
      previewTheme: 'dark',
      previewSurface: 'canvas',
    });
    expect(save).toMatchObject({ nodes: previewBody.nodes, edges: previewBody.edges, publish: true });
    expect(save.mermaid).toBeUndefined();
  });

  it('falls back to publishing Mermaid if the API rejects the generated graph', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(previewBody))
      .mockResolvedValueOnce(json({ error: 'The canvas is too large.' }, false, 400))
      .mockResolvedValueOnce(json({ sessionId: 's1', updateToken: 't1' }));
    vi.stubGlobal('fetch', fetchMock);
    const { generateDiagram } = await import('../generate-diagram.js');

    const result = await generateDiagram(GenerateDiagramInputSchema.parse({ mermaid: MERMAID }));

    expect(result.shareUrl).toBe(`${API}/share/s1`);
    const fallback = JSON.parse(fetchMock.mock.calls[2][1].body);
    expect(fallback).toMatchObject({ mermaid: MERMAID, layout: { autoDirection: true }, publish: true });
  });

  it('sends structured groups, subtitles, shapes and connection labels to the layout pipeline', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json(previewBody));
    vi.stubGlobal('fetch', fetchMock);
    const { generateDiagram } = await import('../generate-diagram.js');

    const result = await generateDiagram(GenerateDiagramInputSchema.parse({
      publish: false,
      direction: 'DOWN',
      nodes: [
        { id: 'api', label: 'API Gateway', subtitle: 'NGINX', tier: 'edge', shape: 'hexagon', parentId: 'web' },
        { id: 'web', label: 'Web tier', subtitle: '', tier: 'edge', isGroup: true },
        { id: 'worker', label: 'Worker', subtitle: 'Processes orders', tier: 'async' },
      ],
      edges: [{ source: 'api', target: 'worker', label: 'Order | created', communicationType: 'event' }],
    }));

    expect(result.success).toBe(true);
    const { mermaid, layout } = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(layout.autoDirection).toBe(false);
    expect(mermaid).toBe([
      'graph TD',
      '  subgraph web["Web tier"]',
      '  api{{"API Gateway<br/>NGINX"}}',
      '  end',
      '  worker["Worker<br/>Processes orders"]',
      '  api -.->|"Order | created"| worker',
    ].join('\n'));
  });

  it('still returns the diagram when saving the preview fails', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(json(previewBody))
      .mockResolvedValueOnce(json({ error: 'db down' }, false, 500)));
    const { generateDiagram } = await import('../generate-diagram.js');

    const result = await generateDiagram(GenerateDiagramInputSchema.parse({ mermaid: MERMAID }));
    expect(result.success).toBe(true);
    expect(result.nodes.length).toBeGreaterThan(0);
    expect(result.shareUrl).toBeUndefined();
    expect(result.linkError).toMatch(/HTTP 500/);
  });

  it('creates no link when the user opts out with publish:false', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json(previewBody));
    vi.stubGlobal('fetch', fetchMock);
    const { generateDiagram } = await import('../generate-diagram.js');

    const result = await generateDiagram(GenerateDiagramInputSchema.parse({ mermaid: MERMAID, publish: false }));
    expect(result.success).toBe(true);
    expect(result.shareUrl).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
