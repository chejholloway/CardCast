import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const limit = vi.hoisted(() => vi.fn());
vi.mock('@vercel/kv', () => ({ kv: {} }));
vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class {
    static slidingWindow = vi.fn();
    limit = limit;
  },
}));

describe('checkRateLimit', () => {
  let checkRateLimit: (key: string) => Promise<boolean>;

  beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers();
    limit.mockReset();
    ({ checkRateLimit } = await import('./rateLimit'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses the database answer when it works', async () => {
    limit.mockResolvedValue({ success: false });
    await expect(checkRateLimit('a')).resolves.toBe(false);
  });

  it('still limits each key when the database is gone', async () => {
    limit.mockRejectedValue(new TypeError('fetch failed'));
    for (let i = 0; i < 10; i++) {
      await expect(checkRateLimit('a')).resolves.toBe(true);
    }
    await expect(checkRateLimit('a')).resolves.toBe(false);
    await expect(checkRateLimit('b')).resolves.toBe(true);
    expect(limit).toHaveBeenCalledOnce();
  });

  it('allows more after a minute and tries the database again', async () => {
    limit.mockRejectedValue(new TypeError('fetch failed'));
    for (let i = 0; i < 11; i++) await checkRateLimit('a');
    vi.advanceTimersByTime(60_001);
    await expect(checkRateLimit('a')).resolves.toBe(true);
    expect(limit).toHaveBeenCalledTimes(2);
  });

  it('does not wait for a database that never answers', async () => {
    limit.mockReturnValue(new Promise(() => {}));
    const answer = checkRateLimit('a');
    await vi.advanceTimersByTimeAsync(1500);
    await expect(answer).resolves.toBe(true);
  });
});
