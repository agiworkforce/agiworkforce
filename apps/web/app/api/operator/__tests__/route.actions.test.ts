import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn(async () => ({ userId: 'operator_1' })) }));
const auth = vi.hoisted(() => ({
  getClerkAuthUser: vi.fn(async () => ({ userId: 'operator_1' })),
  assertAccountActive: vi.fn(async () => {}),
}));
vi.mock('@/lib/api-auth', () => auth);
vi.mock('@/lib/server/account-security/gate', async (importOriginal) => ({
  ...(await importOriginal<GateModule>()),
  assertAccountSecurity: vi.fn(async () => undefined),
  isPasskeyRequiredError: vi.fn(() => false),
  PasskeyRequiredError: class PasskeyRequiredError extends Error {},
  subjectSessionPassesAccountSecurity: vi.fn(async () => true),
}));

const securityEvents: Array<Record<string, unknown>> = [];
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
  logSecurityEvent: vi.fn(async (e: Record<string, unknown>) => {
    securityEvents.push(e);
  }),
  BLOCK_APPEAL_PATH: '/support',
  logAuthFailure: vi.fn(async () => undefined),
  logRateLimitExceeded: vi.fn(),
}));

const service = vi.hoisted(() => ({
  previewBulkUsageReset: vi.fn(),
  resetAllUsersUsage: vi.fn(),
  grantBonusCredits: vi.fn(),
  resetUserUsage: vi.fn(),
  readOperatorOverview: vi.fn(),
  readRecentFeedback: vi.fn(),
  readRecentUsers: vi.fn(),
}));
vi.mock('@/features/admin/services/operator-metrics', () => service);

import { PLATFORM_ADMIN_ENV_VAR } from '@/features/admin/lib/platform-admin-access';

// The real platform-admin gate runs; the operator is authorised the same way a
// real one would be, so these tests cover the access path too.
process.env[PLATFORM_ADMIN_ENV_VAR] = 'operator_1';

import { NextRequest } from 'next/server';
import { BULK_RESET_CONFIRMATION } from '@/features/admin/lib/operator-actions';
import { POST } from '../route';

type LoggerModule = typeof import('@/lib/logger');
type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type GateModule = typeof import('@/lib/server/account-security/gate');
type SecurityAuditModule = typeof import('@/lib/security-audit');

function post(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/operator', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  securityEvents.length = 0;
  vi.clearAllMocks();
  service.previewBulkUsageReset.mockResolvedValue({ affectedUsers: 3, clearedCredits: 2468 });
  service.resetAllUsersUsage.mockResolvedValue({ affectedUsers: 3, clearedCredits: 2468 });
  service.grantBonusCredits.mockResolvedValue({
    granted: true,
    grantId: 'grant_1',
    credits: 2_000,
    expiresAt: '2026-12-26T00:00:00.000Z',
  });
  service.resetUserUsage.mockResolvedValue({ reset: true, clearedCredits: 1_000 });
});

describe('operator session gate', () => {
  it('answers 404 to a bearer token and does not run the action', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/operator', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer secret-token',
        },
        body: JSON.stringify({ action: 'preview-reset-all' }),
      }),
    );

    expect(res.status).toBe(404);
    expect(auth.getClerkAuthUser).not.toHaveBeenCalled();
    expect(service.previewBulkUsageReset).not.toHaveBeenCalled();
  });
});

describe('fleet-wide usage reset', () => {
  it('previews the blast radius without mutating anything', async () => {
    const res = await POST(post({ action: 'preview-reset-all' }));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ affectedUsers: 3, clearedCredits: 2468 });
    expect(service.resetAllUsersUsage).not.toHaveBeenCalled();
  });

  it('refuses to run without the typed confirmation', async () => {
    const res = await POST(post({ action: 'reset-all-usage' }));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(service.resetAllUsersUsage).not.toHaveBeenCalled();
  });

  it('refuses a near-miss confirmation rather than guessing intent', async () => {
    const res = await POST(post({ action: 'reset-all-usage', confirm: 'reset all usage' }));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(service.resetAllUsersUsage).not.toHaveBeenCalled();
  });

  it('runs on the exact phrase and records a critical audit entry', async () => {
    const res = await POST(post({ action: 'reset-all-usage', confirm: BULK_RESET_CONFIRMATION }));
    expect(res.status).toBe(200);
    expect(service.resetAllUsersUsage).toHaveBeenCalledWith('operator_1');
    const event = securityEvents.at(-1);
    expect(event?.['severity']).toBe('critical');
    expect(event?.['details']).toMatchObject({ affected_users: 3, cleared_credits: 2468 });
  });
});

describe('goodwill credit grants', () => {
  it('grants a positive amount as an expiring bonus and audits the stated reason', async () => {
    const res = await POST(
      post({
        action: 'grant-credits',
        userId: 'u1',
        amountMicrousd: 10_000_000,
        reason: 'outage 8/20',
      }),
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      granted: true,
      grantId: 'grant_1',
      credits: 2_000,
      expiresAt: '2026-12-26T00:00:00.000Z',
    });
    expect(service.grantBonusCredits).toHaveBeenCalledWith('u1', 10_000_000, 'operator_1');
    expect(securityEvents.at(-1)).toMatchObject({
      severity: 'high',
      details: {
        action: 'grant-credits',
        target_user_id: 'u1',
        amount_microusd: 10_000_000,
        reason: 'outage 8/20',
        grant_id: 'grant_1',
        credits: 2_000,
        expires_at: '2026-12-26T00:00:00.000Z',
      },
    });
  });

  it('requires a reason so the grant stays explainable', async () => {
    const res = await POST(
      post({ action: 'grant-credits', userId: 'u1', amountMicrousd: 10_000_000 }),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(service.grantBonusCredits).not.toHaveBeenCalled();
  });

  it('rejects a zero, negative, or fractional micro-dollar amount', async () => {
    for (const amountMicrousd of [0, -500, 10.5]) {
      const res = await POST(
        post({ action: 'grant-credits', userId: 'u1', amountMicrousd, reason: 'x' }),
      );
      expect(res.status).toBeGreaterThanOrEqual(400);
    }
    expect(service.grantBonusCredits).not.toHaveBeenCalled();
  });

  it('caps a single grant so a slipped zero cannot hand out $5,000', async () => {
    const res = await POST(
      post({
        action: 'grant-credits',
        userId: 'u1',
        amountMicrousd: 5_000_000_000,
        reason: 'oops',
      }),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(service.grantBonusCredits).not.toHaveBeenCalled();
  });

  it('passes an odd or half credit through exactly, never rounded to a cent', async () => {
    for (const amountMicrousd of [25_000, 2_500]) {
      const res = await POST(
        post({ action: 'grant-credits', userId: 'u1', amountMicrousd, reason: 'goodwill' }),
      );
      expect(res.status).toBe(200);
      expect(service.grantBonusCredits).toHaveBeenLastCalledWith(
        'u1',
        amountMicrousd,
        'operator_1',
      );
    }
  });

  it('refuses the old whole-cent field rather than guessing its unit', async () => {
    const res = await POST(
      post({ action: 'grant-credits', userId: 'u1', amountCents: 1000, reason: 'outage' }),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(service.grantBonusCredits).not.toHaveBeenCalled();
  });
});

describe('unknown actions', () => {
  it('rejects anything it does not recognise', async () => {
    const res = await POST(post({ action: 'drop-tables' }));
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
