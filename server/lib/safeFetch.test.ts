// @vitest-environment node
import dns from 'node:dns';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import zlib from 'node:zlib';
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
import { isAllowedPort, isPublicAddress } from './addressPolicy';
import { assertAllowedUrl, safeAgentFetch, safeFetch } from './safeFetch';

// These tests need one address they may connect to, so 127.0.0.1 stands in for
// "public". Every other address keeps its real answer.
vi.mock('./addressPolicy', async (original) => {
  const real = await original<typeof import('./addressPolicy')>();
  return {
    isPublicAddress: vi.fn(
      (ip: string) => ip === '127.0.0.1' || real.isPublicAddress(ip)
    ),
    isAllowedPort: vi.fn(() => true),
  };
});

const real =
  await vi.importActual<typeof import('./addressPolicy')>('./addressPolicy');

const limits = { maxBytes: 1000, timeoutMs: 2000 };
let base = '';
let seen: Array<{ url?: string; method?: string; body: string }> = [];

const site = http.createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  seen.push({ url: req.url, method: req.method, body });

  const hops = /^\/hop\/(\d+)$/.exec(req.url ?? '');
  if (hops) {
    const left = Number(hops[1]);
    res.writeHead(302, { Location: left > 1 ? `/hop/${left - 1}` : '/ok' });
    return res.end();
  }
  switch (req.url) {
    case '/ok':
      return res.end('hello');
    case '/big':
      return res.end('x'.repeat(1001));
    case '/bomb':
      res.writeHead(200, { 'Content-Encoding': 'gzip' });
      return res.end(zlib.gzipSync('x'.repeat(1_000_000)));
    case '/gzip':
      res.writeHead(200, { 'Content-Encoding': 'gzip' });
      return res.end(zlib.gzipSync('hello'));
    case '/br':
      res.writeHead(200, { 'Content-Encoding': 'br' });
      return res.end(zlib.brotliCompressSync('hello'));
    case '/stall':
      return void res.write('partial'); // Never finishes.
    case '/to-file':
      res.writeHead(302, { Location: 'file:///etc/passwd' });
      return res.end();
    case '/to-private':
      res.writeHead(302, { Location: 'http://10.0.0.1/' });
      return res.end();
    default:
      res.writeHead(404);
      return res.end();
  }
});

const resolveTo = (...addresses: string[]) =>
  vi.spyOn(dns, 'lookup').mockImplementation(((
    _host: string,
    _options: unknown,
    callback: any
  ) =>
    callback(
      null,
      addresses.map((address) => ({
        address,
        family: address.includes(':') ? 6 : 4,
      }))
    )) as any);

