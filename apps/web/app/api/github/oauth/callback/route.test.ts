import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('next/headers');
type ScanModule1 = typeof import('@/lib/rate-limit');
type ScanModule2 = typeof import('@/lib/api-auth');
type ScanModule3 = typeof import('@/lib/server/neon-db');
type ScanModule4 = typeof import('@/lib/logger');
type ScanModule5 = typeof import('@/lib/github-app');
type ScanModule6 = typeof import('@/lib/github-install-app-return');

interface CookieOptions {
  name: string;
  value: string;
  maxAge?: number;
}

const mocks = vi.hoisted(() => ({
  cookieValues: new Map<string, string>(),
  cookieGet: vi.fn(),
  cookieSet: vi.fn(),
  exchangeCode: vi.fn(),
  findInstallation: vi.fn(),
  linkingAvailable: vi.fn(),
  query: vi.fn(),
  appInstallOwner: vi.fn(async (..._args: unknown[]): Promise<string | null> => null),
}));

vi.mock('server-only', () => ({}));
vi.mock('next/headers', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  cookies: vi.fn(async () => ({
    get: (name: string) => mocks.cookieGet(name),
    set: (options: CookieOptions) => mocks.cookieSet(options),
  })),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  isAccountUnavailableError: vi.fn(() => false),
  getClerkAuthUser: vi.fn(async () => ({ userId: 'user-1' })),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mocks.query(...args),
  })),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));
vi.mock('@/lib/github-app', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  exchangeGitHubOAuthCode: (...args: unknown[]) => mocks.exchangeCode(...args),
  findGitHubInstallationForUser: (...args: unknown[]) => mocks.findInstallation(...args),
  isGitHubInstallationLinkingAvailable: () => mocks.linkingAvailable(),
}));

vi.mock('@/lib/github-install-app-return', async (importActual) => ({
  ...(await importActual<ScanModule6>()),
  appInstallOwner: (...args: unknown[]) => mocks.appInstallOwner(...args),
}));

import { GET } from './route';
import { getClerkAuthUser } from '@/lib/api-auth';

const OAUTH_STATE = 'b'.repeat(64);
const STATE_COOKIE = '__Host-github_oauth_state';
const PENDING_COOKIE = '__Host-github_pending_installation_id';

function callbackRequest(query = `code=one-time-code&state=${OAUTH_STATE}`): NextRequest {
  return new NextRequest(`http://localhost:3000/api/github/oauth/callback?${query}`);
}

