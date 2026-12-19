import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { ownerMayRunUnattendedSql } from '@/lib/auth/account-lifecycle';
import { createShareOwnerAccounts } from './fixtures/share-owner-accounts';

type TenantLockdownModule = typeof import('@/lib/feature-flags/tenant-lockdown');
type NeonDbModule = typeof import('@/lib/server/neon-db');

const mocks = vi.hoisted(() => ({
  serviceQuery: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({ query: (...args: unknown[]) => mocks.serviceQuery(...args) }),
}));
vi.mock('@/lib/feature-flags/tenant-lockdown', async (importOriginal) => ({
  ...(await importOriginal<TenantLockdownModule>()),
  assertTenantNotLockedDown: vi.fn(async () => undefined),
}));

const { getPublishedArtifactByToken, isInviteOnlyPublication } =
  await import('../published-artifact-service');
const { getInvitedReadableArtifactByToken, listArtifactsSharedWithViewer } =
  await import('../published-site-viewer-service');
const { getOrgReadableArtifactByToken } = await import('../org-shared-artifact-service');
const { getOrgReadableSessionByToken, getPublicSharedSessionByToken } =
  await import('../org-shared-session-service');
const { readRunnableArtifact } = await import('../artifact-runtime-service');

const OWNER = 'user_owner';
const VIEWER = 'user_viewer';
const TOKEN = 'AAAAAAAAAAAAAAAAAAAAAAAA';
const PUBLICATION = '33333333-3333-4333-8333-333333333333';
const ORG = '11111111-1111-4111-8111-111111111111';

const accounts = createShareOwnerAccounts();

function artifactRow(visibility: string) {
  return {
    id: PUBLICATION,
    token: TOKEN,
    user_id: OWNER,
    artifact_id: 'artifact-1',
    conversation_id: null,
    title: 'Quarterly plan',
    kind: 'html',
    language: null,
    content: '<p>plan</p>',
    visibility,
    created_at: '2026-09-13T00:00:00.000Z',
    updated_at: '2026-09-13T00:00:00.000Z',
  };
}

function sessionRow(visibility: string) {
  return {
    id: 'session-1',
    token: TOKEN,
    owner_id: OWNER,
    title: 'Shared chat',
    model_id: null,
    provider: null,
    messages: [],
    total_messages: 0,
    visibility,
    expires_at: '2027-09-13T00:00:00.000Z',
    created_at: '2026-09-13T00:00:00.000Z',
  };
}

// The public readers run on the service-role adapter and carry the owner predicate in their
// own statement; the row comes back only when that predicate is present and passes.
function publicDb(row: Record<string, unknown>, ownerColumn: string): DatabaseAdapter {
  return {
    query: vi.fn(async (sql: string, params: unknown[]) => {
      if (!sql.includes(ownerMayRunUnattendedSql(ownerColumn, 2))) return [row];
      return accounts.eligible(OWNER, params[1]) ? [row] : [];
    }),
  } as unknown as DatabaseAdapter;
}

// The viewer's RLS adapter: it already admitted the row and cannot see the owner's account.
function scopedDb(answer: (sql: string) => unknown[]): DatabaseAdapter & {
  query: ReturnType<typeof vi.fn>;
} {
  return { query: vi.fn(async (sql: string) => answer(sql)) } as never;
}

function workspaceGrant(sql: string, row: unknown): unknown[] {
  if (sql.includes('organization_shared_')) return [{ organization_id: ORG }];
  return [row];
}

interface Path {
  name: string;
  read: () => Promise<unknown>;
}

