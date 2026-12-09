import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { readNodeContent } from '@hiabhee/archdraw-mcp-server/node-content';
import { CanvasHostProvider } from '@/lib/diagram/canvas/CanvasHostContext';
import { useDiagramStore } from '@/store/diagramStore';
import { RichNode } from '../RichNode';

vi.mock('../NodeHandles', () => ({ NodeHandles: () => null }));
vi.mock('../LiveActivityBadge', () => ({ LiveActivityBadge: () => null }));

it('edits one block inline and opens compact or expanded views of the same content', () => {
  const original = useDiagramStore.getState();
  const openNodeContent = vi.fn();
  useDiagramStore.setState({ activeCanvasId: 'rich-test', canvases: [{
    id: 'rich-test', name: 'Test', edges: [], nodes: [{ id: 'node', position: { x: 0, y: 0 }, type: 'shapeNode', data: {
      label: 'API', content: [{ id: 'notes', kind: 'text', text: 'Original note' }, { id: 'sample', kind: 'code', text: 'GET /health' }],
    } }],
  }] });
  function NodeInEditor() {
    const node = useDiagramStore((state) => state.nodes[0]);
    return <CanvasHostProvider value={{ readOnly: false, openNodeContent }}>
      <RichNode id={node.id} data={node.data} blocks={readNodeContent(node.data.content)} selected />
    </CanvasHostProvider>;
  }
  try {
    render(<NodeInEditor />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit text block 1' }));
    const field = screen.getByRole('textbox', { name: 'Edit text block 1' });
    fireEvent.change(field, { target: { value: 'Updated note' } });
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true });
    expect(screen.getByText('Updated note')).toBeVisible();
    const afterEdit = useDiagramStore.getState().nodes[0];
    expect(afterEdit.data.content[0].id).toBe('notes');
    fireEvent.click(screen.getByRole('button', { name: 'Compact node' }));
    expect(screen.getByText('2 blocks')).toBeVisible();
    expect(screen.queryByText('GET /health')).toBeNull();
    expect(useDiagramStore.getState().nodes[0]).toMatchObject({ width: 240, height: 112, data: { content: afterEdit.data.content } });
    fireEvent.click(screen.getByRole('button', { name: 'Open node' }));
    expect(openNodeContent).toHaveBeenCalledWith('node');
    fireEvent.click(screen.getByRole('button', { name: 'Expand node' }));
    expect(screen.getByText('GET /health')).toBeVisible();
  } finally {
    cleanup();
    useDiagramStore.setState({ activeCanvasId: original.activeCanvasId, canvases: original.canvases, past: original.past, future: original.future });
  }
});
