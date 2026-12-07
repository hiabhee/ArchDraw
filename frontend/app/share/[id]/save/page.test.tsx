import { act, cleanup, render, screen, waitFor, type RenderResult } from '@testing-library/react';
import { Suspense } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/store/authStore';
import SavePreviewPage from './page';

vi.mock('@/components/auth/SignInButtons', () => ({
  SignInButtons: ({ callbackURL }: { callbackURL: string }) => (
    <a href={callbackURL}>Continue with Google</a>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  window.history.replaceState({}, '', '/');
  useAuthStore.setState(useAuthStore.getInitialState());
});

it('opens the saved canvas with the preview style and positions after sign-in', async () => {
  const id = '0af78169-b8ae-44e4-a9ff-d8895b78ae93';
  const copy = 'a1dd19ae-ae37-4147-b69b-0b69bb6f601c';
  const path = `/share/${id}/save?copy=${copy}&style=studio-metallic`;
  const params = Promise.resolve({ id });
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({
      label: 'Search',
      nodes: [{ id: 'a', position: { x: 0, y: 0 }, data: {} }],
      edges: [],
    }))
    .mockResolvedValueOnce(Response.json({ id: copy }));
  vi.stubGlobal('fetch', fetchMock);
  window.history.replaceState({}, '', `${path}#${encodeURIComponent('[["a",20,40]]')}`);
  useAuthStore.setState({ user: null, loading: false });
  const page = async () => {
    let result!: RenderResult;
    await act(async () => {
      result = render(<Suspense fallback={null}><SavePreviewPage params={params} /></Suspense>);
    });
    return result;
  };

  const guest = await page();
  expect((await screen.findByRole('link', { name: 'Continue with Google' })).getAttribute('href')).toBe(path);
  expect(fetchMock).not.toHaveBeenCalled();
  guest.unmount();

  window.history.replaceState({}, '', path);
  const replace = vi.fn();
  vi.stubGlobal('window', Object.create(window, {
    location: { value: { search: window.location.search, hash: '', replace } },
  }));
  act(() => useAuthStore.setState({
    user: { id: 'signed-in', email: null, name: null, image: null, emailVerified: true, createdAt: new Date() },
  }));
  await page();
  await waitFor(() => expect(replace).toHaveBeenCalledWith(`/editor?canvas=${copy}&style=studio-metallic`));
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[1][0]).toBe('/api/user/canvases');
  expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({
    id: copy, name: 'Search', nodes: [{ id: 'a', position: { x: 20, y: 40 } }], edges: [],
  });
});
