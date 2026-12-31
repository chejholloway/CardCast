import { kv } from '@vercel/kv';
import { Ratelimit } from '@upstash/ratelimit';
import { withDatabase } from './withDatabase';

const MAX_REQUESTS = 10;
const WINDOW_MS = 60_000;
const MAX_KEYS = 10_000;

const ratelimit = new Ratelimit({
  redis: kv,
  limiter: Ratelimit.slidingWindow(MAX_REQUESTS, '60 s'),
});

const recent = new Map<string, number[]>();

/**
 * Used while the database is down. Each server copy counts on its own, so this
 * is looser than the shared limit, but there is always a limit.
 */
const checkInMemory = (key: string): boolean => {
  const since = Date.now() - WINDOW_MS;
  const times = (recent.get(key) ?? []).filter((time) => time > since);
  const allowed = times.length < MAX_REQUESTS;
  if (allowed) times.push(Date.now());

  recent.delete(key);
  recent.set(key, times);
  // A Map keeps insertion order, so the first key is the least recently used.
  if (recent.size > MAX_KEYS) recent.delete(recent.keys().next().value!);
  return allowed;
};

/** Allows 10 requests per minute for each key. */
export const checkRateLimit = (key: string): Promise<boolean> =>
  withDatabase(
    async () => (await ratelimit.limit(key)).success,
    () => checkInMemory(key)
  );
