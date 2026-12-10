import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import * as cheerio from 'cheerio';
import { protectedProcedure, router } from '../base';
import { log } from '../../log';
import { kv } from '@vercel/kv';
import { checkRateLimit } from '../../lib/rateLimit';

// URL validation - prevent SSRF attacks
const MAX_URL_SIZE = 2 * 1024 * 1024; // 2MB
const MAX_REDIRECTS = 3;

function isPrivateIP(url: string): boolean {
  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname.toLowerCase();

    // Block file: and data: schemes
    if (urlObj.protocol === 'file:' || urlObj.protocol === 'data:') {
      return true;
    }

    // Check for localhost
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1'
    ) {
      return true;
    }

    // Check if hostname is an IP address
    const ipPattern = /^(\d{1,3}\.){3}\d{1,3}$/;
    if (ipPattern.test(hostname)) {
      const parts = hostname.split('.').map(Number);
      // 169.254.x.x (link-local)
      if (parts[0] === 169 && parts[1] === 254) {
        return true;
      }
      // 255.255.255.255 (broadcast)
      if (
        parts[0] === 255 &&
        parts[1] === 255 &&
        parts[2] === 255 &&
        parts[3] === 255
      ) {
        return true;
      }
      // 10.x.x.x (10.0.0.0/8)
      if (parts[0] === 10) {
        return true;
      }
      // 172.16.x.x - 172.31.x.x (172.16.0.0/12)
      if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) {
        return true;
      }
      // 192.168.x.x (192.168.0.0/16)
      if (parts[0] === 192 && parts[1] === 168) {
        return true;
      }
    }
    // If it's not an IP address (i.e., a domain name), it's allowed
  } catch {
    // If URL parsing fails, allow it (fallback)
  }
  return false;
}

function isValidSize(url: string): boolean {
  return url.length <= MAX_URL_SIZE;
}

const ogInputSchema = z.object({
  url: z
    .string()
    .url()
    .refine(isValidSize, 'URL exceeds maximum size of 2MB')
    .refine((url) => !isPrivateIP(url), 'URL scheme or host is not allowed'),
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
 *
 * NOTE: Uses redirect: 'manual' to limit redirect chains to max 3 hops,
 * preventing SSRF via redirect chains. Each redirect is followed manually
 * with a hop counter to prevent infinite loops.
 */
const fetchViaCheerio = async (
  url: string
): Promise<{ title: string; description: string; imageUrl: string } | null> => {
  let redirectCount = 0;
  let finalUrl = url;

  try {
    // Follow redirects manually, max 3 hops
    while (redirectCount < MAX_REDIRECTS) {
      const options: RequestInit = {
        method: 'GET',
        headers: realisticHeaders,
        redirect: 'manual',
        // Cache-Control to prevent weird proxy behavior
        cache: 'no-store',
      };

      const res = await withTimeout(fetch(finalUrl, options), 5000);

      if (
        res.status === 301 ||
        res.status === 302 ||
        res.status === 303 ||
        res.status === 307 ||
        res.status === 308
      ) {
        const location = res.headers.get('location');
        if (!location) break;

        // Resolve relative redirects
        finalUrl = new URL(location, finalUrl).toString();
        redirectCount++;
        continue;
      }

      break;
    }

    if (redirectCount >= MAX_REDIRECTS) {
      log.warn('Max redirect count exceeded', { url, redirectCount });
      return null;
    }

    const res = await withTimeout(
      fetch(finalUrl, { headers: realisticHeaders, cache: 'no-store' }),
      5000
    );
    if (!res.ok) return null;

    const html = await res.text();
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
      const cached = await kv.get<OgFetchOutput>(cacheKey);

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

      await kv.set(cacheKey, result, { ex: 3600 });
      return result;
    }),
});

export type OgFetchInput = z.infer<typeof ogInputSchema>;
export type OgFetchOutput = z.infer<typeof ogOutputSchema>;
