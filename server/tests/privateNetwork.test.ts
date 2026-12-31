// @vitest-environment node
/**
 * Plays the attacker against the real routes. A decoy "private" server runs on
 * this computer's loopback address, and every test tries to make CardCast
 * contact it. Nothing here leaves the machine: public sites are mocked and the
 * DNS lookup is replaced.
 */
import dns from 'node:dns';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { http as mock, HttpResponse } from 'msw';
import { createTestCaller } from './testHelpers';
import { server as mockNetwork } from './mswServer';

vi.mock('@vercel/kv', () => ({
  kv: { get: vi.fn(() => null), set: vi.fn(() => null) },
}));
vi.mock('../lib/rateLimit', () => ({ checkRateLimit: async () => true }));
// The decoy can't use port 443, so the port rule is switched off here. That way
// a test only passes when the address itself is refused.
vi.mock('../lib/addressPolicy', async (original) => ({
  ...(await original<object>()),
  isAllowedPort: () => true,
}));

const SECRET = 'PRIVATE-NETWORK-SECRET';
const decoyPage = `<html><head>
  <meta property="og:title" content="${SECRET}">
  <meta property="og:description" content="${SECRET}">
  <meta property="og:image" content="https://example.com/image.jpg">
</head></html>`;

let connections = 0;
let decoyPaths: string[] = [];
let uploads: string[] = [];
let port = 0;

const answer: http.RequestListener = (req, res) => {
  decoyPaths.push(req.url ?? '');
  // Without this, a reused connection would hide a second visit.
  res.setHeader('Connection', 'close');
  res.end(decoyPage); // No Content-Type, like many internal services.
};
const decoyV4 = http.createServer(answer);
const decoyV6 = http.createServer(answer);
for (const decoy of [decoyV4, decoyV6]) {
  decoy.on('connection', () => connections++);
}

const listen = (decoy: http.Server, atPort: number, host: string) =>
  new Promise<void>((resolve, reject) => {
    decoy.once('error', reject);
    decoy.listen(atPort, host, resolve);
  });

const session = {
  accessJwt: 'test-access',
  refreshJwt: 'test-refresh',
  did: 'did:plc:test123',
  handle: 'testuser.bsky.social',
};

const fetchCard = async (url: string) => {
  const caller = await createTestCaller({});
  return caller.og.fetch({ url }).catch((error: Error) => error);
};

const createPost = async (imageUrl: string) => {
  const caller = await createTestCaller({
    'x-bsky-session': JSON.stringify(session),
  });
  return caller.post
    .create({
      text: 'hello',
      url: 'https://public.example/',
      title: 'title',
      description: 'description',
      imageUrl,
    })
    .catch((error: Error) => error);
};

beforeAll(async () => {
  await listen(decoyV4, 0, '127.0.0.1');
  port = (decoyV4.address() as AddressInfo).port;
  await listen(decoyV6, port, '::1');
  mockNetwork.listen({ onUnhandledRequest: 'bypass' });
});

beforeEach(() => {
  connections = 0;
  decoyPaths = [];
  uploads = [];

  // private.example points at the decoy. No other name exists.
  vi.spyOn(dns, 'lookup').mockImplementation(((
    host: string,
    options: any,
    callback: any
  ) => {
    const done = typeof options === 'function' ? options : callback;
    if (host !== 'private.example') {
      return done(Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }));
    }
    return options?.all
      ? done(null, [{ address: '127.0.0.1', family: 4 }])
      : done(null, '127.0.0.1', 4);
  }) as any);

  mockNetwork.use(
    mock.get('https://public.example/redirect', () =>
      HttpResponse.redirect(`http://127.0.0.1:${port}/redirected`, 302)
    ),
    mock.get('https://public.example/redirect-to-name', () =>
      HttpResponse.redirect(`http://private.example:${port}/redirected`, 302)
    ),
    mock.get('https://public.example/page', () =>
      HttpResponse.html(
        `<meta name="twitter:image" content="http://127.0.0.1:${port}/scraped">`
      )
    ),
    mock.post(
      'https://bsky.social/xrpc/com.atproto.repo.uploadBlob',
      async ({ request }) => {
        uploads.push(await request.text());
        return HttpResponse.json({ blob: null });
      }
    )
  );
});

afterEach(() => {
  mockNetwork.resetHandlers();
  vi.restoreAllMocks();
});

afterAll(() => {
  mockNetwork.close();
  decoyV4.closeAllConnections();
  decoyV6.closeAllConnections();
  decoyV4.close();
  decoyV6.close();
});

describe('og.fetch never reaches the private network', () => {
  it.each([
    ['redirect to a private address', () => 'https://public.example/redirect'],
    [
      'redirect to a name that points at a private address',
      () => 'https://public.example/redirect-to-name',
    ],
    [
      'name that points at a private address',
      () => `https://private.example:${port}/`,
    ],
    ['IPv6 loopback', () => `https://[::1]:${port}/`],
    [
      'IPv4 address written as IPv6',
      () => `https://[::ffff:127.0.0.1]:${port}/`,
    ],
  ])('%s', async (_name, url) => {
    const result = await fetchCard(url());

    expect(JSON.stringify(result)).not.toContain(SECRET);
    expect(connections).toBe(0);
  });
});

describe('post.create never reaches the private network', () => {
  it.each([
    ['private image address', () => `http://127.0.0.1:${port}/image`],
    ['redirect to a private address', () => 'https://public.example/redirect'],
    [
      'name that points at a private address',
      () => `http://private.example:${port}/image`,
    ],
    [
      'public page that lists a private image',
      () => 'https://public.example/page',
    ],
  ])('%s', async (_name, imageUrl) => {
    await createPost(imageUrl());

    expect(uploads.join()).not.toContain(SECRET);
    expect(decoyPaths).toEqual([]);
    expect(connections).toBe(0);
  });

  it('Bluesky account whose record names a private server', async () => {
    mockNetwork.use(
      mock.post(
        'https://bsky.social/xrpc/com.atproto.server.refreshSession',
        () =>
          HttpResponse.json({
            ...session,
            emailConfirmed: true,
            didDoc: {
              id: session.did,
              service: [
                {
                  id: '#atproto_pds',
                  type: 'AtprotoPersonalDataServer',
                  serviceEndpoint: `http://127.0.0.1:${port}`,
                },
              ],
            },
          })
      )
    );

    await createPost('https://example.com/image.jpg');

    expect(decoyPaths).toEqual([]);
    expect(connections).toBe(0);
  });
});
