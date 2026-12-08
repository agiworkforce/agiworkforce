import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType2 = typeof import('@/lib/logger');
type ImportedModuleType0 = typeof import('@/lib/api-auth');
type ImportedModuleType1 = typeof import('@/lib/server/staff-access');

const mocks = vi.hoisted(() => ({ withRateLimit: vi.fn(), readOverviewStats: vi.fn() }));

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
vi.mock('@/features/admin/services/overview-stats', () => ({
  readOverviewStats: mocks.readOverviewStats,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType2>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { NextRequest } from 'next/server';

import { PLATFORM_ADMIN_ENV_VAR } from '@/features/admin/lib/platform-admin-access';
import type { OverviewPlan } from '@/features/admin/services/overview-stats-plan';
import {
  ACTOR_NAMES,
  actAs,
  actorsHolding,
  capabilityOf,
  expectCapabilityGate,
  userIdOf,
  type ActorName,
} from '../__tests__/staff-actors';
import { GET } from './route';

function request(query = ''): NextRequest {
  return new NextRequest(`https://agiworkforce.com/api/admin/overview${query}`);
}

function lastCall(): { plan: OverviewPlan; sections: string[]; days: number | null } {
  const [plan, sections, days] = mocks.readOverviewStats.mock.lastCall as [
    OverviewPlan,
    string[],
    number | null,
  ];
  return { plan, sections, days };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env[PLATFORM_ADMIN_ENV_VAR] = userIdOf('ceo');
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.readOverviewStats.mockImplementation(async (_plan, sections: string[]) => ({
    generatedAt: '2026-12-08T12:00:00.000Z',
    windowDays: 30,
    sections,
  }));
  actAs('ceo');
});

describe('GET /api/admin/overview', () => {
  it('maps to the overview capability and opens for the CEO and every staff role', async () => {
    const capability = capabilityOf('GET', 'admin/overview');
    expect(capability).toBe('overview.view');
    expect(actorsHolding(capability)).toEqual(
      expect.arrayContaining(['ceo', 'support', 'finance', 'operations', 'engineering', 'analyst']),
    );
    await expectCapabilityGate(capability, () => GET(request()));
  });

  it('answers 404 to a customer and never reads a statistic', async () => {
    actAs('nobody');
    const response = await GET(request());
    expect(response.status).toBe(404);
    expect(mocks.readOverviewStats).not.toHaveBeenCalled();
  });

  it('gives a caller who is not staff the same 404 whatever it sends, spent rate limit included', async () => {
    actAs('nobody');
    mocks.withRateLimit.mockResolvedValue(new Response(null, { status: 429 }));
    expect((await GET(request('?section=money&days=7'))).status).toBe(404);
  });

  it('is not cached', async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('names the viewer by role so the page knows which panels to offer', async () => {
    for (const actor of ACTOR_NAMES.filter(
      (name): name is Exclude<ActorName, 'nobody'> => name !== 'nobody',
    )) {
      actAs(actor);
      const body = await (await GET(request())).json();
      expect(body.viewer.role, actor).toBe(actor === 'ceo' ? 'platform_admin' : actor);
    }
  });

  it.each([
    ['ceo', ['people', 'usage', 'money', 'broken'], true],
    ['analyst', ['people', 'usage', 'money', 'broken'], false],
    ['finance', ['people', 'money'], false],
    ['support', ['broken'], false],
    ['operations', ['broken'], false],
    ['engineering', ['usage', 'money', 'broken'], false],
  ] as const)(
    "opens to %s only the sections it holds, with security the CEO's alone",
    async (actor, sections, security) => {
      actAs(actor);
      const body = await (await GET(request())).json();
      expect(body.sections).toEqual(sections);
      expect(lastCall().plan.broken.has('security')).toBe(security);
    },
  );

  it('answers 404 when a role names a section it holds nothing for, and reads nothing', async () => {
    for (const [actor, section] of [
      ['support', 'money'],
      ['support', 'usage'],
      ['operations', 'money'],
      ['finance', 'usage'],
      ['finance', 'broken'],
      ['engineering', 'people'],
    ] as const) {
      actAs(actor);
      mocks.readOverviewStats.mockClear();
      expect((await GET(request(`?section=${section}`))).status, `${actor} ${section}`).toBe(404);
      expect(mocks.readOverviewStats).not.toHaveBeenCalled();
    }
  });

  it('answers 404 to a section that does not exist, even for the CEO', async () => {
    expect((await GET(request('?section=audit'))).status).toBe(404);
  });

  it('reads only the section named when the role holds it', async () => {
    actAs('analyst');
    const body = await (await GET(request('?section=usage'))).json();
    expect(body.sections).toEqual(['usage']);
    expect(lastCall().sections).toEqual(['usage']);
  });

  it('passes only a whole number of days and leaves the clamp to the service', async () => {
    await GET(request('?days=7'));
    expect(lastCall().days).toBe(7);
    await GET(request('?days=-3'));
    expect(lastCall().days).toBeNull();
    await GET(request('?days=7.5'));
    expect(lastCall().days).toBeNull();
    await GET(request('?days=abc'));
    expect(lastCall().days).toBeNull();
    await GET(request('?days=99999'));
    expect(lastCall().days).toBeNull();
  });

  it("passes the viewer's capabilities, never a role name, to the plan", async () => {
    actAs('finance');
    await GET(request());
    const { plan } = lastCall();
    expect(plan.money).toEqual({ revenue: true, providerCost: true });
    expect(plan.usage).toEqual([]);
  });
});
