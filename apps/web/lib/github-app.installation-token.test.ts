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

function githubAnswersWith(status: number, body: unknown, headers: Record<string, string>): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json', ...headers },
        }),
    ),
  );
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
    const {
      getInstallationAccessToken,
      GitHubInstallationAccessError,
      GitHubTemporarilyUnavailableError,
    } = await loadGitHubApp();
    githubAnswers(422, { message: 'Validation failed, or the endpoint has been spammed.' });

    const failure = await getInstallationAccessToken(INSTALLATION_ID, SCOPE).catch(
      (error: unknown) => error,
    );

    expect(failure).not.toBeInstanceOf(GitHubInstallationAccessError);
    expect(failure).toBeInstanceOf(GitHubTemporarilyUnavailableError);
    expect((failure as InstanceType<typeof GitHubTemporarilyUnavailableError>).status).toBe(422);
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

describe('getInstallationAccessToken when GitHub cannot answer right now', () => {
  it.each([500, 502, 503, 504])(
    'types a %i as temporary, with no wait it did not give',
    async (status) => {
      const { getInstallationAccessToken, GitHubTemporarilyUnavailableError } =
        await loadGitHubApp();
      githubAnswers(status, { message: 'Server Error' });

      const failure = await getInstallationAccessToken(INSTALLATION_ID, SCOPE).catch(
        (error: unknown) => error,
      );

      expect(failure).toBeInstanceOf(GitHubTemporarilyUnavailableError);
      const typed = failure as InstanceType<typeof GitHubTemporarilyUnavailableError>;
      expect(typed.status).toBe(status);
      expect(typed.retryAfterSeconds).toBeNull();
      expect(mocks.execute).not.toHaveBeenCalled();
    },
  );

  it('carries the retry-after GitHub sent with a 429', async () => {
    const { getInstallationAccessToken, GitHubTemporarilyUnavailableError } = await loadGitHubApp();
    githubAnswersWith(429, { message: 'Too Many Requests' }, { 'retry-after': '120' });

    const failure = await getInstallationAccessToken(INSTALLATION_ID).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(GitHubTemporarilyUnavailableError);
    expect(
      (failure as InstanceType<typeof GitHubTemporarilyUnavailableError>).retryAfterSeconds,
    ).toBe(120);
  });

  it('reads a primary rate limit answered 403 as temporary, waiting until the reset', async () => {
    const { getInstallationAccessToken, GitHubTemporarilyUnavailableError } = await loadGitHubApp();
    const reset = Math.floor(Date.now() / 1000) + 300;
    githubAnswersWith(
      403,
      { message: 'API rate limit exceeded for installation.' },
      { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) },
    );

    const failure = await getInstallationAccessToken(INSTALLATION_ID, SCOPE).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(GitHubTemporarilyUnavailableError);
    const wait = (failure as InstanceType<typeof GitHubTemporarilyUnavailableError>)
      .retryAfterSeconds;
    expect(wait).toBeGreaterThanOrEqual(298);
    expect(wait).toBeLessThanOrEqual(301);
  });

  it('waits the documented minute for a secondary rate limit that names no time', async () => {
    const { getInstallationAccessToken, GitHubTemporarilyUnavailableError } = await loadGitHubApp();
    githubAnswers(403, { message: 'You have exceeded a secondary rate limit.' });

    const failure = await getInstallationAccessToken(INSTALLATION_ID, SCOPE).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(GitHubTemporarilyUnavailableError);
    expect(
      (failure as InstanceType<typeof GitHubTemporarilyUnavailableError>).retryAfterSeconds,
    ).toBe(60);
  });

  it('types no answer at all as temporary', async () => {
    const { getInstallationAccessToken, GitHubTemporarilyUnavailableError } = await loadGitHubApp();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );

    const failure = await getInstallationAccessToken(INSTALLATION_ID, SCOPE).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(GitHubTemporarilyUnavailableError);
    expect((failure as InstanceType<typeof GitHubTemporarilyUnavailableError>).status).toBeNull();
  });

  it('never reports a removed installation as something to wait out', async () => {
    const {
      getInstallationAccessToken,
      GitHubInstallationAccessError,
      GitHubTemporarilyUnavailableError,
    } = await loadGitHubApp();
    githubAnswersWith(404, { message: 'Not Found' }, { 'retry-after': '30' });

    const failure = await getInstallationAccessToken(INSTALLATION_ID, SCOPE).catch(
      (error: unknown) => error,
    );

    expect(failure).not.toBeInstanceOf(GitHubTemporarilyUnavailableError);
    expect(failure).toBeInstanceOf(GitHubInstallationAccessError);
    expect((failure as InstanceType<typeof GitHubInstallationAccessError>).kind).toBe(
      'installation_gone',
    );
  });

  it('keeps a 403 with no rate-limit sign a refused credential', async () => {
    const { getInstallationAccessToken, GitHubInstallationAccessError } = await loadGitHubApp();
    githubAnswers(403, { message: 'Resource not accessible by integration' });

    const failure = await getInstallationAccessToken(INSTALLATION_ID, SCOPE).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(GitHubInstallationAccessError);
    expect((failure as InstanceType<typeof GitHubInstallationAccessError>).kind).toBe(
      'credential_refused',
    );
  });
});

