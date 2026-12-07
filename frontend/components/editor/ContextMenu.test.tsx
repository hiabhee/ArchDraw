import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ReactFlow, { ReactFlowProvider, useViewport } from 'reactflow';
import { expect, it, vi } from 'vitest';
import { ContextMenu } from './ContextMenu';

function ZoomLevel() {
  const { zoom } = useViewport();
  return <output aria-label="Canvas zoom">{zoom}</output>;
}

it('updates the React Flow viewport and respects its zoom limits', async () => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });

  const onClose = vi.fn();
  try {
    render(
      <ReactFlowProvider>
        <ReactFlow defaultViewport={{ x: 0, y: 0, zoom: 2.5 }} maxZoom={3} onError={() => {}} />
        <ContextMenu menu={{ x: 0, y: 0 }} onClose={onClose} />
        <ZoomLevel />
      </ReactFlowProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /zoom in/i }));
    await waitFor(() => expect(screen.getByLabelText('Canvas zoom').textContent).toBe('3'));

    fireEvent.click(screen.getByRole('button', { name: /zoom out/i }));
    await waitFor(() => expect(screen.getByLabelText('Canvas zoom').textContent).toBe('2.5'));
    expect(onClose).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});
