import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/api-auth');
type ImportedModuleType1 = typeof import('@/lib/server/staff-access');
type ImportedModuleType2 = typeof import('@/lib/security-audit');
type ImportedModuleType3 = typeof import('@/features/admin/services/operator-waitlist');
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  getClerkAuthUser: vi.fn(),
  assertAccountActive: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType1>()),
  resolveStaffContext: vi.fn(),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType2>()),
  logSecurityEvent: vi.fn(async () => undefined),
}));
vi.mock('@/features/admin/services/operator-waitlist', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType3>()),
  readPublicWaitlist: vi.fn(async () => ({ total: 0, entries: [], nextCursor: null })),
  readUpgradeWaitlist: vi.fn(async () => ({ total: 0, entries: [], nextCursor: null })),
}));
vi.mock('@/features/admin/services/service-health-metrics', () => ({
  readServiceHealth: vi.fn(async () => ({ services: [] })),
}));
vi.mock('@/features/admin/services/route-economics', () => ({
  readRouteEconomics: vi.fn(async () => ({ routes: [] })),
}));
vi.mock('@/features/admin/services/routing-health-metrics', () => ({
  isKnownRoutingProvider: vi.fn(() => true),
  readProviderRouteHealth: vi.fn(async () => []),
  readRoutingHealth: vi.fn(async () => ({ providers: [] })),
}));
vi.mock('@/lib/feature-flags/flag-store', () => ({ listFlagDefinitions: vi.fn(async () => []) }));
vi.mock('@/lib/services/model-rollout/rollout-evaluation-service', () => ({
  DEFAULT_ROLLOUT_EVALUATION_CONFIG: {},
  ROLLOUT_EVALUATION_ENV: {},
  detectRolloutAlerts: vi.fn(),
  purgeExpiredRoutingTraces: vi.fn(),
  readCohortMetrics: vi.fn(),
  recordRolloutBenchmarks: vi.fn(),
  resolveRolloutEvaluationConfig: vi.fn(),
  listRecentRolloutBenchmarks: vi.fn(async () => []),
}));

import { PLATFORM_ADMIN_ENV_VAR } from '@/features/admin/lib/platform-admin-access';
import {
  ACTOR_NAMES,
  actAs,
  capabilityOf,
  expectCapabilityGate,
  userIdOf,
} from './__tests__/staff-actors';
import { GET as modelRollout } from './model-rollout/route';
import { GET as routeEconomics } from './route-economics/route';
import { GET as routingHealth } from './routing-health/route';
import { GET as serviceHealth } from './service-health/route';
import { GET as waitlist } from './waitlist/route';

function request(path: string): NextRequest {
  return new NextRequest(`https://agiworkforce.com/api/admin/${path}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env[PLATFORM_ADMIN_ENV_VAR] = userIdOf('ceo');
});

describe('read routes follow the capability registry', () => {
  it('service-health opens for the CEO, Operations and Engineering', async () => {
    await expectCapabilityGate(capabilityOf('GET', 'admin/service-health'), () =>
      serviceHealth(request('service-health')),
    );
  });

  it('routing-health opens for the CEO, Operations and Engineering', async () => {
    await expectCapabilityGate(capabilityOf('GET', 'admin/routing-health'), () =>
      routingHealth(request('routing-health')),
    );
  });

  it('route-economics opens for the CEO, Finance and the Analyst', async () => {
    await expectCapabilityGate(capabilityOf('GET', 'admin/route-economics'), () =>
      routeEconomics(request('route-economics')),
    );
  });

  it('model-rollout opens for the CEO and Engineering', async () => {
    await expectCapabilityGate(capabilityOf('GET', 'admin/model-rollout'), () =>
      modelRollout(request('model-rollout')),
    );
  });

  it('waitlist is the CEO alone: it lists email addresses, which no staff role reads', async () => {
    for (const actor of ACTOR_NAMES) {
      actAs(actor);
      const status = (await waitlist(request('waitlist'))).status;
      if (actor === 'ceo') expect(status, actor).not.toBe(404);
      else expect(status, actor).toBe(404);
    }
  });

  it('an account with no role gets 404 on all five', async () => {
    actAs('nobody');
    for (const [handler, path] of [
      [serviceHealth, 'service-health'],
      [routingHealth, 'routing-health'],
      [routeEconomics, 'route-economics'],
      [modelRollout, 'model-rollout'],
      [waitlist, 'waitlist'],
    ] as const) {
      expect((await handler(request(path))).status, path).toBe(404);
    }
  });
});
