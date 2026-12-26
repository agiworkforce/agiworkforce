import { beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@/lib/server/mobile-intent-tokens');

vi.mock('@/lib/server/mobile-intent-tokens', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  revokeEveryMobileIntentToken: vi.fn().mockResolvedValue(undefined),
  revokeMobileIntentTokens: vi.fn().mockResolvedValue(undefined),
  revokeOrganizationMobileIntentTokens: vi.fn().mockResolvedValue(0),
}));

vi.mock('server-only', () => ({}));

const {
  mockAuth,
  mockGetSessionList,
  mockRevokeSession,
  mockGetUserScopedDb,
  mockVerifyToken,
  mockNeonExecute,
  mockNeonQuery,
  mockEmitIdentitySecurityEvent,
  mockInheritedStart,
} = vi.hoisted(() => ({
  mockInheritedStart: vi.fn(async (..._args: unknown[]) => null as number | null),
  mockAuth: vi.fn(),
  mockGetSessionList: vi.fn(),
  mockRevokeSession: vi.fn(),
  mockGetUserScopedDb: vi.fn(),
  mockVerifyToken: vi.fn(),
  mockNeonExecute: vi.fn(async () => 1),
  mockNeonQuery: vi.fn(async (..._args: unknown[]) => [] as Record<string, unknown>[]),
  mockEmitIdentitySecurityEvent: vi.fn(async (..._args: unknown[]) => ({
    level: 'none',
    signals: [] as string[],
  })),
}));

vi.mock('@/lib/server/desktop-sign-in', async (importOriginal) => ({
  ...(await importOriginal<DesktopSignInModule>()),
  readInheritedSessionStart: (...args: unknown[]) => mockInheritedStart(...args),
}));

vi.mock('@/lib/services/identity-events', () => ({
  emitIdentitySecurityEvent: (...args: unknown[]) => mockEmitIdentitySecurityEvent(...args),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: (...args: unknown[]) => mockGetUserScopedDb(...args),
}));

vi.mock('@clerk/nextjs/server', () => ({
  auth: (...args: unknown[]) => mockAuth(...args),
  clerkClient: vi.fn(async () => ({
    sessions: {
      getSessionList: (...args: unknown[]) => mockGetSessionList(...args),
      revokeSession: (...args: unknown[]) => mockRevokeSession(...args),
    },
  })),
}));

