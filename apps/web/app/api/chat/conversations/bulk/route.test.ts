import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type SessionStoreModule = typeof import('@/lib/e2b/session-store');

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  transaction: vi.fn(),
  requireUser: vi.fn(async (..._args: unknown[]) => 'user-1'),
  killSession: vi.fn(async (..._args: unknown[]) => undefined),
  scope: vi.fn((userId: string, conversationId: string) => ({ userId, conversationId })),
  unpublishForConversations: vi.fn(async (..._args: unknown[]) => [] as string[]),
  organizationId: null as string | null,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: async (...args: unknown[]) => ({
    db: {
      query: (...queryArgs: unknown[]) => mocks.query(...queryArgs),
      transaction: (run: (tx: unknown) => Promise<unknown>) => {
        mocks.transaction();
        return run({ query: (...queryArgs: unknown[]) => mocks.query(...queryArgs) });
      },
    },
    userId: await mocks.requireUser(...args),
    organizationId: mocks.organizationId,
  }),
}));
vi.mock('@/lib/services/active-workspace-service', () => ({
  resolveActiveOrganizationId: vi.fn(async () => null),
  resolveOrganizationMembershipId: vi.fn(),
}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/services/published-artifact-service', () => ({
  unpublishArtifactsForConversations: (...args: unknown[]) =>
    mocks.unpublishForConversations(...args),
}));
vi.mock('@/lib/e2b/runtime', () => ({
  killE2BSession: (...args: unknown[]) => mocks.killSession(...args),
}));
vi.mock('@/lib/e2b/session-store', async (importOriginal) => ({
  ...(await importOriginal<SessionStoreModule>()),
  managedCloudE2BSessionScope: (userId: string, conversationId: string) =>
    mocks.scope(userId, conversationId),
  CHAT_SANDBOX_NETWORK_ACCESS: 'trusted',
  deleteE2BSession: vi.fn(),
  getE2BSession: vi.fn(),
  saveE2BSession: vi.fn(),
  withUserSandboxLock: vi.fn(async (_scope: unknown, critical: () => Promise<unknown>) => ({
    locked: true,
    result: await critical(),
  })),
}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/cors', () => ({
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));

const { POST } = await import('./route');

function post(action: string) {
  return POST(
    new NextRequest('https://agiworkforce.com/api/chat/conversations/bulk', {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),
  );
}

describe('POST /api/chat/conversations/bulk', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue('user-1');
    mocks.unpublishForConversations.mockResolvedValue([]);
    mocks.organizationId = null;
  });

  it('archives only the authenticated owners live, unarchived conversations', async () => {
    mocks.query.mockResolvedValue([{ id: 'conversation-1' }, { id: 'conversation-2' }]);

    const response = await post('archive_all');
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ success: true, action: 'archive_all', affectedCount: 2 });
    const [sql, params] = mocks.query.mock.calls[0]!;
    expect(sql).toContain('where user_id = $1');
    expect(sql).toContain('deleted_at is null');
    expect(sql).toContain('archived = false');
    expect(params).toEqual(['user-1', null]);
    expect(mocks.killSession).not.toHaveBeenCalled();
    expect(mocks.unpublishForConversations).not.toHaveBeenCalled();
  });

  it('deletes only archived conversations and releases each owned sandbox', async () => {
    mocks.query.mockResolvedValue([{ id: 'archived-1' }, { id: 'archived-2' }]);

    const response = await post('delete_archived');

    expect(response.status).toBe(200);
    const [sql] = mocks.query.mock.calls[0]!;
    expect(sql).toContain('where user_id = $1');
    expect(sql).toContain('archived = true');
    expect(mocks.scope).toHaveBeenCalledWith('user-1', 'archived-1');
    expect(mocks.scope).toHaveBeenCalledWith('user-1', 'archived-2');
    expect(mocks.killSession).toHaveBeenCalledTimes(2);
  });

  it('deletes active and archived conversations without an archived predicate', async () => {
    mocks.query.mockResolvedValue([]);

    await post('delete_all');

    const [sql] = mocks.query.mock.calls[0]!;
    expect(sql).toContain('set deleted_at = now()');
    expect(sql).not.toContain('archived = true');
  });

  it('limits a bulk delete to the active workspace', async () => {
    mocks.organizationId = '11111111-1111-4111-8111-111111111111';
    mocks.query.mockResolvedValue([]);

    await post('delete_all');

    const [sql, params] = mocks.query.mock.calls[0]!;
    expect(sql).toContain('organization_id is not distinct from $2');
    expect(params).toEqual(['user-1', mocks.organizationId]);
  });

  it('revokes published artifacts for every conversation a bulk delete removes', async () => {
    mocks.query.mockResolvedValue([{ id: 'conversation-1' }, { id: 'conversation-2' }]);

    await post('delete_all');

    expect(mocks.unpublishForConversations).toHaveBeenCalledWith(expect.anything(), {
      userId: 'user-1',
      conversationIds: ['conversation-1', 'conversation-2'],
    });
  });

  it('fails the bulk delete rather than leaving public artifacts behind', async () => {
    mocks.query.mockResolvedValue([{ id: 'conversation-1' }]);
    mocks.unpublishForConversations.mockRejectedValue(new Error('db down'));

    const response = await post('delete_all');

    expect(response.status).toBe(500);
    expect(mocks.killSession).not.toHaveBeenCalled();
  });

  it('marks the rows deleted and revokes their pages in one transaction', async () => {
    mocks.query.mockResolvedValue([{ id: 'conversation-1' }]);

    await post('delete_all');

    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    const [pendingSql, pendingParams] = mocks.query.mock.calls[1]!;
    expect(pendingSql).toContain('published_artifacts');
    expect(pendingSql).toContain('deleted_at is not null');
    expect(pendingParams).toEqual(['user-1', null]);
  });

  it('finishes an unrevoked publication on a retry instead of reporting success', async () => {
    mocks.query.mockResolvedValue([{ id: 'conversation-1' }]);
    mocks.unpublishForConversations.mockRejectedValueOnce(new Error('db down'));

    const failed = await post('delete_all');
    expect(failed.status).toBe(500);

    mocks.query.mockReset();
    mocks.query.mockResolvedValueOnce([]);
    mocks.query.mockResolvedValueOnce([{ id: 'conversation-1' }]);
    mocks.query.mockResolvedValueOnce([]);
    mocks.unpublishForConversations.mockResolvedValue(['token-1']);

    const retried = await post('delete_all');
    const body = await retried.json();

    expect(retried.status).toBe(200);
    expect(body.affectedCount).toBe(0);
    expect(mocks.unpublishForConversations).toHaveBeenLastCalledWith(expect.anything(), {
      userId: 'user-1',
      conversationIds: ['conversation-1'],
    });
  });

  it('revokes the shared links of every chat it deletes', async () => {
    mocks.query.mockReset();
    mocks.query.mockResolvedValueOnce([{ id: 'conversation-1' }]);
    mocks.query.mockResolvedValueOnce([]);
    mocks.query.mockResolvedValueOnce([{ token: 'share-token-1' }]);

    const response = await post('delete_all');

    expect(response.status).toBe(200);
    const revocation = mocks.query.mock.calls.find(([sql]) =>
      String(sql).includes('delete from public.shared_sessions'),
    );
    expect(revocation?.[1]).toEqual(['user-1', null, null]);
  });
});
