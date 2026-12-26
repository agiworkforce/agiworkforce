import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  getClerkAuthUser: vi.fn(),
  requireCsrfToken: vi.fn(),
  withRateLimit: vi.fn(),
  recordAuditEvent: vi.fn(),
  createDesktopSignInGrant: vi.fn(),
  readSessionStarts: vi.fn(),
  getSession: vi.fn(),
}));

vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: mocks.getClerkAuthUser,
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
vi.mock('@/lib/auth/session-age', async (importOriginal) => ({
  ...(await importOriginal<SessionAgeModule>()),
  readSessionStarts: mocks.readSessionStarts,
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getIdentityProvider: () => ({ name: 'test', getSession: mocks.getSession }),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(),
}));
vi.mock('@/lib/server/desktop-sign-in', async (importOriginal) => ({
  ...(await importOriginal<DesktopSignInModule>()),
  createDesktopSignInGrant: mocks.createDesktopSignInGrant,
}));

import { POST } from '../route';
type ApiAuthModule = typeof import('@/lib/api-auth');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type SessionAgeModule = typeof import('@/lib/auth/session-age');
type IdentityModule = typeof import('@/lib/server/identity');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type DesktopSignInModule = typeof import('@/lib/server/desktop-sign-in');

const CHALLENGE = 'A'.repeat(43);
const ORIGIN_START = 1_790_000_000_000;

function grantRequest() {
  return new NextRequest('https://app.test/api/auth/desktop/grant', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ challenge: CHALLENGE }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.createDesktopSignInGrant.mockResolvedValue('code-1');
  mocks.readSessionStarts.mockResolvedValue({
    startedAt: ORIGIN_START,
    effectiveStartedAt: ORIGIN_START,
  });
  mocks.getSession.mockResolvedValue({ id: 'sess-1', userId: 'subject-1', status: 'active' });
  mocks.getClerkAuthUser.mockResolvedValue({
    userId: 'account-1',
    surfaceClass: 'web',
    sessionIdentity: { subject: 'subject-1', sessionId: 'sess-1' },
  });
});

describe('POST /api/auth/desktop/grant', () => {
  it('records the inherited start of a session that was itself handed on, so a chain keeps it', async () => {
    mocks.readSessionStarts.mockResolvedValue({
      startedAt: ORIGIN_START + 86_400_000,
      effectiveStartedAt: ORIGIN_START,
    });

    const response = await POST(grantRequest());

    expect(response.status).toBe(200);
    expect(mocks.readSessionStarts).toHaveBeenCalledWith(expect.anything(), 'sess-1', 'subject-1');
    expect(mocks.createDesktopSignInGrant).toHaveBeenCalledExactlyOnceWith(
      'account-1',
      CHALLENGE,
      ORIGIN_START,
    );
  });

  it('makes no grant when the start of the session asking for it cannot be read', async () => {
    mocks.readSessionStarts.mockResolvedValue(null);

    const response = await POST(grantRequest());

    expect(response.status).toBe(503);
    expect(mocks.createDesktopSignInGrant).not.toHaveBeenCalled();
  });

  it('makes no grant from a session that was signed out while its token was still valid', async () => {
    mocks.getSession.mockResolvedValue({ id: 'sess-1', userId: 'subject-1', status: 'revoked' });

    const response = await POST(grantRequest());

    expect(response.status).toBe(401);
    expect(mocks.createDesktopSignInGrant).not.toHaveBeenCalled();
  });

  it('makes no grant when the session cannot be read', async () => {
    mocks.getSession.mockRejectedValue(new Error('provider unavailable'));

    const response = await POST(grantRequest());

    expect(response.status).toBe(503);
    expect(mocks.createDesktopSignInGrant).not.toHaveBeenCalled();
  });

  it('makes no grant for a caller with no session to carry a lifetime from', async () => {
    mocks.getClerkAuthUser.mockResolvedValue({ userId: 'account-1', surfaceClass: 'web' });

    const response = await POST(grantRequest());

    expect(response.status).toBe(403);
    expect(mocks.readSessionStarts).not.toHaveBeenCalled();
    expect(mocks.createDesktopSignInGrant).not.toHaveBeenCalled();
  });
});
