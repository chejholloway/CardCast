import { describe, it, expect, beforeEach, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { createTestCaller } from '../../tests/testHelpers';
import { useMockNetwork } from '../../tests/mockNetwork';
import * as rateLimitModule from '../../lib/rateLimit';
import { server } from '../../tests/mswServer';

const validAuth = {
  accessJwt: 'test-jwt-token-1234567890',
  did: 'did:plc:test123',
  handle: 'testuser.bsky.social',
  refreshJwt: 'test-refresh-token',
};

const validPost = {
  text: 'Check out this article',
  url: 'https://success.com/article',
  title: 'Test Article',
  description: 'This is a test article',
  imageUrl: 'https://example.com/image.jpg',
};

describe('postRouter.create', () => {
  useMockNetwork();
  beforeEach(() => {
    vi.spyOn(rateLimitModule, 'checkRateLimit').mockResolvedValue(true);
  });

  it('should create a post with a link card', async () => {
    const caller = await createTestCaller({
      'x-extension-secret': 'test-secret-key-0000',
      'x-bsky-session': JSON.stringify(validAuth),
    });

    const result = await caller.post.create(validPost);

    expect(result).toEqual({
      success: true,
      uri: 'at://did:plc:test123/app.bsky.feed.post/3k7z3s6y2y22a',
      thumbUploaded: true,
    });
  });

  it('should throw an error if post creation fails', async () => {
    server.use(
      http.post(
        'https://bsky.social/xrpc/com.atproto.repo.createRecord',
        () => {
          return HttpResponse.json(
            { error: 'InternalServerError', message: 'Bluesky is down' },
            { status: 500 }
          );
        }
      )
    );

    const caller = await createTestCaller({
      'x-extension-secret': 'test-secret-key-0000',
      'x-bsky-session': JSON.stringify(validAuth),
    });

    await expect(caller.post.create(validPost)).rejects.toThrow();
  });

  it('should throw UNAUTHORIZED without a bsky session', async () => {
    const unauthorizedCaller = await createTestCaller({
      'x-extension-secret': 'test-secret-key-0000',
    });

    await expect(unauthorizedCaller.post.create(validPost)).rejects.toThrow(
      'Bluesky session not found in context'
    );
  });

  it('should post without a thumbnail when the file is not an image', async () => {
    server.use(
      http.get('https://example.com/image.jpg', () =>
        HttpResponse.text('not an image', {
          headers: { 'Content-Type': 'image/jpeg' },
        })
      )
    );

    const caller = await createTestCaller({
      'x-bsky-session': JSON.stringify(validAuth),
    });

    await expect(caller.post.create(validPost)).resolves.toMatchObject({
      success: true,
      thumbUploaded: false,
    });
  });

  it('should reject posts over the rate limit', async () => {
    vi.spyOn(rateLimitModule, 'checkRateLimit').mockResolvedValue(false);

    const caller = await createTestCaller({
      'x-bsky-session': JSON.stringify(validAuth),
    });

    await expect(caller.post.create(validPost)).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
    });
  });

  it('should validate input schema - requires text', async () => {
    const caller = await createTestCaller({
      'x-extension-secret': 'test-secret-12345',
      'x-bsky-session': JSON.stringify(validAuth),
    });

    await expect(
      caller.post.create({ ...validPost, text: '' })
    ).rejects.toThrow();
  });
});
