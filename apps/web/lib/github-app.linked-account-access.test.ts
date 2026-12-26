import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type NeonDbModule = typeof import('@/lib/server/neon-db');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({ query: vi.fn(), execute: vi.fn() }));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({ query: mocks.query, execute: mocks.execute }),
}));

const INSTALLATION_ID = 191274478;
const LINKED_USER = { id: 42, login: 'contractor' };
const TOKEN_PATH = `/app/installations/${INSTALLATION_ID}/access_tokens`;
const PERMISSION_PATH = '/repos/acme/private/collaborators/contractor/permission';
const READ = { repositories: ['private'], permissions: { contents: 'read' } } as const;
const WRITE = { repositories: ['private'], permissions: { issues: 'write' } } as const;
const LINKED_ROW = {
  access_token_enc: null,
  access_token_expires_at: null,
  ownership_verified_at: '2026-12-01T00:00:00.000Z',
  account_login: 'acme',
  installation_authority: 'none',
  linked_github_user_id: String(LINKED_USER.id),
  linked_github_login: LINKED_USER.login,
};

interface Answer {
  status: number;
  body: unknown;
}

let answers: Record<string, Answer>;
let mintedScopes: unknown[];
let asked: string[];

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
  return import('./github-app');
}

function permission(level: string, user: { id: number } | null = LINKED_USER): Answer {
  return { status: 200, body: { permission: level, user } };
}

function repositories(...names: { name: string; private: boolean }[]): Answer {
  return {
    status: 200,
    body: {
      total_count: names.length,
      repositories: names.map((repository) => ({
        ...repository,
        full_name: `acme/${repository.name}`,
        default_branch: 'main',
        owner: { login: 'acme' },
      })),
    },
  };
}

