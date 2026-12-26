import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ShareOwnerEligibilityModule from '../share-owner-eligibility';

await vi.hoisted(async () => {
  const { generateKeyPairSync } = await import('node:crypto');
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  Object.assign(process.env, {
    GITHUB_APP_ID: '12345',
    GITHUB_APP_PRIVATE_KEY_BASE64: Buffer.from(privateKey).toString('base64'),
    GITHUB_APP_SLUG: 'agi',
    GITHUB_APP_CLIENT_ID: 'Iv1.client-id',
    GITHUB_APP_CLIENT_SECRET: 'client-secret',
  });
});

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  lockdown: vi.fn(),
  ownerMayServe: vi.fn(),
  getNeonDb: vi.fn(),
  getSession: vi.fn(),
  listTerminal: vi.fn(),
  readTurnWindow: vi.fn(),
}));

vi.mock('@/lib/feature-flags/tenant-lockdown', () => ({
  assertTenantNotLockedDown: mocks.lockdown,
}));
vi.mock('../share-owner-eligibility', async (importOriginal) => ({
  ...(await importOriginal<typeof ShareOwnerEligibilityModule>()),
  shareOwnerMayServe: mocks.ownerMayServe,
}));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: mocks.getNeonDb }));
type CloudCodeSessionServiceModule = typeof import('../cloud-code-session-service');

vi.mock('../cloud-code-session-service', async (importOriginal) => ({
  ...(await importOriginal<CloudCodeSessionServiceModule>()),
  getCloudCodeSession: mocks.getSession,
  listCloudCodeTerminalEntries: mocks.listTerminal,
  readCloudCodeAgentTurnWindow: mocks.readTurnWindow,
}));

import { GitHubTemporarilyUnavailableError } from '@/lib/github-app';
import {
  CloudCodeSharedRepositoryError,
  openSharedCloudCodeSession,
} from '../cloud-code-session-sharing';

const ORG = '11111111-1111-4111-8111-111111111111';
const TOKEN = 'A'.repeat(24);

function viewerDbFor(row: Record<string, unknown> | null): DatabaseAdapter {
  return { query: vi.fn().mockResolvedValue(row ? [row] : []) } as unknown as DatabaseAdapter;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.lockdown.mockResolvedValue(undefined);
  mocks.ownerMayServe.mockResolvedValue(true);
  mocks.getNeonDb.mockReturnValue({ query: vi.fn().mockResolvedValue([]) });
  mocks.getSession.mockResolvedValue({
    title: 'Fix build',
    repositoryUrl: null,
    workingBranch: null,
    baseBranch: null,
    pullRequestUrl: null,
    pullRequestNumber: null,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  });
  mocks.listTerminal.mockResolvedValue([]);
  mocks.readTurnWindow.mockResolvedValue({ turns: [], truncated: false });
});

describe('opening a shared Code session from a locked workspace', () => {
  const grant = {
    session_id: '22222222-2222-4222-8222-222222222222',
    owner_user_id: 'owner',
    organization_id: ORG,
    share_visibility: 'team',
  };

  it('refuses before any transcript is read when the granting workspace is locked down', async () => {
    mocks.lockdown.mockRejectedValue(new Error('locked'));

    await expect(openSharedCloudCodeSession(viewerDbFor(grant), 'viewer', TOKEN)).rejects.toThrow(
      'locked',
    );

    expect(mocks.lockdown).toHaveBeenCalledWith(ORG);
    expect(mocks.getSession).not.toHaveBeenCalled();
    expect(mocks.listTerminal).not.toHaveBeenCalled();
    expect(mocks.readTurnWindow).not.toHaveBeenCalled();
  });

  it('still opens the transcript when the granting workspace is not locked', async () => {
    const shared = await openSharedCloudCodeSession(viewerDbFor(grant), 'viewer', TOKEN);

    expect(mocks.lockdown).toHaveBeenCalledWith(ORG);
    expect(shared?.title).toBe('Fix build');
    expect(shared?.turnsTruncated).toBe(false);
  });

  it('tells the viewer when the transcript holds only the newest turns', async () => {
    mocks.readTurnWindow.mockResolvedValue({ turns: [], truncated: true });

    const shared = await openSharedCloudCodeSession(viewerDbFor(grant), 'viewer', TOKEN);

    expect(shared?.turnsTruncated).toBe(true);
  });

  it('asks the lockdown check with no workspace for a personal public share', async () => {
    const shared = await openSharedCloudCodeSession(
      viewerDbFor({ ...grant, organization_id: null, share_visibility: 'public' }),
      'viewer',
      TOKEN,
    );

    expect(mocks.lockdown).toHaveBeenCalledWith(null);
    expect(shared?.visibility).toBe('public');
  });

  it.each(['team', 'public'])(
    'answers as if the %s link did not exist while its owner is suspended, banned or erased',
    async (visibility) => {
      mocks.ownerMayServe.mockResolvedValue(false);

      const shared = await openSharedCloudCodeSession(
        viewerDbFor({ ...grant, share_visibility: visibility }),
        'viewer',
        TOKEN,
      );

      expect(shared).toBeNull();
      expect(mocks.ownerMayServe).toHaveBeenCalledWith('owner');
      expect(mocks.getSession).not.toHaveBeenCalled();
      expect(mocks.listTerminal).not.toHaveBeenCalled();
      expect(mocks.readTurnWindow).not.toHaveBeenCalled();
    },
  );
});

