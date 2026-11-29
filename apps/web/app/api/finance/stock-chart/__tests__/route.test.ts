import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  getClerkAuthUser: vi.fn(),
  withRateLimit: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock('@/lib/rate-limit', () => ({
  REDIS_OUTAGE_POLICY_ENV: 'AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY',
  acquireManagedTurnSlot: vi.fn(),
  checkRateLimit: vi.fn(),
  clientIpRateLimitIdentifier: vi.fn(),
  getClientIpForRateLimit: vi.fn(),
  isSharedStoreQuotaExhausted: vi.fn(),
  rateLimitConfigs: vi.fn(),
  readManagedTurnSlots: vi.fn(),
  resolveRedisOutagePolicy: vi.fn(),
  resolveTierRateLimit: vi.fn(),
  withRateLimitHandler: vi.fn(),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api-auth', async () => ({
  ...(await vi.importActual<ApiAuthModule>('@/lib/api-auth')),

  getClerkAuthUser: mocks.getClerkAuthUser,
  getClerkAuthorizedParties: vi.fn(),
  getOptionalAuthUser: vi.fn(),
  getSuspendedAccountUser: vi.fn(),
  isAccountUnavailableError: vi.fn(),
  assertAccountActive: vi.fn(),
}));

import { createError } from '@/lib/errors';
import { GET } from '../route';
type ApiAuthModule = typeof import('@/lib/api-auth');

function request(search: string): NextRequest {
  return new NextRequest(`http://localhost:3000/api/finance/stock-chart${search}`);
}

function dailyRows(count: number) {
  const rows = [];
  const start = Date.now() - count * 86_400_000;
  for (let i = 0; i < count; i += 1) {
    rows.push({
      date: new Date(start + i * 86_400_000).toISOString().slice(0, 10),
      price: 100 + i,
    });
  }
  return rows;
}

describe('/api/finance/stock-chart', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('FMP_API_KEY', 'test-key');
    vi.stubEnv('AGI_FMP_DISPLAY_LICENSE', '1');
    vi.stubGlobal('fetch', mocks.fetch);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.getClerkAuthUser.mockResolvedValue({ userId: 'user-1' });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('refuses an unauthenticated caller with 401', async () => {
    mocks.getClerkAuthUser.mockRejectedValue(createError.unauthorized());
    const response = await GET(request('?symbol=NVDA&range=1M'));
    expect(response.status).toBe(401);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('returns the rate limit response without calling the provider', async () => {
    mocks.withRateLimit.mockResolvedValue(NextResponse.json({ error: 'slow' }, { status: 429 }));
    const response = await GET(request('?symbol=NVDA&range=1M'));
    expect(response.status).toBe(429);
    expect(mocks.getClerkAuthUser).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('rejects a malformed ticker', async () => {
    const response = await GET(request('?symbol=NV%20DA&range=1M'));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Unknown ticker.' });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('rejects a missing ticker', async () => {
    const response = await GET(request('?range=1M'));
    expect(response.status).toBe(400);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('rejects an unknown range', async () => {
    const response = await GET(request('?symbol=NVDA&range=10Y'));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Unknown range.' });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('says charts are unavailable when no provider is configured', async () => {
    vi.stubEnv('FMP_API_KEY', '');
    vi.stubEnv('AGI_STOCK_SAMPLE', '');
    const response = await GET(request('?symbol=NVDA&range=1M'));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Stock charts are not available.' });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('returns the chart for an upper-cased ticker with a private cache header', async () => {
    mocks.fetch.mockResolvedValue(Response.json(dailyRows(30)));
    const response = await GET(request('?symbol=nvda&range=1M'));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, max-age=60');
    const body = (await response.json()) as {
      chart: { range: string; timeZone: string; points: Array<[number, number]> };
    };
    expect(body.chart.range).toBe('1M');
    expect(body.chart.timeZone).toBe('America/New_York');
    expect(body.chart.points.length).toBeGreaterThanOrEqual(2);
    const url = new URL(String(mocks.fetch.mock.calls[0]?.[0]));
    expect(url.searchParams.get('symbol')).toBe('NVDA');
    expect(url.searchParams.get('apikey')).toBe('test-key');
  });

  it('returns a null chart when the provider has too few points', async () => {
    mocks.fetch.mockResolvedValue(Response.json(dailyRows(1)));
    const response = await GET(request('?symbol=NVDA&range=1M'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ chart: null });
  });

  it('answers 502 when the market data service fails', async () => {
    mocks.fetch.mockResolvedValue(new Response('boom', { status: 500 }));
    const response = await GET(request('?symbol=NVDA&range=1M'));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: 'The market data service could not be reached.',
    });
  });

  it('answers 502 when the market data request throws', async () => {
    mocks.fetch.mockRejectedValue(new TypeError('network down'));
    const response = await GET(request('?symbol=NVDA&range=1M'));
    expect(response.status).toBe(502);
  });
});
