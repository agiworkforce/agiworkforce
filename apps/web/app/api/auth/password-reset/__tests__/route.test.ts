import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  getSessionHolder: vi.fn(),
  requireCsrfToken: vi.fn(),
  withRateLimit: vi.fn(),
  recordAuditEvent: vi.fn(),
  revokeDevices: vi.fn(),
  db: {},
}));

vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getSessionHolder: mocks.getSessionHolder,
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: mocks.recordAuditEvent,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => mocks.db,
}));
vi.mock('@/lib/server/refresh-token-family', async (importOriginal) => ({
  ...(await importOriginal<RefreshTokenFamilyModule>()),
  revokeEveryDeviceRefreshCredential: mocks.revokeDevices,
}));

import { createError } from '@/lib/errors';
import { POST } from '../route';
type ApiAuthModule = typeof import('@/lib/api-auth');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type RefreshTokenFamilyModule = typeof import('@/lib/server/refresh-token-family');

const request = () =>
  new NextRequest('https://app.test/api/auth/password-reset', { method: 'POST' });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.getSessionHolder.mockResolvedValue({ userId: 'account-1' });
  mocks.revokeDevices.mockResolvedValue(3);
});

describe('POST /api/auth/password-reset', () => {
  it('ends every device sign-in of whoever holds the session and records it', async () => {
    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({ deviceCredentialsRevoked: 3 });
    expect(mocks.revokeDevices).toHaveBeenCalledExactlyOnceWith(mocks.db, 'account-1');
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'account-1',
        eventType: 'session_revoked',
        detail: { resourceType: 'device', source: 'password_reset', count: 3 },
      }),
    );
  });

  it('refuses a request without the CSRF token or a session, and ends nothing', async () => {
    mocks.requireCsrfToken.mockResolvedValueOnce(NextResponse.json({}, { status: 403 }));
    expect((await POST(request())).status).toBe(403);

    mocks.getSessionHolder.mockRejectedValueOnce(createError.unauthorized());
    expect((await POST(request())).status).toBe(401);

    expect(mocks.revokeDevices).not.toHaveBeenCalled();
  });

  it('does not report success when the sign-ins could not be ended', async () => {
    mocks.revokeDevices.mockRejectedValue(new Error('database offline'));

    expect((await POST(request())).status).toBe(500);
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });
});