const PATHS: Path[] = [
  {
    name: 'public artifact link',
    read: () =>
      getPublishedArtifactByToken(
        publicDb(artifactRow('public'), 'published_artifacts.user_id'),
        TOKEN,
      ),
  },
  {
    name: 'public chat link',
    read: () =>
      getPublicSharedSessionByToken(
        publicDb(sessionRow('public'), 'shared_sessions.owner_id'),
        TOKEN,
      ),
  },
  {
    name: 'invited artifact link',
    read: () =>
      getInvitedReadableArtifactByToken(
        scopedDb(() => [artifactRow('invited')]),
        TOKEN,
      ),
  },
  {
    name: 'invited sign-in prompt',
    read: async () =>
      (await isInviteOnlyPublication(
        publicDb(artifactRow('invited'), 'published_artifacts.user_id'),
        TOKEN,
      ))
        ? artifactRow('invited')
        : null,
  },
  {
    name: 'invited shared-with-me list',
    read: async () => {
      const page = await listArtifactsSharedWithViewer(
        scopedDb(() => [
          {
            ...artifactRow('invited'),
            page_sort_key: '2026-09-13T00:00:00.000000Z',
          },
        ]),
        { userId: VIEWER, verifiedEmail: 'viewer@example.com', limit: 10, cursor: null },
      );
      return page.items[0] ?? null;
    },
  },
  {
    name: 'workspace artifact link',
    read: () =>
      getOrgReadableArtifactByToken(
        scopedDb((sql) => workspaceGrant(sql, artifactRow('organization'))),
        TOKEN,
        VIEWER,
      ),
  },
  {
    name: 'workspace chat link',
    read: () =>
      getOrgReadableSessionByToken(
        scopedDb((sql) => workspaceGrant(sql, sessionRow('organization'))),
        TOKEN,
        VIEWER,
      ),
  },
  {
    name: 'published site run and storage',
    read: () =>
      readRunnableArtifact(
        scopedDb(() => [{ published_artifact_id: PUBLICATION, owner_user_id: OWNER }]),
        TOKEN,
      ),
  },
];

beforeEach(() => {
  accounts.status.clear();
  accounts.erased.clear();
  mocks.serviceQuery.mockReset();
  mocks.serviceQuery.mockImplementation(async (sql: string, params: unknown[]) =>
    accounts.answerEligibility(sql, params),
  );
});

describe('shared content follows its owner account on every audience', () => {
  describe.each(PATHS)('$name', ({ read }) => {
    it('serves an active owner', async () => {
      accounts.status.set(OWNER, 'active');
      await expect(read()).resolves.not.toBeNull();
    });

    it.each(['suspended', 'banned', 'locked', 'recovery_pending', 'deleted'])(
      'goes dark for a %s owner',
      async (status) => {
        accounts.status.set(OWNER, status);
        await expect(read()).resolves.toBeNull();
      },
    );

    it('goes dark once the owner is erased', async () => {
      accounts.erased.add(OWNER);
      await expect(read()).resolves.toBeNull();
    });

    // A scheduled deletion can still be cancelled signed in, and the public link keeps
    // serving through it; every other audience gives the same answer.
    it('answers a pending-deletion owner the same way the public link does', async () => {
      accounts.status.set(OWNER, 'deletion_scheduled');
      await expect(read()).resolves.not.toBeNull();
    });
  });
});

describe('owner lookup for viewer-scoped reads', () => {
  const SCOPED = PATHS.filter((path) =>
    [
      'invited artifact link',
      'invited shared-with-me list',
      'workspace artifact link',
      'workspace chat link',
      'published site run and storage',
    ].includes(path.name),
  );

  it.each(SCOPED)('$name refuses when the owner lookup fails', async ({ read }) => {
    mocks.serviceQuery.mockRejectedValue(new Error('database unavailable'));
    await expect(read()).rejects.toThrow('database unavailable');
  });

  it('asks the service-role adapter, never the viewer adapter, about the owner', async () => {
    accounts.status.set(OWNER, 'suspended');
    const viewerDb = scopedDb((sql) => workspaceGrant(sql, artifactRow('organization')));

    await expect(getOrgReadableArtifactByToken(viewerDb, TOKEN, VIEWER)).resolves.toBeNull();

    const viewerStatements = viewerDb.query.mock.calls.map(([sql]) => String(sql));
    expect(viewerStatements.some((sql) => /profiles|erasure_tombstones/.test(sql))).toBe(false);
    expect(mocks.serviceQuery).toHaveBeenCalledWith(
      expect.stringContaining(ownerMayRunUnattendedSql('owner.id', 2)),
      [[OWNER], expect.arrayContaining(['suspended', 'banned', 'deleted'])],
    );
  });

  it('keeps paging past a dark owner on the shared-with-me list', async () => {
    accounts.status.set(OWNER, 'suspended');
    const rows = [
      { ...artifactRow('invited'), page_sort_key: '2026-09-13T00:00:00.000000Z' },
      {
        ...artifactRow('invited'),
        id: '44444444-4444-4444-8444-444444444444',
        page_sort_key: '2026-09-12T00:00:00.000000Z',
      },
    ];
    const page = await listArtifactsSharedWithViewer(
      scopedDb(() => rows),
      { userId: VIEWER, verifiedEmail: 'viewer@example.com', limit: 1, cursor: null },
    );

    expect(page.items).toEqual([]);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).not.toBeNull();
  });
});
