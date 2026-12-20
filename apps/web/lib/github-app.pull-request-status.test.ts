import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ query: vi.fn(async () => []), execute: vi.fn() }),
}));

import {
  GitHubAuthorizationRevokedError,
  GitHubTemporarilyUnavailableError,
  getGitHubPullRequestStatus,
} from './github-app';

function answer(status: number, headers: Record<string, string> = {}, body: unknown = {}): void {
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

function readStatus(): Promise<unknown> {
  return getGitHubPullRequestStatus('token', 'acme', 'widgets', 7).catch((error: unknown) => error);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

// WEB-CODE-PR-CHECKS-UNTYPED-01: reading a pull request's checks turned an
// outage or a rate limit into a plain error, so the route answered 500.
describe('getGitHubPullRequestStatus when GitHub cannot answer', () => {
  it.each([500, 502, 503])('types a %i as temporary', async (status) => {
    answer(status, {}, { message: 'Server Error' });

    const failure = await readStatus();

    expect(failure).toBeInstanceOf(GitHubTemporarilyUnavailableError);
    expect((failure as GitHubTemporarilyUnavailableError).status).toBe(status);
  });

  it('carries the wait GitHub gave with a 429', async () => {
    answer(429, { 'retry-after': '180' }, { message: 'Too Many Requests' });

    const failure = await readStatus();

    expect(failure).toBeInstanceOf(GitHubTemporarilyUnavailableError);
    expect((failure as GitHubTemporarilyUnavailableError).retryAfterSeconds).toBe(180);
  });

  it('reads a rate-limited 403 as temporary, not as a revoked connection', async () => {
    const reset = Math.ceil(Date.now() / 1000) + 120;
    answer(
      403,
      { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) },
      { message: 'API rate limit exceeded for installation ID 7.' },
    );

    const failure = await readStatus();

    expect(failure).toBeInstanceOf(GitHubTemporarilyUnavailableError);
    expect((failure as GitHubTemporarilyUnavailableError).retryAfterSeconds).toBeGreaterThan(60);
  });

  it('types no answer at all as temporary', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );

    const failure = await readStatus();

    expect(failure).toBeInstanceOf(GitHubTemporarilyUnavailableError);
    expect((failure as GitHubTemporarilyUnavailableError).status).toBeNull();
  });

  it('keeps a 401 or a plain 403 a refused connection', async () => {
    answer(401, {}, { message: 'Bad credentials' });
    expect(await readStatus()).toBeInstanceOf(GitHubAuthorizationRevokedError);

    answer(403, {}, { message: 'Resource not accessible by integration' });
    expect(await readStatus()).toBeInstanceOf(GitHubAuthorizationRevokedError);
  });

  it('keeps a 404 a plain failure, neither an outage nor a refusal', async () => {
    answer(404, {}, { message: 'Not Found' });

    const failure = await readStatus();

    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(GitHubTemporarilyUnavailableError);
    expect(failure).not.toBeInstanceOf(GitHubAuthorizationRevokedError);
  });
});
