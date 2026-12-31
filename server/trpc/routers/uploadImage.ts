import { AtpAgent } from '@atproto/api';
import { TRPCError } from '@trpc/server';
import sharp from 'sharp';
import { safeFetch } from '../../lib/safeFetch';
import { log } from '../../log';

const MAX_IMAGE_DIMENSIONS = { maxWidth: 4000, maxHeight: 4000 };
const MAX_ORIGINAL_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_UPLOAD_SIZE = 1_000_000; // Bluesky's limit for a card thumbnail

const MIME_TYPES: Record<string, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

const realisticHeaders: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  // Some sites never answer a request without these two.
  Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

const withTimeout = async <T>(promise: Promise<T>, ms: number): Promise<T> => {
  let timeoutId: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(
        new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Request timed out',
        })
      );
    }, ms);
  });

  try {
    const result = await Promise.race([promise, timeoutPromise]);
    if (timeoutId) clearTimeout(timeoutId);
    return result;
  } catch (err) {
    if (timeoutId) clearTimeout(timeoutId);
    throw err;
  }
};

/**
 * Reads the image type and size from the file itself. The Content-Type header
 * is ignored because the other server can put anything in it. Anything that
 * isn't a real image throws, so it is never uploaded.
 */
const inspectImage = async (buffer: Buffer): Promise<string> => {
  const { format, width, height } = await sharp(buffer).metadata();

  const mimeType = MIME_TYPES[format ?? ''];
  if (!mimeType) {
    throw new Error(`Unsupported image format: ${format}`);
  }
  if (
    width > MAX_IMAGE_DIMENSIONS.maxWidth ||
    height > MAX_IMAGE_DIMENSIONS.maxHeight
  ) {
    throw new Error(
      `Image dimensions (${width}x${height}) exceed maximum (${MAX_IMAGE_DIMENSIONS.maxWidth}x${MAX_IMAGE_DIMENSIONS.maxHeight})`
    );
  }
  return mimeType;
};

/** Downloads a picture and makes sure it fits Bluesky's limits. */
export const fetchThumbnail = async (
  imageUrl: string
): Promise<{ buffer: Buffer; mimeType: string }> => {
  const imgRes = await safeFetch(imageUrl, {
    headers: realisticHeaders,
    maxBytes: MAX_ORIGINAL_SIZE,
    timeoutMs: 10_000,
  });
  if (!imgRes.ok) {
    throw new Error(`Image fetch failed with status ${imgRes.status}`);
  }

  let buffer = imgRes.body;
  let mimeType = await inspectImage(buffer);

  if (buffer.length > MAX_UPLOAD_SIZE) {
    log.info('Image too large, compressing', {
      originalSize: buffer.length,
      url: imageUrl,
    });
    buffer = await sharp(buffer)
      .resize(1200, 630, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();
    mimeType = 'image/jpeg';

    if (buffer.length > MAX_UPLOAD_SIZE) {
      throw new Error('Image too large even after compression');
    }
  }
  return { buffer, mimeType };
};

/** Returns the uploaded blob, or null so the post can go out without a thumbnail. */
export const uploadImage = async (agent: AtpAgent, imageUrl: string) => {
  try {
    const { buffer, mimeType } = await fetchThumbnail(imageUrl);

    // FIX: Call the uploadBlob endpoint directly via fetch instead of going
    // through the agent. The agent methods (uploadBlob and api.com.atproto.repo.uploadBlob)
    // both read from the private _session backing field which our
    // Object.defineProperty workaround doesn't reach. Using fetch directly
    // with the accessJwt from agent.session means we control the auth header
    // ourselves and bypass the agent's internal session guard entirely.
    //
    // serviceUrl comes from our own settings, not from the user, so the
    // built-in fetch is fine here.
    const serviceUrl =
      agent.serviceUrl?.toString().replace(/\/$/, '') ?? 'https://bsky.social';
    const accessJwt = (agent.session as any)?.accessJwt;

    const uploadRes = await withTimeout(
      fetch(`${serviceUrl}/xrpc/com.atproto.repo.uploadBlob`, {
        method: 'POST',
        headers: {
          'Content-Type': mimeType,
          Authorization: `Bearer ${accessJwt}`,
        },
        body: new Uint8Array(buffer),
      }),
      10_000
    );

    if (!uploadRes.ok) {
      throw new Error(`Blob upload failed with status ${uploadRes.status}`);
    }

    const uploadData = await uploadRes.json();
    return uploadData.blob;
  } catch (error) {
    log.warn('Thumbnail upload failed', {
      error:
        error instanceof Error
          ? error.stack || error.message
          : JSON.stringify(error),
      imageUrl,
    });
    return null;
  }
};
