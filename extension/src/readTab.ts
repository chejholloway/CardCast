/**
 * Makes a card from the page the user is looking at. Many news sites block
 * servers, but the browser already has the page open.
 *
 * Clicking the CardCast button gives access to that one tab (`activeTab`), so
 * this needs no extra permission.
 */
import type { Thumbnail } from './createPost';

export interface Card {
  url: string;
  title: string;
  description: string;
  imageUrl: string;
  /** Ready to upload. Missing when the page wouldn't share its picture. */
  image?: Thumbnail;
}

const MAX_WIDTH = 1200;
const MAX_HEIGHT = 1200;
const MAX_UPLOAD_SIZE = 1_000_000; // Bluesky's limit for a card thumbnail

/** Runs inside the page, so it can't use anything outside itself. */
export const readPage = (): Card | null => {
  const meta = (...names: string[]): string => {
    for (const name of names) {
      const tag = document.querySelector<HTMLMetaElement>(
        `meta[property="${name}"], meta[name="${name}"]`
      );
      const value = tag?.content.trim();
      if (value) return value;
    }
    return '';
  };
  const webAddress = (value: string): URL | null => {
    try {
      const url = new URL(value, location.href);
      return /^https?:$/.test(url.protocol) ? url : null;
    } catch {
      return null;
    }
  };

  const title = meta('og:title', 'twitter:title') || document.title.trim();
  if (!title) return null;

  // The canonical link leaves out tracking codes.
  const canonicalLink = document
    .querySelector('link[rel="canonical"]')
    ?.getAttribute('href');
  const canonical = canonicalLink ? webAddress(canonicalLink) : null;
  const page = new URL(location.href);
  page.hash = '';
  const image = meta('og:image', 'twitter:image', 'twitter:image:src');

  return {
    url: canonical?.origin === page.origin ? canonical.href : page.href,
    title,
    description: meta('og:description', 'twitter:description', 'description'),
    imageUrl: (image && webAddress(image)?.href) || '',
  };
};

/** Runs inside the page. Returns a data: address, or null if it's not allowed. */
const readPicture = async (imageUrl: string): Promise<string | null> => {
  try {
    const res = await fetch(imageUrl, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (blob.size > 10 * 1024 * 1024) return null;
    return await new Promise((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result as string);
      reader.onerror = () => done(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
};

/** Redraws the picture as a JPEG that fits Bluesky's limit. */
const prepare = async (dataUrl: string): Promise<Thumbnail | undefined> => {
  try {
    const picture = await createImageBitmap(
      await (await fetch(dataUrl)).blob()
    );
    const scale = Math.min(
      1,
      MAX_WIDTH / picture.width,
      MAX_HEIGHT / picture.height
    );
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(picture.width * scale)),
      Math.max(1, Math.round(picture.height * scale))
    );
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);

    const jpeg = await canvas.convertToBlob({
      type: 'image/jpeg',
      quality: 0.85,
    });
    if (jpeg.size > MAX_UPLOAD_SIZE) return undefined;

    let binary = '';
    for (const byte of new Uint8Array(await jpeg.arrayBuffer())) {
      binary += String.fromCharCode(byte);
    }
    return { mimeType: 'image/jpeg', base64: btoa(binary) };
  } catch {
    return undefined;
  }
};

/** Compares links, ignoring what doesn't change the page. */
const samePage = (a: string, b: string): boolean => {
  const simplify = (value: string) => {
    const url = new URL(value);
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (key.startsWith('utm_')) url.searchParams.delete(key);
    }
    return url.href.replace(/\/$/, '');
  };
  try {
    return simplify(a) === simplify(b);
  } catch {
    return false;
  }
};

/**
 * Null when the open tab isn't a page worth sharing, or isn't the page that
 * was asked for.
 */
export const readCurrentTab = async (
  wantedUrl?: string
): Promise<Card | null> => {
  const [tab] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  if (!tab?.id || !tab.url?.startsWith('https://')) return null;
  if (new URL(tab.url).hostname === 'bsky.app') return null;

  try {
    const target = { tabId: tab.id };
    const [page] = await chrome.scripting.executeScript({
      target,
      func: readPage,
    });
    const card = page?.result;
    if (!card) return null;
    if (
      wantedUrl &&
      !samePage(wantedUrl, tab.url) &&
      !samePage(wantedUrl, card.url)
    ) {
      return null;
    }
    if (!card.imageUrl) return card;

    const [picture] = await chrome.scripting.executeScript({
      target,
      func: readPicture,
      args: [card.imageUrl],
    });
    const image = picture?.result ? await prepare(picture.result) : undefined;
    return image ? { ...card, image } : card;
  } catch {
    // Chrome doesn't allow reading some pages, such as its own web store.
    return null;
  }
};
