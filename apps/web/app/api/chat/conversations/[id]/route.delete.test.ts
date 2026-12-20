import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type SessionStoreModule = typeof import('@/lib/e2b/session-store');

const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  transaction: vi.fn(),
  killE2BSession: vi.fn(),
  unpublishForConversations: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: {
      query: mocks.query,
      transaction: (run: (tx: unknown) => Promise<unknown>) => {
        mocks.transaction();
        return run({ query: mocks.query });
      },
    },
    userId: 'user-1',
    organizationId: null,
  })),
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
  killE2BSession: (...args: unknown[]) => mocks.killE2BSession(...args),
}));
vi.mock('@/lib/e2b/session-store', async (importOriginal) => ({
  ...(await importOriginal<SessionStoreModule>()),
  managedCloudE2BSessionScope: (userId: string, conversationId: string) => ({
    tenantId: 'managed-cloud',
    userId,
    conversationId,
  }),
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

const { DELETE } = await import('./route');
const context = { params: Promise.resolve({ id: CONVERSATION_ID }) };

function request(): NextRequest {
  return new NextRequest(`https://agiworkforce.com/api/chat/conversations/${CONVERSATION_ID}`, {
    method: 'DELETE',
  });
}

describe('DELETE /api/chat/conversations/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.killE2BSession.mockResolvedValue(undefined);
    mocks.unpublishForConversations.mockResolvedValue([]);
  });

  it('returns 404 and keeps cleanup untouched when no live owned row was deleted', async () => {
    mocks.query.mockResolvedValue([]);

    const response = await DELETE(request(), context);

    expect(response.status).toBe(404);
    expect(mocks.killE2BSession).not.toHaveBeenCalled();
    expect(mocks.unpublishForConversations).not.toHaveBeenCalled();
    expect(mocks.query).toHaveBeenCalledWith(
      expect.stringMatching(/deleted_at is null[\s\S]*returning id/u),
      [CONVERSATION_ID, 'user-1', null],
    );
  });

  it('reports success only after the scoped update returns the deleted row', async () => {
    mocks.query.mockResolvedValue([{ id: CONVERSATION_ID }]);

    const response = await DELETE(request(), context);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true });
    expect(mocks.killE2BSession).toHaveBeenCalledOnce();
  });

  it('revokes every artifact published out of the conversation being deleted', async () => {
    mocks.query.mockResolvedValue([{ id: CONVERSATION_ID }]);
    mocks.unpublishForConversations.mockResolvedValue(['tokenaaaaaaaaaaaaaaaaaaa']);

    const response = await DELETE(request(), context);

    expect(response.status).toBe(200);
    expect(mocks.unpublishForConversations).toHaveBeenCalledWith(expect.anything(), {
      userId: 'user-1',
      conversationIds: [CONVERSATION_ID],
    });
  });

  it('fails the delete rather than leaving a public artifact serving a deleted chat', async () => {
    mocks.query.mockResolvedValue([{ id: CONVERSATION_ID }]);
    mocks.unpublishForConversations.mockRejectedValue(new Error('db down'));

    const response = await DELETE(request(), context);

    expect(response.status).toBe(500);
    expect(mocks.killE2BSession).not.toHaveBeenCalled();
  });

  it('marks the row deleted and revokes its pages in one transaction', async () => {
    mocks.query.mockResolvedValue([{ id: CONVERSATION_ID }]);

    await DELETE(request(), context);

    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    const [pendingSql, pendingParams] = mocks.query.mock.calls[1]!;
    expect(pendingSql).toContain('published_artifacts');
    expect(pendingSql).toContain('deleted_at is not null');
    expect(pendingParams).toEqual(['user-1', null, CONVERSATION_ID]);
  });

  it('retires the cached compaction summary with the conversation', async () => {
    const row = {
      id: CONVERSATION_ID,
      deleted_at: null as string | null,
      compaction_summary: 'Earlier turns, in a model words.',
      compaction_summary_through_message_id: 'msg-9',
      compaction_summary_digest: 'a'.repeat(64),
    };
    mocks.query.mockImplementation(async (sql: unknown) => {
      const text = String(sql);
      if (!/update web_conversations/u.test(text) || !/deleted_at = now\(\)/u.test(text)) return [];
      for (const column of [
        'compaction_summary',
        'compaction_summary_through_message_id',
        'compaction_summary_digest',
      ] as const) {
        if (new RegExp(`${column} = null`, 'u').test(text)) row[column] = null as never;
      }
      row.deleted_at = '2026-09-19T00:00:00.000Z';
      return [{ id: CONVERSATION_ID }];
    });

    const response = await DELETE(request(), context);

    expect(response.status).toBe(200);
    expect(row.deleted_at).not.toBeNull();
    expect(row.compaction_summary).toBeNull();
    expect(row.compaction_summary_through_message_id).toBeNull();
    expect(row.compaction_summary_digest).toBeNull();
  });

  it('finishes an unrevoked publication when the delete is retried', async () => {
    mocks.query.mockResolvedValue([{ id: CONVERSATION_ID }]);
    mocks.unpublishForConversations.mockRejectedValueOnce(new Error('db down'));

    const failed = await DELETE(request(), context);
    expect(failed.status).toBe(500);

    mocks.query.mockReset();
    mocks.query.mockResolvedValueOnce([]);
    mocks.query.mockResolvedValueOnce([{ id: CONVERSATION_ID }]);
    mocks.query.mockResolvedValueOnce([]);
    mocks.unpublishForConversations.mockResolvedValue(['tokenaaaaaaaaaaaaaaaaaaa']);

    const retried = await DELETE(request(), context);

    expect(retried.status).toBe(200);
    expect(mocks.unpublishForConversations).toHaveBeenLastCalledWith(expect.anything(), {
      userId: 'user-1',
      conversationIds: [CONVERSATION_ID],
    });
  });

  it('revokes the shared links of the chat it deletes, in the same transaction', async () => {
    mocks.query.mockReset();
    mocks.query.mockResolvedValueOnce([{ id: CONVERSATION_ID }]);
    mocks.query.mockResolvedValueOnce([]);
    mocks.query.mockResolvedValueOnce([{ token: 'share-token-1' }]);

    const response = await DELETE(request(), context);

    expect(response.status).toBe(200);
    const revocation = mocks.query.mock.calls.find(([sql]) =>
      String(sql).includes('update public.shared_sessions'),
    );
    expect(revocation).toBeDefined();
    expect(String(revocation?.[0])).toContain('set expires_at = now()');
    expect(String(revocation?.[0])).toContain('share.expires_at > now()');
    expect(revocation?.[1]).toEqual(['user-1', null, CONVERSATION_ID]);
  });
});
