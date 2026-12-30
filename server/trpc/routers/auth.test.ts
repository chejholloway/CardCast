import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createTestCaller } from '../../tests/testHelpers';
import { useMockNetwork } from '../../tests/mockNetwork';
import * as rateLimitModule from '../../lib/rateLimit';

vi.mock('@vercel/kv', () => ({
  kv: {
    get: vi.fn(() => null),
    set: vi.fn(() => null),
    del: vi.fn(() => null),
  },
}));

describe('authRouter', () => {
  useMockNetwork();
  beforeEach(() => {
    vi.spyOn(rateLimitModule, 'checkRateLimit').mockResolvedValue(true);
  });

  describe('login', () => {
    it('should return session on successful login', async () => {
      const caller = await createTestCaller({
        secret: process.env.EXTENSION_SHARED_SECRET,
      });

      const result = await caller.auth.login({
        identifier: 'testuser',
        appPassword: 'app-password-123',
      });

      expect(result).toEqual({
        did: 'did:plc:test123',
        handle: 'testuser.bsky.social',
        accessJwt: expect.any(String),
        refreshJwt: expect.any(String),
      });
    });

    it('should reject logins over the rate limit', async () => {
      vi.spyOn(rateLimitModule, 'checkRateLimit').mockResolvedValue(false);
      const caller = await createTestCaller({});

      await expect(
        caller.auth.login({ identifier: 'testuser', appPassword: 'guess' })
      ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    });
  });

  describe('status', () => {
    it('should return loggedIn: false (stateless)', async () => {
      const caller = await createTestCaller({
        secret: process.env.EXTENSION_SHARED_SECRET,
      });

      const result = await caller.auth.status();

      expect(result).toEqual({
        loggedIn: false,
        session: null,
      });
    });
  });
});
