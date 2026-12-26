import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
type ScanModule0 = typeof import('@/lib/server/neon-db');
type ScanModule1 = typeof import('@/lib/custom-connector-crypto');
type ScanModule2 = typeof import('@/lib/github-app');

const mocks = vi.hoisted(() => ({ query: vi.fn(), exchange: vi.fn(), find: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getNeonDb: vi.fn(() => ({ query: (...args: unknown[]) => mocks.query(...args) })),
}));
vi.mock('@/lib/custom-connector-crypto', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  encryptConnectorToken: (value: string, purpose: string) => `sealed(${purpose}):${value}`,
  decryptConnectorToken: (value: string, purpose: string) => {
    const prefix = `sealed(${purpose}):`;
    if (!value.startsWith(prefix)) throw new Error('bad envelope');
    return value.slice(prefix.length);
  },
}));
vi.mock('@/lib/github-app', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  generateGitHubInstallState: vi.fn(() => 'a'.repeat(64)),
  exchangeGitHubOAuthCode: (...args: unknown[]) => mocks.exchange(...args),
  findGitHubInstallationForUser: (...args: unknown[]) => mocks.find(...args),
}));

import {
  appInstallOwner,
  appInstallRequester,
  appInstallReturnUrl,
  maskEmail,
  consumeAppInstall,
  linkVerifiedGitHubInstallation,
  pendingAppInstallation,
  recordAppInstallation,
  startAppInstall,
  verifyAppInstall,
} from '../github-install-app-return';

const VERIFIED = {
  installationId: 42,
  accountLogin: 'acme',
  accountType: 'Organization' as const,
  verifiedRepositories: ['acme/app', 'acme/docs'],
  writableRepositories: ['acme/app'],
  installationAuthority: 'none' as const,
  linkedUser: { id: 9007, login: 'octo-member' },
};

const SNAPSHOT_ROW = {
  installation_id: '42',
  verified_account_login: 'acme',
  verified_account_type: 'Organization',
  verified_repositories: ['acme/app', 'acme/docs'],
  verified_writable_repositories: ['acme/app'],
  verified_installation_authority: null,
  verified_github_user_id: '9007',
  verified_github_login: 'octo-member',
  verified_at: '2026-12-05T00:00:00.000Z',
};

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

