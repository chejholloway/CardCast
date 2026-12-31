import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readCurrentTab, readPage } from './readTab';

const query = vi.fn();
const executeScript = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  document.title = '';
  document.head.innerHTML = '';
  history.replaceState(null, '', '/story?utm_source=x#part');
  executeScript.mockImplementation(async ({ func, args = [] }) => [
    { result: await func(...args) },
  ]);
  Object.assign(chrome, { tabs: { query }, scripting: { executeScript } });
});

describe('readPage', () => {
  it('reads the tags a site sets for link cards', () => {
    document.head.innerHTML = `
      <title>Story | Site</title>
      <link rel="canonical" href="/story">
      <meta property="og:title" content=" Story ">
      <meta name="description" content="About it">
      <meta property="og:image" content="/pic.jpg">`;
    expect(readPage()).toEqual({
      url: `${location.origin}/story`,
      title: 'Story',
      description: 'About it',
      imageUrl: `${location.origin}/pic.jpg`,
    });
  });

  it('falls back to the page title and address', () => {
    document.title = 'Plain page';
    expect(readPage()).toEqual({
      url: `${location.origin}/story?utm_source=x`,
      title: 'Plain page',
      description: '',
      imageUrl: '',
    });
  });

  it("ignores another site's canonical link and unsafe pictures", () => {
    document.head.innerHTML = `
      <title>Page</title>
      <link rel="canonical" href="https://elsewhere.test/">
      <meta property="og:image" content="javascript:alert(1)">`;
    expect(readPage()).toMatchObject({
      url: `${location.origin}/story?utm_source=x`,
      imageUrl: '',
    });
  });
});

describe('readCurrentTab', () => {
  it('returns the open page', async () => {
    document.title = 'Plain page';
    query.mockResolvedValue([{ id: 1, url: 'https://news.test/story' }]);
    await expect(readCurrentTab()).resolves.toMatchObject({
      title: 'Plain page',
    });
  });

  it('returns the open page when its link is pasted, and no other', async () => {
    document.title = 'Plain page';
    query.mockResolvedValue([{ id: 1, url: 'https://news.test/story#top' }]);
    await expect(
      readCurrentTab('https://news.test/story?utm_source=mail')
    ).resolves.toMatchObject({ title: 'Plain page' });
    await expect(
      readCurrentTab('https://news.test/story?id=2')
    ).resolves.toBeNull();
    await expect(readCurrentTab('not a link')).resolves.toBeNull();
  });

  it.each(['https://bsky.app/', 'chrome://extensions/', undefined])(
    'leaves %s alone',
    async (url) => {
      query.mockResolvedValue([{ id: 1, url }]);
      await expect(readCurrentTab()).resolves.toBeNull();
      expect(executeScript).not.toHaveBeenCalled();
    }
  );

  it('returns nothing when Chrome refuses', async () => {
    query.mockResolvedValue([{ id: 1, url: 'https://chromewebstore.test/' }]);
    executeScript.mockRejectedValue(new Error('Cannot access'));
    await expect(readCurrentTab()).resolves.toBeNull();
  });
});
