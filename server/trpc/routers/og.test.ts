import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createTestCaller } from '../../tests/testHelpers';
import { useMockNetwork } from '../../tests/mockNetwork';
import * as rateLimitModule from '../../lib/rateLimit';

vi.mock('@vercel/kv', () => ({
  kv: {
    get: vi.fn(() => null),
    set: vi.fn(() => null),
  },
}));

describe('ogRouter.fetch', () => {
  useMockNetwork();

  beforeEach(() => {
    vi.spyOn(rateLimitModule, 'checkRateLimit').mockResolvedValue(true);
  });

  it('should return correct OG data on successful fetch', async () => {
    const caller = await createTestCaller({
      secret: process.env.EXTENSION_SHARED_SECRET,
    });
    const result = await caller.og.fetch({
      url: 'https://success.com',
    });

    expect(result).toEqual({
      title: 'Mocked Title',
      description: 'Mocked Description',
      imageUrl: 'https://example.com/mocked-image.jpg',
    });
  });

  it('should fetch OG metadata for any valid HTTPS domain', async () => {
    const caller = await createTestCaller({
      secret: process.env.EXTENSION_SHARED_SECRET || 'test-secret-12345',
    });
    const result = await caller.og.fetch({
      url: 'https://thehill.com/article',
    });

    expect(result).toEqual({
      title: 'Test Article',
      description: 'This is a test article',
      imageUrl: 'https://example.com/image.jpg',
    });
  });

  it('should not block subdomains that were previously excluded by the allowlist', async () => {
    const caller = await createTestCaller({
      secret: process.env.EXTENSION_SHARED_SECRET || 'test-secret-12345',
    });

    // These subdomains were previously blocked with "Domain not allowed" (BAD_REQUEST)
    // because the allowlist stripped www. but not other subdomains. Each has an
    // explicit MSW handler so cheerio can extract OG tags and return real data.
    const cases = [
      { url: 'https://news.thehill.com/some-article', title: 'Test Article' },
      { url: 'https://sub.theroot.com/some-article', title: 'Root Article' },
      {
        url: 'https://regional.usanews.com/some-article',
        title: 'USA News Article',
      },
    ];

    for (const { url, title } of cases) {
      const result = await caller.og.fetch({ url });
      expect(result.title).toBe(title);
      expect(result).toHaveProperty('description');
      expect(result).toHaveProperty('imageUrl');
    }
  });

  it('should throw NOT_FOUND when no OG tags can be extracted', async () => {
    const caller = await createTestCaller({
      secret: process.env.EXTENSION_SHARED_SECRET,
    });

    // No OG tags in the catch-all response for unrecognised domains
    await expect(
      caller.og.fetch({ url: 'https://no-og-tags.example.com/article' })
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'missing_tags',
    });
  });

  it('should throw BAD_REQUEST for non-HTTPS URLs', async () => {
    const caller = await createTestCaller({
      secret: process.env.EXTENSION_SHARED_SECRET,
    });

    await expect(
      caller.og.fetch({ url: 'http://plainhttp.com/article' })
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: 'Only HTTPS URLs are supported',
    });
  });

  it('should throw BAD_REQUEST when rate limit is exceeded', async () => {
    vi.spyOn(rateLimitModule, 'checkRateLimit').mockResolvedValue(false);

    const caller = await createTestCaller({
      secret: process.env.EXTENSION_SHARED_SECRET,
    });

    await expect(
      caller.og.fetch({ url: 'https://thehill.com/article' })
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: 'Rate limit exceeded',
    });
  });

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

describe('ogRouter.thumbnail', () => {
  useMockNetwork();

  beforeEach(() => {
    vi.spyOn(rateLimitModule, 'checkRateLimit').mockResolvedValue(true);
  });

  it('should return the picture for the extension to upload', async () => {
    const caller = await createTestCaller({});
    const result = await caller.og.thumbnail({
      url: 'https://example.com/image.jpg',
    });
    expect(result?.mimeType).toMatch(/^image\//);
    expect(result?.base64).toBeTruthy();
  });

  it('should return null when the file is not an image', async () => {
    const caller = await createTestCaller({});
    await expect(
      caller.og.thumbnail({ url: 'https://success.com' })
    ).resolves.toBeNull();
  });

  it('should refuse private addresses', async () => {
    const caller = await createTestCaller({});
    await expect(
      caller.og.thumbnail({ url: 'https://127.0.0.1/a.png' })
    ).rejects.toThrow('not allowed');
  });

  it('should refuse requests over the rate limit', async () => {
    vi.spyOn(rateLimitModule, 'checkRateLimit').mockResolvedValue(false);
    const caller = await createTestCaller({});
    await expect(
      caller.og.thumbnail({ url: 'https://example.com/image.jpg' })
    ).rejects.toThrow('Rate limit exceeded');
  });
});
