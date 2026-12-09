import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type LoggerModule = typeof import('@/lib/logger');
type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type AuthGuardsModule = typeof import('@/lib/auth-guards');
type RestrictionsModule = typeof import('@/lib/feature-flags/mandatory-restrictions');
type StepUpAuthModule = typeof import('@/lib/server/step-up-auth');

vi.mock('server-only', () => ({}));

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));

vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));

const mocks = vi.hoisted(() => ({
  requirePlatformAdmin: vi.fn(),
  read: vi.fn(),
  impose: vi.fn(),
  lift: vi.fn(),
  requireStepUp: vi.fn(),
}));

const lastChanges = vi.hoisted(() => ({ read: vi.fn(async (..._args: unknown[]) => new Map()) }));
vi.mock('@/lib/server/audit-last-change', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readLastAuditedChanges: (...args: unknown[]) => lastChanges.read(...args),
}));

vi.mock('@/lib/server/step-up-auth', async (importOriginal) => ({
  ...(await importOriginal<StepUpAuthModule>()),
  requireStepUp: (...args: unknown[]) => mocks.requireStepUp(...args),
}));
vi.mock('@/lib/auth-guards', async (importOriginal) => ({
  ...(await importOriginal<AuthGuardsModule>()),
  requirePlatformAdmin: (...args: unknown[]) => mocks.requirePlatformAdmin(...args),
}));

vi.mock('@/lib/feature-flags/mandatory-restrictions', async (importOriginal) => ({
  ...(await importOriginal<RestrictionsModule>()),
  readMandatoryRestrictions: (...args: unknown[]) => mocks.read(...args),
  imposeMandatoryRestriction: (...args: unknown[]) => mocks.impose(...args),
  liftMandatoryRestriction: (...args: unknown[]) => mocks.lift(...args),
}));

import { createError } from '@/lib/errors';
import { CEO_VIEWER } from '@/lib/server/audit-last-change';
import { restrictionLiftConfirmation } from '@/features/admin/lib/operator-actions';
import { DELETE, GET, POST } from './route';

const CHANGE = {
  kind: 'route',
  id: 'open_router/some-route',
  reason: 'Counsel asked us to hold it.',
};

const LIFT = { ...CHANGE, confirm: restrictionLiftConfirmation(CHANGE.kind, CHANGE.id) };

function request(method: string, body?: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/admin/feature-flags/mandatory-restrictions', {
    method,
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requirePlatformAdmin.mockResolvedValue({ userId: 'operator_1' });
  mocks.requireStepUp.mockResolvedValue({});
});

describe('the mandatory inference restrictions admin route', () => {
  it('lists the restrictions with the store revision', async () => {
    const set = { revision: 7, subjects: [{ kind: 'route', id: 'a/b', reason: 'held' }] };
    mocks.read.mockResolvedValue({ status: 'read', set });

    const response = await GET(request('GET'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      revision: 7,
      subjects: [{ kind: 'route', id: 'a/b', reason: 'held', lastChange: null }],
    });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('shows who last changed each restriction, read from the audit trail', async () => {
    const change = {
      actorId: 'operator_1',
      actorLabel: 'ops@example.com',
      at: '2026-11-30T10:00:00.000Z',
      status: 'imposed at revision 7',
      before: [],
      after: [],
    };
    mocks.read.mockResolvedValue({
      status: 'read',
      set: { revision: 7, subjects: [{ kind: 'model', id: 'm', reason: 'held' }] },
    });
    lastChanges.read.mockResolvedValueOnce(new Map([['model:m', change]]));

    const body = await (await GET(request('GET'))).json();

    expect(lastChanges.read).toHaveBeenCalledWith(
      'admin_policy_changed',
      ['model:m'],
      undefined,
      CEO_VIEWER,
    );
    expect(body.subjects[0].lastChange).toEqual(change);
  });

  it('answers 503 when the store cannot be read, never an empty list', async () => {
    mocks.read.mockResolvedValue({ status: 'unverifiable' });

    const response = await GET(request('GET'));

    expect(response.status).toBe(503);
  });

  it('refuses every method to someone who is not a platform administrator', async () => {
    mocks.requirePlatformAdmin.mockRejectedValue(createError.forbidden('Platform admin required'));

    for (const [handler, method] of [
      [GET, 'GET'],
      [POST, 'POST'],
      [DELETE, 'DELETE'],
    ] as const) {
      const response = await handler(request(method, method === 'GET' ? undefined : CHANGE));
      expect(response.status).toBe(403);
    }
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.impose).not.toHaveBeenCalled();
    expect(mocks.lift).not.toHaveBeenCalled();
  });

  it('imposes a restriction as the signed-in administrator', async () => {
    mocks.impose.mockResolvedValue({ imposed: true, revision: 8 });

    const response = await POST(request('POST', CHANGE));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ imposed: true, revision: 8 });
    expect(mocks.impose).toHaveBeenCalledWith({ ...CHANGE, actorUserId: 'operator_1' });
  });

  it('lifts a restriction as the signed-in administrator', async () => {
    mocks.lift.mockResolvedValue({ lifted: true, revision: 9 });

    const response = await DELETE(request('DELETE', LIFT));

    expect(response.status).toBe(200);
    expect(mocks.lift).toHaveBeenCalledWith({ ...CHANGE, actorUserId: 'operator_1' });
  });

  it('refuses to lift without the typed phrase that names the subject', async () => {
    mocks.lift.mockResolvedValue({ lifted: true, revision: 9 });

    const response = await DELETE(request('DELETE', CHANGE));

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(mocks.lift).not.toHaveBeenCalled();
  });

  it('answers 404 when there is no active restriction to lift', async () => {
    mocks.lift.mockResolvedValue({ lifted: false, revision: null });

    const response = await DELETE(request('DELETE', LIFT));

    expect(response.status).toBe(404);
  });

  it('refuses a malformed or unknown change before touching the store', async () => {
    for (const body of [
      undefined,
      { ...CHANGE, kind: 'planet' },
      { ...CHANGE, reason: '   ' },
      { ...CHANGE, extra: true },
    ]) {
      const response = await POST(request('POST', body));
      expect(response.status).toBe(400);
    }
    expect(mocks.impose).not.toHaveBeenCalled();
  });
});

describe('the fresh confirmation a hold needs', () => {
  it('asks for one bound to the subject before imposing, and imposes nothing without it', async () => {
    const { createError } = await import('@/lib/errors');
    mocks.requireStepUp.mockRejectedValueOnce(createError.forbidden('Confirm it is you.'));
    const response = await POST(request('POST', CHANGE));
    expect(response.status).toBe(403);
    expect(mocks.impose).not.toHaveBeenCalled();
    expect(mocks.requireStepUp).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'admin.kill_switch',
        resourceId: `restriction|${CHANGE.kind}|${CHANGE.id}`,
      }),
    );
  });

  it('asks for one before lifting, after the typed phrase, and lifts nothing without it', async () => {
    const { createError } = await import('@/lib/errors');
    mocks.requireStepUp.mockRejectedValueOnce(createError.forbidden('Confirm it is you.'));
    const response = await DELETE(request('DELETE', LIFT));
    expect(response.status).toBe(403);
    expect(mocks.lift).not.toHaveBeenCalled();
  });
});
