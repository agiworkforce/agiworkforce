import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType2 = typeof import('@/lib/logger');
type ImportedModuleType0 = typeof import('@/lib/api-auth');
type ImportedModuleType1 = typeof import('@/lib/server/staff-access');

const mocks = vi.hoisted(() => ({
  withRateLimit: vi.fn(),
  readProductMetrics: vi.fn(),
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
vi.mock('@/features/admin/services/product-metrics', () => ({
  DEFAULT_PRODUCT_ANALYTICS_RETENTION_DAYS: vi.fn(),
  PRODUCT_ANALYTICS_RETENTION_ENV: vi.fn(),
  activityUserIds: vi.fn(),
  qualityMetrics: vi.fn(),
  readActiveAccounts: vi.fn(),
  readPaidPlanMix: vi.fn(),
  resolveProductAnalyticsRetentionDays: vi.fn(),
  retentionBounds: vi.fn(),
  rollUpProductMetrics: vi.fn(),
  readProductMetrics: mocks.readProductMetrics,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType2>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { NextRequest } from 'next/server';

import { getClerkAuthUser } from '@/lib/api-auth';
import { ACTOR_NAMES, actAs, capabilityOf, expectCapabilityGate } from '../__tests__/staff-actors';
import { GET } from './route';

const ROUTE = '/api/admin/product-metrics';

function request(query = ''): NextRequest {
  return new NextRequest(`https://agiworkforce.com${ROUTE}${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.withRateLimit.mockResolvedValue(null);
  actAs('ceo');
  mocks.readProductMetrics.mockResolvedValue({ from: '', to: '', metrics: [] });
});

describe(`GET ${ROUTE}`, () => {
  /**
   * requirePlatformAdmin answers 404 rather than 403 on purpose: an operator
   * console must not confirm its own existence to a customer.
   */
  it('refuses a customer and never measures anything', async () => {
    actAs('nobody');

    const response = await GET(request());

    expect(response.status).toBe(404);
    expect(mocks.readProductMetrics).not.toHaveBeenCalled();
  });

  it('stops at the rate limit before the admin gate', async () => {
    mocks.withRateLimit.mockResolvedValue(new Response(null, { status: 429 }));

    const response = await GET(request());

    expect(response.status).toBe(429);
    expect(getClerkAuthUser).not.toHaveBeenCalled();
  });

  it('measures the requested window', async () => {
    await GET(request('?from=2026-08-01T00:00:00.000Z&to=2026-09-01T00:00:00.000Z'));

    const [input] = mocks.readProductMetrics.mock.calls[0] as [{ from: Date; to: Date }];
    expect(input.from.toISOString()).toBe('2026-08-01T00:00:00.000Z');
    expect(input.to.toISOString()).toBe('2026-09-01T00:00:00.000Z');
  });

  it('falls back to the last thirty days when a bound is unreadable', async () => {
    await GET(request('?from=whenever&to=2026-09-01T00:00:00.000Z'));

    const [input] = mocks.readProductMetrics.mock.calls[0] as [{ from: Date; to: Date }];
    const days = (input.to.getTime() - input.from.getTime()) / 86_400_000;
    expect(days).toBe(30);
  });

  it('never caches a figure about the business', async () => {
    const response = await GET(request());

    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });
});

describe('GET /api/admin/product-metrics staff access', () => {
  it('opens for the CEO and the Analyst, and 404s for everyone else', async () => {
    await expectCapabilityGate(capabilityOf('GET', 'admin/product-metrics'), () => GET(request()));
  });

  it('answers 404 to an account with no role', async () => {
    actAs('nobody');
    expect((await GET(request())).status).toBe(404);
    expect(ACTOR_NAMES).toContain('nobody');
  });
});