beforeAll(async () => {
  await new Promise<void>((done) => site.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
});
beforeEach(() => {
  seen = [];
});
afterEach(() => {
  vi.mocked(dns.lookup).mockRestore?.();
});
afterAll(() => {
  site.closeAllConnections();
  site.close();
});

describe('address policy', () => {
  it.each([
    '0.0.0.0',
    '10.1.2.3',
    '100.64.0.1',
    '127.0.0.2',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.0.0.1',
    '192.168.1.1',
    '198.18.0.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    '::ffff:a00:1',
    '64:ff9b::a00:1',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'fe80::1%eth0',
    'ff02::1',
    '2001::1',
    '2001:db8::1',
    '2002:7f00:1::',
    'example.com',
    '',
  ])('refuses "%s"', (address) => {
    expect(real.isPublicAddress(address)).toBe(false);
  });

  it.each([
    '1.1.1.1',
    '8.8.8.8',
    '100.63.255.255',
    '100.128.0.1',
    '172.15.0.1',
    '172.32.0.1',
    '2606:4700:4700::1111',
    '2001:4860:4860::8888',
  ])('allows %s', (address) => {
    expect(real.isPublicAddress(address)).toBe(true);
  });

  it('allows only web ports', () => {
    expect(['', '80', '443'].every(real.isAllowedPort)).toBe(true);
    expect(['22', '25', '6379', '8080'].some(real.isAllowedPort)).toBe(false);
  });
});

describe('assertAllowedUrl', () => {
  it.each([
    'file:///etc/passwd',
    'data:text/plain,hi',
    'ftp://example.com/',
    'http://user:pass@example.com/',
    'http://localhost/',
    'http://LOCALHOST./',
    'http://app.localhost/',
    'http://2130706434/', // 127.0.0.2 as one number
    'http://0x7f.0.0.2/', // the same in hexadecimal
    'http://0177.0.0.2/', // the same in octal
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
  ])('refuses %s', (url) => {
    expect(() => assertAllowedUrl(new URL(url))).toThrow();
  });

  it('asks the port rule about every URL', () => {
    vi.mocked(isAllowedPort).mockReturnValueOnce(false);
    expect(() => assertAllowedUrl(new URL('https://example.com'))).toThrow(
      'Port is not allowed'
    );
  });
});

describe('safeFetch', () => {
  it('returns the response', async () => {
    const res = await safeFetch(`${base}/ok`, limits);
    expect(res).toMatchObject({ ok: true, status: 200 });
    expect(res.body.toString()).toBe('hello');
  });

  it('reports error statuses without throwing', async () => {
    const res = await safeFetch(`${base}/missing`, limits);
    expect(res).toMatchObject({ ok: false, status: 404 });
  });

  it.each(['/gzip', '/br'])('decompresses %s', async (path) => {
    const res = await safeFetch(base + path, limits);
    expect(res.body.toString()).toBe('hello');
  });

  it('follows three redirects and refuses a fourth', async () => {
    const res = await safeFetch(`${base}/hop/3`, limits);
    expect(res.body.toString()).toBe('hello');
    await expect(safeFetch(`${base}/hop/4`, limits)).rejects.toThrow(
      'Too many redirects'
    );
  });

  it.each([
    ['/to-file', 'Only web addresses are allowed'],
    ['/to-private', 'Address is not allowed'],
  ])('refuses redirect %s', async (path, message) => {
    await expect(safeFetch(base + path, limits)).rejects.toThrow(message);
  });

  it('stops when the response is too big', async () => {
    await expect(safeFetch(`${base}/big`, limits)).rejects.toThrow('too large');
  });

  it('measures size after decompression', async () => {
    await expect(safeFetch(`${base}/bomb`, limits)).rejects.toThrow(
      'too large'
    );
  });

  it('stops when the body never finishes', async () => {
    const started = Date.now();
    await expect(
      safeFetch(`${base}/stall`, { ...limits, timeoutMs: 300 })
    ).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(1500);
  });

  it('connects to the address it checked, with one lookup', async () => {
    const lookup = resolveTo('127.0.0.1');
    const url = `${base.replace('127.0.0.1', 'site.example')}/ok`;

    const res = await safeFetch(url, limits);

    expect(res.body.toString()).toBe('hello');
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(isPublicAddress).toHaveBeenCalledWith('127.0.0.1');
  });

  it.each([
    ['private', ['10.0.0.1']],
    ['public and private together', ['127.0.0.1', '10.0.0.1']],
    ['private IPv6', ['fd00::1']],
    ['missing', []],
  ])('refuses a name whose addresses are %s', async (_name, addresses) => {
    resolveTo(...addresses);
    const url = `${base.replace('127.0.0.1', 'site.example')}/ok`;

    await expect(safeFetch(url, limits)).rejects.toThrow('not allowed');
    expect(seen).toEqual([]);
  });
});

describe('safeAgentFetch', () => {
  it('sends the method and body, and returns a normal Response', async () => {
    const res = await safeAgentFetch(`${base}/ok`, {
      method: 'POST',
      body: '{"a":1}',
    });
    expect(await res.text()).toBe('hello');
    expect(seen).toEqual([{ url: '/ok', method: 'POST', body: '{"a":1}' }]);
  });

  it('does not follow redirects, because it carries a login token', async () => {
    await expect(safeAgentFetch(`${base}/hop/1`)).rejects.toThrow(
      'Too many redirects'
    );
    expect(seen).toHaveLength(1);
  });
});
