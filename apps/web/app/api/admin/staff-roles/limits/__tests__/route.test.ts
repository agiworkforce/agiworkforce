import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Mod0 = typeof import('@/lib/logger');
type Mod1 = typeof import('@/lib/rate-limit');
type Mod2 = typeof import('@/lib/csrf');
type Mod3 = typeof import('@/lib/server/neon-db');
type Mod4 = typeof import('@/lib/security-audit');
type Mod5 = typeof import('@/lib/server/audit-last-change');

import { sanitizeAuditDetail } from '@/lib/security-audit';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Mod0>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<Mod1>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<Mod2>()),
  requireCsrfToken: vi.fn(async () => null),
}));

type Who = { kind: 'platform_admin' } | { kind: 'staff'; role: string } | null;

const state = vi.hoisted(() => ({
  who: null as Who,
  stepUp: true,
  order: [] as string[],
  stepUpCalls: [] as unknown[],
}));

vi.mock('@/lib/auth-guards', async () => {
  const { createError } = await import('@/lib/errors');
  const { roleHasCapability } = await import('@/features/admin/lib/staff-capabilities');
  return {
    requirePlatformAdmin: vi.fn(),
    requireStaffCapability: vi.fn(async (_request: unknown, capability: string) => {
      state.order.push('capability');
      const who = state.who;
      if (!who) throw createError.notFound('Not found.');
      if (who.kind === 'staff' && !roleHasCapability(who.role as never, capability as never)) {
        throw createError.notFound('Not found.');
      }
      return {
        userId: 'actor_1',
        staff: who.kind === 'staff' ? { ...who, email: 'a@b.test' } : who,
      };
    }),
  };
});

vi.mock('@/lib/server/step-up-auth', async () => {
  const { createError } = await import('@/lib/errors');
  return {
    STEP_UP_TOKEN_HEADER: vi.fn(),
    StepUpRequiredError: vi.fn(),
    isStepUpRequiredError: vi.fn(),
    requireStepUp: vi.fn(async (requirement: unknown) => {
      state.order.push('step-up');
      state.stepUpCalls.push(requirement);
      if (!state.stepUp) {
        throw createError.forbidden('Confirm it is you before completing this action.');
      }
      return {};
    }),
  };
});

const db = vi.hoisted(() => ({
  limits: {
    support_grant_max_microusd: '50000000',
    support_money_total_microusd_per_day: '100000000',
    support_usage_resets_per_day: 20,
    finance_grant_max_microusd: '500000000',
    finance_refund_max_microusd: '100000000',
    finance_money_total_microusd_per_day: '1000000000',
    finance_plan_changes_per_day: 20,
    test_account_override_days: 30,
  } as Record<string, unknown>,
  executed: [] as Array<{ sql: string; params: unknown[] | undefined }>,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const handle = {
    query: vi.fn(async (sql: string) =>
      sql.includes('from public.staff_limits') ? [db.limits] : [],
    ),
    execute: vi.fn(async (sql: string, params?: unknown[]) => {
      state.order.push('write');
      db.executed.push({ sql, params });
      return 1;
    }),
    transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => work(handle)),
  };
  return { ...(await importOriginal<Mod3>()), getNeonDb: () => handle };
});

const audits = vi.hoisted(() => [] as Array<{ userId?: string; detail?: Record<string, unknown> }>);
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<Mod4>()),
  recordAuditEvent: vi.fn(async (event: { userId?: string; detail?: Record<string, unknown> }) => {
    audits.push(event);
  }),
}));
vi.mock('@/lib/server/audit-last-change', async (importOriginal) => ({
  ...(await importOriginal<Mod5>()),
  readLastAuditedChanges: vi.fn(async () => new Map()),
  readNewestAuditRecord: vi.fn(async () => null),
}));

import { requireCsrfToken } from '@/lib/csrf';
import { withRateLimit } from '@/lib/rate-limit';
import { GET, POST } from '../route';

function req(method: string, body?: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/admin/staff-roles/limits', {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  state.who = { kind: 'platform_admin' };
  state.stepUp = true;
  state.order.length = 0;
  state.stepUpCalls.length = 0;
  db.executed.length = 0;
  audits.length = 0;
});

const change = { action: 'set', limits: { support_grant_max_microusd: 75000000 }, confirm: true };

