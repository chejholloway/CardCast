import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPost } from './createPost';

const account = {
  did: 'did:plc:che',
  handle: 'che.test',
  accessJwt: 'jwt',
  pdsUrl: 'https://pds.test/',
};
const card = {
  text: 'Read this',
  url: 'https://news.test/story',
  title: 'Story',
  description: 'About it',
  imageUrl: 'https://news.test/pic.png',
};
const image = { mimeType: 'image/png', base64: btoa('png') };

const fetchMock = vi.fn();
const sentRecord = () => JSON.parse(fetchMock.mock.lastCall![1].body).record;

beforeEach(() => {
  fetchMock
    .mockReset()
    .mockImplementation(async (url: URL) =>
      Response.json(
        url.pathname.endsWith('uploadBlob')
          ? { blob: { ref: 'pic' } }
          : { uri: 'at://post' }
      )
    );
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('createPost', () => {
  it("posts the card and picture to the user's own server", async () => {
    await expect(createPost(account, card, async () => image)).resolves.toEqual(
      { uri: 'at://post', thumbUploaded: true }
    );
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      'https://pds.test/xrpc/com.atproto.repo.uploadBlob',
      'https://pds.test/xrpc/com.atproto.repo.createRecord',
    ]);
    expect(sentRecord().embed.external).toEqual({
      uri: card.url,
      title: 'Story',
      description: 'About it',
      thumb: { ref: 'pic' },
    });
  });

  it('uses the picture the browser already has', async () => {
    const getThumbnail = vi.fn();
    const result = await createPost(account, { ...card, image }, getThumbnail);
    expect(result.thumbUploaded).toBe(true);
    expect(getThumbnail).not.toHaveBeenCalled();
  });

  it('still posts when the picture fails', async () => {
    const result = await createPost(account, card, async () => {
      throw new Error('no picture');
    });
    expect(result.thumbUploaded).toBe(false);
    expect(sentRecord().embed.external).not.toHaveProperty('thumb');
  });

  it('posts plain text without a card', async () => {
    await createPost(account, { text: 'Hi' }, async () => image);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(sentRecord()).not.toHaveProperty('embed');
  });

  it("passes on Bluesky's reason when a post is refused", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ message: 'Too long' }, { status: 400 })
    );
    await expect(
      createPost(account, { text: 'Hi' }, async () => null)
    ).rejects.toThrow('Too long');
  });

  it('never sends the login over plain http', async () => {
    await expect(
      createPost(
        { ...account, pdsUrl: 'http://pds.test' },
        { text: 'Hi' },
        async () => null
      )
    ).rejects.toThrow('not safe');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
