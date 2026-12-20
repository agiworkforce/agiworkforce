import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  connectorsReleased: () => true,
  connectorReleased: () => true,
  hasReleasedConnectors: () => true,
}));

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  neonQuery: vi.fn(),
  getInstallationAccessToken: vi.fn(async (_installationId: number) => 'installation-token'),
  getPrDiff: vi.fn(async (..._args: unknown[]) => 'diff --git a/x b/x'),
  postIssueComment: vi.fn(async (..._args: unknown[]) => undefined),
  postPrReview: vi.fn(async (..._args: unknown[]) => undefined),
}));

vi.mock('@/lib/server/neon-db', () => {
  const adapter = {
    query: (...args: unknown[]) => mocks.neonQuery(...args),
    execute: async () => 0,
    transaction: async (callback: (tx: unknown) => unknown) => callback(adapter),
  };
  return { getNeonDb: () => adapter };
});
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/github-app', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  GitHubWriteOutcomeUnknownError: class GitHubWriteOutcomeUnknownError extends Error {},
  issueCommentPostedSince: vi.fn(() => false),
  pullRequestReviewPostedSince: vi.fn(() => false),
  getInstallationAccessToken: (installationId: number) =>
    mocks.getInstallationAccessToken(installationId),
  getPrDiff: (...args: unknown[]) => mocks.getPrDiff(...args),
  isGitHubAppConfigured: () => true,
  isGitHubInstallationLinkingAvailable: () => true,
  postIssueComment: (...args: unknown[]) => mocks.postIssueComment(...args),
  postPrReview: (...args: unknown[]) => mocks.postPrReview(...args),
}));
vi.mock('@agiworkforce/mcp', () => ({
  buildMcpToolCatalog: vi.fn(),
  connectMcpServer: vi.fn(),
}));

import { getUserGithubInstallations, makeUserConnectorExecutor } from '../user-connector-tools';

type TypesModule = typeof import('@agiworkforce/types');

const ACME_INSTALLATION = {
  installation_id: '41',
  account_login: 'acme',
  verified_repositories: ['acme/docs'],
};

function linkInstallations(rows: Array<Record<string, unknown>>): void {
  mocks.neonQuery.mockImplementation((sql: string) =>
    Promise.resolve(String(sql).includes('from github_installations') ? rows : []),
  );
}

describe('GitHub connector tools stay inside the repositories the linking account proved', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    linkInstallations([ACME_INSTALLATION]);
  });

  it('reads a pull request diff in a verified repository', async () => {
    const result = await makeUserConnectorExecutor('user-1')('github', 'get_pull_request_diff', {
      owner: 'Acme',
      repo: 'Docs',
      pull_number: 12,
    });

    expect(result.isError).toBe(false);
    expect(mocks.getInstallationAccessToken).toHaveBeenCalledWith(41);
    expect(mocks.getPrDiff).toHaveBeenCalledWith('installation-token', 'Acme', 'Docs', 12);
  });

  it('refuses a diff from another repository of the same installation', async () => {
    const result = await makeUserConnectorExecutor('user-1')('github', 'get_pull_request_diff', {
      owner: 'acme',
      repo: 'secret-backend',
      pull_number: 12,
    });

    expect(result.isError).toBe(true);
    expect(mocks.getInstallationAccessToken).not.toHaveBeenCalled();
    expect(mocks.getPrDiff).not.toHaveBeenCalled();
  });

  it('refuses to comment or review outside the verified repositories', async () => {
    const execute = makeUserConnectorExecutor('user-1');

    const comment = await execute('github', 'post_issue_comment', {
      owner: 'acme',
      repo: 'secret-backend',
      issue_number: 3,
      body: 'hello',
    });
    const review = await execute('github', 'post_pull_request_review', {
      owner: 'acme',
      repo: 'secret-backend',
      pull_number: 4,
      body: 'looks good',
    });

    expect(comment.isError).toBe(true);
    expect(review.isError).toBe(true);
    expect(mocks.postIssueComment).not.toHaveBeenCalled();
    expect(mocks.postPrReview).not.toHaveBeenCalled();
    expect(mocks.getInstallationAccessToken).not.toHaveBeenCalled();
  });

  it('does not fall back to the only installation for an owner it does not cover', async () => {
    const result = await makeUserConnectorExecutor('user-1')('github', 'get_pull_request_diff', {
      owner: 'someone-else',
      repo: 'docs',
      pull_number: 1,
    });

    expect(result.isError).toBe(true);
    expect(mocks.getInstallationAccessToken).not.toHaveBeenCalled();
  });

  it('refuses an installation linked before repository access was proved', async () => {
    linkInstallations([{ ...ACME_INSTALLATION, verified_repositories: null }]);

    const result = await makeUserConnectorExecutor('user-1')('github', 'get_pull_request_diff', {
      owner: 'acme',
      repo: 'docs',
      pull_number: 12,
    });

    expect(result.isError).toBe(true);
    expect(mocks.getInstallationAccessToken).not.toHaveBeenCalled();
  });

  it('uses the installation whose verified set holds the repository', async () => {
    linkInstallations([
      ACME_INSTALLATION,
      { installation_id: '77', account_login: 'acme', verified_repositories: ['acme/api'] },
    ]);

    await makeUserConnectorExecutor('user-1')('github', 'get_pull_request_diff', {
      owner: 'acme',
      repo: 'api',
      pull_number: 5,
    });

    expect(mocks.getInstallationAccessToken).toHaveBeenCalledWith(77);
  });
});