beforeEach(() => {
  mintedScopes = [];
  asked = [];
  answers = { [PERMISSION_PATH]: permission('write') };
  mocks.query.mockReset().mockResolvedValue([LINKED_ROW]);
  mocks.execute.mockReset().mockResolvedValue(1);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      if (path === TOKEN_PATH) {
        const scope = init?.body ? (JSON.parse(String(init.body)) as unknown) : null;
        mintedScopes.push(scope);
        return Response.json({ token: 'installation-token', expires_at: '2030-01-01T00:00:00Z' });
      }
      asked.push(path);
      const answer = answers[path] ?? { status: 404, body: { message: 'Not Found' } };
      return Response.json(answer.body, { status: answer.status });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function mintedBeyondMetadata(): unknown[] {
  return mintedScopes.filter(
    (scope) =>
      Object.keys((scope as { permissions?: object } | null)?.permissions ?? {}).join() !==
      'metadata',
  );
}

describe('a scoped token for a repository the linked GitHub account has lost', () => {
  it.each([
    ['removed from a private repository', permission('none'), READ],
    ['no longer a GitHub account', { status: 404, body: {} }, READ],
    ['held to read when the act writes', permission('read'), WRITE],
    ['someone else who took the old login', permission('admin', { id: 7 }), WRITE],
  ])('is never minted for an account %s', async (_label, answer, scope) => {
    const github = await loadGitHubApp();
    answers[PERMISSION_PATH] = answer;

    const error = await github.getInstallationAccessToken(INSTALLATION_ID, scope).then(
      () => null,
      (failure: unknown) => failure,
    );

    expect(mintedBeyondMetadata()).toEqual([]);
    const failure = github.describeGitHubTokenFailure(error, 'private', 'read');
    expect(failure).toMatchObject({
      kind: 'refused',
      refusal: { reason: 'github_reconnect_required' },
    });
  });

  it('is reported as an outage, not a refusal, when GitHub cannot answer', async () => {
    const github = await loadGitHubApp();
    answers[PERMISSION_PATH] = { status: 502, body: {} };

    await expect(github.getInstallationAccessToken(INSTALLATION_ID, READ)).rejects.toBeInstanceOf(
      github.GitHubTemporarilyUnavailableError,
    );
    expect(mintedBeyondMetadata()).toEqual([]);
  });
});

describe('a scoped token for a repository the linked GitHub account still reaches', () => {
  it('is minted, and GitHub is asked once in a while rather than for every call', async () => {
    const github = await loadGitHubApp();

    await github.getInstallationAccessToken(INSTALLATION_ID, READ);
    await github.getInstallationAccessToken(INSTALLATION_ID, WRITE);

    expect(mintedBeyondMetadata()).toEqual([
      { repositories: ['private'], permissions: { contents: 'read' } },
      { repositories: ['private'], permissions: { issues: 'write' } },
    ]);
    expect(asked).toEqual([PERMISSION_PATH]);
  });

  it('needs no question when the installation is on the account itself', async () => {
    const github = await loadGitHubApp();
    mocks.query.mockResolvedValue([
      { ...LINKED_ROW, installation_authority: 'account_owner', linked_github_user_id: null },
    ]);

    await github.getInstallationAccessToken(INSTALLATION_ID, WRITE);

    expect(asked).toEqual([]);
    expect(mintedScopes).toHaveLength(1);
  });
});

describe.each([
  ['an organization', 'none'],
  ["the person's own account, before its authority was recorded", null],
])('a link to %s made before the GitHub account was recorded', (_account, authority) => {
  const REPOSITORY_PATH = '/repos/acme/private';

  beforeEach(() => {
    mocks.query.mockResolvedValue([
      {
        ...LINKED_ROW,
        installation_authority: authority,
        linked_github_user_id: null,
        linked_github_login: null,
      },
    ]);
  });

  it('still reads a public repository', async () => {
    const github = await loadGitHubApp();
    answers[REPOSITORY_PATH] = { status: 200, body: { private: false } };

    await expect(github.getInstallationAccessToken(INSTALLATION_ID, READ)).resolves.toBe(
      'installation-token',
    );
  });

  it.each([
    ['read a private repository', READ, true],
    ['write to a public one', WRITE, false],
  ])('is asked to reconnect before it can %s', async (_label, scope, isPrivate) => {
    const github = await loadGitHubApp();
    answers[REPOSITORY_PATH] = { status: 200, body: { private: isPrivate } };

    await expect(github.getInstallationAccessToken(INSTALLATION_ID, scope)).rejects.toThrow(
      /Reconnect GitHub/,
    );
    expect(mintedBeyondMetadata()).toEqual([]);
  });
});

describe('why a linked owner cannot read a repository', () => {
  const refusal = async (row: Record<string, unknown> | null) => {
    const github = await loadGitHubApp();
    const { linkedOwnerReadRefusal } = await import('./github-write-access');
    const query = vi.fn(async () => (row ? [{ installation_id: INSTALLATION_ID }] : []));
    mocks.query.mockResolvedValue(row ? [row] : []);
    const db = { query } as unknown as Parameters<typeof linkedOwnerReadRefusal>[0];
    return { github, answer: () => linkedOwnerReadRefusal(db, 'user-1', 'acme/private') };
  };

  it('says the access was lost only when GitHub said so', async () => {
    const { answer } = await refusal(LINKED_ROW);
    answers[PERMISSION_PATH] = permission('none');

    await expect(answer()).resolves.toContain('can no longer open acme/private');
  });

  it('asks for a reconnect when the link never named its account', async () => {
    const { answer } = await refusal({ ...LINKED_ROW, linked_github_user_id: null });
    answers['/repos/acme/private'] = { status: 200, body: { private: true } };

    const said = await answer();
    expect(said).toContain('Reconnect GitHub to use acme/private');
    expect(said).not.toContain('no longer');
  });

  it('asks for an account that can open it when no link reaches it', async () => {
    const { answer } = await refusal(null);

    await expect(answer()).resolves.toContain(
      'Connect a GitHub account that can open acme/private',
    );
  });

  it('is null while the account can read it, and throws when GitHub cannot answer', async () => {
    const { github, answer } = await refusal(LINKED_ROW);
    answers[PERMISSION_PATH] = { status: 502, body: {} };
    await expect(answer()).rejects.toBeInstanceOf(github.GitHubTemporarilyUnavailableError);

    answers[PERMISSION_PATH] = permission('read');
    await expect(answer()).resolves.toBeNull();
  });
});

describe('listing the repositories of an installation', () => {
  const LIMITS = { maxItems: 500, maxPages: 5, perPage: 100 };
  const VERIFIED = ['acme/private', 'acme/lost', 'acme/site'];

  beforeEach(() => {
    answers['/installation/repositories'] = repositories(
      { name: 'private', private: true },
      { name: 'lost', private: true },
      { name: 'site', private: false },
    );
    answers['/repos/acme/lost/collaborators/contractor/permission'] = permission('none');
  });

  it('leaves out a private repository the linked account has lost', async () => {
    const github = await loadGitHubApp();

    const listed = await github.listInstallationRepositories(INSTALLATION_ID, LIMITS, VERIFIED);

    expect(listed.repositories.map((repository) => repository.name)).toEqual(['private', 'site']);
    expect(listed.reconnectRequired).toBe(false);
  });

  it('keeps public repositories and asks for a reconnect when the account was never recorded', async () => {
    mocks.query.mockResolvedValue([
      { ...LINKED_ROW, linked_github_user_id: null, linked_github_login: null },
    ]);
    const github = await loadGitHubApp();

    const listed = await github.listInstallationRepositories(INSTALLATION_ID, LIMITS, VERIFIED);

    expect(listed.repositories.map((repository) => repository.name)).toEqual(['site']);
    expect(listed.reconnectRequired).toBe(true);
    expect(asked).toEqual(['/installation/repositories']);
  });
});