describe('GitHub OAuth callback ownership proof', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.cookieValues.clear();
    mocks.cookieValues.set(STATE_COOKIE, `${OAUTH_STATE}.user-1`);
    mocks.cookieValues.set(PENDING_COOKIE, '987654.user-1');
    mocks.cookieGet.mockImplementation((name: string) => {
      const value = mocks.cookieValues.get(name);
      return value === undefined ? undefined : { value };
    });
    mocks.cookieSet.mockImplementation((options: CookieOptions) => {
      if (options.maxAge === 0) mocks.cookieValues.delete(options.name);
      else mocks.cookieValues.set(options.name, options.value);
    });
    mocks.linkingAvailable.mockReturnValue(true);
    mocks.exchangeCode.mockResolvedValue('ghu_ephemeral-secret');
    mocks.findInstallation.mockResolvedValue({
      installationId: 987654,
      accountLogin: 'verified-org',
      accountType: 'Organization',
      verifiedRepositories: ['verified-org/app'],
      writableRepositories: ['verified-org/app'],
      installationAuthority: 'none',
      linkedUser: { id: 9007, login: 'octo-member' },
    });
    mocks.query.mockResolvedValue([{ id: 'row-1' }]);
    mocks.appInstallOwner.mockResolvedValue(null);
  });

  it('ignores a state cookie without the host prefix, as a sibling subdomain could plant it', async () => {
    mocks.cookieValues.clear();
    mocks.cookieValues.set('github_oauth_state', OAUTH_STATE);
    mocks.cookieValues.set('github_pending_installation_id', '987654');

    const response = await GET(callbackRequest());

    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/connectors?github=invalid_state',
    );
    expect(mocks.exchangeCode).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('ignores a state cookie that another account started', async () => {
    mocks.cookieValues.set(STATE_COOKIE, `${OAUTH_STATE}.attacker`);
    mocks.cookieValues.set(PENDING_COOKIE, '987654.attacker');

    const response = await GET(callbackRequest());

    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/connectors?github=invalid_state',
    );
    expect(mocks.exchangeCode).not.toHaveBeenCalled();
  });

  it('rejects a state mismatch before exchanging the code', async () => {
    const response = await GET(callbackRequest('code=one-time-code&state=wrong-state'));

    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/connectors?github=invalid_state',
    );
    expect(mocks.exchangeCode).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('rejects a malformed state even when the cookie and query happen to match', async () => {
    mocks.cookieValues.set(STATE_COOKIE, 'short-state.user-1');

    const response = await GET(callbackRequest('code=one-time-code&state=short-state'));

    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/connectors?github=invalid_state',
    );
    expect(mocks.exchangeCode).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('rejects a spoofed pending installation that is absent from the user token', async () => {
    mocks.findInstallation.mockResolvedValue(null);

    const response = await GET(callbackRequest());

    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/connectors?github=ownership_failed',
    );
    expect(mocks.exchangeCode).toHaveBeenCalledWith(
      'one-time-code',
      'http://localhost:3000/api/github/oauth/callback',
    );
    expect(mocks.findInstallation).toHaveBeenCalledWith('ghu_ephemeral-secret', 987654);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('returns to the code page when that page started the connection', async () => {
    mocks.cookieValues.set('github_connect_return', '/code');

    const response = await GET(callbackRequest());

    expect(response.headers.get('location')).toBe('http://localhost:3000/code?github=connected');
    expect(mocks.cookieValues.has('github_connect_return')).toBe(false);
  });

  it('returns a canceled authorization to the page that started it', async () => {
    mocks.cookieValues.set('github_connect_return', '/code');

    const response = await GET(callbackRequest(`error=access_denied&state=${OAUTH_STATE}`));

    expect(response.headers.get('location')).toBe('http://localhost:3000/code?github=oauth_denied');
    expect(mocks.exchangeCode).not.toHaveBeenCalled();
  });

  it('persists only authoritative GitHub metadata after ownership is proven', async () => {
    const response = await GET(callbackRequest());

    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/connectors?github=connected',
    );
    expect(mocks.query).toHaveBeenCalledOnce();
    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/ownership_verified_at/i);
    expect(sql).toMatch(
      /ownership_verified_at is null[\s\S]*github_installations\.user_id = excluded\.user_id/i,
    );
    expect(params).toEqual([
      'user-1',
      987654,
      'verified-org',
      'Organization',
      ['verified-org/app'],
      ['verified-org/app'],
      'none',
      9007,
      'octo-member',
    ]);
  });

  it('records the repository set the account proved, and refreshes it on a relink', async () => {
    // WEB-SEC-SCAN-2026-09-09-F38: without this set on the row, every consumer
    // works at full installation scope, which is wider than the access the
    // linking account proved.
    await GET(callbackRequest());

    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/verified_repositories/);
    expect(sql).toMatch(/verified_repositories = excluded\.verified_repositories/);
    expect(params).toContainEqual(['verified-org/app']);
  });

  it('records the repositories the account can push to, and refreshes them on a relink', async () => {
    // GITHUB-LINK-REPOSITORY-AUTHORITY-COLLAPSE-01
    await GET(callbackRequest());

    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/writable_repositories = excluded\.writable_repositories/);
    expect(params[5]).toEqual(['verified-org/app']);
  });

  it('consumes the OAuth state and pending id so a successful callback cannot replay', async () => {
    const firstResponse = await GET(callbackRequest());
    const replayResponse = await GET(callbackRequest());

    expect(firstResponse.headers.get('location')).toContain('github=connected');
    expect(replayResponse.headers.get('location')).toContain('github=invalid_state');
    expect(mocks.exchangeCode).toHaveBeenCalledOnce();
    expect(mocks.query).toHaveBeenCalledOnce();
    expect(mocks.cookieValues.has(STATE_COOKIE)).toBe(false);
    expect(mocks.cookieValues.has(PENDING_COOKIE)).toBe(false);
  });

  it('handles a user-denied authorization without exchanging or persisting', async () => {
    const response = await GET(
      callbackRequest(`error=access_denied&error_description=denied&state=${OAUTH_STATE}`),
    );

    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/connectors?github=oauth_denied',
    );
    expect(mocks.exchangeCode).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.cookieValues.has(STATE_COOKIE)).toBe(false);
  });

  it('fails closed when the one-time code exchange fails', async () => {
    mocks.exchangeCode.mockRejectedValue(new Error('GitHub OAuth code exchange failed: 502'));

    const response = await GET(callbackRequest());

    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/connectors?github=oauth_failed',
    );
    expect(mocks.findInstallation).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.cookieValues.has(STATE_COOKIE)).toBe(false);
  });

  it('does not reassign an installation already verified for another AGI account', async () => {
    mocks.query.mockResolvedValue([]);

    const response = await GET(callbackRequest());

    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/connectors?github=already_linked',
    );
    const [sql] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(
      /ownership_verified_at is null[\s\S]*github_installations\.user_id = excluded\.user_id/i,
    );
  });

  it('hands an app install back to the app without a web session or finishing it', async () => {
    mocks.appInstallOwner.mockResolvedValue('user-1');
    mocks.cookieValues.clear();

    const response = await GET(callbackRequest());

    expect(response.status).toBe(307);
    const location = new URL(response.headers.get('location') ?? '');
    expect(location.origin + location.pathname).toBe('https://agiworkforce.com/github/installed');
    expect(location.searchParams.get('code')).toBe('one-time-code');
    expect(location.searchParams.get('state')).toBe(OAUTH_STATE);
    expect(getClerkAuthUser).not.toHaveBeenCalled();
    expect(mocks.exchangeCode).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it("another user's browser completing the callback records nothing on the starter's row", async () => {
    mocks.appInstallOwner.mockResolvedValue('attacker');

    const response = await GET(callbackRequest());

    const location = new URL(response.headers.get('location') ?? '');
    expect(location.searchParams.get('code')).toBe('one-time-code');
    expect(getClerkAuthUser).not.toHaveBeenCalled();
    expect(mocks.exchangeCode).not.toHaveBeenCalled();
    expect(mocks.findInstallation).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('passes a denied app authorization back as denied without the code', async () => {
    mocks.appInstallOwner.mockResolvedValue('user-1');

    const response = await GET(callbackRequest(`error=access_denied&state=${OAUTH_STATE}`));

    const location = new URL(response.headers.get('location') ?? '');
    expect(location.searchParams.get('error')).toBe('denied');
    expect(location.searchParams.get('code')).toBeNull();
    expect(mocks.exchangeCode).not.toHaveBeenCalled();
  });
});
