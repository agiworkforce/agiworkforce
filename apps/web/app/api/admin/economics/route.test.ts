import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType2 = typeof import('@/lib/logger');
type ImportedModuleType0 = typeof import('@/lib/api-auth');
type ImportedModuleType1 = typeof import('@/lib/server/staff-access');

const mocks = vi.hoisted(() => ({
  withRateLimit: vi.fn(),
  readEconomicsSummary: vi.fn(),
}));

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
vi.mock('@/features/admin/services/economics-summary', async () => {
  const actual = await vi.importActual<ImportedModule0>(
    '@/features/admin/services/economics-summary',
  );
  return { ...actual, readEconomicsSummary: mocks.readEconomicsSummary };
});
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType2>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { NextRequest } from 'next/server';

import { getClerkAuthUser } from '@/lib/api-auth';
import { ACTOR_NAMES, actAs, capabilityOf, expectCapabilityGate } from '../__tests__/staff-actors';
import { GET } from './route';

function request(query = ''): NextRequest {
  return new NextRequest(`https://agiworkforce.com/api/admin/economics${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.withRateLimit.mockResolvedValue(null);
  actAs('ceo');
  mocks.readEconomicsSummary.mockResolvedValue({ groups: [], totals: {} });
});

describe('GET /api/admin/economics', () => {
  /**
   * requirePlatformAdmin answers 404 rather than 403 on purpose: an operator
   * console must not confirm its own existence to a customer.
   */
  it('refuses a customer and never reads the ledger', async () => {
    actAs('nobody');

    const response = await GET(request());

    expect(response.status).toBe(404);
    expect(mocks.readEconomicsSummary).not.toHaveBeenCalled();
  });

  it('reads the summary for an admin and does not cache it', async () => {
    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(mocks.readEconomicsSummary).toHaveBeenCalledTimes(1);
  });

  it('passes the requested window and grouping through', async () => {
    await GET(request('?from=2026-08-01&to=2026-08-31&group_by=provider'));

    const input = mocks.readEconomicsSummary.mock.calls[0]?.[0];
    expect(input.groupBy).toBe('provider');
    expect(input.from.toISOString()).toBe('2026-08-01T00:00:00.000Z');
    expect(input.to.toISOString()).toBe('2026-08-31T00:00:00.000Z');
  });

  it('falls back to the total grouping when the parameter is not a grouping', async () => {
    await GET(request('?group_by=whatever'));

    expect(mocks.readEconomicsSummary.mock.calls[0]?.[0].groupBy).toBe('total');
  });

  it('answers the rate limiter before touching the guard', async () => {
    mocks.withRateLimit.mockResolvedValue(new Response(null, { status: 429 }));

    const response = await GET(request());

    expect(response.status).toBe(429);
    expect(getClerkAuthUser).not.toHaveBeenCalled();
  });
});

type ImportedModule0 = typeof import('@/features/admin/services/economics-summary');

describe('GET /api/admin/economics staff access', () => {
  it('opens for the CEO and the roles that hold economics.read, and 404s for everyone else', async () => {
    await expectCapabilityGate(capabilityOf('GET', 'admin/economics'), () => GET(request()));
  });

  it('answers 404 to an account with no role without reading anything', async () => {
    actAs('nobody');
    expect((await GET(request())).status).toBe(404);
    expect(ACTOR_NAMES).toContain('nobody');
  });
});
