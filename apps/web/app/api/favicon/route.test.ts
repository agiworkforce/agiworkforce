import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

const mocks = vi.hoisted(() => ({
  order: [] as string[],
  withRateLimit: vi.fn(async (..._args: unknown[]): Promise<Response | null> => null),
  query: vi.fn(async (..._args: unknown[]): Promise<unknown[]> => []),
  execute: vi.fn(async (..._args: unknown[]) => 0),
  pinnedPublicFetch: vi.fn(),
  assertResolvedPublicHostname: vi.fn(async (..._args: unknown[]) => undefined),
}));

vi.mock('server-only', () => ({}));
type RateLimitModule = typeof import('@/lib/rate-limit');
type CorsModule = typeof import('@/lib/cors');

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: (...args: unknown[]) => {
    mocks.order.push(`limit:${String(args[1])}`);
    return mocks.withRateLimit(...args);
  },
  clientIpRateLimitIdentifier: () => 'ip:203.0.113.7',
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<CorsModule>()),
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({
    query: (...args: unknown[]) => mocks.query(...args),
    execute: (...args: unknown[]) => mocks.execute(...args),
  }),
}));
vi.mock('@/lib/egress-policy', async (importOriginal) => ({
  ...(await importOriginal<EgressPolicyModule>()),
  assertResolvedPublicHostname: (...args: unknown[]) => mocks.assertResolvedPublicHostname(...args),
  pinnedPublicFetch: (...args: unknown[]) => {
    mocks.order.push(`fetch:${String(args[0])}`);
    return mocks.pinnedPublicFetch(...args);
  },
}));

import { GET } from './route';
type NeonDbModule = typeof import('@/lib/server/neon-db');
type EgressPolicyModule = typeof import('@/lib/egress-policy');

function request(query: string): NextRequest {
  return new NextRequest(`http://localhost:3000/api/favicon${query}`);
}

function pngResponse(): Response {
  return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
}

function cacheWrites(): unknown[] {
  return [...mocks.query.mock.calls, ...mocks.execute.mock.calls].filter(([sql]) =>
    /insert|update|delete/i.test(String(sql)),
  );
}

function cacheRow(value: string) {
  return { value, stamp: '1', expires_at_ms: String(Date.now() + 60_000), scope: 'public' };
}

describe('GET /api/favicon', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.order.length = 0;
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.query.mockResolvedValue([]);
    mocks.pinnedPublicFetch.mockImplementation(async () => pngResponse());
  });

  it('rejects anything that is not a public hostname without probing', async () => {
    for (const domain of ['', 'localhost', '127.0.0.1', 'a b.com', 'x.com/path', '-bad-.com']) {
      const response = await GET(request(`?domain=${encodeURIComponent(domain)}`));
      expect(response.status).toBe(400);
    }
    expect(mocks.pinnedPublicFetch).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('spends from the favicon bucket and returns the limiter response when exhausted', async () => {
    mocks.withRateLimit.mockResolvedValueOnce(new Response(null, { status: 429 }));

    const response = await GET(request('?domain=example.com'));

    expect(response.status).toBe(429);
    expect(mocks.withRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      'source-favicon',
      'ip:203.0.113.7',
    );
    expect(mocks.pinnedPublicFetch).not.toHaveBeenCalled();
  });

  it('an anonymous request stores nothing, and the probe bucket is charged before the fetch', async () => {
    const response = await GET(request('?domain=Example.COM'));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(Array.from(new Uint8Array(await response.arrayBuffer()))).toEqual(Array.from(PNG));
    expect(cacheWrites()).toEqual([]);
    expect(mocks.order[0]).toBe('limit:source-favicon');
    expect(mocks.order[1]).toBe('limit:source-favicon-probe');
    expect(mocks.order[2]).toBe('fetch:https://example.com/favicon.ico');
    expect(mocks.withRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      'source-favicon-probe',
      'ip:203.0.113.7',
    );
  });

  it('stores nothing for a site with no icon either', async () => {
    mocks.pinnedPublicFetch.mockImplementation(
      async () => new Response('nope', { status: 404, headers: { 'content-type': 'text/plain' } }),
    );

    const response = await GET(request('?domain=no-icon.example'));

    expect(response.status).toBe(404);
    expect(cacheWrites()).toEqual([]);
  });

  it('fetches nothing when the probe bucket refuses, and answers with the refusal', async () => {
    mocks.withRateLimit
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(new Response(null, { status: 429 }));

    const response = await GET(request('?domain=example.com'));

    expect(response.status).toBe(429);
    expect(mocks.pinnedPublicFetch).not.toHaveBeenCalled();
    expect(cacheWrites()).toEqual([]);
  });

  it('serves an icon the directory already stored without fetching or charging the probe bucket', async () => {
    const iconUrl = 'https://example.com/favicon.ico';
    mocks.query.mockImplementation(async (_sql: unknown, params: unknown) => {
      const [method] = params as string[];
      if (method === 'connectors.directory.site-favicon') return [cacheRow(iconUrl)];
      if (method === 'connectors.directory.icon') {
        return [
          cacheRow(
            JSON.stringify({
              contentType: 'image/png',
              base64: Buffer.from(PNG).toString('base64'),
            }),
          ),
        ];
      }
      return [];
    });

    const response = await GET(request('?domain=example.com'));

    expect(response.status).toBe(200);
    expect(mocks.pinnedPublicFetch).not.toHaveBeenCalled();
    expect(mocks.withRateLimit).toHaveBeenCalledTimes(1);
    expect(cacheWrites()).toEqual([]);
  });

  it('answers a stored miss without fetching', async () => {
    mocks.query.mockImplementation(async (_sql: unknown, params: unknown) => {
      const [method] = params as string[];
      return method === 'connectors.directory.site-favicon' ? [cacheRow('')] : [];
    });

    const response = await GET(request('?domain=example.com'));

    expect(response.status).toBe(404);
    expect(mocks.pinnedPublicFetch).not.toHaveBeenCalled();
  });
});
