import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  execute: vi.fn(),
}));

vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ query: mocks.query, execute: mocks.execute }),
}));

const INSTALLATION_ID = 191274478;
const SCOPE = { repositories: ['HxF'], permissions: { contents: 'read' } } as const;

async function loadGitHubApp() {
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  vi.stubEnv('GITHUB_APP_ID', '12345');
  vi.stubEnv('GITHUB_APP_PRIVATE_KEY_BASE64', Buffer.from(privateKey).toString('base64'));
  vi.stubEnv('GITHUB_APP_SLUG', 'agi');
  vi.stubEnv('GITHUB_APP_CLIENT_ID', 'Iv1.client-id');
  vi.stubEnv('GITHUB_APP_CLIENT_SECRET', 'client-secret');
  vi.resetModules();
  const [github, access] = await Promise.all([
    import('./github-app'),
    import('./github-installation-access'),
  ]);
  return { ...github, GitHubInstallationAccessError: access.GitHubInstallationAccessError };
}

/** Answers each GitHub path with its own body, so a refusal and the reads that explain it can differ. */
function githubRoutes(routes: Record<string, { status: number; body: unknown }>): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) => {
      const path = new URL(String(input)).pathname;
      const answer = routes[path] ?? { status: 404, body: { message: 'Not Found' } };
      return new Response(JSON.stringify(answer.body), {
        status: answer.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
}

const REFUSED = {
  status: 422,
  body: { message: 'The permissions requested are not granted to this installation.' },
};
const TOKEN_PATH = `/app/installations/${191274478}/access_tokens`;
const INSTALLATION_PATH = `/app/installations/${191274478}`;
const HELD = { issues: 'write', metadata: 'read', pull_requests: 'write' };

function githubAnswers(status: number, body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json', 'X-Secret-Header': 'must-not-leak' },
        }),
    ),
  );
}

