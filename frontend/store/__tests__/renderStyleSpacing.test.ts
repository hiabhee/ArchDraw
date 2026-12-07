import type { Node } from 'reactflow';
import { afterEach, describe, expect, it } from 'vitest';
import { getEffectiveNodeDimensions } from '@/lib/diagram/nodes/shapeNodeDimensions';
import { spaceNodesForRenderStyle } from '@/lib/diagram/geometry/spaceNodesForRenderStyle';
import { useDiagramStore } from '../diagramStore';

const database = (id: string, x: number, y: number, parentNode?: string): Node => ({
  id, type: 'shapeNode', position: { x, y }, parentNode, width: 240, height: 80,
  data: { label: id === 'db' ? 'Project data' : 'Rate limits', shape: 'cylinder', cylinderAxis: 'vertical' },
});

const { canvases, activeCanvasId, diagramRenderStyle, iconMode } = useDiagramStore.getState();
afterEach(() => useDiagramStore.setState({ canvases, activeCanvasId, diagramRenderStyle, iconMode }));

describe('render-style spacing', () => {
  it('separates the Precision cylinders when switching styles in the editor', () => {
    const top = database('db', 0, 0);
    const bottom = database('redis', 0, 96);
    const remote = database('remote', 560, 320);
    const edges = [{ id: 'edge', source: top.id, target: bottom.id }];
    useDiagramStore.setState({
      diagramRenderStyle: 'studio-minimal', iconMode: 'off', activeCanvasId: 'spacing',
      canvases: [{ id: 'spacing', name: 'Spacing', nodes: [top, bottom, remote], edges }],
    });
    useDiagramStore.getState().setDiagramRenderStyle('precision');

    const { nodes, edges: currentEdges, past, diagramRenderStyle } = useDiagramStore.getState();
    expect(diagramRenderStyle).toBe('precision');
    expect(nodes[0]).toBe(top);
    expect(nodes[1].position).toEqual({ x: 0, y: getEffectiveNodeDimensions(top, 'precision', 'off').height + 8 });
    expect(nodes[1].data).toBe(bottom.data);
    expect(nodes[2]).toBe(remote);
    expect(currentEdges).toBe(edges);
    expect(past).toHaveLength(0);
  });

  it('expands nested groups and gives their external neighbours room', () => {
    const outer: Node = { id: 'outer', type: 'groupNode', position: { x: 0, y: 0 }, width: 420, height: 328, data: {} };
    const inner: Node = { id: 'inner', type: 'groupNode', parentNode: outer.id, position: { x: 28, y: 48 }, width: 320, height: 252, data: {} };
    const top = database('db', 28, 48, inner.id);
    const bottom = database('redis', 28, 144, inner.id);
    const outside = database('outside', 0, 340);
    const nodes = [outer, inner, top, bottom, outside];

    const [spacedOuter, spacedInner, spacedTop, spacedBottom, spacedOutside] = spaceNodesForRenderStyle(nodes, 'precision', 'off', 'studio-minimal');

    expect(spacedTop.position).toEqual(top.position);
    expect(spacedBottom.parentNode).toBe(inner.id);
    expect(spacedBottom.position).toEqual({ x: 28, y: 156 });
    expect(spacedInner.height).toBeGreaterThan(inner.height!);
    expect(spacedOuter.height).toBeGreaterThan(outer.height!);
    expect(spacedOutside.position.y).toBeGreaterThan(spacedOuter.height!);
  });

  it('makes horizontal room when switching from narrow cylinders to Studio cards', () => {
    const left = { ...database('db', 0, 0), data: { label: 'DB', shape: 'cylinder' } };
    const narrowWidth = getEffectiveNodeDimensions(left, 'precision', 'off').width;
    const right = database('redis', narrowWidth + 8, 0);
    const [spacedLeft, spacedRight] = spaceNodesForRenderStyle([left, right], 'studio-minimal', 'off', 'precision');

    expect(spacedLeft).toBe(left);
    expect(spacedRight.position).toEqual({ x: getEffectiveNodeDimensions(left, 'studio-minimal', 'off').width + 8, y: 0 });
    expect(spacedRight.position.x).toBeGreaterThan(right.position.x);
  });

  it('leaves an already clear layout and deliberately layered decoration in place', () => {
    const top = database('db', 0, 0);
    const bottom = database('redis', 0, 120);
    const panel: Node = { id: 'panel', type: 'decorNode', position: { x: -20, y: -12 }, width: 340, height: 260, data: {} };
    const nodes = [top, bottom, panel];
    expect(spaceNodesForRenderStyle(nodes, 'precision', 'off', 'studio-minimal')).toBe(nodes);
  });
});