describe('getInstallationAccessToken failures that are not GitHub refusing', () => {
  it('types a 2xx answer that is not JSON as temporary, not as a broken link', async () => {
    const { getInstallationAccessToken, GitHubTemporarilyUnavailableError } = await loadGitHubApp();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>Unicorn</html>', { status: 200 })),
    );

    const failure = await getInstallationAccessToken(INSTALLATION_ID, SCOPE).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(GitHubTemporarilyUnavailableError);
    expect((failure as InstanceType<typeof GitHubTemporarilyUnavailableError>).status).toBe(200);
  });

  it('types a 2xx answer whose body is not a token as temporary', async () => {
    const { getInstallationAccessToken, GitHubTemporarilyUnavailableError } = await loadGitHubApp();
    githubAnswersWith(201, { unexpected: true }, {});

    await expect(getInstallationAccessToken(INSTALLATION_ID, SCOPE)).rejects.toBeInstanceOf(
      GitHubTemporarilyUnavailableError,
    );
  });

  it('types an installation row that is gone or unverified as a broken link', async () => {
    const { getInstallationAccessToken, GitHubInstallationNotLinkedError } = await loadGitHubApp();
    mocks.query.mockResolvedValue([]);
    vi.stubGlobal('fetch', vi.fn());

    const failure = await getInstallationAccessToken(INSTALLATION_ID, SCOPE).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(GitHubInstallationNotLinkedError);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('describeGitHubTokenFailure', () => {
  it('points a removed installation and a lost link at reconnecting, and an outage at waiting', async () => {
    const {
      describeGitHubTokenFailure,
      GitHubInstallationAccessError,
      GitHubInstallationNotLinkedError,
      GitHubTemporarilyUnavailableError,
    } = await loadGitHubApp();

    expect(
      describeGitHubTokenFailure(
        new GitHubInstallationAccessError(404, 'token'),
        'widgets',
        'read',
      ),
    ).toEqual({
      kind: 'refused',
      refusal: {
        message:
          'The AGI app is no longer installed on GitHub for widgets. Reconnect GitHub to continue.',
        reason: 'github_reconnect_required',
      },
    });
    expect(
      describeGitHubTokenFailure(new GitHubInstallationNotLinkedError(7), 'widgets', 'write'),
    ).toEqual({
      kind: 'refused',
      refusal: {
        message:
          'The GitHub connection for widgets is no longer linked to this account. Reconnect GitHub to continue.',
        reason: 'github_reconnect_required',
      },
    });
    const outage = new GitHubTemporarilyUnavailableError(503);
    expect(describeGitHubTokenFailure(outage, 'widgets', 'read')).toEqual({
      kind: 'temporary',
      message: 'GitHub is not answering right now. Try again shortly.',
      error: outage,
    });
  });

  it('says nothing about an error that is neither, so it is not read as a refusal or an outage', async () => {
    const { describeGitHubTokenFailure } = await loadGitHubApp();
    expect(
      describeGitHubTokenFailure(new Error('connection terminated'), 'widgets', 'read'),
    ).toBeNull();
  });
});

describe('gitHubRetryAfterSeconds and the reader sentence', () => {
  const NOW = Date.parse('2026-12-19T12:00:00Z');

  it('reads retry-after as seconds or as a date, then the primary reset, bounded to an hour', async () => {
    const { gitHubRetryAfterSeconds } = await loadGitHubApp();
    expect(gitHubRetryAfterSeconds(new Headers({ 'retry-after': '45' }), NOW)).toBe(45);
    expect(
      gitHubRetryAfterSeconds(new Headers({ 'retry-after': 'Sat, 19 Dec 2026 12:02:00 GMT' }), NOW),
    ).toBe(120);
    expect(
      gitHubRetryAfterSeconds(
        new Headers({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW / 1000 + 90) }),
        NOW,
      ),
    ).toBe(90);
    expect(gitHubRetryAfterSeconds(new Headers({ 'retry-after': '999999' }), NOW)).toBe(3600);
    expect(gitHubRetryAfterSeconds(new Headers({ 'x-ratelimit-remaining': '12' }), NOW)).toBeNull();
  });

  it('tells the reader to try again shortly, or in the minutes GitHub asked for', async () => {
    const { describeGitHubTemporaryFailure, GitHubTemporarilyUnavailableError } =
      await loadGitHubApp();
    expect(describeGitHubTemporaryFailure(new GitHubTemporarilyUnavailableError(503))).toBe(
      'GitHub is not answering right now. Try again shortly.',
    );
    expect(describeGitHubTemporaryFailure(new GitHubTemporarilyUnavailableError(429, 60))).toBe(
      'GitHub is not answering right now. Try again shortly.',
    );
    expect(describeGitHubTemporaryFailure(new GitHubTemporarilyUnavailableError(429, 301))).toBe(
      'GitHub is not answering right now. Try again in about 6 minutes.',
    );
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

  it('throws the temporary error instead of reading a 2xx it cannot parse as a private repository', async () => {
    const { readPublicRepositoryToken, GitHubTemporarilyUnavailableError } = await loadGitHubApp();
    githubRoutes({ [TOKEN_PATH]: issued, '/repos/acme/HxF': { status: 200, body: 'not a repo' } });

    await expect(readPublicRepositoryToken(INSTALLATION_ID, 'acme', 'HxF')).rejects.toBeInstanceOf(
      GitHubTemporarilyUnavailableError,
    );
  });

  it('throws the temporary error instead of reading an outage as a private repository', async () => {
    const { readPublicRepositoryToken, GitHubTemporarilyUnavailableError } = await loadGitHubApp();
    githubRoutes({ [TOKEN_PATH]: { status: 503, body: { message: 'Unavailable' } } });
    await expect(readPublicRepositoryToken(INSTALLATION_ID, 'acme', 'HxF')).rejects.toBeInstanceOf(
      GitHubTemporarilyUnavailableError,
    );

    githubRoutes({ [TOKEN_PATH]: issued, '/repos/acme/HxF': { status: 502, body: {} } });
    await expect(readPublicRepositoryToken(INSTALLATION_ID, 'acme', 'HxF')).rejects.toBeInstanceOf(
      GitHubTemporarilyUnavailableError,
    );
  });
});
