import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { redis, configured } = vi.hoisted(() => ({
  redis: { get: vi.fn(), set: vi.fn(), eval: vi.fn() },
  configured: vi.fn(),
}));
vi.mock('@/lib/server/redis', () => ({ redis }));
vi.mock('@/lib/server/env-validation', () => ({ validateRedisConfig: configured }));
vi.mock('@/lib/logger', () => ({ default: { warn: vi.fn() } }));

const snapshot = { diagram: { nodes: [], edges: [], revision: 1 }, checkpoints: [] };

describe('mcpWorkingSessionStore', () => {
  beforeEach(() => {
    vi.resetModules();
    redis.get.mockReset();
    redis.set.mockReset().mockResolvedValue('OK');
    redis.eval.mockReset().mockResolvedValue(1);
    configured.mockReturnValue(true);
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('fails before running the tool when Redis is hung and backs off until it recovers', async () => {
    const { mcpWorkingSessionStore: store } = await import('../sessionStore');
    redis.set.mockReturnValueOnce(new Promise(() => {}));
    const run = vi.fn();
    const first = expect(store.runExclusive('a', run)).rejects.toThrow('storage is temporarily unavailable');
    await vi.advanceTimersByTimeAsync(1_500);
    await first;
    await expect(store.runExclusive('a', run)).rejects.toThrow('storage is temporarily unavailable');
    expect(run).not.toHaveBeenCalled();
    expect(redis.set).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(30_001);
    redis.get.mockResolvedValue(snapshot);
    await expect(store.runExclusive('a', (session) => session.load())).resolves.toEqual(snapshot);
    expect(redis.set).toHaveBeenCalledTimes(2);
  });

  it('only loads and saves while it owns the Redis lock', async () => {
    const { mcpWorkingSessionStore: store } = await import('../sessionStore');
    redis.get.mockResolvedValue(snapshot);
    await store.runExclusive('a', async (session) => {
      expect(await session.load()).toEqual(snapshot);
      await session.save(snapshot);
    });
    const [lockKey, token, options] = redis.set.mock.calls[0];
    expect(options).toMatchObject({ nx: true, ex: 90 });
    expect(redis.eval.mock.calls[0].slice(1)).toEqual([[lockKey, 'mcp:working-session:a'], [token, JSON.stringify(snapshot), 86_400]]);
    expect(redis.eval.mock.calls[1].slice(1)).toEqual([[lockKey], [token]]);

    redis.set.mockResolvedValueOnce(null);
    const run = vi.fn();
    await expect(store.runExclusive('a', run)).rejects.toThrow('canvas is busy');
    expect(run).not.toHaveBeenCalled();
    expect(redis.get).toHaveBeenCalledTimes(1);
    expect(redis.eval).toHaveBeenCalledTimes(2);
  });

  it('rejects a save after losing the Redis lock', async () => {
    const { mcpWorkingSessionStore: store } = await import('../sessionStore');
    redis.eval.mockResolvedValueOnce(0);
    await expect(store.runExclusive('a', (session) => session.save(snapshot))).rejects.toThrow('lock expired');
    expect(redis.eval).toHaveBeenCalledTimes(2);
  });

  it('keeps working sessions in memory when Redis is unconfigured', async () => {
    configured.mockReturnValue(false);
    const { mcpWorkingSessionStore: store } = await import('../sessionStore');
    await store.runExclusive('a', (session) => session.save(snapshot));
    await expect(store.runExclusive('a', (session) => session.load())).resolves.toEqual(snapshot);
    expect(redis.set).not.toHaveBeenCalled();
  });
});
