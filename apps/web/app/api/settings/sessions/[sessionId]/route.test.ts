import { beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@/lib/server/mobile-intent-tokens');

vi.mock('server-only', () => ({}));

const {
  mockAuth,
  mockGetSession,
  mockRevokeSession,
  mockGetUserScopedDb,
  mockVerifyToken,
  mockIdentityEvent,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockGetSession: vi.fn(),
  mockRevokeSession: vi.fn(),
  mockGetUserScopedDb: vi.fn(),
  mockVerifyToken: vi.fn(),
  mockIdentityEvent: vi.fn(async () => ({
    assessment: { level: 'none', signals: [] },
    response: null,
  })),
}));

vi.mock('@clerk/nextjs/server', () => ({
  auth: (...args: unknown[]) => mockAuth(...args),
  clerkClient: vi.fn(async () => ({
    sessions: {
      getSession: (...args: unknown[]) => mockGetSession(...args),
      revokeSession: (...args: unknown[]) => mockRevokeSession(...args),
    },
  })),
}));

vi.mock('@clerk/backend', () => ({
  verifyToken: (...args: unknown[]) => mockVerifyToken(...args),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: (...args: unknown[]) => mockGetUserScopedDb(...args),
}));

vi.mock('@/lib/rate-limit', () => ({
  withRateLimit: vi.fn(async () => null),
}));

vi.mock('@/lib/csrf', () => ({
  requireCsrfToken: vi.fn(async () => null),
}));

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => ({}) }));
const mockRevokeSessionIntent = vi.hoisted(() => vi.fn());
const mockScopedQuery = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => [] as unknown[]));
vi.mock('@/lib/server/mobile-intent-tokens', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  revokeSessionMobileIntentTokens: (...args: unknown[]) => mockRevokeSessionIntent(...args),
}));

vi.mock('@/lib/services/identity-events', () => ({
  handleIdentitySecurityEvent: (...args: unknown[]) => mockIdentityEvent(...(args as [])),
}));

import { IdentityRequestRejectedError } from '@agiworkforce/identity';
import { DELETE } from './route';
import { logger } from '@/lib/logger';

function request(sessionId: string, bearer?: string) {
  return DELETE(
    new Request(`http://localhost:3000/api/settings/sessions/${sessionId}`, {
      method: 'DELETE',
      ...(bearer ? { headers: { authorization: `Bearer ${bearer}` } } : {}),
    }) as never,
    { params: Promise.resolve({ sessionId }) },
  );
}