describe('GitHub app install state', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.query.mockResolvedValue([]);
  });

  it("purges the account's spent rows, then stores only the hash of the install state", async () => {
    const state = await startAppInstall('user-1');

    const [purge, purgeParams] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(purge).toMatch(/delete from public\.github_install_authorizations/);
    expect(purge).toMatch(/expires_at < now\(\) or consumed_at is not null/);
    expect(purgeParams).toEqual(['user-1']);
    const [sql, params] = mocks.query.mock.calls[1] as [string, unknown[]];
    expect(sql).toMatch(/insert into public\.github_install_authorizations/);
    expect(params).toEqual(['user-1', sha256(state), 10]);
    expect(params).not.toContain(state);
  });

  it('stores the writable set and the installation authority, and replaces them on a relink', async () => {
    mocks.query.mockResolvedValueOnce([{ id: 'row-1' }]);

    const linked = await linkVerifiedGitHubInstallation('user-1', VERIFIED);

    expect(linked).toBe(true);
    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(
      /installation_authority,\s+linked_github_user_id,\s+linked_github_login,\s+ownership_verified_at/,
    );
    expect(sql).toMatch(/linked_github_user_id = excluded\.linked_github_user_id/);
    expect(sql).toMatch(/linked_github_login = excluded\.linked_github_login/);
    expect(sql).toMatch(/writable_repositories = excluded\.writable_repositories/);
    expect(sql).toMatch(/installation_authority = excluded\.installation_authority/);
    expect(params).toEqual([
      'user-1',
      42,
      'acme',
      'Organization',
      ['acme/app', 'acme/docs'],
      ['acme/app'],
      'none',
      9007,
      'octo-member',
    ]);
  });

  it('lets a link with installation authority displace one without it, and turns review off', async () => {
    mocks.query.mockResolvedValueOnce([{ id: 'row-1' }]);

    await linkVerifiedGitHubInstallation('admin-user', {
      ...VERIFIED,
      installationAuthority: 'org_admin',
    });

    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(
      /excluded\.installation_authority in \('account_owner', 'org_admin'\)\s+and coalesce\(github_installations\.installation_authority, 'none'\)\s+not in \('account_owner', 'org_admin'\)/,
    );
    expect(sql).toMatch(
      /pr_review_enabled = case\s+when github_installations\.user_id = excluded\.user_id\s+then github_installations\.pr_review_enabled\s+else false/,
    );
    expect(params[6]).toBe('org_admin');
  });

  it('records an installation only once, on an open row', async () => {
    mocks.query.mockResolvedValueOnce([{ user_id: 'user-1' }]).mockResolvedValueOnce([]);

    const recorded = await recordAppInstallation('e'.repeat(64), 42);
    expect(await recordAppInstallation('e'.repeat(64), 43)).toBeNull();

    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/installation_id is null/);
    expect(sql).toMatch(/consumed_at is null/);
    expect(sql).toMatch(/expires_at > now\(\)/);
    expect(params.slice(0, 3)).toEqual([sha256('e'.repeat(64)), 42, sha256('a'.repeat(64))]);
    const sealed = params[3] as string;
    expect(sealed.startsWith('sealed(oauth-code-verifier):')).toBe(true);
    const verifier = sealed.slice('sealed(oauth-code-verifier):'.length);
    expect(recorded).toEqual({
      oauthState: 'a'.repeat(64),
      codeChallenge: createHash('sha256').update(verifier).digest('base64url'),
    });
  });

  it('lets only the starting account consume the install, once, with the recorded proof', async () => {
    mocks.query.mockResolvedValueOnce([SNAPSHOT_ROW]).mockResolvedValueOnce([]);

    expect(await consumeAppInstall('user-1', 'b'.repeat(64))).toEqual({ verified: VERIFIED });

    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/set consumed_at = now\(\)/);
    expect(sql).toMatch(/user_id = \$2/);
    expect(params).toEqual([sha256('b'.repeat(64)), 'user-1']);
    expect(await consumeAppInstall('user-2', 'b'.repeat(64))).toBeNull();
  });

  it('consumes an install GitHub never proved without returning anything to link', async () => {
    mocks.query.mockResolvedValueOnce([
      { ...SNAPSHOT_ROW, verified_at: null, verified_account_login: null },
    ]);

    expect(await consumeAppInstall('user-1', 'b'.repeat(64))).toEqual({ verified: null });
  });

  it('proves the install for its starter with the row verifier and records the snapshot', async () => {
    mocks.query
      .mockResolvedValueOnce([
        { installation_id: '42', code_verifier_enc: 'sealed(oauth-code-verifier):row-verifier' },
      ])
      .mockResolvedValueOnce([{ id: 'row-1' }]);
    mocks.exchange.mockResolvedValueOnce('ghu_token');
    mocks.find.mockResolvedValueOnce({ ...VERIFIED, installationAuthority: 'org_admin' });

    expect(await verifyAppInstall('user-1', 'b'.repeat(64), 'code-1', 'https://x/cb')).toBe(
      'verified',
    );

    expect(mocks.exchange).toHaveBeenCalledWith('code-1', 'https://x/cb', 'row-verifier');
    expect(mocks.find).toHaveBeenCalledWith('ghu_token', 42);
    const [lookup, lookupParams] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(lookup).toMatch(/user_id = \$2/);
    expect(lookupParams).toEqual([sha256('b'.repeat(64)), 'user-1']);
    const [sql, params] = mocks.query.mock.calls[1] as [string, unknown[]];
    expect(sql).toMatch(/set verified_account_login = \$3/);
    expect(sql).toMatch(/user_id = \$2/);
    expect(sql).toMatch(/verified_at is null/);
    expect(params).toEqual([
      sha256('b'.repeat(64)),
      'user-1',
      'acme',
      'Organization',
      ['acme/app', 'acme/docs'],
      ['acme/app'],
      'org_admin',
      42,
      9007,
      'octo-member',
    ]);
  });

  it('answers a repeated proof from the one already recorded, without a second exchange', async () => {
    mocks.query.mockResolvedValueOnce([
      {
        installation_id: '42',
        code_verifier_enc: 'sealed(oauth-code-verifier):row-verifier',
        verified_at: '2026-12-05T00:00:00.000Z',
      },
    ]);

    expect(await verifyAppInstall('user-1', 'b'.repeat(64), 'code-1', 'https://x/cb')).toBe(
      'verified',
    );
    expect(mocks.exchange).not.toHaveBeenCalled();
  });

  it("redeems nothing on another account's row, whoever presents the code", async () => {
    mocks.query.mockResolvedValueOnce([]);

    expect(await verifyAppInstall('victim-admin', 'b'.repeat(64), 'code-1', 'https://x/cb')).toBe(
      'invalid_state',
    );
    expect(mocks.exchange).not.toHaveBeenCalled();
    expect(mocks.query).toHaveBeenCalledTimes(1);
  });

  it('records nothing when GitHub does not show the installation to the authorizing user', async () => {
    mocks.query.mockResolvedValueOnce([
      { installation_id: '42', code_verifier_enc: 'sealed(oauth-code-verifier):row-verifier' },
    ]);
    mocks.exchange.mockResolvedValueOnce('ghu_token');
    mocks.find.mockResolvedValueOnce(null);

    expect(await verifyAppInstall('user-1', 'b'.repeat(64), 'code-1', 'https://x/cb')).toBe(
      'ownership_failed',
    );
    expect(mocks.query).toHaveBeenCalledTimes(1);
  });

  it('refuses a row whose verifier cannot be opened, before any exchange', async () => {
    mocks.query.mockResolvedValueOnce([{ installation_id: '42', code_verifier_enc: 'tampered' }]);

    expect(await verifyAppInstall('user-1', 'b'.repeat(64), 'code-1', 'https://x/cb')).toBe(
      'invalid_state',
    );
    expect(mocks.exchange).not.toHaveBeenCalled();
  });

  it('always returns over the verified https App Link, with only the values present', () => {
    expect(appInstallReturnUrl({ state: 's', code: null, error: 'denied' }).toString()).toBe(
      'https://agiworkforce.com/github/installed?state=s&error=denied',
    );
    expect(appInstallReturnUrl({ state: 's', code: 'c' }).toString()).toBe(
      'https://agiworkforce.com/github/installed?state=s&code=c',
    );
  });

  it('finds the owner of an open authorization', async () => {
    mocks.query.mockResolvedValueOnce([{ user_id: 'user-1' }]).mockResolvedValueOnce([]);

    expect(await appInstallOwner('b'.repeat(64))).toBe('user-1');
    expect(await appInstallOwner('b'.repeat(64))).toBeNull();
  });

  it('names the requesting account, masked, only for an install not yet used', async () => {
    mocks.query
      .mockResolvedValueOnce([{ user_id: 'user-1' }])
      .mockResolvedValueOnce([{ email: 'siddhartha@example.com' }])
      .mockResolvedValueOnce([]);

    expect(await appInstallRequester('e'.repeat(64))).toBe('s***@example.com');
    const [lookup, lookupParams] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(lookup).toMatch(/install_state_hash = \$1/);
    expect(lookup).toMatch(/installation_id is null/);
    expect(lookupParams).toEqual([sha256('e'.repeat(64))]);
    const [, profileParams] = mocks.query.mock.calls[1] as [string, unknown[]];
    expect(profileParams).toEqual(['user-1']);

    expect(await appInstallRequester('e'.repeat(64))).toBeNull();
  });

  it('masks an email down to its first letter and domain', () => {
    expect(maskEmail('me@example.com')).toBe('m***@example.com');
    expect(maskEmail('not-an-email')).toBe('***');
  });

  it('names a pending installation only to its starter, and only after GitHub proved it', async () => {
    mocks.query.mockResolvedValueOnce([SNAPSHOT_ROW]).mockResolvedValueOnce([]);

    expect(await pendingAppInstallation('user-1', 'b'.repeat(64))).toEqual({
      accountLogin: 'acme',
      accountType: 'Organization',
    });
    expect(await pendingAppInstallation('user-2', 'b'.repeat(64))).toBeNull();

    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/user_id = \$2/);
    expect(sql).toMatch(/verified_at is not null/);
    expect(sql).toMatch(/consumed_at is null/);
    expect(params).toEqual([sha256('b'.repeat(64)), 'user-1']);
  });
});