describe('GET /api/admin/staff-roles/limits', () => {
  it('shows the CEO the stored limits', async () => {
    const res = await GET(req('GET'));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      limits: { support_grant_max_microusd: 50000000, finance_refund_max_microusd: 100000000 },
    });
  });

  it.each(['support', 'finance', 'engineering'])('answers 404 to the %s role', async (role) => {
    state.who = { kind: 'staff', role };
    expect((await GET(req('GET'))).status).toBe(404);
  });
});

describe('POST /api/admin/staff-roles/limits', () => {
  it('changes a limit after the step-up and audits the old and new value', async () => {
    const res = await POST(req('POST', change));
    expect(res.status).toBe(200);
    expect(state.order).toEqual(['capability', 'step-up', 'write']);
    expect(state.stepUpCalls[0]).toMatchObject({
      action: 'admin.limits_change',
      resourceId: 'staff_limits',
    });
    expect(db.executed[0]?.sql).toContain('support_grant_max_microusd = $1');
    expect(db.executed[0]?.params).toEqual([75000000]);
    const stored = sanitizeAuditDetail(audits[0]?.detail as never);
    expect(stored).toMatchObject({
      resourceId: 'staff_limits',
      actorRole: 'platform_admin',
      changesBefore: ['support_grant_max_microusd=50000000'],
      changesAfter: ['support_grant_max_microusd=75000000'],
    });
  });

  it('refuses without a step-up proof and writes nothing', async () => {
    state.stepUp = false;
    expect((await POST(req('POST', change))).status).toBe(403);
    expect(db.executed).toHaveLength(0);
    expect(audits).toHaveLength(0);
  });

  it.each(['support', 'finance', 'operations', 'engineering', 'analyst'])(
    'a %s staff member cannot raise a limit',
    async (role) => {
      state.who = { kind: 'staff', role };
      expect((await POST(req('POST', change))).status).toBe(404);
      expect(db.executed).toHaveLength(0);
    },
  );

  it.each([
    ['an unknown limit', { action: 'set', limits: { made_up: 1 }, confirm: true }],
    [
      'a negative value',
      { action: 'set', limits: { support_grant_max_microusd: -1 }, confirm: true },
    ],
    ['a fraction', { action: 'set', limits: { support_usage_resets_per_day: 1.5 }, confirm: true }],
    ['no confirmation', { action: 'set', limits: { support_grant_max_microusd: 1 } }],
    ['an empty change', { action: 'set', limits: {}, confirm: true }],
  ])('rejects %s and writes nothing', async (_label, body) => {
    const res = await POST(req('POST', body));
    expect(res.status).toBe(400);
    expect(db.executed).toHaveLength(0);
    expect(audits).toHaveLength(0);
  });

  it('refuses a rollback when no earlier value is recorded', async () => {
    const res = await POST(req('POST', { action: 'rollback', confirm: true }));
    expect(res.status).toBe(400);
    expect(db.executed).toHaveLength(0);
  });
});

describe('a caller who is not staff learns nothing from the refusals that come before the guard', () => {
  const handlers = [
    ['GET', GET],
    ['POST', POST],
  ] as const;

  it.each(handlers)(
    'answers %s 404 whatever the CSRF token and rate limit say',
    async (method, handler) => {
      state.who = null;
      vi.mocked(requireCsrfToken).mockResolvedValue(
        NextResponse.json({ error: { code: 'CSRF_REQUIRED' } }, { status: 403 }),
      );
      vi.mocked(withRateLimit).mockResolvedValue(new NextResponse(null, { status: 429 }));
      try {
        const body = method === 'GET' ? undefined : { userId: 'u', confirm: true };
        const response = await handler(req(method, body));
        expect(response.status).toBe(404);
      } finally {
        vi.mocked(requireCsrfToken).mockResolvedValue(null);
        vi.mocked(withRateLimit).mockResolvedValue(null);
      }
    },
  );

  it('still counts the refused attempt against the rate limit', async () => {
    state.who = null;
    vi.mocked(withRateLimit).mockClear();
    await handlers[0]?.[1](req(handlers[0][0]));
    expect(withRateLimit).toHaveBeenCalled();
  });

  it('runs the guard before the CSRF check and the rate limit for staff too', async () => {
    state.who = { kind: 'platform_admin' };
    state.order.length = 0;
    vi.mocked(requireCsrfToken).mockImplementation(async () => {
      state.order.push('csrf');
      return null;
    });
    await handlers[1]?.[1](req(handlers[1][0], { userId: 'u', confirm: true }));
    expect(state.order.indexOf('capability')).toBeLessThan(state.order.indexOf('csrf'));
    vi.mocked(requireCsrfToken).mockResolvedValue(null);
  });
});