describe('DELETE /api/settings/sessions/[sessionId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ userId: 'user-1', sessionId: 'sess_current' });
    mockGetUserScopedDb.mockResolvedValue({
      db: { query: mockScopedQuery, execute: vi.fn(async () => 0) },
      userId: 'user-1',
      organizationId: null,
    });
    mockScopedQuery.mockResolvedValue([]);
    mockRevokeSession.mockResolvedValue({ status: 'revoked' });
    process.env['CLERK_SECRET_KEY'] = 'sk_test_clerk_secret';
  });

  it('revokes an owned session and reports whether it was current', async () => {
    mockGetSession.mockResolvedValue({
      id: 'sess_current',
      userId: 'user-1',
      status: 'active',
    });

    const response = await request('sess_current');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ message: 'Session revoked', isCurrent: true });
    expect(mockRevokeSession).toHaveBeenCalledWith('sess_current');
    expect(mockRevokeSessionIntent).toHaveBeenCalledWith({}, 'user-1', 'sess_current');
  });

  describe('when the provider refuses to end the session', () => {
    const active = { id: 'sess_other', userId: 'user-1', status: 'active' };
    beforeEach(() => {
      mockRevokeSession.mockRejectedValue(new Error('400'));
    });

    it.each([
      ['has ended', () => mockGetSession.mockResolvedValueOnce({ ...active, status: 'ended' })],
      [
        'is unknown to it',
        () =>
          mockGetSession.mockRejectedValueOnce(
            new IdentityRequestRejectedError('Session not found', 'resource_not_found', true),
          ),
      ],
    ])('finishes the sign-out of a session that %s', async (_label, answerAgain) => {
      mockGetSession.mockResolvedValueOnce(active);
      answerAgain();

      const response = await request('sess_other');

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        message: 'Session was already inactive',
        isCurrent: false,
      });
      expect(mockRevokeSessionIntent).toHaveBeenCalledWith({}, 'user-1', 'sess_other');
    });

    it.each([
      ['is still active', () => mockGetSession.mockResolvedValueOnce(active)],
      ['cannot be read', () => mockGetSession.mockRejectedValueOnce(new Error('timeout'))],
    ])('says that a session that %s was not signed out', async (_label, answerAgain) => {
      mockGetSession.mockResolvedValueOnce(active);
      answerAgain();

      const response = await request('sess_other');

      expect(response.status).toBe(503);
      expect(mockRevokeSessionIntent).not.toHaveBeenCalled();
      expect(mockIdentityEvent).not.toHaveBeenCalled();
    });
  });

  it('says a session is gone only when the provider holds no such session', async () => {
    mockGetSession.mockRejectedValue(
      new IdentityRequestRejectedError('Session not found', 'resource_not_found', true),
    );
    expect((await request('sess_gone')).status).toBe(404);

    mockGetSession.mockRejectedValue(new Error('provider unreachable'));
    expect((await request('sess_unread')).status).toBe(503);
    expect(mockRevokeSession).not.toHaveBeenCalled();
  });

  it('does not disclose or revoke another user session', async () => {
    mockGetSession.mockResolvedValue({
      id: 'sess_otheruser',
      userId: 'user-2',
      status: 'active',
    });

    const response = await request('sess_otheruser');

    expect(response.status).toBe(404);
    expect(mockRevokeSession).not.toHaveBeenCalled();
    expect(mockRevokeSessionIntent).not.toHaveBeenCalled();
    expect(mockScopedQuery).not.toHaveBeenCalled();
  });

  it.each(['active', 'revoked'])(
    'stops push to the phone that signed in under a %s session it ends',
    async (status) => {
      mockGetSession.mockResolvedValue({ id: 'sess_phone', userId: 'user-1', status });

      const response = await request('sess_phone');

      expect(response.status).toBe(200);
      expect(mockScopedQuery).toHaveBeenCalledTimes(1);
      const [sql, params] = mockScopedQuery.mock.calls[0]!;
      expect(String(sql)).toMatch(/update public\.mobile_devices\s+set push_token = null/);
      expect(String(sql)).toContain("surface = 'mobile' and identity_session_id = any($2::text[])");
      expect(params).toEqual(['user-1', ['sess_phone']]);
    },
  );

  describe.each(['active', 'revoked'])('returned %s session', (status) => {
    it.each([
      { label: 'another valid ID', id: 'sess_other' },
      { label: 'a missing ID', id: undefined },
      { label: 'a null ID', id: null },
      { label: 'an empty ID', id: '' },
      { label: 'an invalid namespace', id: 'user_current' },
      { label: 'an overlong ID', id: `sess_${'a'.repeat(124)}` },
      { label: 'a numeric ID', id: 123 },
      { label: 'an array ID', id: ['sess_current'] },
      { label: 'an object ID', id: { toString: () => 'sess_current' } },
    ])('rejects $label without downstream effects', async ({ id }) => {
      mockGetSession.mockResolvedValue({ id, userId: 'user-1', status });

      const response = await request('sess_current');

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual(
        expect.objectContaining({
          error: expect.objectContaining({ code: 'NOT_FOUND', message: 'Not found' }),
        }),
      );
      expect(mockGetSession).toHaveBeenCalledWith('sess_current');
      expect(mockRevokeSession).not.toHaveBeenCalled();
      expect(mockRevokeSessionIntent).not.toHaveBeenCalled();
      expect(mockIdentityEvent).not.toHaveBeenCalled();
      expect(logger.info).not.toHaveBeenCalledWith(expect.anything(), 'Account session revoked');
    });

    it('rejects substitution of the current session for another requested session', async () => {
      mockGetSession.mockResolvedValue({ id: 'sess_current', userId: 'user-1', status });

      const response = await request('sess_other');

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual(
        expect.objectContaining({
          error: expect.objectContaining({ code: 'NOT_FOUND', message: 'Not found' }),
        }),
      );
      expect(mockGetSession).toHaveBeenCalledWith('sess_other');
      expect(mockRevokeSession).not.toHaveBeenCalled();
      expect(mockRevokeSessionIntent).not.toHaveBeenCalled();
      expect(mockIdentityEvent).not.toHaveBeenCalled();
      expect(logger.info).not.toHaveBeenCalledWith(expect.anything(), 'Account session revoked');
    });
  });

  it('cleans up an owned inactive session without revoking it again', async () => {
    mockGetSession.mockResolvedValue({
      id: 'sess_current',
      userId: 'user-1',
      status: 'revoked',
    });

    const response = await request('sess_current');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      message: 'Session was already inactive',
      isCurrent: true,
    });
    expect(mockRevokeSession).not.toHaveBeenCalled();
    expect(mockRevokeSessionIntent).toHaveBeenCalledWith({}, 'user-1', 'sess_current');
    expect(mockIdentityEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        userId: 'user-1',
        event: 'session_revoked',
        subjectRef: 'sess_current',
        detail: { isCurrent: true, status: 'already_inactive' },
      }),
    );
  });

  it('rejects malformed session identifiers before calling Clerk', async () => {
    const response = await request('../user-2');

    expect(response.status).toBe(400);
    expect(mockGetSession).not.toHaveBeenCalled();
    expect(mockRevokeSession).not.toHaveBeenCalled();
  });

  it('lets a Desktop device token revoke a browser session without claiming it was current', async () => {
    mockVerifyToken.mockRejectedValue(new Error('not a clerk token'));
    mockGetSession.mockResolvedValue({
      id: 'sess_current',
      userId: 'user-1',
      status: 'active',
    });

    const response = await request('sess_current', 'desktop-device-token');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ message: 'Session revoked', isCurrent: false });
    expect(mockRevokeSession).toHaveBeenCalledWith('sess_current');
  });

  it('reports the revocation as an identity security event so the owner is told', async () => {
    mockGetSession.mockResolvedValue({ id: 'sess_other', userId: 'user-1', status: 'active' });

    await request('sess_other');

    expect(mockIdentityEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        userId: 'user-1',
        event: 'session_revoked',
        subjectRef: 'sess_other',
        detail: expect.objectContaining({ isCurrent: false, status: 'revoked' }),
      }),
    );
  });

  it('tells a Mobile Clerk-JWT caller when it just revoked its own session', async () => {
    mockVerifyToken.mockResolvedValue({ sub: 'user-1', sid: 'sess_mobile' });
    mockGetSession.mockResolvedValue({ id: 'sess_mobile', userId: 'user-1', status: 'active' });

    const response = await request('sess_mobile', 'clerk.session.jwt');

    expect(await response.json()).toEqual({ message: 'Session revoked', isCurrent: true });
  });
});
