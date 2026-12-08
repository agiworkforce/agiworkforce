import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/api-auth');
type ImportedModuleType1 = typeof import('@/lib/server/staff-access');

const mocks = vi.hoisted(() => ({
  withRateLimit: vi.fn(),
}));

vi.mock('server-only', () => ({}));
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
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  getClerkAuthUser: vi.fn(),
  assertAccountActive: vi.fn(),
}));
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType1>()),
  resolveStaffContext: vi.fn(),
}));

import { NextRequest } from 'next/server';
import { ACTOR_NAMES, actAs, capabilityOf, expectCapabilityGate } from '../__tests__/staff-actors';
import { GET } from './route';

function request() {
  return new NextRequest('https://agiworkforce.com/api/admin/service-dashboards');
}

/**
 * The three shapes a panel may take. `max by` is the gauge class: a state or a
 * depth reading has no _total to rate and no _bucket to take a quantile over,
 * so reading one as either returns an empty series rather than failing loudly.
 */
const PANEL_QUERY_SHAPE = /rate\(|histogram_quantile|^max by \(/u;

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  mocks.withRateLimit.mockResolvedValue(null);
  actAs('ceo');
});

describe('GET /api/admin/service-dashboards', () => {
  it('reads nothing when the caller is not a platform admin', async () => {
    actAs('nobody');
    const response = await GET(request());
    expect(response.status).toBeGreaterThanOrEqual(400);
  });

  it('serves every panel with the query that draws it', async () => {
    const response = await GET(request());
    const body = (await response.json()) as {
      dashboards: { id: string; panels: { id: string; query: string }[] }[];
    };

    const ids = body.dashboards.map((dashboard) => dashboard.id);
    expect(ids).toContain('http-traffic');
    expect(ids).toContain('browser-health');
    expect(ids).toContain('notification-delivery');
    expect(ids).toContain('security-and-identity');
    expect(ids).toContain('connector-health');
    expect(ids).toContain('turn-latency-and-cost');
    expect(ids).toContain('refusals-and-rejections');
    for (const dashboard of body.dashboards) {
      expect(dashboard.panels.length).toBeGreaterThan(0);
      for (const panel of dashboard.panels) expect(panel.query).toMatch(PANEL_QUERY_SHAPE);
    }
  });

  it('says a panel has nothing to read when no metrics backend is configured', async () => {
    vi.stubEnv('AGI_OTEL_EXPORTER_ENDPOINT', '');
    const body = (await (await GET(request())).json()) as { metricsBackendConfigured: boolean };
    expect(body.metricsBackendConfigured).toBe(false);
  });

  it('names the service the panels query once an exporter is set', async () => {
    vi.stubEnv('AGI_OTEL_EXPORTER_ENDPOINT', 'https://collector.internal:4318');
    vi.stubEnv('AGI_OTEL_SERVICE_NAME', 'agiworkforce-web');
    const body = (await (await GET(request())).json()) as {
      metricsBackendConfigured: boolean;
      serviceName: string | null;
    };
    expect(body.metricsBackendConfigured).toBe(true);
    expect(body.serviceName).toBe('agiworkforce-web');
  });

  it('never caches an operator read', async () => {
    expect((await GET(request())).headers.get('Cache-Control')).toBe('private, no-store');
  });
});

describe('GET /api/admin/service-dashboards staff access', () => {
  it('opens for the CEO, Operations and Engineering, and 404s for everyone else', async () => {
    await expectCapabilityGate(capabilityOf('GET', 'admin/service-dashboards'), () =>
      GET(request()),
    );
  });

  it('answers 404 to an account with no role', async () => {
    actAs('nobody');
    expect((await GET(request())).status).toBe(404);
    expect(ACTOR_NAMES).toContain('nobody');
  });
});
