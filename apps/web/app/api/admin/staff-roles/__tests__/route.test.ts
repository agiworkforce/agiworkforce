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

const service = vi.hoisted(() => ({
  listStaffRoles: vi.fn(),
  grantStaffRole: vi.fn(),
  revokeStaffRole: vi.fn(),
}));
vi.mock('@/lib/server/staff-roles-admin', () => service);

import { requireCsrfToken } from '@/lib/csrf';
import { withRateLimit } from '@/lib/rate-limit';
import { DELETE, GET, POST } from '../route';

const VIEW = { emailDomainsConfigured: true, roles: [] };

function req(method: string, body?: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/admin/staff-roles', {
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
  service.listStaffRoles.mockReset().mockResolvedValue(VIEW);
  service.grantStaffRole.mockReset().mockImplementation(async () => {
    state.order.push('write');
    return VIEW;
  });
  service.revokeStaffRole.mockReset().mockImplementation(async () => {
    state.order.push('write');
    return VIEW;
  });
});

const staffRoles = ['support', 'finance', 'operations', 'engineering', 'analyst'];

describe('GET /api/admin/staff-roles', () => {
  it('lists the roles for the CEO with no caching', async () => {
    const res = await GET(req('GET'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    await expect(res.json()).resolves.toEqual(VIEW);
  });

  it.each(staffRoles)('answers 404 to the %s role', async (role) => {
    state.who = { kind: 'staff', role };
    expect((await GET(req('GET'))).status).toBe(404);
    expect(service.listStaffRoles).not.toHaveBeenCalled();
  });

  it('answers 404 to a caller with no role, an unverified email or no staff context', async () => {
    state.who = null;
    expect((await GET(req('GET'))).status).toBe(404);
  });
});

describe('POST /api/admin/staff-roles', () => {
  const grant = { userId: 'user_target', role: 'finance', confirm: true };

  it('grants after the capability check and a fresh step-up, in that order', async () => {
    const res = await POST(req('POST', grant));
    expect(res.status).toBe(200);
    expect(state.order).toEqual(['capability', 'step-up', 'write']);
    expect(state.stepUpCalls[0]).toMatchObject({
      userId: 'actor_1',
      action: 'admin.staff_access_change',
      resourceId: 'user_target',
    });
    expect(service.grantStaffRole).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'actor_1', staff: { kind: 'platform_admin' } }),
      { targetUserId: 'user_target', role: 'finance' },
    );
  });

  it('refuses without a step-up proof and writes nothing', async () => {
    state.stepUp = false;
    const res = await POST(req('POST', grant));
    expect(res.status).toBe(403);
    expect(service.grantStaffRole).not.toHaveBeenCalled();
  });

  it.each(staffRoles)(
    'a %s staff member cannot grant anything: 404 before any step-up',
    async (role) => {
      state.who = { kind: 'staff', role };
      const res = await POST(req('POST', grant));
      expect(res.status).toBe(404);
      expect(state.stepUpCalls).toHaveLength(0);
      expect(service.grantStaffRole).not.toHaveBeenCalled();
    },
  );

  it('answers 404 to anyone who is not staff', async () => {
    state.who = null;
    expect((await POST(req('POST', grant))).status).toBe(404);
    expect(service.grantStaffRole).not.toHaveBeenCalled();
  });

  it.each([
    ['no confirmation', { userId: 'user_target', role: 'finance' }],
    ['confirmation false', { userId: 'user_target', role: 'finance', confirm: false }],
    ['an unknown role', { userId: 'user_target', role: 'owner', confirm: true }],
    ['no account', { role: 'finance', confirm: true }],
  ])('rejects %s before asking for a step-up', async (_label, body) => {
    const res = await POST(req('POST', body));
    expect(res.status).toBe(400);
    expect(state.stepUpCalls).toHaveLength(0);
    expect(service.grantStaffRole).not.toHaveBeenCalled();
  });

  it('turns a refused grant into the reason', async () => {
    const { createError } = await import('@/lib/errors');
    service.grantStaffRole.mockRejectedValue(
      createError.validation(
        'The account has no verified primary email address, so it cannot be given a role.',
      ),
    );
    const res = await POST(req('POST', grant));
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).toContain('no verified primary email');
  });
});

describe('DELETE /api/admin/staff-roles', () => {
  const revoke = { userId: 'user_target', confirm: true };

  it('revokes after a fresh step-up bound to the account', async () => {
    const res = await DELETE(req('DELETE', revoke));
    expect(res.status).toBe(200);
    expect(state.order).toEqual(['capability', 'step-up', 'write']);
    expect(state.stepUpCalls[0]).toMatchObject({
      action: 'admin.staff_access_change',
      resourceId: 'user_target',
    });
    expect(service.revokeStaffRole).toHaveBeenCalledWith(expect.anything(), {
      targetUserId: 'user_target',
    });
  });

  it('refuses without a step-up proof and revokes nothing', async () => {
    state.stepUp = false;
    expect((await DELETE(req('DELETE', revoke))).status).toBe(403);
    expect(service.revokeStaffRole).not.toHaveBeenCalled();
  });

  it.each(staffRoles)('a %s staff member cannot revoke, not even their own role', async (role) => {
    state.who = { kind: 'staff', role };
    expect((await DELETE(req('DELETE', revoke))).status).toBe(404);
    expect(service.revokeStaffRole).not.toHaveBeenCalled();
  });

  it('rejects a request with no confirmation', async () => {
    expect((await DELETE(req('DELETE', { userId: 'user_target' }))).status).toBe(400);
    expect(service.revokeStaffRole).not.toHaveBeenCalled();
  });
});

describe('a caller who is not staff learns nothing from the refusals that come before the guard', () => {
  const handlers = [
    ['GET', GET],
    ['POST', POST],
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
