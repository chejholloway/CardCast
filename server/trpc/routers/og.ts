import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import * as cheerio from 'cheerio';
import { protectedProcedure, router } from '../base';
import { log } from '../../log';
import { kv } from '@vercel/kv';
import { checkRateLimit } from '../../lib/rateLimit';
import { withDatabase } from '../../lib/withDatabase';
import { assertAllowedUrl, safeFetch } from '../../lib/safeFetch';
import { fetchThumbnail } from './uploadImage';

const MAX_URL_SIZE = 2 * 1024 * 1024; // 2MB
const MAX_PAGE_SIZE = 5 * 1024 * 1024; // 5MB

/** Early check that gives a clear error. safeFetch does the full one. */
function isAllowedUrl(url: string): boolean {
  try {
    assertAllowedUrl(new URL(url));
    return true;
  } catch {
    return false;
  }
}

function isValidSize(url: string): boolean {
  return url.length <= MAX_URL_SIZE;
}

const ogInputSchema = z.object({
  url: z
    .string()
    .url()
    .refine(isValidSize, 'URL exceeds maximum size of 2MB')
    .refine(isAllowedUrl, 'URL scheme or host is not allowed'),
});

const ogOutputSchema = z.object({
  title: z.string(),
  description: z.string(),
  imageUrl: z.string().url(),
});

const realisticHeaders: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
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
 * Try Microlink first — it handles JS-rendered pages.
 * Returns null if the response is missing any required field so the
 * caller can fall back to cheerio.
 */
const fetchViaMicrolink = async (
  url: string
): Promise<{ title: string; description: string; imageUrl: string } | null> => {
  try {
    const microlinkUrl = `https://api.microlink.io?url=${encodeURIComponent(url)}&screenshot=false`;
    const res = await withTimeout(
      fetch(microlinkUrl, { redirect: 'follow' }),
      8000
    );
    if (!res.ok) return null;

    const json = await res.json();
    if (json.status !== 'success') return null;

    const title = json.data?.title?.trim() || '';
    const description = json.data?.description?.trim() || '';
    const imageUrl = json.data?.image?.url?.trim() || '';

    if (!title || !description || !imageUrl) return null;

    return { title, description, imageUrl };
  } catch {
    return null;
  }
};

/**
 * Cheerio-based scraper as fallback for sites that serve full HTML
 * without JS rendering. Tries OG tags, then Twitter Card, then
 * standard HTML meta tags.
 */
const fetchViaCheerio = async (
  url: string
): Promise<{ title: string; description: string; imageUrl: string } | null> => {
  try {
    const res = await safeFetch(url, {
      headers: realisticHeaders,
      maxBytes: MAX_PAGE_SIZE,
      timeoutMs: 8000,
    });
    if (!res.ok) return null;

    const html = res.body.toString('utf8');
    if (!html.trim()) return null;

    const $ = cheerio.load(html);

    const title =
      $('meta[property="og:title"]').attr('content')?.trim() ||
      $('meta[name="twitter:title"]').attr('content')?.trim() ||
      $('title').first().text().trim() ||
      '';

    const description =
      $('meta[property="og:description"]').attr('content')?.trim() ||
      $('meta[name="twitter:description"]').attr('content')?.trim() ||
      $('meta[name="description"]').attr('content')?.trim() ||
      '';

    const imageUrl =
      $('meta[property="og:image"]').attr('content')?.trim() ||
      $('meta[name="twitter:image"]').attr('content')?.trim() ||
      $('meta[name="twitter:image:src"]').attr('content')?.trim() ||
      '';

    if (!title || !description || !imageUrl) return null;

    return { title, description, imageUrl };
  } catch {
    return null;
  }
};

export const ogRouter = router({
  fetch: protectedProcedure
    .input(ogInputSchema)
    .output(ogOutputSchema)
    .query(async ({ input, ctx }) => {
      const urlObj = new URL(input.url);
      if (urlObj.protocol !== 'https:') {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Only HTTPS URLs are supported',
        });
      }

      const cacheKey = `og:${input.url}`;
      const cached = await withDatabase(
        () => kv.get<OgFetchOutput>(cacheKey),
        () => null
      );

      if (cached) {
        log.info('OG cache hit', { url: input.url });
        return cached;
      }

      const ip = ctx.req.headers.get('x-forwarded-for') ?? 'unknown';
      if (!(await checkRateLimit(ip))) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Rate limit exceeded',
        });
      }

      // Try Microlink first (handles JS-rendered pages), then fall back
      // to cheerio for sites that serve full static HTML.
      log.info('Fetching OG via Microlink', { url: input.url });
      let result = await fetchViaMicrolink(input.url);

      if (!result) {
        log.info('Microlink miss, falling back to cheerio', { url: input.url });
        result = await fetchViaCheerio(input.url);
      }

      if (!result) {
        log.warn('Both Microlink and cheerio failed to extract OG tags', {
          url: input.url,
        });
        throw new TRPCError({ code: 'NOT_FOUND', message: 'missing_tags' });
      }

      await withDatabase<unknown>(
        () => kv.set(cacheKey, result, { ex: 3600 }),
        () => null
      );
      return result;
    }),

  /**
   * The card's picture, ready for Bluesky. The extension uploads it itself, so
   * the user's login never comes here. Null means post without a picture.
   */
  thumbnail: protectedProcedure
    .input(ogInputSchema)
    .output(z.object({ mimeType: z.string(), base64: z.string() }).nullable())
    .query(async ({ input, ctx }) => {
      const ip = ctx.req.headers.get('x-forwarded-for') ?? 'unknown';
      if (!(await checkRateLimit(`thumbnail:${ip}`))) {
        throw new TRPCError({
          code: 'TOO_MANY_REQUESTS',
          message: 'Rate limit exceeded',
        });
      }

      try {
        const { buffer, mimeType } = await fetchThumbnail(input.url);
        return { mimeType, base64: buffer.toString('base64') };
      } catch (error) {
        log.warn('Thumbnail fetch failed', {
          url: input.url,
          error: error instanceof Error ? error.message : String(error),
        });
        return null;
      }
    }),
});

export type OgFetchInput = z.infer<typeof ogInputSchema>;
export type OgFetchOutput = z.infer<typeof ogOutputSchema>;
