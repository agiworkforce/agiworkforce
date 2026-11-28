import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  probeSiteFavicon: vi.fn(),
  getIconForUrl: vi.fn(),
  withRateLimit: vi.fn(async (..._args: unknown[]): Promise<Response | null> => null),
}));

vi.mock('server-only', () => ({}));
type RateLimitModule = typeof import('@/lib/rate-limit');
type CorsModule = typeof import('@/lib/cors');
type FaviconProbeModule = typeof import('@/lib/connectors/directory/favicon-probe');
type IconFetchModule = typeof import('@/lib/connectors/directory/icon-fetch');

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: (...args: unknown[]) => mocks.withRateLimit(...args),
  clientIpRateLimitIdentifier: () => 'ip:203.0.113.7',
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<CorsModule>()),
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));
vi.mock('@/lib/connectors/directory/favicon-probe', async (importOriginal) => ({
  ...(await importOriginal<FaviconProbeModule>()),
  probeSiteFavicon: (...args: unknown[]) => mocks.probeSiteFavicon(...args),
}));
vi.mock('@/lib/connectors/directory/icon-fetch', async (importOriginal) => ({
  ...(await importOriginal<IconFetchModule>()),
  getIconForUrl: (...args: unknown[]) => mocks.getIconForUrl(...args),
}));

import { GET } from './route';

function request(query: string): NextRequest {
  return new NextRequest(`http://localhost:3000/api/favicon${query}`);
}

describe('GET /api/favicon', () => {
  beforeEach(() => vi.clearAllMocks());

  it('rejects anything that is not a public hostname without probing', async () => {
    for (const domain of ['', 'localhost', '127.0.0.1', 'a b.com', 'x.com/path', '-bad-.com']) {
      const response = await GET(request(`?domain=${encodeURIComponent(domain)}`));
      expect(response.status).toBe(400);
    }
    expect(mocks.probeSiteFavicon).not.toHaveBeenCalled();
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
    expect(mocks.probeSiteFavicon).not.toHaveBeenCalled();
  });

  it('404s when the site has no icon', async () => {
    mocks.probeSiteFavicon.mockResolvedValueOnce(null);

    const response = await GET(request('?domain=example.com'));

    expect(response.status).toBe(404);
    expect(mocks.probeSiteFavicon).toHaveBeenCalledWith('https://example.com');
  });

  it('serves the site icon from this origin as an image only', async () => {
    mocks.probeSiteFavicon.mockResolvedValueOnce('https://example.com/favicon.ico');
    mocks.getIconForUrl.mockResolvedValueOnce({
      contentType: 'image/x-icon',
      base64: Buffer.from([1, 2, 3]).toString('base64'),
    });

    const response = await GET(request('?domain=Example.COM'));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/x-icon');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(mocks.probeSiteFavicon).toHaveBeenCalledWith('https://example.com');
    expect(Array.from(new Uint8Array(await response.arrayBuffer()))).toEqual([1, 2, 3]);
  });
});