vi.mock('@clerk/backend', () => ({
  verifyToken: (...args: unknown[]) => mockVerifyToken(...args),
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

process.env['CSRF_SECRET'] = 'sessions-revoke-all-step-up-secret-long-enough';

import { sessionAbsoluteDeadline } from '@/lib/auth/session-policy';
import { STEP_UP_TOKEN_HEADER } from '@/lib/server/step-up-auth';
import { createStepUpGrant } from '@/lib/server/step-up/grant-token';
import { DELETE, GET } from './route';
type DesktopSignInModule = typeof import('@/lib/server/desktop-sign-in');

const DAY_MS = 24 * 60 * 60 * 1000;

function session(
  id: string,
  overrides: Partial<{
    userId: string;
    status: string;
    createdAt: number;
    lastActiveAt: number;
    expireAt: number;
    latestActivity: Record<string, unknown>;
  }> = {},
) {
  return {
    id,
    clientId: `client-${id}`,
    userId: overrides.userId ?? 'user-1',
    status: overrides.status ?? 'active',
    createdAt: overrides.createdAt ?? Date.now() - DAY_MS,
    updatedAt: Date.parse('2026-07-02T12:00:00.000Z'),
    lastActiveAt: overrides.lastActiveAt ?? Date.parse('2026-07-03T12:00:00.000Z'),
    expireAt: overrides.expireAt ?? Date.now() + 7 * DAY_MS,
    abandonAt: Date.now() + 8 * DAY_MS,
    latestActivity: overrides.latestActivity,
    actor: null,
  };
}

/**
 * What the provider answers for a session it no longer holds: a 404 carrying the typed
 * `resource_not_found` code. The provider's own type guard recognises its API errors by the
 * class's static `kind` (so errors survive crossing bundles), which lets this test build one
 * without importing the provider SDK into the web app.
 */
class ProviderSessionGoneError extends Error {
  static kind = 'ClerkAPIResponseError';
  readonly status = 404;
  readonly errors = [
    { code: 'resource_not_found', message: 'not found', longMessage: 'Session not found' },
  ];
}

function providerSessionGone(): Error {
  return new ProviderSessionGoneError('Not Found');
}

function providerError(status: number, retryAfter?: number): Error {
  return Object.assign(new Error(`provider responded ${status}`), {
    status,
    ...(retryAfter === undefined ? {} : { retryAfter }),
  });
}

function revokeAllProof(): Record<string, string> {
  const { token } = createStepUpGrant({
    userId: 'user-1',
    action: 'session.revoke_all',
    resourceId: null,
    method: 'first_factor',
  });
  return { [STEP_UP_TOKEN_HEADER]: token };
}

function revokeAllRequest() {
  return new Request('http://localhost:3000/api/settings/sessions', {
    method: 'DELETE',
    headers: revokeAllProof(),
  }) as never;
}

function bearerRequest(method: 'GET' | 'DELETE', token: string) {
  return new Request('http://localhost:3000/api/settings/sessions', {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(method === 'DELETE' ? revokeAllProof() : {}),
    },
  }) as never;
}

describe('/api/settings/sessions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ userId: 'user-1', sessionId: 'sess_current' });
    mockGetUserScopedDb.mockResolvedValue({
      db: { execute: mockNeonExecute, query: mockNeonQuery },
      userId: 'user-1',
      organizationId: null,
    });
    mockRevokeSession.mockResolvedValue({ status: 'revoked' });
    mockNeonQuery.mockResolvedValue([]);
    mockInheritedStart.mockReset().mockResolvedValue(null);
    process.env['CLERK_SECRET_KEY'] = 'sk_test_clerk_secret';
  });

  describe('browser (Clerk cookie) caller', () => {
    describe.each(['createdAt', 'expireAt'] as const)('%s lifetime evidence', (field) => {
      it('rejects malformed evidence even when the other bound has expired', async () => {
        mockGetSessionList.mockResolvedValue({
          data: [{ ...session('sess_malformed'), createdAt: 0, expireAt: 0, [field]: false }],
          totalCount: 1,
        });

        const response = await GET(
          new Request('http://localhost:3000/api/settings/sessions') as never,
        );

        expect(response.status).toBe(500);
        expect(await response.json()).not.toHaveProperty('sessions');
        expect(mockRevokeSession).not.toHaveBeenCalled();
        expect(mockEmitIdentitySecurityEvent).not.toHaveBeenCalled();
      });

      it.each(
        [undefined, false, true, '', '0', NaN, Infinity, -Infinity, {}, []].map((value) => ({
          value,
        })),
      )(
        'rejects $value on a later row before pruning an earlier ancient row',
        async ({ value }) => {
          mockGetSessionList.mockResolvedValue({
            data: [
              session('sess_ancient', { createdAt: 0 }),
              { ...session('sess_malformed'), [field]: value },
            ],
            totalCount: 2,
          });

          const response = await GET(
            new Request('http://localhost:3000/api/settings/sessions') as never,
          );

          expect(response.status).toBe(500);
          expect(await response.json()).not.toHaveProperty('sessions');
          expect(mockRevokeSession).not.toHaveBeenCalled();
          expect(mockEmitIdentitySecurityEvent).not.toHaveBeenCalled();
        },
      );
    });

    it('preserves unknown lifetimes and prunes only a known expired bound', async () => {
      mockGetSessionList.mockResolvedValue({
        data: [
          { ...session('sess_unknown'), createdAt: null, expireAt: null },
          { ...session('sess_absolute'), createdAt: 0, expireAt: null },
          { ...session('sess_idle'), createdAt: null, expireAt: 0 },
        ],
        totalCount: 3,
      });

      const response = await GET(
        new Request('http://localhost:3000/api/settings/sessions') as never,
      );

      expect(response.status).toBe(200);
      expect(mockRevokeSession.mock.calls.map(([id]) => id)).toEqual([
        'sess_absolute',
        'sess_idle',
      ]);
      expect(await response.json()).toMatchObject({
        sessions: [
          { id: 'sess_unknown', createdAt: null, expiresAt: null, absoluteExpiresAt: null },
        ],
        totalCount: 1,
        endedByLifetime: 2,
        endedByLifetimeBounds: ['absolute', 'idle'],
      });
    });

    it('retains explicit revoke-all when age metadata is malformed', async () => {
      const current = { ...session('sess_current'), createdAt: false, expireAt: -Infinity };
      const other = { ...session('sess_other'), createdAt: '0', expireAt: undefined };
      mockGetSessionList
        .mockResolvedValueOnce({ data: [current, other], totalCount: 2 })
        .mockResolvedValue({ data: [current], totalCount: 1 });

      const response = await DELETE(revokeAllRequest());

      expect(response.status).toBe(200);
      expect(mockRevokeSession.mock.calls.map(([id]) => id)).toEqual([
        'sess_other',
        'sess_current',
      ]);
      expect(await response.json()).toMatchObject({ revokedCount: 2, currentSessionRevoked: true });
      expect(mockEmitIdentitySecurityEvent).toHaveBeenCalledTimes(1);
    });

    it('lists every active account session with a safe activity projection', async () => {
      mockGetSessionList.mockResolvedValue({
        data: [
          session('sess_phone', {
            latestActivity: {
              id: 'activity-phone',
              isMobile: true,
              ipAddress: '203.0.113.10',
              city: 'Austin',
              country: 'US',
              browserName: 'Mobile Safari',
              browserVersion: '19',
              deviceType: 'iPhone',
            },
          }),
          session('sess_current', {
            lastActiveAt: Date.parse('2026-07-04T12:00:00.000Z'),
            latestActivity: { id: 'activity-current', isMobile: false, deviceType: 'Mac' },
          }),
        ],
        totalCount: 2,
      });

      const response = await GET(
        new Request('http://localhost:3000/api/settings/sessions') as never,
      );
      const body = (await response.json()) as {
        sessions: Array<Record<string, unknown>>;
        totalCount: number;
        currentSessionKnown: boolean;
      };

      expect(response.status).toBe(200);
      expect(body.totalCount).toBe(2);
      expect(body.currentSessionKnown).toBe(true);
      expect(body.sessions[0]).toMatchObject({
        id: 'sess_current',
        isCurrent: true,
        device: 'Mac',
      });
      expect(body.sessions[1]).toMatchObject({
        id: 'sess_phone',
        isCurrent: false,
        device: 'iPhone',
        browser: 'Mobile Safari 19',
        location: 'Austin, US',
      });
      expect(JSON.stringify(body)).not.toContain('203.0.113.10');
      expect(mockGetSessionList).toHaveBeenCalledWith({
        userId: 'user-1',
        status: 'active',
        limit: 100,
        offset: 0,
      });
    });

    it('names the operating system and the surface from the install that registered under the session', async () => {
      mockGetSessionList.mockResolvedValue({
        data: [session('sess_current'), session('sess_cli')],
        totalCount: 2,
      });
      mockNeonQuery.mockResolvedValue([
        {
          identity_session_id: 'sess_cli',
          surface: 'cli',
          os: 'macos',
          os_version: '26.1',
        },
      ]);

      const response = await GET(
        new Request('http://localhost:3000/api/settings/sessions') as never,
      );
      const body = (await response.json()) as { sessions: Array<Record<string, unknown>> };

      expect(response.status).toBe(200);
      expect(body.sessions.find((row) => row['id'] === 'sess_cli')).toMatchObject({
        os: 'macos',
        osVersion: '26.1',
        surface: 'cli',
      });
      expect(body.sessions.find((row) => row['id'] === 'sess_current')).toMatchObject({
        os: null,
        osVersion: null,
        surface: 'web',
      });
    });

    it('fails instead of listing sessions without their devices when the registry read errors', async () => {
      mockGetSessionList.mockResolvedValue({ data: [session('sess_current')], totalCount: 1 });
      mockNeonQuery.mockRejectedValue(
        Object.assign(new Error('relation "device_registrations" does not exist'), {
          code: '42P01',
        }),
      );

      const response = await GET(
        new Request('http://localhost:3000/api/settings/sessions') as never,
      );

      expect(response.status).toBe(500);
    });

    it('gives the screen every field a session row shows, and no field it must not', async () => {
      mockGetSessionList.mockResolvedValue({
        data: [
          session('sess_cli', {
            latestActivity: {
              id: 'activity-cli',
              isMobile: false,
              ipAddress: '198.51.100.7',
              city: 'Lisbon',
              country: 'PT',
              browserName: 'Chrome',
              browserVersion: '141',
              deviceType: 'Mac',
            },
          }),
        ],
        totalCount: 1,
      });
      mockNeonQuery.mockResolvedValue([
        { identity_session_id: 'sess_cli', surface: 'cli', os: 'macos', os_version: '26.1' },
      ]);

      const response = await GET(
        new Request('http://localhost:3000/api/settings/sessions') as never,
      );
      const body = (await response.json()) as { sessions: Array<Record<string, unknown>> };
      const row = body.sessions[0] as Record<string, unknown>;

      expect(row['browser']).toBe('Chrome 141');
      expect(row['device']).toBe('Mac');
      expect(row['os']).toBe('macos');
      expect(row['osVersion']).toBe('26.1');
      expect(row['surface']).toBe('cli');
      expect(row['location']).toBe('Lisbon, PT');
      expect(typeof row['lastActiveAt']).toBe('string');
      expect(typeof row['createdAt']).toBe('string');
      expect(typeof row['expiresAt']).toBe('string');
      expect(typeof row['absoluteExpiresAt']).toBe('string');
      expect(row['isCurrent']).toBe(false);
      expect(JSON.stringify(row)).not.toContain('198.51.100.7');
    });

    it.each([
      ['foreign owner', { userId: 'foreign-user' }],
      ['inactive status', { status: 'revoked' }],
    ] as const)(
      'rejects a page with %s before exposing or age-pruning any session',
      async (_name, overrides) => {
        const ancient = Date.now() - 400 * DAY_MS;
        mockGetSessionList.mockResolvedValue({
          data: [
            session('sess_owned_ancient', { createdAt: ancient }),
            session('sess_untrusted', { ...overrides, createdAt: ancient }),
          ],
          totalCount: 2,
        });

        const response = await GET(
          new Request('http://localhost:3000/api/settings/sessions') as never,
        );

        expect(response.status).toBe(500);
        const body = await response.json();
        expect(body).not.toHaveProperty('sessions');
        expect(JSON.stringify(body)).not.toContain('sess_untrusted');
        expect(mockRevokeSession).not.toHaveBeenCalled();
      },
    );

    it('rejects a foreign current row before revoking owned rows or announcing success', async () => {
      mockGetSessionList.mockResolvedValue({
        data: [session('sess_other'), session('sess_current', { userId: 'foreign-user' })],
        totalCount: 2,
      });

      const response = await DELETE(revokeAllRequest());

      expect(response.status).toBe(502);
      expect(mockRevokeSession).not.toHaveBeenCalled();
      expect(mockEmitIdentitySecurityEvent).not.toHaveBeenCalled();
    });

    it.each([
      ['empty unseen page', [], 1],
      ['current-only unseen page', [session('sess_current')], 2],
      ['still active after fulfilled revoke', [session('sess_current'), session('sess_other')], 2],
    ] as const)(
      'withholds current revocation and success on %s',
      async (_name, data, totalCount) => {
        mockGetSessionList.mockResolvedValue({ data, totalCount });

        const response = await DELETE(revokeAllRequest());

        expect(response.status).toBe(502);
        expect(mockRevokeSession).not.toHaveBeenCalledWith('sess_current');
        expect(mockEmitIdentitySecurityEvent).not.toHaveBeenCalled();
        await expect(response.json()).resolves.toMatchObject({ currentSessionRevoked: false });
      },
    );

    it.each([NaN, '2', -1])(
      'refuses malformed count %j without revoking or announcing success',
      async (totalCount) => {
        mockGetSessionList.mockResolvedValue({
          data: [session('sess_current'), session('sess_other')],
          totalCount,
        });
        const response = await DELETE(revokeAllRequest());
        expect(response.status).toBe(502);
        expect(mockRevokeSession).not.toHaveBeenCalled();
        expect(mockEmitIdentitySecurityEvent).not.toHaveBeenCalled();
      },
    );

    it.each([NaN, '2', -1])(
      'rejects malformed count %j before lifetime-pruning an owned session',
      async (totalCount) => {
        mockGetSessionList.mockResolvedValue({
          data: [session('sess_owned_ancient', { createdAt: Date.now() - 400 * DAY_MS })],
          totalCount,
        });

        const response = await GET(
          new Request('http://localhost:3000/api/settings/sessions') as never,
        );

        expect(response.status).toBe(500);
        expect(await response.json()).not.toHaveProperty('sessions');
        expect(mockRevokeSession).not.toHaveBeenCalled();
      },
    );

    it('ends a session that has outlived the absolute lifetime and never returns it', async () => {
      const ancient = Date.now() - 400 * DAY_MS;
      mockGetSessionList.mockResolvedValue({
        data: [session('sess_current'), session('sess_ancient', { createdAt: ancient })],
        totalCount: 2,
      });

      const response = await GET(
        new Request('http://localhost:3000/api/settings/sessions') as never,
      );
      const body = (await response.json()) as {
        sessions: Array<{ id: string; absoluteExpiresAt: string | null }>;
        totalCount: number;
        endedByLifetime: number;
      };

      expect(response.status).toBe(200);
      expect(mockRevokeSession).toHaveBeenCalledWith('sess_ancient');
      expect(body.sessions.map((row) => row.id)).toEqual(['sess_current']);
      expect(body.endedByLifetime).toBe(1);
      expect(body.totalCount).toBe(1);
      expect(body.sessions[0]?.absoluteExpiresAt).toBe(
        new Date(Date.parse(String(body.sessions[0]?.absoluteExpiresAt))).toISOString(),
      );
    });

    it('stops push to the phone of a session it ends for age, and to no other', async () => {
      mockGetSessionList.mockResolvedValue({
        data: [
          session('sess_current'),
          session('sess_ancient', { createdAt: Date.now() - 400 * DAY_MS }),
        ],
        totalCount: 2,
      });

      const response = await GET(
        new Request('http://localhost:3000/api/settings/sessions') as never,
      );

      expect(response.status).toBe(200);
      const pushStatements = mockNeonQuery.mock.calls.filter(([sql]) =>
        /mobile_devices|web_push_subscriptions/.test(String(sql)),
      );
      expect(pushStatements).toEqual([
        [
          expect.stringContaining('identity_session_id = any($2::text[])'),
          ['user-1', ['sess_ancient']],
        ],
      ]);
    });

    it('counts a desktop session handed on from a browser sign-in from that sign-in', async () => {
      const handedOnAt = Date.now() - DAY_MS;
      const browserStartedAt = Date.now() - 10 * DAY_MS;
      mockInheritedStart.mockImplementation(async (_userId, startedAt) =>
        startedAt === handedOnAt ? browserStartedAt : null,
      );
      mockGetSessionList.mockResolvedValue({
        data: [session('sess_desktop', { createdAt: handedOnAt })],
        totalCount: 1,
      });

      const response = await GET(
        new Request('http://localhost:3000/api/settings/sessions') as never,
      );
      const body = (await response.json()) as {
        sessions: Array<{ id: string; createdAt: string; absoluteExpiresAt: string }>;
      };

      expect(response.status).toBe(200);
      expect(mockInheritedStart).toHaveBeenCalledWith('user-1', handedOnAt);
      const [row] = body.sessions;
      expect(row?.createdAt).toBe(new Date(handedOnAt).toISOString());
      expect(row?.absoluteExpiresAt).toBe(
        new Date(sessionAbsoluteDeadline(browserStartedAt)!).toISOString(),
      );
    });

    it('ends a handed-on desktop session whose browser sign-in has outlived the absolute lifetime', async () => {
      const handedOnAt = Date.now() - 2 * DAY_MS;
      mockInheritedStart.mockImplementation(async (_userId, startedAt) =>
        startedAt === handedOnAt ? Date.now() - 400 * DAY_MS : null,
      );
      mockGetSessionList.mockResolvedValue({
        data: [session('sess_current'), session('sess_desktop', { createdAt: handedOnAt })],
        totalCount: 2,
      });

      const response = await GET(
        new Request('http://localhost:3000/api/settings/sessions') as never,
      );
      const body = (await response.json()) as {
        sessions: Array<{ id: string }>;
        endedByLifetimeBounds: string[];
      };

      expect(response.status).toBe(200);
      expect(mockRevokeSession).toHaveBeenCalledWith('sess_desktop');
      expect(body.sessions.map((row) => row.id)).toEqual(['sess_current']);
      expect(body.endedByLifetimeBounds).toEqual(['absolute']);
    });

    it('falls back to the provider start when the grant record cannot be read', async () => {
      mockInheritedStart.mockRejectedValue(new Error('database unavailable'));
      mockGetSessionList.mockResolvedValue({ data: [session('sess_current')], totalCount: 1 });

      const response = await GET(
        new Request('http://localhost:3000/api/settings/sessions') as never,
      );
      const body = (await response.json()) as {
        sessions: Array<{ id: string; absoluteExpiresAt: string | null }>;
      };

      expect(response.status).toBe(200);
      expect(body.sessions[0]?.absoluteExpiresAt).not.toBeNull();
    });

    it('ends a session the provider still lists but whose own expiry has passed', async () => {
      mockGetSessionList.mockResolvedValue({
        data: [session('sess_current'), session('sess_stale', { expireAt: Date.now() - DAY_MS })],
        totalCount: 2,
      });

      const response = await GET(
        new Request('http://localhost:3000/api/settings/sessions') as never,
      );
      const body = (await response.json()) as {
        sessions: Array<{ id: string }>;
        endedByLifetime: number;
        endedByLifetimeBounds: string[];
      };

      expect(response.status).toBe(200);
      expect(mockRevokeSession).toHaveBeenCalledWith('sess_stale');
      expect(body.sessions.map((row) => row.id)).toEqual(['sess_current']);
      expect(body.endedByLifetime).toBe(1);
      expect(body.endedByLifetimeBounds).toEqual(['idle']);
    });

    it('honours a shorter absolute lifetime when policy sets one', async () => {
      process.env['SESSION_ABSOLUTE_LIFETIME_HOURS'] = '12';
      try {
        mockGetSessionList.mockResolvedValue({
          data: [session('sess_yesterday')],
          totalCount: 1,
        });

        const response = await GET(
          new Request('http://localhost:3000/api/settings/sessions') as never,
        );
        const body = (await response.json()) as {
          sessions: unknown[];
          endedByLifetime: number;
        };

        expect(response.status).toBe(200);
        expect(mockRevokeSession).toHaveBeenCalledWith('sess_yesterday');
        expect(body.sessions).toEqual([]);
        expect(body.endedByLifetime).toBe(1);
      } finally {
        delete process.env['SESSION_ABSOLUTE_LIFETIME_HOURS'];
      }
    });

    it('ends every other session once the account holder has re-verified', async () => {
      mockGetSessionList
        .mockResolvedValueOnce({
          data: [session('sess_current'), session('sess_other')],
          totalCount: 2,
        })
        .mockResolvedValue({ data: [session('sess_current')], totalCount: 1 });

      const response = await DELETE(revokeAllRequest());

      expect(response.status).toBe(200);
      expect(mockRevokeSession.mock.calls.map(([id]) => id)).toContain('sess_other');
    });

    it('tells the account holder every session was ended, and counts what ended', async () => {
      mockGetSessionList
        .mockResolvedValueOnce({
          data: [session('sess_current'), session('sess_other')],
          totalCount: 2,
        })
        .mockResolvedValue({ data: [session('sess_current')], totalCount: 1 });
      mockNeonQuery.mockResolvedValue([{ id: 'credential-1' }, { id: 'credential-2' }]);

      const response = await DELETE(revokeAllRequest());

      expect(response.status).toBe(200);
      expect(mockEmitIdentitySecurityEvent).toHaveBeenCalledTimes(1);
      const [, emitted] = mockEmitIdentitySecurityEvent.mock.calls[0] as unknown as [
        unknown,
        Record<string, unknown>,
      ];
      expect(emitted['event']).toBe('all_sessions_revoked');
      expect(emitted['userId']).toBe('user-1');
      expect(emitted['context']).toContain('2 sessions ended');
      expect(emitted['detail']).toMatchObject({ count: 2, isCurrent: true, deleted: 2 });
      expect(await response.json()).toMatchObject({ deviceCredentialsRevoked: 2 });
    });

    it('raises nothing when the sweep could not finish', async () => {
      mockGetSessionList.mockResolvedValue({
        data: [session('sess_current'), session('sess_other')],
        totalCount: 2,
      });
      mockRevokeSession.mockRejectedValueOnce(providerError(500));

      const response = await DELETE(revokeAllRequest());

      expect(response.status).toBe(502);
      expect(mockEmitIdentitySecurityEvent).not.toHaveBeenCalled();
    });

    it('still ends CLI and editor sign-ins when the session list cannot be read', async () => {
      mockGetSessionList.mockRejectedValue(providerError(503));

      const response = await DELETE(revokeAllRequest());

      expect(response.status).toBe(502);
      expect(await response.json()).toMatchObject({
        error: 'Your sessions could not be read, so none of them ended. Try again.',
        currentSessionRevoked: false,
      });
      expect(mockNeonQuery).toHaveBeenCalledWith(expect.stringContaining('device_refresh_tokens'), [
        'user-1',
      ]);
      expect(mockRevokeSession).not.toHaveBeenCalled();
      expect(mockEmitIdentitySecurityEvent).not.toHaveBeenCalled();
    });

    it('revokes other devices before ending the current session', async () => {
      mockGetSessionList
        .mockResolvedValueOnce({
          data: [session('sess_current'), session('sess_other')],
          totalCount: 2,
        })
        .mockResolvedValue({ data: [session('sess_current')], totalCount: 1 });

      const response = await DELETE(revokeAllRequest());

      expect(response.status).toBe(200);
      expect(mockRevokeSession.mock.calls.map(([id]) => id)).toEqual([
        'sess_other',
        'sess_current',
      ]);
      expect(await response.json()).toMatchObject({ currentSessionRevoked: true, revokedCount: 2 });
      expect(mockNeonQuery).toHaveBeenCalledWith(expect.stringContaining('device_refresh_tokens'), [
        'user-1',
      ]);
    });

    it('stops push to every phone and browser once every session has ended', async () => {
      mockGetSessionList
        .mockResolvedValueOnce({
          data: [session('sess_current'), session('sess_other')],
          totalCount: 2,
        })
        .mockResolvedValue({ data: [session('sess_current')], totalCount: 1 });

      const response = await DELETE(revokeAllRequest());

      expect(response.status).toBe(200);
      const statements = mockNeonQuery.mock.calls.map(([sql, params]) => ({
        sql: String(sql),
        params,
      }));
      expect(statements).toContainEqual({
        sql: expect.stringMatching(/update public\.mobile_devices\s+set push_token = null/),
        params: ['user-1'],
      });
      expect(statements).toContainEqual({
        sql: expect.stringMatching(
          /delete from public\.web_push_subscriptions\s+where user_id = \$1/,
        ),
        params: ['user-1'],
      });
    });

    it('stops push only to the phones whose sessions ended when the sweep could not finish', async () => {
      mockGetSessionList.mockResolvedValue({
        data: [session('sess_current'), session('sess_gone'), session('sess_stuck')],
        totalCount: 3,
      });
      mockRevokeSession.mockImplementation(async (id: string) => {
        if (id === 'sess_stuck') throw providerError(500);
        return { status: 'revoked' };
      });

      const response = await DELETE(revokeAllRequest());

      expect(response.status).toBe(502);
      const pushStatements = mockNeonQuery.mock.calls.filter(([sql]) =>
        /mobile_devices|web_push_subscriptions/.test(String(sql)),
      );
      expect(pushStatements).toEqual([
        [
          expect.stringContaining('identity_session_id = any($2::text[])'),
          ['user-1', ['sess_gone']],
        ],
      ]);
    });

    it('keeps the current session active and reports progress when a device cannot be revoked', async () => {
      mockGetSessionList.mockResolvedValue({
        data: [session('sess_current'), session('sess_other')],
        totalCount: 2,
      });
      mockRevokeSession.mockRejectedValueOnce(providerError(500));

      const response = await DELETE(revokeAllRequest());

      expect(response.status).toBe(502);
      expect(mockRevokeSession).toHaveBeenCalledTimes(1);
      expect(mockRevokeSession).not.toHaveBeenCalledWith('sess_current');
      expect(await response.json()).toMatchObject({
        error: 'Ended 0 of 1 sessions, try again to finish.',
        failedCount: 1,
        currentSessionRevoked: false,
      });
    });

    it('waits out a rate limit and finishes the revoke the provider refused', async () => {
      mockGetSessionList
        .mockResolvedValueOnce({
          data: [session('sess_current'), session('sess_other')],
          totalCount: 2,
        })
        .mockResolvedValue({ data: [session('sess_current')], totalCount: 1 });
      mockRevokeSession
        .mockRejectedValueOnce(providerError(429, 0))
        .mockResolvedValue({ status: 'revoked' });

      const response = await DELETE(revokeAllRequest());

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ revokedCount: 2, currentSessionRevoked: true });
      expect(mockRevokeSession.mock.calls.map(([id]) => id)).toEqual([
        'sess_other',
        'sess_other',
        'sess_current',
      ]);
    });

    it('gives up on a session the provider keeps rate limiting, and says how far it got', async () => {
      mockGetSessionList.mockResolvedValue({
        data: [session('sess_current'), session('sess_other')],
        totalCount: 2,
      });
      mockRevokeSession.mockRejectedValue(providerError(429, 0));

      const response = await DELETE(revokeAllRequest());

      expect(response.status).toBe(502);
      expect(mockRevokeSession).toHaveBeenCalledTimes(3);
      expect(mockRevokeSession).not.toHaveBeenCalledWith('sess_current');
      expect(await response.json()).toMatchObject({
        error: 'Ended 0 of 1 sessions, try again to finish.',
        failedCount: 1,
      });
    });

    it('does not treat a generic bad-request refusal as a session already gone', async () => {
      mockGetSessionList.mockResolvedValue({
        data: [session('sess_current'), session('sess_other')],
        totalCount: 2,
      });
      mockRevokeSession.mockRejectedValueOnce(providerError(400));

      const response = await DELETE(revokeAllRequest());

      expect(response.status).toBe(502);
      expect(mockRevokeSession).toHaveBeenCalledTimes(1);
      expect(mockRevokeSession).not.toHaveBeenCalledWith('sess_current');
      expect(mockEmitIdentitySecurityEvent).not.toHaveBeenCalled();
      await expect(response.json()).resolves.toMatchObject({
        revokedCount: 0,
        failedCount: 1,
        currentSessionRevoked: false,
      });
    });

    it('keeps an expired session visible when its revoke receives a generic bad request', async () => {
      mockGetSessionList.mockResolvedValue({
        data: [
          session('sess_current'),
          session('sess_ancient', { createdAt: Date.now() - 400 * DAY_MS }),
        ],
        totalCount: 2,
      });
      mockRevokeSession.mockRejectedValueOnce(providerError(400));

      const response = await GET(
        new Request('http://localhost:3000/api/settings/sessions') as never,
      );

      expect(response.status).toBe(200);
      expect(mockRevokeSession).toHaveBeenCalledWith('sess_ancient');
      await expect(response.json()).resolves.toMatchObject({
        sessions: expect.arrayContaining([expect.objectContaining({ id: 'sess_ancient' })]),
        totalCount: 2,
        endedByLifetime: 0,
      });
    });

    it('treats a session the provider has already dropped as ended, not as a failure', async () => {
      mockGetSessionList
        .mockResolvedValueOnce({
          data: [session('sess_current'), session('sess_gone')],
          totalCount: 2,
        })
        .mockResolvedValue({ data: [session('sess_current')], totalCount: 1 });
      mockRevokeSession.mockImplementation(async (id: string) => {
        if (id === 'sess_gone') throw providerSessionGone();
        return { status: 'revoked' };
      });

      const response = await DELETE(revokeAllRequest());

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ currentSessionRevoked: true });
    });

    it('lists what it can hold and reports the rest instead of failing on size', async () => {
      const TOTAL = 2500;
      mockGetSessionList.mockImplementation(
        async ({ offset = 0, limit = 100 }: { offset?: number; limit?: number }) => ({
          data: Array.from({ length: Math.max(0, Math.min(limit, TOTAL - offset)) }, (_, index) =>
            session(`sess_${offset + index}`),
          ),
          totalCount: TOTAL,
        }),
      );

      const response = await GET(
        new Request('http://localhost:3000/api/settings/sessions') as never,
      );
      const body = (await response.json()) as {
        sessions: Array<Record<string, unknown>>;
        totalCount: number;
        returnedCount: number;
        truncated: boolean;
      };

      expect(response.status).toBe(200);
      expect(body.truncated).toBe(true);
      expect(body.totalCount).toBe(TOTAL);
      expect(body.returnedCount).toBe(body.sessions.length);
      expect(body.sessions.length).toBeGreaterThan(0);
      expect(body.sessions.length).toBeLessThan(TOTAL);
    });

    it('revokes every other session on an account too large to list in one page', async () => {
      const TOTAL = 2500;
      const active = new Set(
        Array.from({ length: TOTAL - 1 }, (_, index) => `sess_${index}`).concat('sess_current'),
      );
      mockGetSessionList.mockImplementation(async ({ limit = 100 }: { limit?: number }) => ({
        data: [...active].slice(0, limit).map((id) => session(id)),
        totalCount: active.size,
      }));
      mockRevokeSession.mockImplementation(async (id: string) => {
        active.delete(id);
        return { status: 'revoked' };
      });

      const response = await DELETE(revokeAllRequest());

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        currentSessionRevoked: true,
        revokedCount: TOTAL,
      });
      expect(active.size).toBe(0);
    });

    it('rejects a cookie caller that has no Clerk session id', async () => {
      mockAuth.mockResolvedValue({ userId: 'user-1', sessionId: null });
      mockGetSessionList.mockResolvedValue({ data: [], totalCount: 0 });

      const response = await GET(
        new Request('http://localhost:3000/api/settings/sessions') as never,
      );

      expect(response.status).toBe(401);
      expect(mockGetSessionList).not.toHaveBeenCalled();
    });
  });

  describe('Desktop device-token caller', () => {
    beforeEach(() => {
      mockVerifyToken.mockRejectedValue(new Error('not a clerk token'));
    });

    it('lists the account sessions and marks none of them as this device', async () => {
      mockGetSessionList.mockResolvedValue({
        data: [session('sess_browser'), session('sess_current')],
        totalCount: 2,
      });

      const response = await GET(bearerRequest('GET', 'desktop-device-token'));
      const body = (await response.json()) as {
        sessions: Array<{ id: string; isCurrent: boolean }>;
        currentSessionKnown: boolean;
      };

      expect(response.status).toBe(200);
      expect(body.currentSessionKnown).toBe(false);
      expect(body.sessions.map((row) => row.isCurrent)).toEqual([false, false]);
      expect(mockGetSessionList).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-1', status: 'active' }),
      );
    });

    it('never lets a cookie riding alongside the bearer decide which row is current', async () => {
      mockAuth.mockResolvedValue({ userId: 'user-9', sessionId: 'sess_current' });
      mockGetSessionList.mockResolvedValue({ data: [session('sess_current')], totalCount: 1 });

      const body = (await (await GET(bearerRequest('GET', 'desktop-device-token'))).json()) as {
        sessions: Array<{ isCurrent: boolean }>;
      };

      expect(body.sessions[0]?.isCurrent).toBe(false);
      expect(mockGetSessionList).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-1' }),
      );
    });

    it('revokes every browser session and reports that its own credential survived', async () => {
      mockGetSessionList
        .mockResolvedValueOnce({
          data: [session('sess_a'), session('sess_b')],
          totalCount: 2,
        })
        .mockResolvedValue({ data: [], totalCount: 0 });

      const response = await DELETE(bearerRequest('DELETE', 'desktop-device-token'));

      expect(response.status).toBe(200);
      expect(mockRevokeSession.mock.calls.map(([id]) => id)).toEqual(['sess_a', 'sess_b']);
      expect(await response.json()).toMatchObject({
        revokedCount: 2,
        currentSessionRevoked: false,
      });
    });

    it('does not promise a surviving current session when a revocation fails', async () => {
      mockGetSessionList.mockResolvedValue({
        data: [session('sess_a'), session('sess_b')],
        totalCount: 2,
      });
      mockRevokeSession.mockRejectedValueOnce(new Error('upstream unavailable'));

      const response = await DELETE(bearerRequest('DELETE', 'desktop-device-token'));

      expect(response.status).toBe(502);
      expect(await response.json()).toMatchObject({
        error: expect.not.stringMatching(/current session remains active/i),
        failedCount: 1,
      });
    });
  });

  describe('Mobile Clerk-session-JWT caller', () => {
    it('marks the row belonging to the calling token and revokes it last', async () => {
      mockVerifyToken.mockResolvedValue({ sub: 'user-1', sid: 'sess_mobile' });
      mockGetSessionList.mockResolvedValue({
        data: [session('sess_mobile'), session('sess_desktop_browser')],
        totalCount: 2,
      });

      const listBody = (await (await GET(bearerRequest('GET', 'clerk.session.jwt'))).json()) as {
        sessions: Array<{ id: string; isCurrent: boolean }>;
        currentSessionKnown: boolean;
      };
      expect(listBody.currentSessionKnown).toBe(true);
      expect(listBody.sessions[0]).toMatchObject({ id: 'sess_mobile', isCurrent: true });

      mockGetSessionList
        .mockResolvedValueOnce({
          data: [session('sess_mobile'), session('sess_desktop_browser')],
          totalCount: 2,
        })
        .mockResolvedValue({ data: [session('sess_mobile')], totalCount: 1 });
      await DELETE(bearerRequest('DELETE', 'clerk.session.jwt'));

      expect(mockRevokeSession.mock.calls.map(([id]) => id)).toEqual([
        'sess_desktop_browser',
        'sess_mobile',
      ]);
    });

    it('ignores a sid whose subject is not the authenticated user', async () => {
      mockVerifyToken.mockResolvedValue({ sub: 'user-2', sid: 'sess_someone_else' });
      mockGetSessionList.mockResolvedValue({
        data: [session('sess_someone_else')],
        totalCount: 1,
      });

      const body = (await (await GET(bearerRequest('GET', 'clerk.session.jwt'))).json()) as {
        sessions: Array<{ isCurrent: boolean }>;
        currentSessionKnown: boolean;
      };

      expect(body.currentSessionKnown).toBe(false);
      expect(body.sessions[0]?.isCurrent).toBe(false);
    });
  });
});
