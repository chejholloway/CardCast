import type { BskyAccount } from './bskyAccount';

export interface PostPayload {
  text: string;
  url?: string;
  title?: string;
  description?: string;
  imageUrl?: string;
  /** Already prepared by the browser. Otherwise our server fetches it. */
  image?: Thumbnail;
}

export interface Thumbnail {
  mimeType: string;
  base64: string;
}

/** Calls the user's own Bluesky server, straight from the browser. */
const callBluesky = async (
  account: BskyAccount,
  method: string,
  contentType: string,
  body: BodyInit
) => {
  const url = new URL(`/xrpc/${method}`, account.pdsUrl);
  if (url.protocol !== 'https:') throw new Error('Bluesky address is not safe');

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': contentType,
      Authorization: `Bearer ${account.accessJwt}`,
    },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message ?? `Bluesky answered with ${res.status}`);
  }
  return data;
};

const uploadThumbnail = async (
  account: BskyAccount,
  { mimeType, base64 }: Thumbnail
) => {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const { blob } = await callBluesky(
    account,
    'com.atproto.repo.uploadBlob',
    mimeType,
    bytes
  );
  return blob;
};

/** Posts as the signed-in user. A missing picture never stops the post. */
export const createPost = async (
  account: BskyAccount,
  { text, url, title, description, imageUrl, image }: PostPayload,
  getThumbnail: (imageUrl: string) => Promise<Thumbnail | null>
): Promise<{ uri: string; thumbUploaded: boolean }> => {
  let thumb: unknown;
  if (url && imageUrl) {
    try {
      const picture = image ?? (await getThumbnail(imageUrl));
      if (picture) thumb = await uploadThumbnail(account, picture);
    } catch (error) {
      console.warn('CardCast: posting without the picture', error);
    }
  }

  const embed = url && {
    $type: 'app.bsky.embed.external',
    external: {
      uri: url,
      title: title ?? '',
      description: description ?? '',
      ...(thumb ? { thumb } : {}),
    },
  };

  const { uri } = await callBluesky(
    account,
    'com.atproto.repo.createRecord',
    'application/json',
    JSON.stringify({
      repo: account.did,
      collection: 'app.bsky.feed.post',
      record: {
        $type: 'app.bsky.feed.post',
        text,
        createdAt: new Date().toISOString(),
        ...(embed && { embed }),
      },
    })
  );
  return { uri, thumbUploaded: Boolean(thumb) };
};
