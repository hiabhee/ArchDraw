import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { NodeContentDialog } from './NodeContentDialog';
import { useDiagramStore } from '@/store/diagramStore';
import type { NodeContentBlock } from '@hiabhee/archdraw-mcp-server/node-content';

afterEach(cleanup);

it('edits text, adds an image URL, and commits the blocks together', () => {
  const original = useDiagramStore.getState();
  useDiagramStore.setState({
    activeCanvasId: 'rich-test',
    canvases: [{ id: 'rich-test', name: 'Test', edges: [], nodes: [{
      id: 'api', type: 'shapeNode', position: { x: 0, y: 0 },
      data: { label: 'API', content: [{ kind: 'text', text: 'Retry on failure' }] },
    }] }],
  });
  try {
    const save = vi.fn((_content: NodeContentBlock[]) => true);
    const close = vi.fn();
    render(<NodeContentDialog nodeId="api" onClose={close} save={save} />);
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.change(dialog.getByRole('textbox', { name: 'Text 1' }), { target: { value: 'Retry twice.\nThen report the error.' } });
    fireEvent.change(dialog.getByRole('combobox', { name: 'Content type' }), { target: { value: 'image' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Add block' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Save content' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('Check block 2');
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(dialog.getByRole('textbox', { name: 'URL 2' }), { target: { value: 'https://example.com/retry.gif' } });
    fireEvent.change(dialog.getByRole('textbox', { name: 'Label 2' }), { target: { value: 'Retry flow' } });
    fireEvent.change(dialog.getByRole('slider', { name: /Image height/ }), { target: { value: '192' } });
    const dragData = new Map<string, string>();
    const dataTransfer = { setData: (key: string, value: string) => dragData.set(key, value), getData: (key: string) => dragData.get(key) ?? '' };
    fireEvent.dragStart(dialog.getAllByTitle('Drag to reorder')[1], { dataTransfer });
    fireEvent.drop(dialog.getByRole('textbox', { name: 'Text 1' }).closest('fieldset')!, { dataTransfer });
    fireEvent.click(dialog.getByRole('button', { name: 'Move block 2 up' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Move block 1 down' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Duplicate block 2' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Save content' }));
    expect(save).toHaveBeenCalledWith([
      { id: expect.any(String), kind: 'image', src: 'https://example.com/retry.gif', label: 'Retry flow', height: 192 },
      { id: 'block-1', kind: 'text', text: 'Retry twice.\nThen report the error.' },
      { id: expect.any(String), kind: 'text', text: 'Retry twice.\nThen report the error.' },
    ]);
    expect(new Set(save.mock.calls[0][0].map((block) => block.id)).size).toBe(3);
    expect(close).toHaveBeenCalledOnce();
  } finally {
    cleanup();
    useDiagramStore.setState({ activeCanvasId: original.activeCanvasId, canvases: original.canvases });
  }
});
