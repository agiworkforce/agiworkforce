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
  stepUpCalls: [] as Array<{ action: string; resourceId: string }>,
}));

vi.mock('@/lib/auth-guards', async (importOriginal) => {
  const { createError } = await import('@/lib/errors');
  const { roleHasCapability } = await import('@/features/admin/lib/staff-capabilities');
  return {
    ...(await importOriginal<AuthGuardsModule>()),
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

vi.mock('@/lib/server/step-up-auth', async (importOriginal) => {
  const { createError } = await import('@/lib/errors');
  return {
    ...(await importOriginal<StepUpAuthModule>()),
    requireStepUp: vi.fn(async (requirement: { action: string; resourceId: string }) => {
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
  rows: new Map<string, unknown>(),
  executed: [] as Array<{ sql: string; params: unknown[] | undefined }>,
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
}));
const audits = vi.hoisted(
  () =>
    [] as Array<{
      userId?: string;
      required?: boolean;
      detail?: Record<string, unknown>;
    }>,
);

vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const handle = {
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      if (sql.startsWith('select key, value from public.platform_settings')) {
        return [...db.rows].map(([key, value]) => ({ key, value }));
      }
      if (sql.includes('select value from public.platform_settings where key')) {
        return db.rows.has(String(params?.[0]))
          ? [{ value: db.rows.get(String(params?.[0])) }]
          : [];
      }
      if (sql.includes('from public.staff_limits')) return [db.limits];
      if (sql.includes('from public.security_audit_logs')) {
        const keys = (params?.[2] as string[] | undefined) ?? [];
        const newest = new Map<string, unknown>();
        for (const audit of audits) {
          const id = String(audit.detail?.['resourceId']);
          if (keys.includes(id)) {
            newest.set(id, {
              resource_id: id,
              user_id: audit.userId ?? null,
              created_at: new Date().toISOString(),
              details: {
                ...sanitizeAuditDetail(audit.detail as never),
                resource_type: audit.detail?.['resourceType'],
                resource_id: id,
              },
            });
          }
        }
        return [...newest.values()];
      }
      return [];
    }),
    execute: vi.fn(async (sql: string, params?: unknown[]) => {
      state.order.push('write');
      db.executed.push({ sql, params });
      if (sql.startsWith('insert into public.platform_settings')) {
        db.rows.set(String(params?.[0]), JSON.parse(String(params?.[1])));
      }
      if (sql.startsWith('delete from public.platform_settings'))
        db.rows.delete(String(params?.[0]));
      return 1;
    }),
    transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => work(handle)),
  };
  return { ...(await importOriginal<Mod3>()), getNeonDb: () => handle };
});

vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<Mod4>()),
  recordAuditEvent: vi.fn(
    async (event: { userId?: string; required?: boolean; detail?: Record<string, unknown> }) => {
      audits.push(event);
    },
  ),
}));
vi.mock('@/lib/server/audit-last-change', async (importOriginal) => ({
  ...(await importOriginal<Mod5>()),
  readLastAuditedChanges: vi.fn(async () => new Map()),
  readLastAuditedChangesByChangedKey: vi.fn(async () => new Map()),
  readNewestAuditRecord: vi.fn(async () => null),
  resolveActorLabels: vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, id]))),
}));

import { requireCsrfToken } from '@/lib/csrf';
import { withRateLimit } from '@/lib/rate-limit';
import { clearSettingsCache } from '@/lib/server/settings-registry';
import { GET, POST } from '../route';

type AuthGuardsModule = typeof import('@/lib/auth-guards');
type StepUpAuthModule = typeof import('@/lib/server/step-up-auth');

function req(method: string, body?: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/admin/settings', {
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
  db.rows.clear();
  db.executed.length = 0;
  audits.length = 0;
  clearSettingsCache();
});

const GATE = 'route_health_max_ttft_p95_ratio';
const setGate = { action: 'set', key: GATE, value: 1.5 };

