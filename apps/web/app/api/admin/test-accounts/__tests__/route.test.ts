import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Mod0 = typeof import('@/lib/logger');
type Mod1 = typeof import('@/lib/rate-limit');
type Mod2 = typeof import('@/lib/csrf');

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
    requirePlatformAdmin: vi.fn(async () => {
      state.order.push('platform-admin');
      if (state.who?.kind !== 'platform_admin') throw createError.notFound('Not found.');
      return { userId: 'actor_1' };
    }),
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

const service = vi.hoisted(() => ({
  listTestAccounts: vi.fn(),
  registerTestAccount: vi.fn(),
  removeTestAccount: vi.fn(),
  setTestAccountPlanOverride: vi.fn(),
  testAccountPlanOptions: vi.fn(() => [{ tier: 'premium', label: 'Premium' }]),
  TEST_ACCOUNT_REASON_MAX_LENGTH: 280,
}));
vi.mock('@/lib/server/test-accounts-admin', () => service);

import { requireCsrfToken } from '@/lib/csrf';
import { withRateLimit } from '@/lib/rate-limit';
import { DELETE, GET, PATCH, POST } from '../route';

function req(method: string, body?: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/admin/test-accounts', {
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
  service.listTestAccounts.mockReset().mockResolvedValue([]);
  service.registerTestAccount.mockReset().mockImplementation(async () => {
    state.order.push('write');
    return [];
  });
  service.removeTestAccount.mockReset().mockImplementation(async () => {
    state.order.push('write');
    return [];
  });
  service.setTestAccountPlanOverride.mockReset().mockImplementation(async () => {
    state.order.push('write');
    return [];
  });
});

const allowed: Who[] = [{ kind: 'platform_admin' }, { kind: 'staff', role: 'engineering' }];
const denied = ['support', 'finance', 'operations', 'analyst'];
const register = { userId: 'user_t', reason: 'QA login', confirm: true };

describe('GET /api/admin/test-accounts', () => {
  it.each(allowed)('lists for %j', async (who) => {
    state.who = who;
    const res = await GET(req('GET'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(await res.json()).toEqual({
      testAccounts: [],
      planOptions: [{ tier: 'premium', label: 'Premium' }],
      canSetPlan: who?.kind === 'platform_admin',
    });
  });

  it.each(denied)('answers 404 to the %s role', async (role) => {
    state.who = { kind: 'staff', role };
    expect((await GET(req('GET'))).status).toBe(404);
    expect(service.listTestAccounts).not.toHaveBeenCalled();
  });

  it('answers 404 to anyone who is not staff', async () => {
    state.who = null;
    expect((await GET(req('GET'))).status).toBe(404);
  });
});

describe('POST /api/admin/test-accounts', () => {
  it.each(allowed)('registers for %j after a step-up', async (who) => {
    state.who = who;
    const res = await POST(req('POST', register));
    expect(res.status).toBe(200);
    expect(state.order).toEqual(['capability', 'step-up', 'write']);
    expect(state.stepUpCalls[0]).toMatchObject({
      action: 'admin.test_account_change',
      resourceId: 'user_t',
    });
    expect(service.registerTestAccount).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'actor_1' }),
      { targetUserId: 'user_t', reason: 'QA login' },
    );
  });

  it('refuses without a step-up proof and registers nothing', async () => {
    state.stepUp = false;
    expect((await POST(req('POST', register))).status).toBe(403);
    expect(service.registerTestAccount).not.toHaveBeenCalled();
  });

  it.each(denied)('answers 404 to the %s role before any step-up', async (role) => {
    state.who = { kind: 'staff', role };
    expect((await POST(req('POST', register))).status).toBe(404);
    expect(state.stepUpCalls).toHaveLength(0);
    expect(service.registerTestAccount).not.toHaveBeenCalled();
  });

  it.each([
    ['no reason', { userId: 'user_t', confirm: true }],
    ['a blank reason', { userId: 'user_t', reason: '   ', confirm: true }],
    ['a reason over 280 characters', { userId: 'user_t', reason: 'x'.repeat(281), confirm: true }],
    ['no confirmation', { userId: 'user_t', reason: 'qa' }],
  ])('rejects %s before asking for a step-up', async (_label, body) => {
    expect((await POST(req('POST', body))).status).toBe(400);
    expect(state.stepUpCalls).toHaveLength(0);
  });

  it('turns a refused real customer into the reason', async () => {
    const { createError } = await import('@/lib/errors');
    service.registerTestAccount.mockRejectedValue(
      createError.validation(
        'That account has a paid plan or a payment-provider record, so it is a real customer and cannot be a test account.',
      ),
    );
    const res = await POST(req('POST', register));
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).toContain('real customer');
  });
});

