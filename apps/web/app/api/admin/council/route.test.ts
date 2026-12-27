import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType2 = typeof import('@/lib/logger');
type ImportedModuleType0 = typeof import('@/lib/api-auth');
type ImportedModuleType1 = typeof import('@/lib/server/staff-access');

const mocks = vi.hoisted(() => ({
  withRateLimit: vi.fn(),
  readCouncilReport: vi.fn(),
}));

type CouncilMetricsModule = typeof import('@/features/admin/services/council-metrics');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  getClerkAuthUser: vi.fn(),
  assertAccountActive: vi.fn(),
}));
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType1>()),
  resolveStaffContext: vi.fn(),
}));
vi.mock('@/lib/rate-limit', () => ({
  REDIS_OUTAGE_POLICY_ENV: vi.fn(),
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
vi.mock('@/features/admin/services/council-metrics', async (importOriginal) => ({
  ...(await importOriginal<CouncilMetricsModule>()),
  readCouncilReport: mocks.readCouncilReport,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType2>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { NextRequest } from 'next/server';

import { getClerkAuthUser } from '@/lib/api-auth';
import { actAs, capabilityOf, expectCapabilityGate } from '../__tests__/staff-actors';
import { GET } from './route';

function request(query = ''): NextRequest {
  return new NextRequest(`https://agiworkforce.com/api/admin/council${query}`);
}

const REPORT = {
  available: true,
  stuck: { councils: 1, afterMinutes: 20 },
  cost: { providerCostMicrousd: 5 },
  charges: { averageMicrousd: 9 },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.withRateLimit.mockResolvedValue(null);
  actAs('ceo');
  mocks.readCouncilReport.mockResolvedValue(REPORT);
});

describe('GET /api/admin/council', () => {
  it('opens for the CEO, Operations and Engineering, and 404s for everyone else', async () => {
    await expectCapabilityGate(capabilityOf('GET', 'admin/council'), () => GET(request()));
  });

  it('refuses a customer and never reads a council', async () => {
    actAs('nobody');

    expect((await GET(request())).status).toBe(404);
    expect(mocks.readCouncilReport).not.toHaveBeenCalled();
  });

  it('stops at the rate limiter before it authenticates', async () => {
    mocks.withRateLimit.mockResolvedValue(new Response(null, { status: 429 }));

    expect((await GET(request())).status).toBe(429);
    expect(getClerkAuthUser).not.toHaveBeenCalled();
  });

  it('reads the requested window and does not cache the answer', async () => {
    const response = await GET(request('?from=2026-08-01&to=2026-08-31'));

    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    const input = mocks.readCouncilReport.mock.calls[0]?.[0];
    expect(input.from.toISOString()).toBe('2026-08-01T00:00:00.000Z');
    expect(input.to.toISOString()).toBe('2026-08-31T00:00:00.000Z');
  });

  it('sends money only to a role that may read it', async () => {
    const body = async () => (await (await GET(request())).json()) as Record<string, unknown>;

    expect(await body()).toEqual(REPORT);

    actAs('engineering');
    const engineering = await body();
    expect(engineering).toHaveProperty('cost');
    expect(engineering).not.toHaveProperty('charges');

    actAs('operations');
    const operations = await body();
    expect(operations).not.toHaveProperty('cost');
    expect(operations).not.toHaveProperty('charges');
    expect(operations).toHaveProperty('stuck', REPORT.stuck);
  });

  it('answers that Council is not available yet when the database lacks its tables', async () => {
    mocks.readCouncilReport.mockResolvedValue({ available: false });

    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ available: false });
  });
});
