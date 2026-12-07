import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AgentAtlasLayer } from '../AgentAtlasLayer';
import { sessionsAt } from '@/components/landing/live/heroScript';
import { useProjectLiveStore } from '@/store/projectLiveStore';

const flow = {
  transform: [0, 0, 1],
  edges: [],
  nodeInternals: new Map([
    ['payments', { position: { x: 150, y: 130 }, width: 140, height: 80, data: { label: 'Payments<br/>Processes refunds' } }],
  ]),
};

vi.mock('reactflow', () => ({ useStoreApi: () => ({ getState: () => flow }) }));
vi.mock('@/lib/diagram/canvas/CanvasHostContext', () => ({ useCanvasView: () => ({ showLiveActivity: true }) }));
vi.mock('@/lib/theme/appTheme', () => ({ useCanvasTheme: () => ({ isDark: true }) }));
vi.mock('@/components/canvas/edges/DiagramGeometryProvider', () => ({ useDiagramGeometryPlan: () => null }));

afterEach(() => {
  cleanup();
  useProjectLiveStore.setState({ snapshot: null });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('tracks agent hit areas and shows the full task and changing activity on hover', () => {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => frames.push(draw));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('Image', class { complete = true; naturalWidth = 96; });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(650);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
  const canvasRect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 650, 400));
  const noop = () => {};
  const drawImage = vi.fn();
  const ctx = {
    setTransform: noop, clearRect: noop, save: noop, restore: noop, beginPath: noop, moveTo: noop,
    lineTo: noop, arc: noop, arcTo: noop, closePath: noop, stroke: noop, fill: noop, fillText: noop, drawImage,
    measureText: (label: string) => ({ width: label.length * 6 }),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);

  const now = 15_000;
  const [otter] = sessionsAt(13, now, { at: now, added: [], removed: [], renamed: [] });
  const task = 'Fix refund rounding when a customer returns multiple items from the same order';
  const snapshot = {
    canvasId: 'test', canvasName: 'Shop', isProject: true, agenticProjectId: null, workspaceId: null,
    repositoryRemote: null, canvasUpdatedAt: 0, serverTime: now, linkedCheckouts: 0,
    watchPath: null, detailUpdatedAt: null, sessions: [{ ...otter, agent: 'codex' as const, intent: task }],
  };
  useProjectLiveStore.setState({ snapshot });
  render(<AgentAtlasLayer />);
  act(() => frames.shift()!(0));
  expect(drawImage.mock.lastCall?.[0]).toMatchObject({ src: '/agent-icons/codex.png' });
  const marker = screen.getByRole('button', { name: 'Codex · Otter' });
  const bounds = marker.parentElement!.style;
  const originalPosition = bounds.getPropertyValue('--atlas-figure');
  expect(originalPosition).toBeTruthy();
  expect(bounds.getPropertyValue('--atlas-tag')).not.toBe('0 100% 100% 0');

  fireEvent.pointerOver(marker.firstElementChild!, { pointerType: 'mouse' });
  const card = within(screen.getByRole('tooltip'));
  expect(card.getByText('Waiting for permission')).toBeVisible();
  expect(card.getByText(task)).toBeVisible();
  expect(card.getByText('Payments')).toBeVisible();
  expect(marker).toHaveAccessibleDescription(/Waiting for permission/);

  expect(bounds.getPropertyValue('--atlas-card-top')).toBe('auto');
  canvasRect.mockReturnValue(new DOMRect(0, -180, 650, 400));
  fireEvent.scroll(window);
  act(() => frames.shift()!(8));
  expect(bounds.getPropertyValue('--atlas-card-bottom')).toBe('auto');

  flow.transform = [100, 80, 0.3];
  act(() => frames.shift()!(16));
  expect(bounds.getPropertyValue('--atlas-figure')).not.toBe(originalPosition);

  act(() => useProjectLiveStore.setState({ snapshot: {
    ...snapshot, sessions: [{ ...snapshot.sessions[0], lastAction: 'run', lastActionAt: now }],
  } }));
  expect(card.getByText('running commands')).toBeVisible();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

  act(() => useProjectLiveStore.setState({ snapshot: {
    ...snapshot, sessions: [{ ...snapshot.sessions[0], agent: 'claude' }],
  } }));
  act(() => frames.shift()!(24));
  expect(drawImage.mock.lastCall?.[0]).toMatchObject({ src: '/agent-icons/claude.png' });
});
