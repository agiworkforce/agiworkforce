import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  mint: vi.fn(async (..._args: unknown[]) => 'ghs_scoped'),
}));

vi.mock('server-only', () => ({}));
vi.mock('../github-app', async (importOriginal) => ({
  ...(await importOriginal<GithubAppModule>()),
  getInstallationAccessToken: (...args: unknown[]) => mocks.mint(...args),
}));

import { GITHUB_RECONNECT_REQUIRED_REASON } from '../github-installation-access';
import {
  GitHubWriteAccessError,
  assertRepositoryIsWritable,
  resolveRepositoryToken,
} from '../github-write-access';
type GithubAppModule = typeof import('../github-app');

describe('assertRepositoryIsWritable', () => {
  it('allows a repository the linking account can push to, whatever the case', () => {
    expect(() => assertRepositoryIsWritable(7, ['acme/app'], 'Acme/App')).not.toThrow();
  });

  it('refuses a link that never recorded the set instead of reading it as everything', () => {
    for (const unrecorded of [null, undefined]) {
      const failure = (() => {
        try {
          assertRepositoryIsWritable(7, unrecorded, 'acme/app');
        } catch (error) {
          return error;
        }
        return null;
      })();
      expect(failure).toBeInstanceOf(GitHubWriteAccessError);
      expect(failure).toMatchObject({
        recorded: false,
        reason: GITHUB_RECONNECT_REQUIRED_REASON,
        message: expect.stringMatching(/^Reconnect GitHub to push or open pull requests/),
      });
    }
  });

  it('refuses a repository outside the recorded set and names it', () => {
    expect(() => assertRepositoryIsWritable(7, ['acme/other'], 'Acme/App')).toThrow(
      /Your GitHub account cannot push to Acme\/App/,
    );
    expect(() => assertRepositoryIsWritable(7, [], 'acme/app')).toThrow(GitHubWriteAccessError);
  });
});

describe('resolveRepositoryToken', () => {
  const readOnly = {
    installationId: 7,
    verifiedRepositories: ['acme/app'],
    writableRepositories: [],
  };
  const pusher = {
    installationId: 8,
    verifiedRepositories: ['acme/app'],
    writableRepositories: ['acme/app'],
  };

  beforeEach(() => {
    mocks.mint.mockClear();
  });

  it('does not comment where the account cannot push, and mints nothing', async () => {
    await expect(
      resolveRepositoryToken([readOnly], 'acme', 'app', 'comment'),
    ).rejects.toBeInstanceOf(GitHubWriteAccessError);
    await expect(
      resolveRepositoryToken([readOnly], 'acme', 'app', 'review'),
    ).rejects.toBeInstanceOf(GitHubWriteAccessError);
    expect(mocks.mint).not.toHaveBeenCalled();
  });

  it('refuses a write on a link that never recorded what it can push to', async () => {
    await expect(
      resolveRepositoryToken(
        [{ ...readOnly, writableRepositories: null }],
        'acme',
        'app',
        'comment',
      ),
    ).rejects.toBeInstanceOf(GitHubWriteAccessError);
  });

  it('comments through the link that can push, with a token for that repository and act only', async () => {
    const resolved = await resolveRepositoryToken([readOnly, pusher], 'Acme', 'App', 'comment');

    expect(resolved).toEqual({ installationId: 8, token: 'ghs_scoped' });
    expect(mocks.mint).toHaveBeenCalledWith(8, {
      repositories: ['App'],
      permissions: { issues: 'write', pull_requests: 'write' },
    });
  });

  it.each([
    ['read_issue', { issues: 'read' }],
    ['read_pull_request', { pull_requests: 'read' }],
  ] as const)(
    'reads (%s) through a link that can only see the repository, with the one permission it uses',
    async (act, permissions) => {
      const resolved = await resolveRepositoryToken([readOnly], 'acme', 'app', act);

      expect(resolved?.installationId).toBe(7);
      expect(mocks.mint).toHaveBeenCalledWith(7, { repositories: ['app'], permissions });
    },
  );

  it('answers null for a repository no link proved it can reach', async () => {
    expect(await resolveRepositoryToken([pusher], 'acme', 'other', 'read_issue')).toBeNull();
    expect(mocks.mint).not.toHaveBeenCalled();
  });
});
