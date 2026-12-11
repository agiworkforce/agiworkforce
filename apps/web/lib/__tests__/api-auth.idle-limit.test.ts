import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  isPastAbsolute: vi.fn(),
  isPastIdle: vi.fn(),
  endAbsolute: vi.fn(),
  endIdle: vi.fn(),
  revokeSession: vi.fn(),
  storeGet: vi.fn(),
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
  getNeonDb: () => ({ query: vi.fn(async () => []) }),
}));
vi.mock('@/lib/server/developer-token', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getIdentityProvider: () => ({ revokeSession: mocks.revokeSession }),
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
  resolveCloudChatSurface: () => 'web',
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/request-surface', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  bindAuthenticatedSurface: vi.fn(),
}));
vi.mock('@/lib/server/native-session-token', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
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
  getKeyValueStore: () => ({ get: mocks.storeGet, set: vi.fn() }),
}));
vi.mock('@/lib/auth/session-age', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isSessionPastAbsoluteLifetime: (...args: unknown[]) => mocks.isPastAbsolute(...args),
  endSessionPastAbsoluteLifetime: (...args: unknown[]) => mocks.endAbsolute(...args),
  isSessionPastPickedIdleLimit: (...args: unknown[]) => mocks.isPastIdle(...args),
  endSessionPastIdleLimit: (...args: unknown[]) => mocks.endIdle(...args),
}));

import { getCookieSessionAuthUser } from '@/lib/api-auth';

const request = { headers: new Headers() } as unknown as NextRequest;
const session = {
  subject: 'subject-1',
  sessionId: 'sess-1',
  organizationId: null,
  organizationRole: null,
  isSignedIn: true,
  getToken: async () => 'token',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isPastAbsolute.mockResolvedValue(false);
  mocks.isPastIdle.mockResolvedValue(false);
  mocks.endAbsolute.mockResolvedValue(undefined);
  mocks.endIdle.mockResolvedValue(undefined);
});

describe('the sign-out limit a person picked at the auth boundary', () => {
  it('asks about the session of the account the request resolved to and admits it inside the limit', async () => {
    await expect(getCookieSessionAuthUser(request, session)).resolves.toMatchObject({
      userId: 'account-1',
    });

    expect(mocks.isPastIdle).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ store: expect.anything() }),
      'account-1',
      'sess-1',
      expect.any(Number),
    );
    expect(mocks.endIdle).not.toHaveBeenCalled();
  });

  it('refuses a session past its limit with a 401 and ends it at the provider', async () => {
    mocks.isPastIdle.mockResolvedValue(true);

    await expect(getCookieSessionAuthUser(request, session)).rejects.toMatchObject({
      statusCode: 401,
    });
    expect(mocks.endIdle).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ revokeSession: mocks.revokeSession }),
      'sess-1',
      'account-1',
    );
  });

  it('does not ask for a request that carries no session id', async () => {
    await expect(
      getCookieSessionAuthUser(request, { ...session, sessionId: null }),
    ).resolves.toMatchObject({ userId: 'account-1' });

    expect(mocks.isPastIdle).not.toHaveBeenCalled();
  });
});
