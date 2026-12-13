import type { Edge, Node } from 'reactflow';
import { describe, expect, it } from 'vitest';
import { computeDiagramGeometryPlan, findNodeCollisions } from '../geometry/diagramGeometry';
import { recoverMcpLayout } from './recoverMcpLayout';

const studio = { renderStyleId: 'studio-minimal', iconMode: 'all' } as const;
const defaultStudio = { renderStyleId: 'studio-minimal', iconMode: 'off' } as const;

describe('opening a saved Studio diagram', () => {
  it('expands stale MCP group bounds around children before the no-collision fast path', async () => {
    const nodes: Node[] = [
      {
        id: 'context', type: 'groupNode', position: { x: 50, y: 100 }, width: 320, height: 260,
        data: { label: 'Context for this turn', groupLabel: 'Context for this turn', isGroup: true },
      },
      {
        id: 'prompt_cache', type: 'systemNode', position: { x: 28, y: -50 }, width: 240, height: 80,
        parentNode: 'context', data: { label: 'Prompt Cache: reuse stable prefix' },
      },
    ];

    const recovered = await recoverMcpLayout(nodes, [], 'TD');
    const group = recovered.nodes.find(node => node.id === 'context')!;
    const child = recovered.nodes.find(node => node.id === 'prompt_cache')!;
    const groupHeight = group.height ?? 0;

    expect(group.position.y).toBeLessThan(100);
    expect(child.position.y).toBeGreaterThanOrEqual(48);
    expect(child.position.y + 80).toBeLessThanOrEqual(groupHeight - 28);
  });

  it('repairs the overlapping family-tree layout and routes each generation top down', async () => {
    // Positions from the reported canvas. The saved widths are the old card widths.
    const nodes: Node[] = [
      ['key', 52, 29, 'Family Tree of Chhatrapati Shivaji Maharaj', 'Solid arrows show descent. Dashed arrows show marriages.'],
      ['parents', 468, 66, 'Shahaji Bhosale and Jijabai', 'Parents'],
      ['shivaji', 460, 144, 'Chhatrapati Shivaji Maharaj'],
      ['saibai', 146, 239, 'Saibai', 'Wife of Shivaji Maharaj'],
      ['soyarabai', 476, 239, 'Soyarabai', 'Wife of Shivaji Maharaj'],
      ['sakvarbai', 668, 239, 'Sakvarbai', 'Wife of Shivaji Maharaj'],
      ['sagunabai', 834, 239, 'Sagunabai', 'Wife of Shivaji Maharaj'],
      ['other', 1004, 239, 'Other wives', 'Putalabai, Kashibai, Lakshmibai, Gunwantabai'],
      ['sambhaji', 42, 335, 'Sambhaji Maharaj and Yesubai', 'Son and daughter-in-law'],
      ['daughters', 241, 335, 'Sakhubai, Ranubai, Ambikabai', 'Daughters'],
      ['rajaram', 450, 335, 'Rajaram Maharaj', 'Son'],
      ['dipabai', 626, 335, 'Dipabai', 'Daughter'],
      ['kamalabai', 812, 335, 'Kamalabai', 'Daughter'],
      ['rajkunvarbai', 984, 335, 'Rajkunvarbai', 'Daughter'],
      ['tarabai', 385, 427, 'Rajaram Maharaj and Tarabai', 'Marriage'],
      ['rajasbai', 561, 427, 'Rajaram Maharaj and Rajasbai', 'Marriage'],
      ['shahu', 47, 519, 'Shahu I of Satara', 'Grandson'],
      ['bhavanibai', 213, 519, 'Bhavanibai', 'Granddaughter'],
      ['shivaji2', 389, 519, 'Shivaji II of Kolhapur', 'Grandson'],
      ['sambhaji2', 567, 519, 'Sambhaji II of Kolhapur', 'Grandson'],
    ].map(([id, x, y, label, subtitle]) => ({
      id: String(id), type: 'systemNode', width: 240, height: 80,
      position: { x: Number(x) / 0.64, y: Number(y) / 0.64 }, data: { label, subtitle },
    }));
    const relationships = {
      parents: ['shivaji'], shivaji: ['saibai', 'soyarabai', 'sakvarbai', 'sagunabai', 'other'],
      saibai: ['sambhaji', 'daughters'], soyarabai: ['rajaram', 'dipabai'], sakvarbai: ['kamalabai'],
      sagunabai: ['rajkunvarbai'], sambhaji: ['shahu', 'bhavanibai'], rajaram: ['tarabai', 'rajasbai'],
      tarabai: ['shivaji2'], rajasbai: ['sambhaji2'],
    };
    const edges: Edge[] = Object.entries(relationships).flatMap(([source, targets]) => targets.map(target => ({
      id: target, source, target, type: 'simpleFloating',
      data: { edgeVariant: source === 'shivaji' || source === 'rajaram' ? 'dashed' : 'solid' },
    })));

    expect(findNodeCollisions(nodes, studio).length).toBeGreaterThan(5);
    const recovered = await recoverMcpLayout(nodes, edges);
    expect(recovered.direction).toBe('TD');
    expect(recovered.nodes.map(node => node.id).sort()).toEqual(nodes.map(node => node.id).sort());
    expect(findNodeCollisions(recovered.nodes, defaultStudio)).toEqual([]);
    const plan = computeDiagramGeometryPlan(recovered.nodes, edges, { ...defaultStudio, direction: 'TD' });
    expect(plan.violations.filter(issue => issue.severity === 'hard')).toEqual([]);
    expect(plan.quality.crossings).toBe(0);
    const fan = relationships.shivaji.map(id => plan.routes.get(id)!);
    expect(fan.map(route => [route.sourcePosition, route.targetPosition])).toEqual(fan.map(() => ['bottom', 'top']));
    expect(fan.filter(route => route.waypoints.length > 2).every(route => route.renderedPath.commands.some(command => command.kind === 'arc'))).toBe(true);
    expect((await recoverMcpLayout(recovered.nodes, edges, 'TD')).nodes).toBe(recovered.nodes);
  });
});