describe('opening a team session on a repository the viewer once linked', () => {
  const grant = {
    session_id: '22222222-2222-4222-8222-222222222222',
    owner_user_id: 'owner',
    organization_id: ORG,
    share_visibility: 'team',
  };
  const LINK = {
    installation_id: 7,
    account_login: 'acme',
    verified_repositories: ['acme/private'],
    writable_repositories: ['acme/private'],
    ownership_verified_at: '2026-12-01T00:00:00.000Z',
    installation_authority: 'none',
    linked_github_user_id: '42',
    linked_github_login: 'viewer-login',
  };

  function githubAnswers(link: Record<string, unknown> | null, answer: () => Response): void {
    mocks.getNeonDb.mockReturnValue({
      query: vi.fn(async (sql: string) =>
        link && sql.includes('github_installations') ? [link] : [],
      ),
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) =>
        String(url).includes('/access_tokens')
          ? Response.json({ token: 'metadata-token', expires_at: '2030-01-01T00:00:00Z' })
          : answer(),
      ),
    );
  }

  const open = () =>
    openSharedCloudCodeSession(viewerDbFor(grant), 'viewer', TOKEN).then(
      (shared) => shared,
      (error: unknown) => error,
    );

  beforeEach(() => {
    mocks.getSession.mockResolvedValue({
      title: 'Private work',
      repositoryUrl: 'https://github.com/Acme/Private.git',
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('refuses before any transcript is read once GitHub says the viewer lost it', async () => {
    githubAnswers(LINK, () => Response.json({ permission: 'none', user: { id: 42 } }));

    const refused = await open();

    expect(refused).toBeInstanceOf(CloudCodeSharedRepositoryError);
    expect(String(refused)).toContain('can no longer open acme/Private');
    expect(mocks.listTerminal).not.toHaveBeenCalled();
    expect(mocks.readTurnWindow).not.toHaveBeenCalled();
  });

  it('asks for a reconnect, not a lost access, on a link that never named its account', async () => {
    githubAnswers({ ...LINK, linked_github_user_id: null, linked_github_login: null }, () =>
      Response.json({ private: true }),
    );

    const refused = await open();

    expect(refused).toBeInstanceOf(CloudCodeSharedRepositoryError);
    expect(String(refused)).toContain('Reconnect GitHub');
    expect(String(refused)).not.toContain('no longer');
  });

  it('does not send a viewer with no link to connect GitHub, which could take over the link', async () => {
    githubAnswers(null, () => Response.json({}));

    const refused = await open();

    expect(refused).toBeInstanceOf(CloudCodeSharedRepositoryError);
    expect(String(refused)).toContain('Ask the person who shared it');
    expect(String(refused)).not.toMatch(/(re)?connect a github/i);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('is an outage, neither access nor a refusal, when GitHub cannot answer', async () => {
    githubAnswers(LINK, () => Response.json({}, { status: 502 }));

    expect(await open()).toBeInstanceOf(GitHubTemporarilyUnavailableError);
    expect(mocks.listTerminal).not.toHaveBeenCalled();
  });

  it('opens for a viewer who holds the link and whom GitHub still lets read it', async () => {
    githubAnswers(LINK, () => Response.json({ permission: 'read', user: { id: 42 } }));

    expect(await open()).toMatchObject({ title: 'Private work' });
  });
});
