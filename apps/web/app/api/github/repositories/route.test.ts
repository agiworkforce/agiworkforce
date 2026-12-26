import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockGetUserScopedDb,
  mockRateLimit,
  mockE2bReady,
  mockLinkingAvailable,
  mockAppConfigured,
  mockListInstallationRepositories,
  mockKeyValueStore,
  mockGetSubscription,
} = vi.hoisted(() => ({
  mockGetUserScopedDb: vi.fn(),
  mockRateLimit: vi.fn(),
  mockE2bReady: vi.fn(),
  mockLinkingAvailable: vi.fn(),
  mockAppConfigured: vi.fn(),
  mockListInstallationRepositories: vi.fn(),
  mockKeyValueStore: vi.fn(),
  mockGetSubscription: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: mockRateLimit }));
vi.mock('@/lib/e2b/gate', () => ({ e2bProvisioningReady: mockE2bReady }));
vi.mock('@/lib/server/rls-db', () => ({ getUserScopedDb: mockGetUserScopedDb }));
vi.mock('@/lib/server/key-value', () => ({
  getKeyValueStore: mockKeyValueStore,
  getKeyValueRateLimiter: vi.fn(() => null),
  getKeyValueProvider: vi.fn(() => 'memory'),
}));
type GitHubAppModule = typeof import('@/lib/github-app');

vi.mock('@/lib/github-app', async (importOriginal) => ({
  ...(await importOriginal<GitHubAppModule>()),
  isGitHubAppConfigured: mockAppConfigured,
  isGitHubInstallationLinkingAvailable: mockLinkingAvailable,
  listInstallationRepositories: mockListInstallationRepositories,
}));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: { getSubscription: mockGetSubscription },
}));

import { GitHubTemporarilyUnavailableError } from '@/lib/github-app';
import { GitHubInstallationAccessError } from '@/lib/github-installation-access';
import { SERVICE_UNAVAILABLE_RETRY_AFTER_SECONDS } from '@/lib/service-unavailable-retry';
import { GET } from './route';

function listRequest(search?: string): NextRequest {
  const url = new URL('http://localhost:3000/api/github/repositories');
  if (search !== undefined) url.searchParams.set('search', search);
  return new NextRequest(url);
}

function repository(fullName: string, installationId = 11) {
  const [owner, name] = fullName.split('/');
  return {
    installationId,
    owner: owner ?? '',
    name: name ?? '',
    fullName,
    defaultBranch: 'main',
    isPrivate: true,
  };
}

let queried: { sql: string; params: unknown[] }[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  queried = [];
  mockRateLimit.mockResolvedValue(null);
  mockE2bReady.mockReturnValue(true);
  mockLinkingAvailable.mockReturnValue(true);
  mockAppConfigured.mockReturnValue(true);
  mockKeyValueStore.mockReturnValue(null);
  mockGetSubscription.mockResolvedValue({ plan_tier: 'premium', status: 'active' });
  mockGetUserScopedDb.mockResolvedValue({
    userId: 'user-1',
    organizationId: null,
    db: {
      query: vi.fn(async (sql: string, params: unknown[]) => {
        queried.push({ sql, params });
        return [
          {
            installation_id: '11',
            account_login: 'acme',
            verified_repositories: ['acme/widgets', 'acme/apparatus'],
          },
        ];
      }),
    },
  });
  mockListInstallationRepositories.mockResolvedValue({
    repositories: [repository('acme/widgets'), repository('acme/apparatus')],
    truncated: false,
  });
});

