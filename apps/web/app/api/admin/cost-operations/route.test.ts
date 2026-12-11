import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType2 = typeof import('@/lib/logger');
type ImportedModuleType0 = typeof import('@/lib/api-auth');
type ImportedModuleType1 = typeof import('@/lib/server/staff-access');
type ScanModule0 = typeof import('@/lib/services/cost-rollups');

const mocks = vi.hoisted(() => ({
  withRateLimit: vi.fn(),
  readCostOperations: vi.fn(),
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
vi.mock('@/lib/services/cost-rollups', async () => {
  const actual = await vi.importActual<ScanModule0>('@/lib/services/cost-rollups');
  return { ...actual, readCostOperations: mocks.readCostOperations };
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
  return new NextRequest(`https://agiworkforce.com/api/admin/cost-operations${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.withRateLimit.mockResolvedValue(null);
  actAs('ceo');
  mocks.readCostOperations.mockResolvedValue({ rollup: { rows: [] }, loopSuspects: [] });
});

describe('GET /api/admin/cost-operations', () => {
  it('refuses a customer and never reads the ledger', async () => {
    actAs('nobody');

    const response = await GET(request());

    expect(response.status).toBe(404);
    expect(mocks.readCostOperations).not.toHaveBeenCalled();
  });

  it('stops at the rate limiter before it authenticates', async () => {
    mocks.withRateLimit.mockResolvedValue(new Response(null, { status: 429 }));

    expect((await GET(request())).status).toBe(429);
    expect(getClerkAuthUser).not.toHaveBeenCalled();
  });

  it('reads the report for an admin and does not cache it', async () => {
    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(mocks.readCostOperations).toHaveBeenCalledTimes(1);
  });

  it('passes the requested window and dimension through', async () => {
    await GET(request('?from=2026-08-01&to=2026-08-31&group_by=workspace'));

    const input = mocks.readCostOperations.mock.calls[0]?.[0];
    expect(input.dimension).toBe('workspace');
    expect(input.from.toISOString()).toBe('2026-08-01T00:00:00.000Z');
    expect(input.to.toISOString()).toBe('2026-08-31T00:00:00.000Z');
  });

  it('falls back to capability when the dimension is not one', async () => {
    await GET(request('?group_by=whatever'));

    expect(mocks.readCostOperations.mock.calls[0]?.[0].dimension).toBe('capability');
  });

  it('ignores a loop threshold that is not a positive number', async () => {
    await GET(request('?loop_event_threshold=-4&loop_window_minutes=30'));

    const input = mocks.readCostOperations.mock.calls[0]?.[0];
    expect(input.eventThreshold).toBeUndefined();
    expect(input.windowMinutes).toBe(30);
  });
});

describe('GET /api/admin/cost-operations staff access', () => {
  it('opens for the CEO, Finance, Engineering and the Analyst, and 404s for everyone else', async () => {
    await expectCapabilityGate(capabilityOf('GET', 'admin/cost-operations'), () => GET(request()));
  });

  it('answers 404 to an account with no role and never reads the ledger', async () => {
    actAs('nobody');
    expect((await GET(request())).status).toBe(404);
    expect(mocks.readCostOperations).not.toHaveBeenCalled();
    expect(ACTOR_NAMES).toContain('nobody');
  });

  it('removes what customers were charged for a role that may read provider cost only', async () => {
    const row = {
      key: 'chat',
      events: 3,
      providerCostMicrousd: 1_000,
      customerValueMicrousd: 4_000,
      cacheHits: 0,
      cacheAvoidedMicrousd: 0,
      cacheSavingsMicrousd: 0,
      cacheSavingsShare: null,
    };
    mocks.readCostOperations.mockResolvedValue({
      rollup: { rows: [row], totals: row },
      loopSuspects: [],
    });

    actAs('engineering');
    const engineering = (await (await GET(request())).json()) as {
      rollup: { rows: Array<object>; totals: object };
    };
    expect(engineering.rollup.rows[0]).not.toHaveProperty('customerValueMicrousd');
    expect(engineering.rollup.totals).not.toHaveProperty('customerValueMicrousd');
    expect(engineering.rollup.rows[0]).toHaveProperty('providerCostMicrousd', 1_000);

    for (const actor of ['ceo', 'finance', 'analyst'] as const) {
      actAs(actor);
      const body = (await (await GET(request())).json()) as { rollup: { rows: Array<object> } };
      expect(body.rollup.rows[0], actor).toHaveProperty('customerValueMicrousd', 4_000);
    }
  });
});
