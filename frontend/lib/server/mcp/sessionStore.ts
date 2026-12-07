import { randomUUID } from 'node:crypto';
import type { ExclusiveWorkingSessionStore, WorkingSessionSnapshot } from '@hiabhee/archdraw-mcp-server/server';
import logger from '@/lib/logger';
import { redis } from '@/lib/server/redis';
import { validateRedisConfig } from '@/lib/server/env-validation';

/**
 * Working-session persistence for the hosted MCP endpoint.
 *
 * Serverless instances don't share memory, so a diagram generated on one
 * request must be readable by the next `update_diagram` on another instance.
 * Snapshots live in Upstash Redis for a day. With Redis configured, an
 * unavailable store must not switch an active session to an independent
 * in-memory copy. Local development without Redis uses process memory.
 */

const TTL_SECONDS = 24 * 60 * 60;
const MAX_CHECKPOINTS = 10;
const MAX_SNAPSHOT_BYTES = 900_000; // Upstash request-size headroom
const key = (id: string) => `mcp:working-session:${id}`;
// The hosted route has a 60-second execution limit. Keep the lock through
// that limit and let it expire if the instance exits before it can release it.
const LOCK_SECONDS = 90;
const SAVE_IF_LOCK_OWNER = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[2], ARGV[2], 'EX', ARGV[3])
return 1
`;
const RELEASE_IF_LOCK_OWNER = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
return redis.call('DEL', KEYS[1])
`;

// Bound the Upstash client's retries and back off during an outage.
const REDIS_TIMEOUT_MS = 1_500;
const REDIS_RETRY_AFTER_MS = 30_000;
const STORAGE_UNAVAILABLE = 'Working-session storage is temporarily unavailable. Retry the tool call.';
let redisDownUntil = 0;

async function withRedis<T>(operation: () => Promise<T>): Promise<T> {
  if (Date.now() < redisDownUntil) throw new Error(STORAGE_UNAVAILABLE);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Redis operation timeout')), REDIS_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    redisDownUntil = Date.now() + REDIS_RETRY_AFTER_MS;
    logger.warn('[MCP] Working-session storage unavailable:', error instanceof Error ? error.message : error);
    throw new Error(STORAGE_UNAVAILABLE);
  } finally {
    clearTimeout(timer);
  }
}

const memory = new Map<string, { snapshot: WorkingSessionSnapshot; expiresAt: number }>();

function fitSnapshot(snapshot: WorkingSessionSnapshot): WorkingSessionSnapshot {
  const checkpoints = [...snapshot.checkpoints]
    .sort((a, b) => a.savedAt.localeCompare(b.savedAt))
    .slice(-MAX_CHECKPOINTS);
  let fitted: WorkingSessionSnapshot = { ...snapshot, checkpoints };
  // Drop oldest checkpoints first; the live diagram is what matters most.
  while (Buffer.byteLength(JSON.stringify(fitted)) > MAX_SNAPSHOT_BYTES) {
    if (fitted.checkpoints.length === 0) throw new Error('This canvas is too large to keep in a working session.');
    fitted = { ...fitted, checkpoints: fitted.checkpoints.slice(1) };
  }
  return fitted;
}

function saveToMemory(id: string, snapshot: WorkingSessionSnapshot): void {
  const now = Date.now();
  for (const [k, v] of memory) if (v.expiresAt <= now) memory.delete(k);
  memory.set(id, { snapshot, expiresAt: now + TTL_SECONDS * 1000 });
}

function loadFromMemory(id: string): WorkingSessionSnapshot | null {
  const entry = memory.get(id);
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return structuredClone(entry.snapshot);
}

export const mcpWorkingSessionStore: ExclusiveWorkingSessionStore = {
  async runExclusive(id, run) {
    if (!validateRedisConfig()) {
      return run({
        load: async () => loadFromMemory(id),
        save: async (snapshot) => saveToMemory(id, fitSnapshot(snapshot)),
      });
    }

    const snapshotKey = key(id);
    const lockKey = `{${snapshotKey}}:lock`; // Shares a Redis hash slot with the existing snapshot key.
    const token = randomUUID();
    const locked = await withRedis(() => redis.set(lockKey, token, { nx: true, ex: LOCK_SECONDS }));
    if (locked !== 'OK') {
      throw new Error('This canvas is busy. Retry the tool call after the current operation finishes.');
    }

    try {
      return await run({
        load: () => withRedis(() => redis.get<WorkingSessionSnapshot>(snapshotKey)),
        save: async (snapshot) => {
          const payload = JSON.stringify(fitSnapshot(snapshot));
          const saved = await withRedis(() => redis.eval(SAVE_IF_LOCK_OWNER, [lockKey, snapshotKey], [token, payload, TTL_SECONDS]));
          if (saved !== 1) throw new Error('The canvas lock expired before saving. Retry the tool call.');
        },
      });
    } finally {
      try {
        await withRedis(() => redis.eval(RELEASE_IF_LOCK_OWNER, [lockKey], [token]));
      } catch {
        // The lock expires even if Redis cannot release it now.
      }
    }
  },
};
