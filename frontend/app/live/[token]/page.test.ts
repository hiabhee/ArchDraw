import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findCanvas: vi.fn(),
  getSession: vi.fn(),
  redirect: vi.fn((url: string): never => { throw new Error(`REDIRECT:${url}`); }),
}));

vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/server/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('@/lib/server/prisma', () => ({ default: { userCanvas: { findUnique: mocks.findCanvas } } }));
vi.mock('@/components/viewers/LiveWatchViewer', () => ({ LiveWatchViewer: () => null }));

import LiveWatchPage from './page';
import { LiveWatchViewer } from '@/components/viewers/LiveWatchViewer';
import { createWatchToken } from '@/lib/server/projects/watchLink';

process.env.BETTER_AUTH_SECRET = 'test-secret';
const token = createWatchToken('c1', 'p1')!;

describe('live preview entry route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue(null);
    mocks.findCanvas.mockResolvedValue({ id: 'c1', userId: 'u1', agenticProjectId: 'p1' });
  });

  it('sends an authenticated project owner straight to the editor', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });

    await expect(LiveWatchPage({ params: Promise.resolve({ token }) }))
      .rejects.toThrow('REDIRECT:/editor?canvas=c1');
    expect(mocks.redirect).toHaveBeenCalledWith('/editor?canvas=c1');
  });

  it('keeps guests and other signed-in users in the read-only preview', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u2' } });

    const page = await LiveWatchPage({ params: Promise.resolve({ token }) });

    expect(page.type).toBe(LiveWatchViewer);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