describe('GET /api/admin/settings', () => {
  it('shows the CEO every setting with its value, default and source', async () => {
    const res = await GET(req('GET'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      settings: Array<{ key: string }>;
      storeAvailable: boolean;
    };
    expect(body.storeAvailable).toBe(true);
    expect(body.settings.map((entry) => entry.key)).toContain('ADS_MAX_PER_DAY');
    expect(body.settings.find((entry) => entry.key === GATE)).toMatchObject({
      value: 1.25,
      default: 1.25,
      source: 'default',
      editable: true,
    });
  });

  it('shows Engineering only what it may read, marking the one it owns as editable', async () => {
    state.who = { kind: 'staff', role: 'engineering' };
    const res = await GET(req('GET'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { settings: Array<{ key: string; editable: boolean }> };
    expect(body.settings.map((entry) => entry.key)).not.toContain('ADS_MAX_PER_DAY');
    expect(body.settings.map((entry) => entry.key)).not.toContain('finance_refund_max_microusd');
    expect(body.settings.filter((entry) => entry.editable).map((entry) => entry.key)).toEqual([
      'test_account_list_limit',
    ]);
  });

  it('shows Finance its own limits and the refund policy it applies, read-only, and nothing else', async () => {
    state.who = { kind: 'staff', role: 'finance' };
    const body = (await (await GET(req('GET'))).json()) as {
      settings: Array<{ key: string; editable: boolean }>;
    };
    const refundPolicy = new Set([
      'REFUND_UNUSED_WINDOW_DAYS',
      'REFUND_DISCRETIONARY_PER_ACCOUNT',
      'REFUND_AUTO_CEILING_MICROUSD',
    ]);
    expect(
      body.settings.every(
        (entry) =>
          (entry.key.startsWith('finance_') || refundPolicy.has(entry.key)) && !entry.editable,
      ),
    ).toBe(true);
    expect(body.settings.filter((entry) => refundPolicy.has(entry.key))).toHaveLength(3);
  });

  it.each(['support', 'analyst'])('answers 404 to the %s role', async (role) => {
    state.who = { kind: 'staff', role };
    expect((await GET(req('GET'))).status).toBe(404);
  });

  it('answers 404 to anyone with no staff access', async () => {
    state.who = null;
    expect((await GET(req('GET'))).status).toBe(404);
  });
});

describe('POST /api/admin/settings, setting a value', () => {
  it('changes it after the step-up, bound to the setting and the value, and audits the role, before and after', async () => {
    const res = await POST(req('POST', setGate));
    expect(res.status).toBe(200);
    expect(state.order).toEqual(['capability', 'step-up', 'write']);
    expect(state.stepUpCalls[0]).toMatchObject({
      action: 'admin.settings_change',
      resourceId: `setting|${GATE}|set|1.5`,
    });
    expect(db.rows.get(GATE)).toBe(1.5);
    await expect(res.json()).resolves.toMatchObject({
      setting: { key: GATE, value: 1.5, source: 'override' },
    });
    expect(audits[0]?.required).toBe(true);
    expect(sanitizeAuditDetail(audits[0]?.detail as never)).toMatchObject({
      resourceId: GATE,
      actorRole: 'platform_admin',
      status: 'set',
      changesBefore: [`${GATE}=null`],
      changesAfter: [`${GATE}=1.5`],
    });
  });

  it('lets Engineering change the setting it owns, and records that role', async () => {
    state.who = { kind: 'staff', role: 'engineering' };
    const res = await POST(
      req('POST', { action: 'set', key: 'test_account_list_limit', value: 100 }),
    );
    expect(res.status).toBe(200);
    expect(sanitizeAuditDetail(audits[0]?.detail as never)).toMatchObject({
      actorRole: 'engineering',
      changesAfter: ['test_account_list_limit=100'],
    });
  });

  it('refuses without a step-up proof and writes nothing', async () => {
    state.stepUp = false;
    expect((await POST(req('POST', setGate))).status).toBe(403);
    expect(db.rows.size).toBe(0);
    expect(audits).toHaveLength(0);
  });

  it('refuses a role that reads the setting but does not own it, without asking for a proof', async () => {
    state.who = { kind: 'staff', role: 'engineering' };
    const res = await POST(req('POST', setGate));
    expect(res.status).toBe(403);
    expect(state.stepUpCalls).toHaveLength(0);
    expect(db.rows.size).toBe(0);
  });

  it.each([
    ['finance', GATE],
    ['operations', 'test_account_list_limit'],
    ['engineering', 'ADS_MAX_PER_DAY'],
    ['engineering', 'no_such_setting'],
  ])('answers 404 when the %s role may not read %s', async (role, key) => {
    state.who = { kind: 'staff', role };
    const res = await POST(req('POST', { action: 'set', key, value: 1 }));
    expect(res.status).toBe(404);
    expect(state.stepUpCalls).toHaveLength(0);
    expect(db.rows.size).toBe(0);
  });

  it.each(['support', 'analyst'])('answers 404 to the %s role', async (role) => {
    state.who = { kind: 'staff', role };
    expect((await POST(req('POST', setGate))).status).toBe(404);
    expect(db.rows.size).toBe(0);
  });

  it.each([
    ['above the bound', { action: 'set', key: GATE, value: 3.5 }],
    ['below the bound', { action: 'set', key: GATE, value: 0.5 }],
    ['too many decimal places', { action: 'set', key: GATE, value: 1.23456 }],
    ['the wrong type', { action: 'set', key: GATE, value: '1.5' }],
    ['a fraction for a whole number', { action: 'set', key: 'ADS_MAX_PER_DAY', value: 1.5 }],
    ['no value', { action: 'set', key: GATE }],
    ['an unknown field', { action: 'set', key: GATE, value: 1.5, extra: true }],
    ['an unknown action', { action: 'delete', key: GATE }],
  ])('rejects %s before asking for a proof, and writes nothing', async (_label, body) => {
    const res = await POST(req('POST', body));
    expect(res.status).toBe(400);
    expect(state.stepUpCalls).toHaveLength(0);
    expect(db.executed).toHaveLength(0);
    expect(audits).toHaveLength(0);
  });

  it('needs the typed phrase to shorten the analytics retention', async () => {
    const body = { action: 'set', key: 'AGI_PRODUCT_ANALYTICS_RETENTION_DAYS', value: 90 };
    expect((await POST(req('POST', body))).status).toBe(400);
    expect(db.rows.size).toBe(0);
    expect((await POST(req('POST', { ...body, confirm: 'delete older analytics' }))).status).toBe(
      200,
    );
    expect(db.rows.get('AGI_PRODUCT_ANALYTICS_RETENTION_DAYS')).toBe(90);
  });

  it('writes a staff limit through the staff limits owner, which audits it, for the CEO only', async () => {
    const body = { action: 'set', key: 'finance_refund_max_microusd', value: 50_000_000 };
    state.who = { kind: 'staff', role: 'finance' };
    expect((await POST(req('POST', body))).status).toBe(403);
    expect(db.executed).toHaveLength(0);
    state.who = { kind: 'platform_admin' };
    expect((await POST(req('POST', body))).status).toBe(200);
    expect(db.executed[0]?.sql).toContain('finance_refund_max_microusd = $1');
    expect(db.executed[0]?.params).toEqual([50_000_000]);
    expect(sanitizeAuditDetail(audits[0]?.detail as never)).toMatchObject({
      resourceId: 'staff_limits',
      actorRole: 'platform_admin',
      changesBefore: ['finance_refund_max_microusd=100000000'],
      changesAfter: ['finance_refund_max_microusd=50000000'],
    });
  });
});

describe('POST /api/admin/settings, rolling back', () => {
  it('restores the earlier value after a step-up bound to that value, and audits the rollback', async () => {
    await POST(req('POST', setGate));
    await POST(req('POST', { action: 'set', key: GATE, value: 2 }));
    state.stepUpCalls.length = 0;
    const res = await POST(req('POST', { action: 'rollback', key: GATE, expected: 1.5 }));
    expect(res.status).toBe(200);
    expect(state.stepUpCalls[0]).toMatchObject({
      action: 'admin.settings_change',
      resourceId: `setting|${GATE}|rollback|1.5`,
    });
    expect(db.rows.get(GATE)).toBe(1.5);
    expect(sanitizeAuditDetail(audits.at(-1)?.detail as never)).toMatchObject({
      status: 'rolled_back',
      changesBefore: [`${GATE}=2`],
      changesAfter: [`${GATE}=1.5`],
    });
  });

  it('clears the stored value when the first change is rolled back', async () => {
    await POST(req('POST', setGate));
    const res = await POST(req('POST', { action: 'rollback', key: GATE, expected: null }));
    expect(res.status).toBe(200);
    expect(state.stepUpCalls.at(-1)?.resourceId).toBe(`setting|${GATE}|rollback|default`);
    expect(db.rows.has(GATE)).toBe(false);
  });

  it('refuses when no earlier value is recorded, and without a proof', async () => {
    const res = await POST(req('POST', { action: 'rollback', key: GATE, expected: null }));
    expect(res.status).toBe(400);
    expect(db.executed).toHaveLength(0);
    state.stepUp = false;
    await POST(req('POST', setGate));
    expect(db.rows.size).toBe(0);
  });

  it('refuses a rollback for a value other than the one recorded', async () => {
    await POST(req('POST', setGate));
    await POST(req('POST', { action: 'set', key: GATE, value: 2 }));
    const res = await POST(req('POST', { action: 'rollback', key: GATE, expected: null }));
    expect(res.status).toBe(409);
    expect(db.rows.get(GATE)).toBe(2);
  });

  it('is refused to a role that does not own the setting', async () => {
    await POST(req('POST', setGate));
    state.who = { kind: 'staff', role: 'engineering' };
    const res = await POST(req('POST', { action: 'rollback', key: GATE, expected: null }));
    expect(res.status).toBe(403);
    expect(db.rows.get(GATE)).toBe(1.5);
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
        const response = await handler(req(method, method === 'GET' ? undefined : setGate));
        expect(response.status).toBe(404);
      } finally {
        vi.mocked(requireCsrfToken).mockResolvedValue(null);
        vi.mocked(withRateLimit).mockResolvedValue(null);
      }
    },
  );

  it('runs the guard before the CSRF check for staff too', async () => {
    vi.mocked(requireCsrfToken).mockImplementation(async () => {
      state.order.push('csrf');
      return null;
    });
    await POST(req('POST', setGate));
    expect(state.order.indexOf('capability')).toBeLessThan(state.order.indexOf('csrf'));
    vi.mocked(requireCsrfToken).mockResolvedValue(null);
  });
});