describe('DELETE /api/admin/test-accounts', () => {
  const remove = { userId: 'user_t', confirm: true };

  it.each(allowed)('removes for %j after a step-up', async (who) => {
    state.who = who;
    expect((await DELETE(req('DELETE', remove))).status).toBe(200);
    expect(state.order).toEqual(['capability', 'step-up', 'write']);
    expect(state.stepUpCalls[0]).toMatchObject({
      action: 'admin.test_account_change',
      resourceId: 'user_t',
    });
  });

  it('refuses without a step-up proof', async () => {
    state.stepUp = false;
    expect((await DELETE(req('DELETE', remove))).status).toBe(403);
    expect(service.removeTestAccount).not.toHaveBeenCalled();
  });

  it.each(denied)('answers 404 to the %s role', async (role) => {
    state.who = { kind: 'staff', role };
    expect((await DELETE(req('DELETE', remove))).status).toBe(404);
  });
});

describe('PATCH /api/admin/test-accounts', () => {
  const setPlan = { userId: 'user_t', planOverride: 'premium', confirm: true };

  it('sets the plan for the CEO after a step-up bound to the account and plan', async () => {
    const res = await PATCH(req('PATCH', setPlan));
    expect(res.status).toBe(200);
    expect(state.order).toEqual(['platform-admin', 'step-up', 'write']);
    expect(state.stepUpCalls[0]).toMatchObject({
      action: 'admin.test_account_change',
      resourceId: 'user_t:plan:premium',
    });
    expect(service.setTestAccountPlanOverride).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'actor_1', staff: { kind: 'platform_admin' } }),
      { targetUserId: 'user_t', planOverride: 'premium' },
    );
    expect((await res.json()).canSetPlan).toBe(true);
  });

  it('answers 404 to Engineering, which may register test accounts but not set a plan', async () => {
    state.who = { kind: 'staff', role: 'engineering' };
    expect((await PATCH(req('PATCH', setPlan))).status).toBe(404);
    expect((await PATCH(req('PATCH', { ...setPlan, planOverride: null }))).status).toBe(404);
    expect(state.stepUpCalls).toHaveLength(0);
    expect(service.setTestAccountPlanOverride).not.toHaveBeenCalled();
  });

  it('binds a clearing proof to clearing, not to any plan', async () => {
    await PATCH(req('PATCH', { userId: 'user_t', planOverride: null, confirm: true }));
    expect(state.stepUpCalls[0]).toMatchObject({ resourceId: 'user_t:plan:none' });
    expect(service.setTestAccountPlanOverride).toHaveBeenCalledWith(expect.anything(), {
      targetUserId: 'user_t',
      planOverride: null,
    });
  });

  it('refuses without a step-up proof and changes nothing', async () => {
    state.stepUp = false;
    expect((await PATCH(req('PATCH', setPlan))).status).toBe(403);
    expect(service.setTestAccountPlanOverride).not.toHaveBeenCalled();
  });

  it.each([...denied, 'engineering'])(
    'answers 404 to the %s role before any step-up',
    async (role) => {
      state.who = { kind: 'staff', role };
      expect((await PATCH(req('PATCH', setPlan))).status).toBe(404);
      expect(state.stepUpCalls).toHaveLength(0);
      expect(service.setTestAccountPlanOverride).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['a plan outside the self-serve individual plans', { ...setPlan, planOverride: 'enterprise' }],
    ['the Free plan', { ...setPlan, planOverride: 'free' }],
    ['no plan field', { userId: 'user_t', confirm: true }],
    ['no confirmation', { userId: 'user_t', planOverride: 'premium' }],
  ])('rejects %s before asking for a step-up', async (_label, body) => {
    expect((await PATCH(req('PATCH', body))).status).toBe(400);
    expect(state.stepUpCalls).toHaveLength(0);
    expect(service.setTestAccountPlanOverride).not.toHaveBeenCalled();
  });
});

describe('a caller who is not staff learns nothing from the refusals that come before the guard', () => {
  const handlers = [
    ['GET', GET],
    ['POST', POST],
    ['PATCH', PATCH],
    ['DELETE', DELETE],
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
