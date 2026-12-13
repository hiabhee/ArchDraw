import { act, cleanup, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { NodeChange } from 'reactflow';
import { usePreviewHistory } from './usePreviewHistory';

afterEach(cleanup);

const initial = ['a', 'b'].map(id => ({ id, data: {}, position: { x: 0, y: 0 } }));
const move = (id: string, x: number, dragging: boolean): NodeChange =>
  ({ id, type: 'position', position: { x, y: 0 }, dragging });

it('treats a multi-node drag as one move and keeps measurement and selection out of history', () => {
  const clear = vi.fn();
  const { result } = renderHook(() => usePreviewHistory(initial, true, clear));
  const change = (...changes: NodeChange[]) => act(() => result.current.onNodesChange(changes));
  change(move('a', 5, true), move('b', 5, true));
  change(move('a', 12, true), move('b', 12, true));
  change(move('a', 12, false), move('b', 12, false));
  change({ id: 'a', type: 'select', selected: true },
    { id: 'a', type: 'dimensions', dimensions: { width: 300, height: 80 } });
  fireEvent.keyDown(window, { key: 'z', metaKey: true });
  expect(result.current.nodes.map(n => n.position.x)).toEqual([0, 0]);
  expect(result.current.nodes[0]).toMatchObject({ width: 300, selected: true });
  expect(result.current.canUndo).toBe(false);
  expect(clear).toHaveBeenCalled();
  fireEvent.keyDown(window, { key: 'Z', metaKey: true, shiftKey: true });
  expect(result.current.nodes.map(n => n.position.x)).toEqual([12, 12]);
  act(result.current.undo);
  change(move('a', 3, false));
  expect(result.current.canRedo).toBe(false);
  fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
  fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
  expect(result.current.nodes[0].position.x).toBe(3);
});

it('leaves browser shortcuts alone on view-only shares', () => {
  renderHook(() => usePreviewHistory(initial, false, vi.fn()));
  expect(fireEvent.keyDown(window, { key: 'z', ctrlKey: true })).toBe(true);
});
