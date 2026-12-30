/**
 * The only way this server should contact an address a user can influence.
 *
 * Every hop is checked: the protocol, the port, and the IP address the name
 * resolves to. The check runs inside the connection's own DNS lookup, so the
 * address that was checked is the address that gets connected to. A second
 * lookup can't swap in a different one.
 */
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { pipeline, type Readable } from 'node:stream';
import zlib from 'node:zlib';
import { isAllowedPort, isPublicAddress } from './addressPolicy';

const REDIRECT_STATUSES = [301, 302, 303, 307, 308];

export class BlockedAddressError extends Error {
  constructor(message = 'Address is not allowed') {
    super(message);
    this.name = 'BlockedAddressError';
  }
}

export interface SafeFetchOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: Uint8Array;
  /** Largest response to accept, measured after decompression. */
  maxBytes: number;
  /** Time limit for the whole exchange, including redirects and the body. */
  timeoutMs: number;
  /** Use 0 when sending credentials, so they can't be forwarded elsewhere. */
  maxRedirects?: number;
}

export interface SafeResponse {
  ok: boolean;
  status: number;
  headers: Headers;
  body: Buffer;
}

/** Checks everything about a URL that can be known without a DNS lookup. */
export const assertAllowedUrl = (url: URL): void => {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new BlockedAddressError('Only web addresses are allowed');
  }
  if (url.username || url.password) {
    throw new BlockedAddressError('Addresses with a login are not allowed');
  }
  if (!isAllowedPort(url.port)) {
    throw new BlockedAddressError('Port is not allowed');
  }
  // The URL parser has already turned forms like 0x7f.1 into plain IPv4.
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) ? !isPublicAddress(host) : /(^|\.)localhost\.?$/.test(host)) {
    throw new BlockedAddressError();
  }
};

/** Resolves a name, and refuses it if any of its addresses is not public. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '', 0);
    if (
      addresses.length === 0 ||
      !addresses.every(({ address }) => isPublicAddress(address))
    ) {
      return callback(new BlockedAddressError(), '', 0);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

const send = (url: URL, options: SafeFetchOptions, signal: AbortSignal) =>
  new Promise<http.IncomingMessage>((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const req = client.request(
      url,
      {
        method: options.method ?? 'GET',
        headers: {
          'Accept-Encoding': 'gzip, br',
          ...options.headers,
          ...(options.body && { 'Content-Length': options.body.byteLength }),
        },
        lookup: publicLookup,
        agent: false, // Never reuse a connection opened by other code.
        signal,
      },
      resolve
    );
    req.on('error', reject);
    req.end(options.body);
  });

const decoded = (res: http.IncomingMessage): Readable => {
  const encoding = res.headers['content-encoding']?.trim().toLowerCase();
  if (!encoding || encoding === 'identity') return res;

  const decoder =
    encoding === 'gzip' || encoding === 'x-gzip'
      ? zlib.createGunzip()
      : encoding === 'br'
        ? zlib.createBrotliDecompress()
        : null;
  if (!decoder) throw new Error('Unsupported content encoding');
  // Errors reach the reader through the decoder, so there is nothing to do here.
  return pipeline(res, decoder, () => {});
};

/** Stops as soon as the limit is passed, so a huge response is never held. */
const readBody = async (res: http.IncomingMessage, maxBytes: number) => {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of decoded(res)) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('Response is too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
};

const toHeaders = (res: http.IncomingMessage): Headers => {
  const headers = new Headers();
  for (const [name, value] of Object.entries(res.headers)) {
    for (const item of [value ?? []].flat()) headers.append(name, item);
  }
  // The body has already been decompressed.
  headers.delete('content-encoding');
  headers.delete('content-length');
  return headers;
};

export const safeFetch = async (
  address: string | URL,
  options: SafeFetchOptions
): Promise<SafeResponse> => {
  const signal = AbortSignal.timeout(options.timeoutMs);
  const maxRedirects = options.maxRedirects ?? 3;
  let url = new URL(address);

  for (let hop = 0; hop <= maxRedirects; hop++) {
    assertAllowedUrl(url);
    const res = await send(url, options, signal);
    try {
      const status = res.statusCode ?? 0;
      const location = res.headers.location;
      if (REDIRECT_STATUSES.includes(status) && location) {
        url = new URL(location, url);
        continue;
      }
      return {
        ok: status >= 200 && status < 300,
        status,
        headers: toHeaders(res),
        body: await readBody(res, options.maxBytes),
      };
    } finally {
      res.destroy();
    }
  }
  throw new Error('Too many redirects');
};

/**
 * safeFetch in the shape of the built-in fetch, for the Bluesky library. It
 * sends posts to the server named in the user's own account record.
 */
export const safeAgentFetch: typeof globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const body = new Uint8Array(await request.arrayBuffer());
  const res = await safeFetch(request.url, {
    method: request.method,
    headers: Object.fromEntries(request.headers),
    body: body.byteLength > 0 ? body : undefined,
    maxBytes: 1024 * 1024,
    timeoutMs: 15_000,
    maxRedirects: 0,
  });
  const hasBody = res.body.byteLength > 0;
  return new Response(hasBody ? new Uint8Array(res.body) : null, {
    status: res.status,
    headers: res.headers,
  });
};
