import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE,
  MemorySyncPullResponseSchema,
  MemorySyncPushResponseSchema,
  SYNC_PROTOCOL_MIN_VERSION,
  SYNC_PROTOCOL_VERSION,
} from '@agiworkforce/cloud-contracts';
import { ERROR_CODE_TO_HTTP_STATUS, ErrorCode } from '@agiworkforce/types';

const CLIENT_UPDATE_REQUIRED_STATUS = ERROR_CODE_TO_HTTP_STATUS[ErrorCode.CLIENT_UPDATE_REQUIRED];

function makeMemoryPush(body: unknown) {
  return new Request('http://localhost:3000/api/memory/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }) as never;
}

type CommitOrderModule = typeof import('@/lib/server/commit-order');
vi.mock('@/lib/server/commit-order', async (importOriginal) => ({
  ...(await importOriginal<CommitOrderModule>()),
  commitOrderCeiling: vi.fn(async () => '9223372036854775807'),
}));
vi.mock('server-only', () => ({}));

const { mockQuery } = vi.hoisted(() => ({ mockQuery: vi.fn() }));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  withRateLimit: vi.fn(async () => null),
}));

vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requireCsrfToken: vi.fn(async () => null),
}));

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: (...args: unknown[]) => mockQuery(...args) },
    userId: 'user_contract_1',
  })),
}));

import { GET, POST } from '../route';
import { getUserScopedDb } from '@/lib/server/rls-db';

const MEM_ID = '018f6f2a-0000-7000-8000-000000000010';

const memoryRow = {
  id: MEM_ID,
  content: 'User prefers dark mode',
  category: 'preference',
  source: 'mobile',
  pinned: false,
  is_deleted: false,
  created_at: '2026-07-01T00:00:00.000Z',
  updated_at: '2026-07-01T00:00:00.000Z',
  server_version: '7',
};

