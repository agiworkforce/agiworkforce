import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  query: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(),
  execute: vi.fn<(...args: unknown[]) => Promise<number>>(),
  deleteInstallation: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  recordAuditEvent: vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', async () => ({
  ...(await vi.importActual<RateLimitModule>('@/lib/rate-limit')),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async () => ({
  ...(await vi.importActual<CsrfModule>('@/lib/csrf')),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/api-auth', async () => ({
  ...(await vi.importActual<ApiAuthModule>('@/lib/api-auth')),

  isAccountUnavailableError: vi.fn(() => false),
  getClerkAuthUser: vi.fn(async () => ({ userId: 'user-1' })),
}));
vi.mock('@/lib/server/rls-db', async () => ({
  ...(await vi.importActual<RlsDbModule>('@/lib/server/rls-db')),

  getUserScopedDb: vi.fn(async () => ({
    db: {
      query: (...args: unknown[]) => mocks.query(...args),
      execute: (...args: unknown[]) => mocks.execute(...args),
    },
    userId: 'user-1',
    organizationId: null,
  })),
}));
vi.mock('@/lib/logger', async () => ({
  ...(await vi.importActual<LoggerModule>('@/lib/logger')),

  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  recordAuditEvent: (...args: unknown[]) => mocks.recordAuditEvent(...args),
}));
vi.mock('@/lib/github-app', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isGitHubInstallationLinkingAvailable: () => true,
  deleteGitHubAppInstallation: (...args: unknown[]) => mocks.deleteInstallation(...args),
}));

import { DELETE } from './route';
type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type ApiAuthModule = typeof import('@/lib/api-auth');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type LoggerModule = typeof import('@/lib/logger');

const INSTALLATION_ID = 987654;

function disconnectRequest(installationId: unknown = INSTALLATION_ID) {
  return new NextRequest('http://localhost:3000/api/github/installations', {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ installationId }),
  });
}

function ownedRow(
  overrides: { ownership_verified?: boolean; installation_authority?: string | null } = {},
) {
  return [
    {
      id: 'row-1',
      account_login: 'acme-org',
      ownership_verified: true,
      installation_authority: 'org_admin',
      ...overrides,
    },
  ];
}

describe('DELETE /api/github/installations without installation authority only unlinks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.execute.mockResolvedValue(1);
    mocks.deleteInstallation.mockResolvedValue({ status: 'deleted' });
  });

  it.each([
    ['a link that only sees repositories', { installation_authority: 'none' }],
    ['a link made before authority was recorded', { installation_authority: null }],
    [
      'a link GitHub never proved',
      { ownership_verified: false, installation_authority: 'account_owner' },
    ],
  ])('never uninstalls the App for %s', async (_label, overrides) => {
    mocks.query.mockResolvedValue(ownedRow(overrides));

    const response = await DELETE(disconnectRequest());

    expect(response.status).toBe(200);
    expect(mocks.deleteInstallation).not.toHaveBeenCalled();
    expect(mocks.execute).toHaveBeenCalledWith(
      expect.stringContaining('delete from github_installations'),
      [INSTALLATION_ID, 'user-1'],
    );
    const body = await response.json();
    expect(body.revoked).toBe('unlinked');
    expect(String(body.notice)).toMatch(/stays installed/);
  });

  it('reads the authority and the proof from the row it is about to remove', async () => {
    mocks.query.mockResolvedValue(ownedRow({ installation_authority: 'none' }));

    await DELETE(disconnectRequest());

    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/ownership_verified_at is not null as ownership_verified/);
    expect(sql).toMatch(/installation_authority/);
    expect(params).toEqual([INSTALLATION_ID, 'user-1']);
  });
});

describe('DELETE /api/github/installations revokes the installation at GitHub', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.query.mockResolvedValue(ownedRow());
    mocks.execute.mockResolvedValue(1);
    mocks.deleteInstallation.mockResolvedValue({ status: 'deleted' });
  });

  it('asks GitHub to delete the installation, not only our row', async () => {
    const response = await DELETE(disconnectRequest());

    expect(response.status).toBe(200);
    expect(mocks.deleteInstallation).toHaveBeenCalledWith(INSTALLATION_ID);
    expect(mocks.execute).toHaveBeenCalledWith(
      expect.stringContaining('delete from github_installations'),
      [INSTALLATION_ID, 'user-1'],
    );
  });

  it('revokes at GitHub before it forgets the row, so a failure is still recoverable', async () => {
    const order: string[] = [];
    mocks.deleteInstallation.mockImplementation(async () => {
      order.push('github');
      return { status: 'deleted' };
    });
    mocks.execute.mockImplementation(async () => {
      order.push('local');
      return 1;
    });

    await DELETE(disconnectRequest());

    expect(order).toEqual(['github', 'local']);
  });

  it('refuses an installation the caller does not own, before calling GitHub', async () => {
    mocks.query.mockResolvedValue([]);

    const response = await DELETE(disconnectRequest());

    expect(response.status).toBe(404);
    expect(mocks.deleteInstallation).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('treats an installation GitHub no longer has as disconnected', async () => {
    mocks.deleteInstallation.mockResolvedValue({ status: 'already-absent' });

    const response = await DELETE(disconnectRequest());

    expect(response.status).toBe(200);
    expect(mocks.execute).toHaveBeenCalled();
  });

  it('keeps the row and reports a retryable partial state when GitHub refuses', async () => {
    mocks.deleteInstallation.mockResolvedValue({
      status: 'failed',
      reason: 'GitHub returned 503',
    });

    const response = await DELETE(disconnectRequest());

    expect(response.status).toBe(502);
    expect(mocks.execute).not.toHaveBeenCalled();

    const body = await response.json();
    expect(body.retryable).toBe(true);
    expect(String(body.error)).toMatch(/still installed/i);
  });

  it('never reports success when the app is not configured to revoke', async () => {
    mocks.deleteInstallation.mockResolvedValue({
      status: 'unavailable',
      reason: 'GitHub App credentials not configured',
    });

    const response = await DELETE(disconnectRequest());

    expect(response.status).toBe(503);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('audits the disconnection and records a failed revocation as a failure', async () => {
    await DELETE(disconnectRequest());
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'connector_removed',
        outcome: 'success',
        detail: expect.objectContaining({ resourceType: 'github_installation' }),
      }),
    );

    vi.clearAllMocks();
    mocks.query.mockResolvedValue(ownedRow());
    mocks.deleteInstallation.mockResolvedValue({ status: 'failed', reason: 'GitHub returned 500' });

    await DELETE(disconnectRequest());
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'connector_removed', outcome: 'failure' }),
    );
  });
});