beforeEach(() => {
  mocks.query.mockResolvedValue([
    {
      access_token_enc: null,
      access_token_expires_at: null,
      ownership_verified_at: '2026-12-01T00:00:00Z',
    },
  ]);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('getInstallationAccessToken refusals', () => {
  it('keeps what GitHub said about a 422 scoped mint, and classifies a missing permission', async () => {
    const { getInstallationAccessToken, GitHubInstallationAccessError } = await loadGitHubApp();
    githubAnswers(422, {
      message: 'The permissions requested are not granted to this installation.',
      documentation_url:
        'https://docs.github.com/rest/apps/apps#create-an-installation-access-token',
      errors: [{ resource: 'ignored' }],
    });

    const refusal = await getInstallationAccessToken(INSTALLATION_ID, SCOPE).catch(
      (error: unknown) => error,
    );

    expect(refusal).toBeInstanceOf(GitHubInstallationAccessError);
    const typed = refusal as InstanceType<typeof GitHubInstallationAccessError>;
    expect(typed.status).toBe(422);
    expect(typed.kind).toBe('permission_not_granted');
    expect(typed.detail).toEqual({
      message: 'The permissions requested are not granted to this installation.',
      documentationUrl:
        'https://docs.github.com/rest/apps/apps#create-an-installation-access-token',
    });
    expect(JSON.stringify(typed.detail)).not.toContain('must-not-leak');
    expect(typed.message).not.toMatch(/Bearer|eyJ/);
  });

  it('classifies a 422 about the repository as not accessible', async () => {
    const { getInstallationAccessToken, GitHubInstallationAccessError } = await loadGitHubApp();
    githubAnswers(422, { message: 'The repository HxF is not accessible to this installation.' });

    const refusal = await getInstallationAccessToken(INSTALLATION_ID, SCOPE).catch(
      (error: unknown) => error,
    );

    expect(refusal).toBeInstanceOf(GitHubInstallationAccessError);
    expect((refusal as InstanceType<typeof GitHubInstallationAccessError>).kind).toBe(
      'repository_not_accessible',
    );
  });

  it('keeps a 422 with no usable body typed, and caps a long message', async () => {
    const { getInstallationAccessToken, GitHubInstallationAccessError } = await loadGitHubApp();
    githubAnswers(422, { message: 'x'.repeat(1000) });

    const refusal = (await getInstallationAccessToken(INSTALLATION_ID, SCOPE).catch(
      (error: unknown) => error,
    )) as InstanceType<typeof GitHubInstallationAccessError>;

    expect(refusal).toBeInstanceOf(GitHubInstallationAccessError);
    expect(refusal.detail.message).toHaveLength(300);
  });

  it('leaves a 422 that says the endpoint was hit too often as an outage, not a refusal', async () => {
    const { getInstallationAccessToken, GitHubInstallationAccessError } = await loadGitHubApp();
    githubAnswers(422, { message: 'Validation failed, or the endpoint has been spammed.' });

    const failure = await getInstallationAccessToken(INSTALLATION_ID, SCOPE).catch(
      (error: unknown) => error,
    );

    expect(failure).not.toBeInstanceOf(GitHubInstallationAccessError);
    expect((failure as Error).message).toBe('Failed to get installation token: 422');
  });

  it.each([
    [401, 'credential_refused'],
    [403, 'credential_refused'],
    [404, 'installation_gone'],
  ])('classifies a %i as %s', async (status, kind) => {
    const { getInstallationAccessToken, GitHubInstallationAccessError } = await loadGitHubApp();
    githubAnswers(status, { message: 'Bad credentials' });

    const refusal = await getInstallationAccessToken(INSTALLATION_ID, SCOPE).catch(
      (error: unknown) => error,
    );

    expect(refusal).toBeInstanceOf(GitHubInstallationAccessError);
    expect((refusal as InstanceType<typeof GitHubInstallationAccessError>).kind).toBe(kind);
  });
});

describe('why a permission was refused', () => {
  async function refusalKind(routes: Record<string, { status: number; body: unknown }>) {
    const { getInstallationAccessToken, GitHubInstallationAccessError } = await loadGitHubApp();
    githubRoutes(routes);
    const refusal = await getInstallationAccessToken(INSTALLATION_ID, SCOPE).catch(
      (error: unknown) => error,
    );
    expect(refusal).toBeInstanceOf(GitHubInstallationAccessError);
    return (refusal as InstanceType<typeof GitHubInstallationAccessError>).kind;
  }

  it('says the App lacks the permission when the App itself does not declare it', async () => {
    expect(
      await refusalKind({
        [TOKEN_PATH]: REFUSED,
        '/app': { status: 200, body: { permissions: HELD } },
        [INSTALLATION_PATH]: { status: 200, body: { permissions: HELD } },
      }),
    ).toBe('app_permission_missing');
  });

  it('says an update is waiting when the App declares it and the installation does not hold it', async () => {
    expect(
      await refusalKind({
        [TOKEN_PATH]: REFUSED,
        '/app': { status: 200, body: { permissions: { ...HELD, contents: 'write' } } },
        [INSTALLATION_PATH]: { status: 200, body: { permissions: HELD } },
      }),
    ).toBe('installation_permission_pending');
  });

  it('keeps the plain refusal when neither side can be read', async () => {
    expect(
      await refusalKind({
        [TOKEN_PATH]: REFUSED,
        '/app': { status: 500, body: {} },
        [INSTALLATION_PATH]: { status: 500, body: {} },
      }),
    ).toBe('permission_not_granted');
  });

  it('counts a read request as covered by a write permission', async () => {
    expect(
      await refusalKind({
        [TOKEN_PATH]: REFUSED,
        '/app': { status: 200, body: { permissions: { ...HELD, contents: 'write' } } },
        [INSTALLATION_PATH]: {
          status: 200,
          body: { permissions: { ...HELD, contents: 'write' } },
        },
      }),
    ).toBe('permission_not_granted');
  });
});

describe('readPublicRepositoryToken', () => {
  const issued = {
    status: 201,
    body: { token: 'ghs_metadata', expires_at: '2099-01-01T00:00:00Z' },
  };

  it('returns a metadata-scoped token for a public repository', async () => {
    const { readPublicRepositoryToken } = await loadGitHubApp();
    githubRoutes({
      [TOKEN_PATH]: issued,
      '/repos/acme/HxF': { status: 200, body: { private: false } },
    });

    expect(await readPublicRepositoryToken(INSTALLATION_ID, 'acme', 'HxF')).toBe('ghs_metadata');
    const mint = vi.mocked(fetch).mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(mint[1].body))).toEqual({
      repositories: ['HxF'],
      permissions: { metadata: 'read' },
    });
  });

  it('returns null for a private repository', async () => {
    const { readPublicRepositoryToken } = await loadGitHubApp();
    githubRoutes({
      [TOKEN_PATH]: issued,
      '/repos/acme/HxF': { status: 200, body: { private: true } },
    });

    expect(await readPublicRepositoryToken(INSTALLATION_ID, 'acme', 'HxF')).toBeNull();
  });

  it('returns null when the token cannot be minted or the repository cannot be read', async () => {
    const { readPublicRepositoryToken } = await loadGitHubApp();
    githubRoutes({ [TOKEN_PATH]: REFUSED });
    expect(await readPublicRepositoryToken(INSTALLATION_ID, 'acme', 'HxF')).toBeNull();

    githubRoutes({ [TOKEN_PATH]: issued, '/repos/acme/HxF': { status: 404, body: {} } });
    expect(await readPublicRepositoryToken(INSTALLATION_ID, 'acme', 'HxF')).toBeNull();
  });
});
