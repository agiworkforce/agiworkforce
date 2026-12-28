import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type SessionStoreModule = typeof import('@/lib/e2b/session-store');

const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = 'user-1';
const ORGANIZATION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const mocks = vi.hoisted(() => ({ query: vi.fn(), execute: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: { query: mocks.query, execute: mocks.execute },
    userId: USER_ID,
    organizationId: ORGANIZATION_ID,
  })),
}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/cors', () => ({
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));
vi.mock('@/lib/e2b/runtime', () => ({ killE2BSession: vi.fn() }));
vi.mock('@/lib/e2b/session-store', async (importOriginal) => ({
  ...(await importOriginal<SessionStoreModule>()),
  managedCloudE2BSessionScope: vi.fn(() => 'scope'),
  CHAT_SANDBOX_NETWORK_ACCESS: 'trusted',
  deleteE2BSession: vi.fn(),
  getE2BSession: vi.fn(),
  saveE2BSession: vi.fn(),
  withUserSandboxLock: vi.fn(async (_scope: unknown, critical: () => Promise<unknown>) => ({
    locked: true,
    result: await critical(),
  })),
}));
vi.mock('@/lib/services/published-artifact-service', () => ({
  unpublishArtifactsForConversations: vi.fn(async () => []),
}));

const { GET, PUT } = await import('./route');

const conversationRow = {
  id: CONVERSATION_ID,
  organization_id: ORGANIZATION_ID,
  title: 'Renamed elsewhere',
  model: null,
  project_id: null,
  pinned: false,
  starred: false,
  archived: false,
  is_temporary: false,
  active_leaf_message_id: null,
  created_at: '2026-08-01T00:00:00.000Z',
  updated_at: '2026-08-02T00:00:00.000Z',
};

const context = { params: Promise.resolve({ id: CONVERSATION_ID }) };

function put(body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(`https://agiworkforce.com/api/chat/conversations/${CONVERSATION_ID}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

function updateCall(): [string, unknown[]] | undefined {
  return (mocks.query.mock.calls as [string, unknown[]][]).find(([sql]) =>
    /update web_conversations/.test(sql),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('conversation optimistic concurrency', () => {
  it('publishes the version as an ETag and with the chat, as the list does', async () => {
    mocks.query.mockImplementation(async (sql: string) => {
      if (/count\(\*\)/.test(sql)) return [{ total: '0' }];
      if (/from web_messages/.test(sql)) return [];
      return [{ ...conversationRow, server_version: '42' }];
    });

    const response = await GET(
      new NextRequest(`https://agiworkforce.com/api/chat/conversations/${CONVERSATION_ID}`),
      context,
    );

    expect(response.headers.get('etag')).toBe('"42"');
    const body = (await response.json()) as { conversation: Record<string, unknown> };
    expect(body.conversation).toEqual({ ...conversationRow, server_version: '42' });
  });

  it('updates unconditionally when no If-Match is sent', async () => {
    mocks.query.mockResolvedValue([{ ...conversationRow, server_version: '43' }]);

    const response = await PUT(put({ title: 'Mine' }), context);

    expect(response.status).toBe(200);
    expect(response.headers.get('etag')).toBe('"43"');
    expect(updateCall()?.[0]).toContain('server_version = $18::bigint');
    expect(updateCall()?.[1][17]).toBeNull();
  });

  it('applies the update only at the version the caller read', async () => {
    mocks.query.mockResolvedValue([{ ...conversationRow, server_version: '43' }]);

    const response = await PUT(put({ title: 'Mine' }, { 'If-Match': '"42"' }), context);

    expect(response.status).toBe(200);
    expect(updateCall()?.[1][17]).toBe('42');
  });

  it('refuses a stale write with 412 and the current conversation', async () => {
    mocks.query.mockImplementation(async (sql: string) =>
      /update web_conversations/.test(sql) ? [] : [{ ...conversationRow, server_version: '44' }],
    );

    const response = await PUT(put({ title: 'Mine' }, { 'If-Match': 'W/"42"' }), context);

    expect(response.status).toBe(412);
    expect(response.headers.get('etag')).toBe('"44"');
    const body = (await response.json()) as {
      error: { code: string };
      current: Record<string, unknown>;
    };
    expect(body.error.code).toBe('PRECONDITION_FAILED');
    expect(body.current).toEqual({ ...conversationRow, server_version: '44' });
  });

  it('still answers 404 when a conditional write targets a missing conversation', async () => {
    mocks.query.mockResolvedValue([]);

    const response = await PUT(put({ title: 'Mine' }, { 'If-Match': '"42"' }), context);

    expect(response.status).toBe(404);
  });

  it('writes an automatic title only over the title it expected', async () => {
    mocks.query.mockResolvedValue([{ ...conversationRow, server_version: '45' }]);

    const response = await PUT(put({ title: 'Auto', expectedTitle: 'New Chat' }), context);

    expect(response.status).toBe(200);
    expect(updateCall()?.[0]).toContain('title = $21::text');
    expect(updateCall()?.[1][20]).toBe('New Chat');
  });

  it('leaves a title the owner already set and answers with it', async () => {
    mocks.query.mockImplementation(async (sql: string) =>
      /update web_conversations/.test(sql)
        ? []
        : /title <> \$4/.test(sql)
          ? [{ ...conversationRow, server_version: '46' }]
          : [],
    );

    const response = await PUT(put({ title: 'Auto', expectedTitle: 'New Chat' }), context);

    expect(response.status).toBe(200);
    expect(response.headers.get('etag')).toBe('"46"');
    const body = (await response.json()) as { conversation: { title: string } };
    expect(body.conversation.title).toBe('Renamed elsewhere');
  });

  it('does not guard a rename that names no expected title', async () => {
    mocks.query.mockResolvedValue([{ ...conversationRow, server_version: '47' }]);

    await PUT(put({ title: 'Mine' }), context);

    expect(updateCall()?.[1][20]).toBeNull();
  });

  it('rejects an If-Match that is not a version', async () => {
    const response = await PUT(put({ title: 'Mine' }, { 'If-Match': '"abc"' }), context);

    expect(response.status).toBe(400);
    expect(updateCall()).toBeUndefined();
  });

  it('does not overwrite a newer draft with an older tab’s write', async () => {
    const expectedDraftRevision = '2026-08-02T00:00:00.000Z';
    const draftRevisionCheck =
      /is not distinct from date_trunc\('milliseconds', \$5::timestamptz\)/;
    mocks.query.mockImplementation(async (sql: string) => {
      if (/update web_conversations/.test(sql)) {
        return draftRevisionCheck.test(sql) ? [] : [{ id: CONVERSATION_ID }];
      }
      return [
        {
          id: CONVERSATION_ID,
          draft: 'newer text from another tab',
          draft_updated_at: '2026-08-02T00:00:01.000Z',
        },
      ];
    });

    const response = await PUT(
      put({ draft: 'older text', draftUpdatedAt: expectedDraftRevision }),
      context,
    );

    expect(response.status).toBe(409);
    expect(updateCall()?.[0]).toMatch(draftRevisionCheck);
    expect(updateCall()?.[1]).toContain(expectedDraftRevision);
  });

  it('answers a save of the text already stored from the row, without a conflict', async () => {
    const storedRevision = '2026-08-02T00:00:01.000Z';
    mocks.query.mockImplementation(async (sql: string) =>
      /update web_conversations/.test(sql)
        ? []
        : [{ id: CONVERSATION_ID, draft: 'same words', draft_updated_at: storedRevision }],
    );

    const response = await PUT(
      put({ draft: 'same words', draftUpdatedAt: '2026-08-02T00:00:00.000Z' }),
      context,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ saved: true, draftUpdatedAt: storedRevision });
    expect(updateCall()?.[0]).toMatch(/draft is distinct from \$3::text/);
  });

  it('returns the next draft revision without changing the conversation version', async () => {
    const nextDraftRevision = '2026-08-02T00:00:01.000Z';
    mocks.query.mockResolvedValue([{ id: CONVERSATION_ID, draft_updated_at: nextDraftRevision }]);

    const response = await PUT(put({ draft: 'current text', draftUpdatedAt: null }), context);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ saved: true, draftUpdatedAt: nextDraftRevision });
    expect(updateCall()?.[1]).toContain(null);
    expect(updateCall()?.[0]).not.toContain('server_version');
    expect(updateCall()?.[0]).not.toContain('updated_at = now()');
  });
});