describe('GitHub connector writes need the linking account to push there', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not comment or review where the account can only read', async () => {
    linkInstallations([{ ...ACME_INSTALLATION, writable_repositories: [] }]);
    const execute = makeUserConnectorExecutor('user-1');

    const comment = await execute('github', 'post_issue_comment', {
      owner: 'acme',
      repo: 'docs',
      issue_number: 3,
      body: 'hello',
    });
    const review = await execute('github', 'post_pull_request_review', {
      owner: 'acme',
      repo: 'docs',
      pull_number: 4,
      body: 'looks good',
    });

    expect(comment.isError).toBe(true);
    expect(comment.content).toMatch(/cannot push/);
    expect(review.isError).toBe(true);
    expect(mocks.getInstallationAccessToken).not.toHaveBeenCalled();
    expect(mocks.postIssueComment).not.toHaveBeenCalled();
    expect(mocks.postPrReview).not.toHaveBeenCalled();
  });

  it('refuses a write on a link that never recorded what it can push to', async () => {
    linkInstallations([ACME_INSTALLATION]);

    const comment = await makeUserConnectorExecutor('user-1')('github', 'post_issue_comment', {
      owner: 'acme',
      repo: 'docs',
      issue_number: 3,
      body: 'hello',
    });

    expect(comment.isError).toBe(true);
    expect(mocks.postIssueComment).not.toHaveBeenCalled();
  });

  it('comments where the account can push', async () => {
    linkInstallations([{ ...ACME_INSTALLATION, writable_repositories: ['acme/docs'] }]);

    const comment = await makeUserConnectorExecutor('user-1')('github', 'post_issue_comment', {
      owner: 'acme',
      repo: 'docs',
      issue_number: 3,
      body: 'hello',
    });

    expect(comment.isError).toBe(false);
    expect(mocks.getInstallationAccessToken).toHaveBeenCalledWith(41);
    expect(mocks.postIssueComment).toHaveBeenCalledWith(
      'installation-token',
      'acme',
      'docs',
      3,
      'hello',
    );
  });
});

describe('GitHub installations carry the set the linking account can push to', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads the writable set and leaves a link that predates it unproved', async () => {
    linkInstallations([
      { ...ACME_INSTALLATION, writable_repositories: ['acme/docs'] },
      { installation_id: '77', account_login: 'beta', verified_repositories: ['beta/api'] },
      {
        installation_id: '78',
        account_login: 'gamma',
        verified_repositories: ['gamma/api'],
        writable_repositories: null,
      },
    ]);

    const installations = await getUserGithubInstallations('user-1');

    expect(installations.map((installation) => installation.writableRepositories)).toEqual([
      ['acme/docs'],
      null,
      null,
    ]);
    expect(String(mocks.neonQuery.mock.calls[0]?.[0])).toContain('writable_repositories');
  });
});

type ImportedModule0 = typeof import('@/lib/github-app');

describe('GitHub connector tools when GitHub gives no token', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    linkInstallations([ACME_INSTALLATION]);
  });

  it('tells the model to try again later when GitHub is not answering', async () => {
    const { GitHubTemporarilyUnavailableError } = await import('@/lib/github-app');
    mocks.getInstallationAccessToken.mockRejectedValueOnce(
      new GitHubTemporarilyUnavailableError(503),
    );

    const result = await makeUserConnectorExecutor('user-1')('github', 'get_pull_request_diff', {
      owner: 'acme',
      repo: 'docs',
      pull_number: 12,
    });

    expect(result.isError).toBe(true);
    expect(result.content).toBe(
      'GitHub tool error: GitHub is not answering right now. Try again shortly.',
    );
  });

  it('tells the model the user has to reconnect when the installation was removed', async () => {
    const { GitHubInstallationAccessError } = await import('@/lib/github-installation-access');
    mocks.getInstallationAccessToken.mockRejectedValueOnce(
      new GitHubInstallationAccessError(404, 'token'),
    );

    const result = await makeUserConnectorExecutor('user-1')('github', 'get_pull_request_diff', {
      owner: 'acme',
      repo: 'docs',
      pull_number: 12,
    });

    expect(result.isError).toBe(true);
    expect(result.content).toBe(
      'GitHub tool error: The AGI app is no longer installed on GitHub for docs. Reconnect GitHub to continue.',
    );
  });
});
