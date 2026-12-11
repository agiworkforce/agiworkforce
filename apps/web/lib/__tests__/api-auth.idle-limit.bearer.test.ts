import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

// The real idle check runs behind both ways in. The store and the person's settings are doubles, so
// what is under test is the order and the outcome at the auth boundary, not the mocks.
const NOW = Date.parse('2026-12-06T10:00:00Z');
const MINUTE_MS = 60_000;

const mocks = vi.hoisted(() => ({
  revokeSession: vi.fn(),
  verifySessionToken: vi.fn(),
  verifyDeveloperTokenSignature: vi.fn(),
  storeGet: vi.fn(),
  storeSet: vi.fn(),
  query: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logAuthFailure: vi.fn(),
}));
vi.mock('@/lib/observability/trace-context', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  setTenantScope: vi.fn(),
}));
vi.mock('@/lib/mfa-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  assertMfaPolicy: vi.fn(),
}));
vi.mock('@/lib/ip-allow-list-gate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  assertIpAllowList: vi.fn(),
}));
vi.mock('@/lib/services/api-key-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ApiKeyService: {},
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getNeonDb: () => ({ query: (...args: unknown[]) => mocks.query(...args) }),
}));
vi.mock('@/lib/server/developer-token', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  verifyDeveloperTokenSignature: (...args: unknown[]) =>
    mocks.verifyDeveloperTokenSignature(...args),
  isDeveloperTokenRevoked: vi.fn(async () => false),
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getIdentityProvider: () => ({
    revokeSession: mocks.revokeSession,
    authorizedParties: () => ['https://agiworkforce.com'],
    verifySessionToken: (...args: unknown[]) => mocks.verifySessionToken(...args),
    // Never past its absolute lifetime, so only the idle limit can refuse it.
    getSession: vi.fn(async () => ({ createdAt: NOW - 60_000 })),
  }),
  getRequestIdentity: vi.fn(),
}));
vi.mock('@/lib/server/identity-account', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveAuthenticatedAccount: vi.fn(async (subject: string) => ({
    outcome: 'resolved',
    account: { accountId: 'account-1', identityId: null, provider: 'clerk', subject },
  })),
}));
vi.mock('@/lib/auth/account-lifecycle', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readAccountStatus: vi.fn(async () => 'active'),
}));
vi.mock('@/lib/services/org-sharing-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
}));
vi.mock('@/lib/services/active-workspace-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveActiveOrganizationId: vi.fn(async () => null),
}));
vi.mock('@/lib/feature-flags/tenant-lockdown', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  assertTenantNotLockedDown: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/request-context-cache', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getCachedAccountStatus: vi.fn(async () => 'active'),
  setCachedAccountStatus: vi.fn(),
}));
vi.mock('@/lib/free-chat-surface-policy', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  carriesSurfaceClaim: () => false,
  bindSurfaceFromClaims: () => null,
  bindTemplateSurfaceFromClaims: () => null,
  resolveCloudChatSurface: () => 'web',
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/request-surface', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  bindAuthenticatedSurface: vi.fn(),
}));
vi.mock('@/lib/server/native-session-token', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  verifyNativeSessionToken: vi.fn(),
}));
vi.mock('@/lib/server/session-sightings', () => ({ noteSessionSighting: vi.fn() }));
vi.mock('@/lib/server/account-security/gate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  assertAccountSecurity: vi.fn(async () => undefined),
  isPasskeyRequiredError: () => false,
}));
vi.mock('@/lib/clerk-authorized-parties', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
}));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getKeyValueStore: () => ({ get: mocks.storeGet, set: mocks.storeSet }),
}));

import { getClerkAuthUser, getCookieSessionAuthUser } from '@/lib/api-auth';
import { resetSessionStartCache } from '@/lib/auth/session-age';
import { IDLE_ENFORCEMENT_GRACE_MS } from '@/lib/auth/session-policy';

const RECORD_KEY = 'session-active:sess-1';

function bearerRequest(): NextRequest {
  return {
    headers: new Headers({ authorization: 'Bearer session-jwt' }),
  } as unknown as NextRequest;
}

const cookieSession = {
  subject: 'subject-1',
  sessionId: 'sess-1',
  organizationId: null,
  organizationRole: null,
  isSignedIn: true,
  getToken: async () => 'token',
};

const entrances = [
  ['a bearer session token', () => getClerkAuthUser(bearerRequest())],
  [
    'a session cookie',
    () =>
      getCookieSessionAuthUser({ headers: new Headers() } as unknown as NextRequest, cookieSession),
  ],
] as const;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetSessionStartCache();
  mocks.revokeSession.mockResolvedValue(undefined);
  mocks.verifyDeveloperTokenSignature.mockReturnValue(null);
  mocks.verifySessionToken.mockResolvedValue({
    subject: 'subject-1',
    sessionId: 'sess-1',
    email: null,
    raw: {},
  });
  mocks.query.mockResolvedValue([{ settings: { session_timeout: 15 }, saved_at_ms: null }]);
  mocks.storeGet.mockResolvedValue(null);
  mocks.storeSet.mockResolvedValue(true);
});

describe.each(entrances)('the limit a person picked, reached with %s', (_label, enter) => {
  it('ends a session whose page stopped reporting longer ago than the limit and the grace, and refuses the request', async () => {
    mocks.storeGet.mockResolvedValue(NOW - 15 * MINUTE_MS - IDLE_ENFORCEMENT_GRACE_MS - 1);

    await expect(enter()).rejects.toMatchObject({ statusCode: 401 });

    expect(mocks.storeGet).toHaveBeenCalledWith(RECORD_KEY);
    expect(mocks.revokeSession).toHaveBeenCalledExactlyOnceWith('sess-1');
  });

  it('admits a session whose page reported inside the limit, and renews the record', async () => {
    mocks.storeGet.mockResolvedValue(NOW - 5 * MINUTE_MS);

    await expect(enter()).resolves.toMatchObject({ userId: 'account-1' });

    expect(mocks.revokeSession).not.toHaveBeenCalled();
    expect(mocks.storeSet).toHaveBeenCalledWith(RECORD_KEY, NOW, expect.anything());
  });

  it('admits a session whose page never reported, however long it has been quiet, and starts no record', async () => {
    mocks.storeGet.mockResolvedValue(null);

    await expect(enter()).resolves.toMatchObject({ userId: 'account-1' });

    expect(mocks.revokeSession).not.toHaveBeenCalled();
    expect(mocks.storeSet).not.toHaveBeenCalled();
  });

  it('never asks the store when the person picked no limit', async () => {
    mocks.query.mockResolvedValue([{ settings: { session_timeout_off: true }, saved_at_ms: null }]);
    mocks.storeGet.mockResolvedValue(NOW - 5 * 24 * 60 * MINUTE_MS);

    await expect(enter()).resolves.toMatchObject({ userId: 'account-1' });

    expect(mocks.storeGet).not.toHaveBeenCalled();
    expect(mocks.revokeSession).not.toHaveBeenCalled();
  });
});

describe('a bearer token that carries no provider session', () => {
  it('is not measured: a device token has no page to report', async () => {
    mocks.verifyDeveloperTokenSignature.mockReturnValue({
      userId: 'account-1',
      issuedAt: null,
      email: null,
    });
    mocks.storeGet.mockResolvedValue(NOW - 5 * 24 * 60 * MINUTE_MS);

    await expect(getClerkAuthUser(bearerRequest())).resolves.toMatchObject({
      userId: 'account-1',
    });

    expect(mocks.storeGet).not.toHaveBeenCalled();
    expect(mocks.revokeSession).not.toHaveBeenCalled();
  });
});