describe('re-reading a conversation nothing changed in', () => {
  let versions = { rows: '2', versions: '900' };
  const messageReads = () =>
    mocks.query.mock.calls.filter(
      ([sql]) => /from web_messages/.test(String(sql)) && /content/.test(String(sql)),
    ).length;

  const read = (held?: string) =>
    GET(
      new NextRequest(
        `https://example.test/api/chat/conversations/${CONVERSATION_ID}`,
        held === undefined ? {} : { headers: { 'x-agi-transcript-version': held } },
      ),
      context,
    );

  beforeEach(() => {
    versions = { rows: '2', versions: '900' };
    mocks.query.mockReset();
    mocks.query.mockImplementation(async (sql: string) => {
      if (/sum\(server_version\)/.test(sql)) return [versions];
      if (/count\(\*\)/.test(sql)) return [{ total: '0' }];
      if (/from web_messages/.test(sql)) return [];
      return [{ ...conversationRow, server_version: '42' }];
    });
  });

  it('answers without reading a message', async () => {
    const first = await read('');
    const held = first.headers.get('x-agi-transcript-version');
    expect(first.status).toBe(200);
    expect(held).toBeTruthy();
    expect(messageReads()).toBe(1);

    const again = await read(held!);
    expect(again.status).toBe(304);
    expect(messageReads()).toBe(1);
  });

  it('sends the chat when a message changed and the conversation row did not', async () => {
    const held = (await read('')).headers.get('x-agi-transcript-version')!;
    versions = { rows: '2', versions: '905' };
    expect((await read(held)).status).toBe(200);
  });

  it('asks nothing extra of a reader that holds no version', async () => {
    const response = await read();
    expect(response.headers.get('x-agi-transcript-version')).toBeNull();
    expect(mocks.query.mock.calls.some(([sql]) => /sum\(server_version\)/.test(String(sql)))).toBe(
      false,
    );
  });
});
