import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => ({
  ...(await importOriginal()),
  readAdultEligibilityState: vi.fn(async () => 'confirmed'),
}));
vi.mock('server-only', () => ({}));

const mockGetClerkAuthUser = vi.fn();

vi.mock('@/lib/api-auth', async () => ({
  ...(await vi.importActual<ApiAuthModule>('@/lib/api-auth')),

  getClerkAuthUser: (...args: unknown[]) => mockGetClerkAuthUser(...args),
}));

vi.mock('@/lib/server/identity', async () => ({
  ...(await vi.importActual<IdentityModule>('@/lib/server/identity')),
  getIdentityProvider: () => ({
    getSession: async (id: string) => ({ id, userId: 'user_clerk_123', status: 'active' }),
  }),
}));

vi.mock('@/lib/csrf', async () => ({
  ...(await vi.importActual<CsrfModule>('@/lib/csrf')),

  requireCsrfToken: vi.fn(() => null),
}));

const mockHasAcceptedCurrentTerms = vi.hoisted(() => vi.fn(async (_userId: string) => true));
// Policy has its own suite (lib/server/__tests__/device-signin-policy.test.ts).
// Mocked here so this file keeps testing the approval flow rather than also
// simulating a settings read.
vi.mock('@/lib/server/device-signin-policy', async () => ({
  ...(await vi.importActual<DeviceSigninPolicyModule>('@/lib/server/device-signin-policy')),

  readDeviceCodeSignInPolicy: vi.fn(async () => 'enabled'),
}));
vi.mock('@/lib/security-audit', async () => ({
  ...(await vi.importActual<SecurityAuditModule>('@/lib/security-audit')),
  recordAuditEvent: vi.fn(async () => undefined),
}));
vi.mock('@/lib/services/account-activity-notifications', async () => ({
  ...(await vi.importActual<AccountActivityNotificationsModule>(
    '@/lib/services/account-activity-notifications',
  )),

  notifyDeviceSignInApproved: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/terms', async () => ({
  ...(await vi.importActual<TermsModule>('@/lib/server/terms')),

  hasAcceptedCurrentTerms: mockHasAcceptedCurrentTerms,
  mustAcceptTerms: async (userId: string) => !(await mockHasAcceptedCurrentTerms(userId)),
}));

vi.mock('@/lib/rate-limit', async () => ({
  ...(await vi.importActual<RateLimitModule>('@/lib/rate-limit')),

  withRateLimit: vi.fn(() => null),
}));

vi.mock('@/lib/logger', async () => ({
  ...(await vi.importActual<LoggerModule>('@/lib/logger')),

  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('@/lib/cors', async () => ({
  ...(await vi.importActual<CorsModule>('@/lib/cors')),

  handleCorsPreflightRequest: vi.fn(() => null),
}));

const mockQuery = vi.fn();
const mockExecute = vi.fn();

vi.mock('@/lib/server/neon-db', () => ({
  getStripeWebhookDb: vi.fn(),
  getNeonDb: vi.fn(() => ({
    query: (sql: string, params: unknown[]) => mockQuery(sql, params),
    execute: (...args: unknown[]) => mockExecute(...args),
    transaction: vi.fn(),
    dispose: vi.fn(),
  })),
}));

import { POST } from '@/app/api/auth/device/approve/route';
type ApiAuthModule = typeof import('@/lib/api-auth');
type IdentityModule = typeof import('@/lib/server/identity');
type CsrfModule = typeof import('@/lib/csrf');
type DeviceSigninPolicyModule = typeof import('@/lib/server/device-signin-policy');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type AccountActivityNotificationsModule =
  typeof import('@/lib/services/account-activity-notifications');
type TermsModule = typeof import('@/lib/server/terms');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type CorsModule = typeof import('@/lib/cors');

describe('Device code approve compatibility API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockQuery.mockReset();
    mockExecute.mockReset();
    mockGetClerkAuthUser.mockReset();
    mockHasAcceptedCurrentTerms.mockReset().mockResolvedValue(true);
    mockGetClerkAuthUser.mockResolvedValue({
      userId: 'user_clerk_123',
      sessionIdentity: { subject: 'user_clerk_123', sessionId: 'sess_1' },
    });
    mockExecute.mockResolvedValue(1);
  });

  it('approves CLI device codes against the Neon device_authorization_codes table', async () => {
    mockQuery
      .mockResolvedValueOnce([
        {
          device_id: 'cli-device-id',
          status: 'pending',
          expires_at: new Date(Date.now() + 60_000).toISOString(),
        },
      ])
      .mockResolvedValueOnce([{ status: 'approved' }]);

    const response = await POST(
      new NextRequest('http://localhost/api/auth/device/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_code: 'ABCD-2345' }),
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      approved: true,
      status: 'approved',
    });

    expect(mockQuery).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('FROM device_authorization_codes'),
      ['ABCD-2345'],
    );
    expect(mockQuery).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('UPDATE device_authorization_codes'),
      ['user_clerk_123', null, null, expect.any(String), 'cli-device-id'],
    );
  });

  it('leaves no bearer column on the row it writes', async () => {
    mockQuery
      .mockResolvedValueOnce([
        {
          device_id: 'cli-device-id',
          status: 'pending',
          expires_at: new Date(Date.now() + 60_000).toISOString(),
        },
      ])
      .mockResolvedValueOnce([{ status: 'approved' }]);

    await POST(
      new NextRequest('http://localhost/api/auth/device/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_code: 'ABCD-2345' }),
      }),
    );

    expect(mockQuery).toHaveBeenCalled();
    for (const [statement] of [...mockQuery.mock.calls, ...mockExecute.mock.calls]) {
      expect(String(statement)).not.toMatch(/access_token|refresh_token/);
    }
  });

  it('refuses to approve a device until the current terms are accepted', async () => {
    mockHasAcceptedCurrentTerms.mockResolvedValueOnce(false);
    mockQuery.mockResolvedValueOnce([
      {
        device_id: 'cli-device-id',
        status: 'pending',
        expires_at: new Date(Date.now() + 60_000).toISOString(),
      },
    ]);

    const response = await POST(
      new NextRequest('http://localhost/api/auth/device/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_code: 'ABCD-2345' }),
      }),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'TERMS_ACCEPTANCE_REQUIRED' },
    });
    expect(
      mockQuery.mock.calls.some(([sql]) =>
        String(sql).includes('UPDATE device_authorization_codes'),
      ),
    ).toBe(false);
  });

  it('rejects invalid user-code formats before touching Neon', async () => {
    const response = await POST(
      new NextRequest('http://localhost/api/auth/device/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_code: 'not-valid' }),
      }),
    );

    expect(response.status).toBe(400);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});