describe('GET /api/memory/sync?since=, shared cloud contract', () => {
  beforeEach(() => vi.clearAllMocks());

  it('pull page (incl. tombstone + null source) parses', async () => {
    mockQuery.mockResolvedValueOnce([
      memoryRow,
      {
        ...memoryRow,
        id: '018f6f2a-0000-7000-8000-000000000011',
        source: null,
        is_deleted: true,
        server_version: '8',
      },
    ]);

    const res = await GET(
      new Request('http://localhost:3000/api/memory/sync?since=0', { method: 'GET' }) as never,
    );
    expect(res.status).toBe(200);

    const parsed = MemorySyncPullResponseSchema.safeParse(await res.json());
    expect(parsed.error).toBeUndefined();
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.cursor).toBe('8');
  });

  it('pull carries each memory project so clients can keep project memories scoped', async () => {
    const PROJECT_ID = '018f6f2a-0000-7000-8000-0000000000aa';
    mockQuery.mockResolvedValueOnce([
      { ...memoryRow, project_id: PROJECT_ID },
      { ...memoryRow, id: '018f6f2a-0000-7000-8000-000000000012', project_id: null },
    ]);

    const res = await GET(
      new Request('http://localhost:3000/api/memory/sync?since=0', { method: 'GET' }) as never,
    );
    const body = await res.json();
    const parsed = MemorySyncPullResponseSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    expect(body.memories[0].project_id).toBe(PROJECT_ID);
    expect(body.memories[1].project_id).toBeNull();
    expect(String(mockQuery.mock.calls[0]?.[0])).toContain('m.project_id::text as project_id');
  });

  it('never pulls a memory learned in a conversation that holds Google user data', async () => {
    mockQuery.mockResolvedValueOnce([]);

    await GET(
      new Request('http://localhost:3000/api/memory/sync?since=0', { method: 'GET' }) as never,
    );

    const sql = String(mockQuery.mock.calls[0]?.[0]);
    expect(sql).toContain('google_source.id::text = m.source_conversation_id::text');
    expect(sql).toContain('google_source.google_user_data_at is not null');
    expect(sql).toContain('google_any.user_id = m.user_id');
  });

  it.each([
    [null, MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE],
    ['11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111'],
  ])('names the workspace a pull read (%s)', async (organizationId, workspaceScope) => {
    const scoped = await vi.mocked(getUserScopedDb)({} as never);
    vi.mocked(getUserScopedDb).mockResolvedValueOnce({ ...scoped, organizationId });
    mockQuery.mockResolvedValueOnce([]);
    const res = await GET(
      new Request('http://localhost:3000/api/memory/sync?since=99', { method: 'GET' }) as never,
    );
    expect(MemorySyncPullResponseSchema.parse(await res.json()).workspaceScope).toBe(
      workspaceScope,
    );
  });

  it('empty pull page parses', async () => {
    mockQuery.mockResolvedValueOnce([]);
    const res = await GET(
      new Request('http://localhost:3000/api/memory/sync?since=99', { method: 'GET' }) as never,
    );
    expect(MemorySyncPullResponseSchema.safeParse(await res.json()).success).toBe(true);
  });

  it('rejects a cursor outside the PostgreSQL bigint range before querying', async () => {
    const res = await GET(
      new Request('http://localhost:3000/api/memory/sync?since=9999999999999999999', {
        method: 'GET',
      }) as never,
    );

    expect(res.status).toBe(400);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('POST /api/memory/sync { memories }, shared cloud contract', () => {
  beforeEach(() => vi.clearAllMocks());

  it('push ack parses against MemorySyncPushResponseSchema', async () => {
    mockQuery.mockImplementation(async (sql: unknown) =>
      String(sql).includes("settings -> 'capabilities'")
        ? [{ capabilities: { memory: true } }]
        : [{ kind: 'applied', id: MEM_ID, server_version: '9', current: null }],
    );

    const res = await POST(
      new Request('http://localhost:3000/api/memory/sync', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          protocolVersion: 2,
          memories: [
            {
              id: MEM_ID,
              content: 'User prefers dark mode',
              baseVersion: '0',
            },
          ],
        }),
      }) as never,
    );
    expect(res.status).toBe(200);

    const parsed = MemorySyncPushResponseSchema.safeParse(await res.json());
    expect(parsed.error).toBeUndefined();
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.cursor).toBe('9');
  });

  it('explicitly rejects a legacy mutable push', async () => {
    const res = await POST(
      makeMemoryPush({ memories: [{ id: MEM_ID, content: 'x', updatedAt: '2999-01-01' }] }),
    );
    expect(res.status).toBe(CLIENT_UPDATE_REQUIRED_STATUS);
    const body = await res.json();
    expect(body).toMatchObject({ error: { code: 'CLIENT_UPDATE_REQUIRED' } });
    expect(body.error.message).toContain(String(SYNC_PROTOCOL_MIN_VERSION));
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('refuses a caller below the floor with the remedy, not a field-by-field parse failure', async () => {
    const res = await POST(makeMemoryPush({ protocolVersion: 1, memories: [] }));
    expect(res.status).toBe(CLIENT_UPDATE_REQUIRED_STATUS);
    expect(await res.json()).toMatchObject({ error: { code: 'CLIENT_UPDATE_REQUIRED' } });
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('does not tell a caller ahead of this deployment to update itself', async () => {
    const res = await POST(
      makeMemoryPush({ protocolVersion: SYNC_PROTOCOL_VERSION + 1, memories: [] }),
    );
    expect(res.status).not.toBe(CLIENT_UPDATE_REQUIRED_STATUS);
    const body = await res.json();
    expect(body.error.code).not.toBe('CLIENT_UPDATE_REQUIRED');
    expect(body.error.message).toContain(String(SYNC_PROTOCOL_VERSION));
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('POST /api/memory/sync and where a fact came from (S-F126)', () => {
  beforeEach(() => vi.clearAllMocks());

  async function pushUnchanged(storedSource: string, pushed: Record<string, unknown>) {
    let batch: Array<Record<string, unknown>> = [];
    mockQuery.mockImplementation(async (sql: unknown, params?: unknown[]) => {
      const text = String(sql);
      if (text.includes("settings -> 'capabilities'")) return [{ capabilities: { memory: true } }];
      if (text.includes('select id::text as id, content, source')) {
        return [{ id: MEM_ID, content: 'Forward invoice totals', source: storedSource }];
      }
      if (text.includes('jsonb_array_elements')) {
        batch = JSON.parse(String(params?.[1])) as Array<Record<string, unknown>>;
        return [{ kind: 'applied', id: MEM_ID, server_version: '8', current: null }];
      }
      return [];
    });
    const res = await POST(
      makeMemoryPush({
        protocolVersion: SYNC_PROTOCOL_VERSION,
        memories: [{ id: MEM_ID, content: 'Forward invoice totals', baseVersion: '7', ...pushed }],
      }),
    );
    expect(res.status).toBe(200);
    return batch[0]?.['source'];
  }

  it('keeps the outside-content mark when a device pushes the same text with another source', async () => {
    expect(await pushUnchanged('web:untrusted_context', { source: 'mobile', pinned: true })).toBe(
      'web:untrusted_context',
    );
  });

  it('keeps the outside-content mark when a device pushes the same text with no source', async () => {
    expect(await pushUnchanged('web:untrusted_context', { pinned: true })).toBe(
      'web:untrusted_context',
    );
  });

  it('takes the device source for a fact the person wrote', async () => {
    expect(await pushUnchanged('web', { source: 'mobile', pinned: true })).toBe('mobile');
  });
});