it('repairs a saved row that only overlaps when the widget displays icons', async () => {
  const nodes = ['Build prompt', 'LLM', 'Grounded answer'].map((label, i) => ({
    id: String(i), type: 'shapeNode', width: 240, height: 80,
    position: { x: i * 270, y: 0 }, data: { label },
  }));
  const edges = [{ id: 'a', source: '0', target: '1' }, { id: 'b', source: '1', target: '2' }];
  expect(findNodeCollisions(nodes, defaultStudio)).toEqual([]);
  expect(findNodeCollisions(nodes, studio)).toHaveLength(2);
  const recovered = await recoverMcpLayout(nodes, edges, 'LR');
  expect(findNodeCollisions(recovered.nodes, studio)).toEqual([]);
  expect((await recoverMcpLayout(nodes, edges, 'LR', 'off')).nodes).toBe(nodes);
});

it('repairs a frame covering an unrelated card even when its children are clear', async () => {
  const nodes: Node[] = [
    { id: 'g', type: 'groupNode', width: 580, height: 220, position: { x: 0, y: 0 }, data: { isGroup: true, label: 'Services' } },
    { id: 'a', type: 'shapeNode', parentNode: 'g', position: { x: 28, y: 48 }, data: { label: 'API' } },
    { id: 'b', type: 'shapeNode', position: { x: 410, y: 48 }, data: { label: 'Client' } },
  ];
  const edges = [{ id: 'call', source: 'b', target: 'a' }];
  expect(findNodeCollisions(nodes, studio)).toEqual([]);
  const { prepareMcpResult } = await import('./recoverMcpLayout');
  const result = await prepareMcpResult(nodes, edges, 'LR');
  expect(result.collisions).toEqual([]);
  const frame = result.nodes.find(n => n.id === 'g')!;
  const client = result.nodes.find(n => n.id === 'b')!;
  expect(client.position.x + 300).toBeLessThanOrEqual(frame.position.x);
});
