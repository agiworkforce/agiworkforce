import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  dbQuery: vi.fn(async (..._args: unknown[]) => [] as unknown[]),
  dbExecute: vi.fn(async (..._args: unknown[]) => undefined),
}));

vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mocks.dbQuery(...args),
    execute: (...args: unknown[]) => mocks.dbExecute(...args),
  })),
}));

const mockFetch = vi.fn();

const { privateKey: TEST_PRIVATE_KEY } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const MEMBER = { id: 11, login: 'member' };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

async function loadConfiguredGitHubApp(privateKeyBase64 = 'cHJpdmF0ZS1rZXk=') {
  vi.stubEnv('GITHUB_APP_ID', '12345');
  vi.stubEnv('GITHUB_APP_PRIVATE_KEY_BASE64', privateKeyBase64);
  vi.stubEnv('GITHUB_APP_SLUG', 'agi');
  vi.stubEnv('GITHUB_APP_CLIENT_ID', 'Iv1.client-id');
  vi.stubEnv('GITHUB_APP_CLIENT_SECRET', 'client-secret');
  vi.resetModules();
  return import('./github-app');
}

describe('GitHub App user authorization ownership proof', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    mocks.dbQuery.mockReset();
    mocks.dbExecute.mockReset();
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('is available only when installation and user-authorization credentials are complete', async () => {
    const github = await loadConfiguredGitHubApp();
    expect(github.isGitHubInstallationLinkingAvailable()).toBe(true);

    vi.stubEnv('GITHUB_APP_CLIENT_SECRET', '');
    vi.resetModules();
    const incompleteGitHub = await import('./github-app');
    expect(incompleteGitHub.isGitHubInstallationLinkingAvailable()).toBe(false);
  });

  it('exchanges an OAuth code without putting the client secret in the URL', async () => {
    mockFetch.mockResolvedValue(
      new Response(JSON.stringify({ access_token: 'ghu_ephemeral', token_type: 'bearer' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const github = await loadConfiguredGitHubApp();

    const token = await github.exchangeGitHubOAuthCode(
      'one-time-code',
      'https://app.example.com/api/github/oauth/callback',
    );

    expect(token).toBe('ghu_ephemeral');
    expect(mockFetch).toHaveBeenCalledOnce();
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://github.com/login/oauth/access_token');
    expect(url).not.toContain('client-secret');
    expect(init.method).toBe('POST');
    const body = init.body as URLSearchParams;
    expect(body.get('client_id')).toBe('Iv1.client-id');
    expect(body.get('client_secret')).toBe('client-secret');
    expect(body.get('code')).toBe('one-time-code');
    expect(body.get('redirect_uri')).toBe('https://app.example.com/api/github/oauth/callback');
  });

  it('sends the PKCE verifier on exchange only when one is given', async () => {
    const tokenResponse = () =>
      new Response(JSON.stringify({ access_token: 'ghu_ephemeral', token_type: 'bearer' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    mockFetch.mockResolvedValueOnce(tokenResponse()).mockResolvedValueOnce(tokenResponse());
    const github = await loadConfiguredGitHubApp();
    const callback = 'https://app.example.com/api/github/oauth/callback';

    await github.exchangeGitHubOAuthCode('one-time-code', callback, 'row-verifier');
    await github.exchangeGitHubOAuthCode('one-time-code', callback);

    const withVerifier = (mockFetch.mock.calls[0] as [string, RequestInit])[1]
      .body as URLSearchParams;
    const without = (mockFetch.mock.calls[1] as [string, RequestInit])[1].body as URLSearchParams;
    expect(withVerifier.get('code_verifier')).toBe('row-verifier');
    expect(without.has('code_verifier')).toBe(false);
  });

  it('asks GitHub for an S256 PKCE challenge only when one is given', async () => {
    const github = await loadConfiguredGitHubApp();
    const callback = 'https://app.example.com/api/github/oauth/callback';

    const withChallenge = new URL(
      github.getGitHubUserAuthorizationUrl('a'.repeat(64), callback, 'challenge-value'),
    );
    const without = new URL(github.getGitHubUserAuthorizationUrl('a'.repeat(64), callback));

    expect(withChallenge.searchParams.get('code_challenge')).toBe('challenge-value');
    expect(withChallenge.searchParams.get('code_challenge_method')).toBe('S256');
    expect(without.searchParams.has('code_challenge')).toBe(false);
    expect(without.searchParams.has('code_challenge_method')).toBe(false);
  });

  it('checks every page of user-accessible installations and returns GitHub metadata', async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({
      id: index + 1,
      account: { login: `account-${index + 1}`, type: 'Organization' },
    }));
    mockFetch
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ total_count: 101, installations: firstPage }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            total_count: 101,
            installations: [
              {
                id: 987654,
                account: { login: 'verified-org', type: 'Organization' },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            total_count: 1,
            repositories: [{ full_name: 'Verified-Org/App' }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(json(MEMBER));
    const github = await loadConfiguredGitHubApp();

    const installation = await github.findGitHubInstallationForUser('ghu_ephemeral', 987654);

    expect(installation).toEqual({
      installationId: 987654,
      accountLogin: 'verified-org',
      accountType: 'Organization',
      verifiedRepositories: ['verified-org/app'],
      writableRepositories: [],
      installationAuthority: 'none',
      linkedUser: MEMBER,
    });
    expect(mockFetch).toHaveBeenCalledTimes(5);
    expect(mockFetch.mock.calls[0]?.[0]).toBe(
      'https://api.github.com/user/installations?per_page=100&page=1',
    );
    expect(mockFetch.mock.calls[1]?.[0]).toBe(
      'https://api.github.com/user/installations?per_page=100&page=2',
    );
  });

  function installationsPage(account: Record<string, unknown>): Response {
    return new Response(JSON.stringify({ total_count: 1, installations: [{ id: 42, account }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  function repositoriesPage(): Response {
    return new Response(
      JSON.stringify({ total_count: 1, repositories: [{ full_name: 'acme/app' }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }

  it('refuses the link when GitHub will not say which account authorized it', async () => {
    mockFetch
      .mockResolvedValueOnce(installationsPage({ id: 9, login: 'acme', type: 'Organization' }))
      .mockResolvedValueOnce(repositoriesPage())
      .mockResolvedValueOnce(json({ message: 'Server Error' }, 500));
    const github = await loadConfiguredGitHubApp();

    await expect(github.findGitHubInstallationForUser('ghu_ephemeral', 42)).rejects.toThrow(
      /account that authorized the link/,
    );
  });

  it('gives installation authority to the owner of a user-account installation', async () => {
    mockFetch
      .mockResolvedValueOnce(installationsPage({ id: 7, login: 'octo', type: 'User' }))
      .mockResolvedValueOnce(repositoriesPage())
      .mockResolvedValueOnce(json({ id: 7, login: 'octo' }));
    const github = await loadConfiguredGitHubApp();

    const installation = await github.findGitHubInstallationForUser('ghu_ephemeral', 42);

    expect(installation?.installationAuthority).toBe('account_owner');
    expect(mockFetch.mock.calls[2]?.[0]).toBe('https://api.github.com/user');
  });

  it('gives no installation authority to someone else who can see a user-account repository', async () => {
    mockFetch
      .mockResolvedValueOnce(installationsPage({ id: 7, login: 'octo', type: 'User' }))
      .mockResolvedValueOnce(repositoriesPage())
      .mockResolvedValueOnce(json({ id: 8, login: 'collaborator' }));
    const github = await loadConfiguredGitHubApp();

    const installation = await github.findGitHubInstallationForUser('ghu_ephemeral', 42);

    expect(installation?.installationAuthority).toBe('none');
  });

  it('gives installation authority to an active organization admin only', async () => {
    mockFetch
      .mockResolvedValueOnce(installationsPage({ id: 9, login: 'acme', type: 'Organization' }))
      .mockResolvedValueOnce(repositoriesPage())
      .mockResolvedValueOnce(json(MEMBER))
      .mockResolvedValueOnce(json({ state: 'active', role: 'admin' }));
    const github = await loadConfiguredGitHubApp();

    const admin = await github.findGitHubInstallationForUser('ghu_ephemeral', 42);
    expect(admin?.installationAuthority).toBe('org_admin');
    expect(admin?.linkedUser).toEqual(MEMBER);
    expect(mockFetch.mock.calls[3]?.[0]).toBe('https://api.github.com/user/memberships/orgs/acme');

    mockFetch
      .mockResolvedValueOnce(installationsPage({ id: 9, login: 'acme', type: 'Organization' }))
      .mockResolvedValueOnce(repositoriesPage())
      .mockResolvedValueOnce(json(MEMBER))
      .mockResolvedValueOnce(json({ state: 'active', role: 'member' }));
    const member = await github.findGitHubInstallationForUser('ghu_ephemeral', 42);
    expect(member?.installationAuthority).toBe('none');

    mockFetch
      .mockResolvedValueOnce(installationsPage({ id: 9, login: 'acme', type: 'Organization' }))
      .mockResolvedValueOnce(repositoriesPage())
      .mockResolvedValueOnce(json(MEMBER))
      .mockResolvedValueOnce(json({ state: 'pending', role: 'admin' }));
    const invited = await github.findGitHubInstallationForUser('ghu_ephemeral', 42);
    expect(invited?.installationAuthority).toBe('none');
  });

  it('gives no installation authority when GitHub will not say who administers the organization', async () => {
    mockFetch
      .mockResolvedValueOnce(installationsPage({ id: 9, login: 'acme', type: 'Organization' }))
      .mockResolvedValueOnce(repositoriesPage())
      .mockResolvedValueOnce(json(MEMBER))
      .mockResolvedValueOnce(json({ message: 'Resource not accessible by integration' }, 403));
    const github = await loadConfiguredGitHubApp();

    const installation = await github.findGitHubInstallationForUser('ghu_ephemeral', 42);

    expect(installation).not.toBeNull();
    expect(installation?.installationAuthority).toBe('none');
  });

  it('counts only admin and write as push rights for a commenter, and anything else as none', async () => {
    const github = await loadConfiguredGitHubApp();
    const cases: Array<[Response, boolean]> = [
      [json({ permission: 'admin', role_name: 'admin' }), true],
      [json({ permission: 'write', role_name: 'maintain' }), true],
      [json({ permission: 'write', role_name: 'write' }), true],
      [json({ permission: 'read', role_name: 'triage' }), false],
      [json({ permission: 'read', role_name: 'read' }), false],
      [json({ permission: 'none', role_name: 'none' }), false],
      [json({ message: 'Not Found' }, 404), false],
      [json({ message: 'Forbidden' }, 403), false],
    ];
    for (const [response, expected] of cases) {
      mockFetch.mockResolvedValueOnce(response);
      expect(await github.githubActorCanWrite('ghs_token', 'acme', 'api', 'someone')).toBe(
        expected,
      );
    }
    expect(mockFetch.mock.calls[0]?.[0]).toBe(
      'https://api.github.com/repos/acme/api/collaborators/someone/permission',
    );

    mockFetch.mockRejectedValueOnce(new Error('network down'));
    expect(await github.githubActorCanWrite('ghs_token', 'acme', 'api', 'someone')).toBe(false);
    expect(await github.githubActorCanWrite('ghs_token', 'acme', 'api', 'bot[bot]')).toBe(false);
  });

  it('narrows the proof to the repositories the account itself reaches', async () => {
    // WEB-SEC-SCAN-2026-09-09-F38: /user/installations lists an installation to
    // anyone who can see one repository under it, while the row it writes grants
    // a full-installation credential. Only this second call bounds the link to
    // the caller's own GitHub access.
    mockFetch
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            total_count: 1,
            installations: [{ id: 42, account: { login: 'big-org', type: 'Organization' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ total_count: 1, repositories: [{ full_name: 'big-org/public-docs' }] }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(json(MEMBER));
    const github = await loadConfiguredGitHubApp();

    const installation = await github.findGitHubInstallationForUser('ghu_ephemeral', 42);

    expect(installation?.verifiedRepositories).toEqual(['big-org/public-docs']);
    expect(mockFetch.mock.calls[1]?.[0]).toBe(
      'https://api.github.com/user/installations/42/repositories?per_page=100&page=1',
    );
  });

  it('records only the repositories the account can push to, and none when permissions are absent', async () => {
    // GITHUB-LINK-REPOSITORY-AUTHORITY-COLLAPSE-01: visibility is not write authority.
    mockFetch
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            total_count: 1,
            installations: [{ id: 42, account: { login: 'big-org', type: 'Organization' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            total_count: 6,
            repositories: [
              {
                full_name: 'Big-Org/Reader',
                permissions: { admin: false, push: false, pull: true },
              },
              {
                full_name: 'Big-Org/Pusher',
                permissions: { admin: false, push: true, pull: true },
              },
              { full_name: 'Big-Org/Maintainer', permissions: { admin: false, maintain: true } },
              { full_name: 'Big-Org/Admin', permissions: { admin: true } },
              { full_name: 'Big-Org/Triager', permissions: { triage: true, pull: true } },
              { full_name: 'Big-Org/NoPermissions' },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(json(MEMBER));
    const github = await loadConfiguredGitHubApp();

    const installation = await github.findGitHubInstallationForUser('ghu_ephemeral', 42);

    expect(installation?.verifiedRepositories).toEqual([
      'big-org/reader',
      'big-org/pusher',
      'big-org/maintainer',
      'big-org/admin',
      'big-org/triager',
      'big-org/nopermissions',
    ]);
    expect(installation?.writableRepositories).toEqual([
      'big-org/pusher',
      'big-org/maintainer',
      'big-org/admin',
    ]);
  });

  it('refuses the link rather than recording a short repository set', async () => {
    mockFetch
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            total_count: 1,
            installations: [{ id: 42, account: { login: 'big-org', type: 'Organization' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValue(
        new Response(JSON.stringify({ total_count: 1, repositories: [] }), {
          status: 403,
          headers: { 'content-type': 'application/json' },
        }),
      );
    const github = await loadConfiguredGitHubApp();

    await expect(github.findGitHubInstallationForUser('ghu_ephemeral', 42)).rejects.toThrow(
      /repositories for this installation/i,
    );
  });

  it('lists only the repositories the linking account proved it can reach', async () => {
    // WEB-SEC-SCAN-2026-09-09-F38: /installation/repositories answers with every
    // repository the installation covers, which is the whole organization when
    // the app was installed on "All repositories".
    mocks.dbQuery.mockResolvedValue([
      {
        access_token_enc: null,
        access_token_expires_at: null,
        ownership_verified_at: '2026-09-01T00:00:00.000Z',
      },
    ]);
    mockFetch
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ token: 'ghs_scoped', expires_at: '2026-09-13T01:00:00.000Z' }),
          { status: 201, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            total_count: 2,
            repositories: [
              {
                full_name: 'big-org/public-docs',
                name: 'public-docs',
                private: false,
                default_branch: 'main',
                owner: { login: 'big-org' },
              },
              {
                full_name: 'big-org/payroll',
                name: 'payroll',
                private: true,
                default_branch: 'main',
                owner: { login: 'big-org' },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    const github = await loadConfiguredGitHubApp(
      Buffer.from(TEST_PRIVATE_KEY as string).toString('base64'),
    );

    const listed = await github.listInstallationRepositories(
      42,
      { perPage: 100, maxPages: 2, maxItems: 100 },
      ['big-org/public-docs'],
    );

    expect(listed.repositories.map((entry) => entry.fullName)).toEqual(['big-org/public-docs']);
  });

  it('refuses to list an installation linked before repository access was proved', async () => {
    const github = await loadConfiguredGitHubApp();

    await expect(
      github.listInstallationRepositories(42, { perPage: 100, maxPages: 2, maxItems: 100 }, null),
    ).rejects.toThrow(/Reconnect it/i);
  });

  it('mints a repository-scoped token fresh and never writes it to the row', async () => {
    // WEB-SEC-SCAN-2026-09-09-F35: serving the cached unscoped token for a
    // scoped request, or caching the scoped one, would defeat the narrowing in
    // both directions.
    mocks.dbQuery.mockResolvedValue([
      {
        access_token_enc: 'sealed',
        access_token_expires_at: new Date(Date.now() + 3_600_000).toISOString(),
        ownership_verified_at: '2026-09-01T00:00:00.000Z',
        installation_authority: 'account_owner',
      },
    ]);
    mockFetch.mockResolvedValue(
      new Response(
        JSON.stringify({ token: 'ghs_scoped', expires_at: '2026-09-13T01:00:00.000Z' }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      ),
    );
    const github = await loadConfiguredGitHubApp(
      Buffer.from(TEST_PRIVATE_KEY as string).toString('base64'),
    );

    const token = await github.getInstallationAccessToken(42, {
      repositories: ['widgets'],
      permissions: { contents: 'write' },
    });

    expect(token).toBe('ghs_scoped');
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      repositories: ['widgets'],
      permissions: { contents: 'write' },
    });
    expect(mocks.dbExecute).not.toHaveBeenCalled();
  });

  it('refuses a scoped request that names no repository', async () => {
    const github = await loadConfiguredGitHubApp();

    await expect(
      github.getInstallationAccessToken(42, {
        repositories: [],
        permissions: { contents: 'read' },
      }),
    ).rejects.toThrow(/at least one repository/i);
  });

  it('refuses to mint an installation token from an unverified legacy row', async () => {
    mocks.dbQuery.mockResolvedValue([
      {
        access_token_enc: null,
        access_token_expires_at: null,
        ownership_verified_at: null,
      },
    ]);
    const github = await loadConfiguredGitHubApp();

    await expect(github.getInstallationAccessToken(987654)).rejects.toThrow(/ownership.*verified/i);
    const [sql] = mocks.dbQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/ownership_verified_at is not null/i);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('rejects a malformed installation-token response before caching it', async () => {
    mocks.dbQuery.mockResolvedValue([
      {
        access_token_enc: null,
        access_token_expires_at: null,
        ownership_verified_at: '2026-07-26T00:00:00.000Z',
      },
    ]);
    mockFetch.mockResolvedValue(
      new Response(JSON.stringify({ token: 123, expires_at: 'not-a-timestamp' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const github = await loadConfiguredGitHubApp(
      Buffer.from(TEST_PRIVATE_KEY, 'utf8').toString('base64'),
    );

    // A success status with a body that is not a token says nothing about the
    // installation, so it is a temporary failure, never a reason to reconnect.
    await expect(github.getInstallationAccessToken(987654)).rejects.toBeInstanceOf(
      github.GitHubTemporarilyUnavailableError,
    );
    expect(mocks.dbExecute).not.toHaveBeenCalled();
  });
});
