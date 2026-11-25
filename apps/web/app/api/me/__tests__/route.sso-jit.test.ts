import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/server/identity');
type ScanModule1 = typeof import('@/lib/server/user-identity');

vi.mock('server-only', () => ({}));

const {
  mockGetClerkAuthUser,
  mockGetIdentityUser,
  mockProvision,
  mockLinkPendingScimUsers,
  mockBackfill,
} = vi.hoisted(() => ({
  mockGetClerkAuthUser: vi.fn(),
  mockBackfill: vi.fn(async () => undefined),
  mockGetIdentityUser: vi.fn(),
  mockProvision: vi.fn(async () => []),
  mockLinkPendingScimUsers: vi.fn(async () => ({ linked: 0, failed: 0 })),
}));

vi.mock('@/lib/rate-limit', () => ({
  withRateLimit: vi.fn().mockResolvedValue(null),
  getClientIpForRateLimit: vi.fn(() => '203.0.113.7'),
}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/web-search/web-search-tool', () => ({
  webSearchBackendConfigured: vi.fn(() => true),
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api-auth', () => ({ getClerkAuthUser: mockGetClerkAuthUser }));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getIdentityUser: mockGetIdentityUser,
}));
vi.mock('@/lib/server/user-identity', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  backfillProfileFromUpstream: mockBackfill,
}));
vi.mock('@/lib/server/sso/jit-provisioning', () => ({ provisionEnterpriseSignIn: mockProvision }));
vi.mock('@/lib/server/scim/scim-sign-in-linking', () => ({
  linkPendingScimUsersAtSignIn: mockLinkPendingScimUsers,
}));
vi.mock('@/lib/server/neon-db', () => {
  const db = {
    query: vi.fn(async () => []),
    execute: async () => 0,
    transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(db),
  };
  return { getNeonDb: vi.fn(() => db) };
});
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: { getSubscription: vi.fn(async () => null) },
}));

import { GET } from '../route';

function identityUser(enterpriseAccounts: unknown[], primaryEmailVerification = 'verified') {
  return {
    id: 'user-1',
    fullName: 'Ada',
    primaryEmail: 'ada@acme.test',
    primaryEmailVerification,
    enterpriseAccounts,
  };
}

describe('GET /api/me single sign-on provisioning', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetClerkAuthUser.mockResolvedValue({ userId: 'user-1', email: 'ada@acme.test' });
  });

  it.each(['verified', 'unverified', 'unknown'])(
    'persists email-only identity only when email verification is %s, never an email-derived name',
    async (verification) => {
      mockGetIdentityUser.mockResolvedValue({
        ...identityUser([]),
        fullName: null,
        primaryEmailVerification: verification,
      });
      const response = await GET(new NextRequest('http://localhost:3000/api/me'));
      expect(response.status).toBe(200);
      if (verification === 'verified') {
        expect(mockBackfill).toHaveBeenCalledWith(
          expect.anything(),
          'user-1',
          undefined,
          'ada@acme.test',
        );
      } else {
        expect(mockBackfill).not.toHaveBeenCalled();
      }
    },
  );

  it('persists the identity provider name as the profile name', async () => {
    mockGetIdentityUser.mockResolvedValue(identityUser([]));
    await GET(new NextRequest('http://localhost:3000/api/me'));
    expect(mockBackfill).toHaveBeenCalledWith(expect.anything(), 'user-1', 'Ada', 'ada@acme.test');
  });

  it('shows a nameless account by its address without the plus subaddress and stores no name', async () => {
    mockGetClerkAuthUser.mockResolvedValue({
      userId: 'user-1',
      email: 'ada+trials@acme.test',
    });
    mockGetIdentityUser.mockResolvedValue({
      ...identityUser([]),
      fullName: null,
      primaryEmail: 'ada+trials@acme.test',
    });
    const response = await GET(new NextRequest('http://localhost:3000/api/me'));
    const body = (await response.json()) as { name?: string };
    expect(body.name).toBe('ada');
    expect(mockBackfill).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      undefined,
      'ada+trials@acme.test',
    );
  });

  it('provisions workspace membership for a user who signed in through an enterprise connection', async () => {
    const accounts = [{ connectionId: 'econ_1', emailAddress: 'ada@acme.test', active: true }];
    mockGetIdentityUser.mockResolvedValue(identityUser(accounts));

    const res = await GET(new NextRequest('http://localhost:3000/api/me'));

    expect(res.status).toBe(200);
    expect(mockProvision).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: 'user-1', enterpriseAccounts: accounts }),
    );
  });

  it('skips provisioning for a password or social sign-in', async () => {
    mockGetIdentityUser.mockResolvedValue(identityUser([]));

    await GET(new NextRequest('http://localhost:3000/api/me'));

    expect(mockProvision).not.toHaveBeenCalled();
    expect(mockLinkPendingScimUsers).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      'ada@acme.test',
    );
  });

  it('still answers when provisioning fails', async () => {
    mockGetIdentityUser.mockResolvedValue(
      identityUser([{ connectionId: 'econ_1', emailAddress: 'ada@acme.test', active: true }]),
    );
    mockProvision.mockRejectedValueOnce(new Error('database unavailable'));

    const res = await GET(new NextRequest('http://localhost:3000/api/me'));

    expect(res.status).toBe(200);
  });

  it('still answers when a pending directory membership cannot be linked', async () => {
    mockGetIdentityUser.mockResolvedValue(identityUser([]));
    mockLinkPendingScimUsers.mockResolvedValueOnce({ linked: 0, failed: 1 });

    const res = await GET(new NextRequest('http://localhost:3000/api/me'));

    expect(res.status).toBe(200);
  });
});

describe('GET /api/me directory membership linking', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetClerkAuthUser.mockResolvedValue({ userId: 'user-1', email: 'ada@acme.test' });
  });

  it.each(['unverified', 'unknown'])(
    'links no pending directory membership when the primary email is %s',
    async (verification) => {
      mockGetIdentityUser.mockResolvedValue(identityUser([], verification));

      const res = await GET(new NextRequest('http://localhost:3000/api/me'));

      expect(res.status).toBe(200);
      expect(mockLinkPendingScimUsers).not.toHaveBeenCalled();
    },
  );

  it('links no pending directory membership when the identity record cannot be read', async () => {
    mockGetIdentityUser.mockRejectedValue(new Error('identity provider unavailable'));

    const res = await GET(new NextRequest('http://localhost:3000/api/me'));

    expect(res.status).toBe(200);
    expect(mockLinkPendingScimUsers).not.toHaveBeenCalled();
  });

  it('links through the verified primary email, never the address a session token carries', async () => {
    mockGetClerkAuthUser.mockResolvedValue({ userId: 'user-1', email: 'someone@bigcorp.test' });
    mockGetIdentityUser.mockResolvedValue(identityUser([]));

    await GET(new NextRequest('http://localhost:3000/api/me'));

    expect(mockLinkPendingScimUsers).toHaveBeenCalledTimes(1);
    expect(mockLinkPendingScimUsers).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      'ada@acme.test',
    );
  });
});