describe('GET /api/github/repositories', () => {
  it('lists the repositories of the caller own verified installations, sorted', async () => {
    const response = await GET(listRequest());
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      repositories: { fullName: string }[];
      installationCount: number;
    };
    expect(body.repositories.map((entry) => entry.fullName)).toEqual([
      'acme/apparatus',
      'acme/widgets',
    ]);
    expect(body.installationCount).toBe(1);
    expect(mockListInstallationRepositories).toHaveBeenCalledWith(11, expect.any(Object), [
      'acme/widgets',
      'acme/apparatus',
    ]);
  });

  it('passes the proved repository set so the listing cannot widen to the installation', async () => {
    // WEB-SEC-SCAN-2026-09-09-F38: /installation/repositories answers at full
    // installation scope. Without this bound the picker offers private
    // repositories the signed-in account has no GitHub access to.
    await GET(listRequest());
    const [, , verified] = mockListInstallationRepositories.mock.calls[0] as [
      number,
      unknown,
      string[] | null,
    ];
    expect(verified).toEqual(['acme/widgets', 'acme/apparatus']);
  });

  it('reports an installation linked before the check as unreachable rather than listing it', async () => {
    mockGetUserScopedDb.mockResolvedValue({
      userId: 'user-1',
      organizationId: null,
      db: {
        query: vi.fn(async () => [
          { installation_id: '11', account_login: 'acme', verified_repositories: null },
        ]),
      },
    });
    mockListInstallationRepositories.mockRejectedValue(new Error('reconnect it'));

    const response = await GET(listRequest());

    expect(response.status).toBe(503);
    expect(mockListInstallationRepositories).toHaveBeenCalledWith(11, expect.any(Object), null);
  });

  it('scopes the installation read to the signed-in user and to verified ownership', async () => {
    await GET(listRequest());
    expect(queried).toHaveLength(1);
    expect(queried[0]?.sql).toContain('user_id = $1');
    expect(queried[0]?.sql).toContain('ownership_verified_at is not null');
    expect(queried[0]?.params).toEqual(['user-1']);
  });

  it('filters on the search parameter without asking GitHub again', async () => {
    const response = await GET(listRequest('WIDGET'));
    const body = (await response.json()) as { repositories: { fullName: string }[] };
    expect(body.repositories.map((entry) => entry.fullName)).toEqual(['acme/widgets']);
  });

  it('refuses a search term longer than the ceiling', async () => {
    const response = await GET(listRequest('x'.repeat(201)));
    expect(response.status).toBe(400);
    expect(mockListInstallationRepositories).not.toHaveBeenCalled();
  });

  it('answers with an empty list when the account has no installation', async () => {
    mockGetUserScopedDb.mockResolvedValue({
      userId: 'user-1',
      organizationId: null,
      db: { query: vi.fn(async () => []) },
    });
    const response = await GET(listRequest());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      repositories: [],
      installationCount: 0,
      connection: { status: 'unauthorized' },
    });
    expect(mockListInstallationRepositories).not.toHaveBeenCalled();
  });

  it('reports an installed but unverified GitHub account as waiting for authorization', async () => {
    mockGetUserScopedDb.mockResolvedValue({
      userId: 'user-1',
      organizationId: null,
      db: {
        query: vi.fn(async (sql: string) =>
          sql.includes('ownership_verified_at is null') ? [{ installation_id: '11' }] : [],
        ),
      },
    });

    const response = await GET(listRequest());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      repositories: [],
      installationCount: 0,
      connection: { status: 'authorization-pending' },
    });
    expect(mockListInstallationRepositories).not.toHaveBeenCalled();
  });

  it('does not pretend GitHub is disconnected when the app is configured but linking is not', async () => {
    mockLinkingAvailable.mockReturnValue(false);
    const response = await GET(listRequest());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      repositories: [],
      installationCount: 1,
      connection: { status: 'linking-unavailable' },
    });
    expect(mockListInstallationRepositories).not.toHaveBeenCalled();
  });

  it('does not offer a connection when linking is unavailable and the account has no installation', async () => {
    mockLinkingAvailable.mockReturnValue(false);
    mockGetUserScopedDb.mockResolvedValue({
      userId: 'user-1',
      organizationId: null,
      db: { query: vi.fn(async () => []) },
    });

    const response = await GET(listRequest());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      repositories: [],
      installationCount: 0,
      connection: { status: 'linking-unavailable' },
    });
  });

  it('reports a deployment with no GitHub App as unconfigured', async () => {
    mockAppConfigured.mockReturnValue(false);
    const response = await GET(listRequest());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      installationCount: 0,
      connection: { status: 'unconfigured' },
    });
    expect(queried).toHaveLength(0);
    expect(mockListInstallationRepositories).not.toHaveBeenCalled();
  });

  it('refuses when managed Code is not enabled for the deployment', async () => {
    mockE2bReady.mockReturnValue(false);
    const response = await GET(listRequest());
    expect(response.status).toBe(503);
    expect(mockListInstallationRepositories).not.toHaveBeenCalled();
  });

  it('refuses when the plan includes no Code sessions', async () => {
    mockGetSubscription.mockResolvedValue({ plan_tier: 'local-only', status: 'active' });
    const response = await GET(listRequest());
    expect(response.status).toBe(503);
    expect(mockListInstallationRepositories).not.toHaveBeenCalled();
  });

  it('names an installation GitHub would not answer for instead of dropping it', async () => {
    mockGetUserScopedDb.mockResolvedValue({
      userId: 'user-1',
      organizationId: null,
      db: {
        query: vi.fn(async () => [
          { installation_id: '11', account_login: 'acme' },
          { installation_id: '12', account_login: 'other' },
        ]),
      },
    });
    mockListInstallationRepositories.mockImplementation(async (installationId: number) => {
      if (installationId === 12) throw new Error('Failed to list GitHub repositories: 403');
      return { repositories: [repository('acme/widgets')], truncated: false };
    });

    const response = await GET(listRequest());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      repositories: [{ fullName: 'acme/widgets' }],
      unreachable: [{ installationId: 12, accountLogin: 'other' }],
    });
  });

  it('lists what it may and names the installation when its link must be made again', async () => {
    mockListInstallationRepositories.mockResolvedValue({
      repositories: [repository('acme/widgets')],
      truncated: false,
      reconnectRequired: true,
    });

    await expect((await GET(listRequest())).json()).resolves.toMatchObject({
      repositories: [{ fullName: 'acme/widgets' }],
      unreachable: [{ installationId: 11 }],
    });
  });

  it('asks for reconnection when a link that must be made again leaves nothing to list', async () => {
    mockListInstallationRepositories.mockResolvedValue({
      repositories: [],
      truncated: false,
      reconnectRequired: true,
    });

    await expect((await GET(listRequest())).json()).resolves.toMatchObject({
      connection: { status: 'reauthorization-required' },
    });
  });

  it('asks for reconnection when every installation refuses access', async () => {
    mockListInstallationRepositories.mockRejectedValue(
      new GitHubInstallationAccessError(403, 'token'),
    );

    const response = await GET(listRequest());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      repositories: [],
      installationCount: 1,
      connection: { status: 'reauthorization-required' },
    });
  });

  it('asks for reconnection when the stored repository proof is missing', async () => {
    const unverified = new Error('reconnect');
    unverified.name = 'GitHubInstallationUnverifiedError';
    mockListInstallationRepositories.mockRejectedValue(unverified);

    const response = await GET(listRequest());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      connection: { status: 'reauthorization-required' },
    });
  });

  it('asks for reconnection when the installation link is gone', async () => {
    const notLinked = new Error('GitHub installation ownership has not been verified');
    notLinked.name = 'GitHubInstallationNotLinkedError';
    mockListInstallationRepositories.mockRejectedValue(notLinked);

    const response = await GET(listRequest());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      connection: { status: 'reauthorization-required' },
    });
  });

  it('fails rather than reporting an empty account when every installation fails', async () => {
    mockListInstallationRepositories.mockRejectedValue(new Error('GitHub is down'));
    const response = await GET(listRequest());
    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe(
      String(SERVICE_UNAVAILABLE_RETRY_AFTER_SECONDS),
    );
  });

  // WEB-RETRY-AFTER-CONSTANT-01: a GitHub outage was answered with a plain 503
  // that carried the default wait and no sentence for the reader.
  it('passes on the wait GitHub gave when it is rate limiting every installation', async () => {
    mockListInstallationRepositories.mockRejectedValue(
      new GitHubTemporarilyUnavailableError(429, 240),
    );

    const response = await GET(listRequest());

    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('240');
    await expect(response.json()).resolves.toMatchObject({
      error: { message: 'GitHub is not answering right now. Try again in about 4 minutes.' },
    });
  });

  it('answers with the longest wait when installations are rate limited for different times', async () => {
    mockGetUserScopedDb.mockResolvedValue({
      userId: 'user-1',
      organizationId: null,
      db: {
        query: vi.fn(async () => [
          { installation_id: '11', account_login: 'acme', verified_repositories: [] },
          { installation_id: '12', account_login: 'other', verified_repositories: [] },
        ]),
      },
    });
    mockListInstallationRepositories.mockImplementation(async (installationId: number) => {
      throw new GitHubTemporarilyUnavailableError(429, installationId === 12 ? 600 : 60);
    });

    const response = await GET(listRequest());

    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('600');
  });

  it('serves a cached catalogue without calling GitHub again', async () => {
    const store = {
      get: vi.fn(async () => ({
        repositories: [repository('acme/widgets')],
        truncated: false,
        unreachable: [],
      })),
      set: vi.fn(async () => undefined),
    };
    mockKeyValueStore.mockReturnValue(store);

    const response = await GET(listRequest());
    expect(response.status).toBe(200);
    expect(mockListInstallationRepositories).not.toHaveBeenCalled();
    expect(store.set).not.toHaveBeenCalled();
  });
});
