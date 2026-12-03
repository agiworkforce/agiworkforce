import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { mockGetClerkAuthUser, mockNeonQuery, mockResolveActiveOrganizationId } = vi.hoisted(() => ({
  mockGetClerkAuthUser: vi.fn(),
  mockNeonQuery: vi.fn(),
  mockResolveActiveOrganizationId: vi.fn(),
}));

vi.mock('@/lib/rate-limit', async () => ({
  ...(await vi.importActual<RateLimitModule>('@/lib/rate-limit')),
  withRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/csrf', async () => ({
  ...(await vi.importActual<CsrfModule>('@/lib/csrf')),
  requireCsrfToken: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/logger', async () => ({
  ...(await vi.importActual<LoggerModule>('@/lib/logger')),

  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api-auth', async () => ({
  ...(await vi.importActual<ApiAuthModule>('@/lib/api-auth')),

  getClerkAuthUser: mockGetClerkAuthUser,
  getAuthenticatedUserWithClient: vi.fn(),
  getAuthenticatedUser: vi.fn(),
}));
vi.mock('@/lib/server/neon-db', async () => ({
  ...(await vi.importActual<NeonDbModule>('@/lib/server/neon-db')),

  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mockNeonQuery(...args),
    execute: vi.fn(),
    transaction: vi.fn(),
    withUser: vi.fn(() => ({})),
    dispose: vi.fn(),
  })),
}));
vi.mock('@/lib/server/rls-db', async () => ({
  ...(await vi.importActual<RlsDbModule>('@/lib/server/rls-db')),

  getUserScopedDb: vi.fn(async () => ({
    db: { query: (...args: unknown[]) => mockNeonQuery(...args) },
    userId: await mockGetClerkAuthUser().then((auth: { userId: string }) => auth.userId),
    organizationId: await mockResolveActiveOrganizationId(),
  })),
}));

vi.mock('@/lib/services/active-workspace-service', async () => ({
  ...(await vi.importActual<ActiveWorkspaceServiceModule>(
    '@/lib/services/active-workspace-service',
  )),

  resolveActiveOrganizationId: mockResolveActiveOrganizationId,
  resolveOrganizationMembershipId: vi.fn(async () => null),
}));
vi.mock('@/lib/server/data-region', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readStoredOrganizationRegion: vi.fn(async () => ({
    effective: 'us',
    requested: null,
    requestedAt: null,
    provisioned: true,
    missing: [],
  })),
}));

import { GET } from '@/app/api/search/route';
import {
  lifecycleScopeClauses,
  lifecycleStatesExcludedFromSearch,
  readableVisibilities,
  workspaceScopeSql,
} from '@/lib/resources';
type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type LoggerModule = typeof import('@/lib/logger');
type ApiAuthModule = typeof import('@/lib/api-auth');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type ActiveWorkspaceServiceModule = typeof import('@/lib/services/active-workspace-service');

type QueryCall = [string, unknown[]];

function searchRequest(params = ''): NextRequest {
  return new NextRequest(`http://localhost/api/search?q=hello${params}`, { method: 'GET' });
}

function messageQuery(): QueryCall {
  const call = (mockNeonQuery.mock.calls as QueryCall[]).find(([sql]) =>
    sql.includes('from web_messages'),
  );
  expect(call, 'no web_messages query was issued').toBeDefined();
  return call!;
}

function sessionQuery(): QueryCall {
  const call = (mockNeonQuery.mock.calls as QueryCall[]).find(([sql]) =>
    sql.includes('from web_conversations'),
  );
  expect(call, 'no web_conversations query was issued').toBeDefined();
  return call!;
}

function projectQuery(): QueryCall {
  const call = (mockNeonQuery.mock.calls as QueryCall[]).find(([sql]) =>
    sql.includes('from user_projects'),
  );
  expect(call, 'no user_projects query was issued').toBeDefined();
  return call!;
}

beforeEach(() => {
  mockGetClerkAuthUser.mockResolvedValue({ userId: 'user-abc' });
  mockResolveActiveOrganizationId.mockResolvedValue('11111111-1111-4111-8111-111111111111');
  mockNeonQuery.mockResolvedValue([]);
});

describe('GET /api/search message scoping', () => {
  it('scopes messages through the conversation join, with no conversation-ID prefetch', async () => {
    const res = await GET(searchRequest());
    expect(res.status).toBe(200);

    const [sql, params] = messageQuery();
    expect(sql).toContain('join web_conversations c on c.id = m.conversation_id');
    expect(sql).toContain('c.user_id = $1');
    expect(sql).toContain('c.organization_id is not distinct from $3::uuid');
    expect(sql).not.toContain('any($1::uuid[])');
    expect(params[0]).toBe('user-abc');
    expect(params[2]).toBe('11111111-1111-4111-8111-111111111111');

    const prefetch = (mockNeonQuery.mock.calls as QueryCall[]).filter(([statement]) =>
      /^\s*select id from web_conversations/.test(statement),
    );
    expect(prefetch).toEqual([]);
  });

  it('always excludes soft-deleted conversations and messages, regardless of includeArchived', async () => {
    await GET(searchRequest());
    const [defaultSql] = messageQuery();
    expect(defaultSql).toContain('c.deleted_at is null');
    expect(defaultSql).toContain('m.deleted_at is null');
    expect(defaultSql).toContain('c.archived = false');

    mockNeonQuery.mockClear();
    await GET(searchRequest('&includeArchived=true'));
    const [archivedSql] = messageQuery();
    expect(archivedSql).toContain('c.deleted_at is null');
    expect(archivedSql).toContain('m.deleted_at is null');
    expect(archivedSql).not.toContain('c.archived = false');
  });

  it('qualifies the date filters so they are not ambiguous across the join', async () => {
    await GET(searchRequest('&startDate=2026-01-01&endDate=2026-02-01&role=user'));

    const [sql, params] = messageQuery();
    expect(sql).toContain('m.role = $4');
    expect(sql).toContain('m.created_at >= $5');
    expect(sql).toContain('m.created_at <= $6');
    expect(sql).not.toMatch(/\band created_at\b/);
    expect(params).toEqual([
      'user-abc',
      '%hello%',
      '11111111-1111-4111-8111-111111111111',
      'user',
      '2026-01-01',
      '2026-02-01',
    ]);
  });

  it('scopes every searchable content root to Personal when no workspace is active', async () => {
    mockResolveActiveOrganizationId.mockResolvedValueOnce(null);

    await GET(searchRequest());

    const contentCalls = (mockNeonQuery.mock.calls as QueryCall[]).filter(([sql]) =>
      /from (web_conversations|user_projects|media_assets|web_messages)/.test(sql),
    );
    expect(contentCalls).toHaveLength(4);
    for (const [sql, params] of contentCalls) {
      expect(sql).toContain('organization_id is not distinct from $3::uuid');
      expect(params[2]).toBeNull();
    }
  });

  it('returns message hits without depending on a prior conversation listing', async () => {
    mockNeonQuery.mockImplementation((sql: string) =>
      Promise.resolve(
        sql.includes('from web_messages')
          ? [
              {
                id: 'm1',
                conversation_id: 'c1',
                role: 'assistant',
                content: 'hello there',
                created_at: '2026-01-02T00:00:00Z',
                updated_at: '2026-01-02T00:00:00Z',
                session_title: 'Greeting',
              },
            ]
          : [],
      ),
    );

    const res = await GET(searchRequest());
    const body = (await res.json()) as { stats: { messageMatches: number } };
    expect(body.stats.messageMatches).toBe(1);
  });

  it('never surfaces soft-deleted sessions or projects, and toggles archived via the archived column', async () => {
    await GET(searchRequest());
    const [defaultSessionSql] = sessionQuery();
    expect(defaultSessionSql).toContain('deleted_at is null');
    expect(defaultSessionSql).toContain('archived = false');

    const [defaultProjectSql] = projectQuery();
    expect(defaultProjectSql).toContain('deleted_at is null');
    expect(defaultProjectSql).toContain('is_archived = false');

    mockNeonQuery.mockClear();
    await GET(searchRequest('&includeArchived=true'));
    const [archivedSessionSql] = sessionQuery();
    expect(archivedSessionSql).toContain('deleted_at is null');
    expect(archivedSessionSql).not.toContain('archived = false');

    const [archivedProjectSql] = projectQuery();
    expect(archivedProjectSql).toContain('deleted_at is null');
    expect(archivedProjectSql).not.toContain('is_archived = false');
  });

  it('carries the canonical lifecycle predicates on every searchable root', async () => {
    await GET(searchRequest());

    const [sessionSql] = sessionQuery();
    for (const clause of lifecycleScopeClauses('web_conversations')) {
      expect(sessionSql, clause).toContain(clause);
    }

    const [projectSql] = projectQuery();
    for (const clause of lifecycleScopeClauses('user_projects')) {
      expect(projectSql, clause).toContain(clause);
    }

    const [messageSql] = messageQuery();
    for (const clause of [
      ...lifecycleScopeClauses('web_conversations', { alias: 'c' }),
      ...lifecycleScopeClauses('web_messages', { alias: 'm' }),
    ]) {
      expect(messageSql, clause).toContain(clause);
    }

    const mediaCall = (mockNeonQuery.mock.calls as QueryCall[]).find(([sql]) =>
      sql.includes('from media_assets'),
    );
    for (const clause of lifecycleScopeClauses('media_assets')) {
      expect(mediaCall?.[0], clause).toContain(clause);
    }
  });

  it('drops only the archive clause when the caller asks for archived rows', async () => {
    await GET(searchRequest('&includeArchived=true'));

    const [sessionSql] = sessionQuery();
    expect(sessionSql).toContain(lifecycleScopeClauses('web_conversations')[0]);
    for (const clause of lifecycleScopeClauses('web_conversations', { includeArchived: true })) {
      expect(sessionSql, clause).toContain(clause);
    }
    expect(sessionSql).not.toContain('archived = false');

    expect(lifecycleStatesExcludedFromSearch()).toEqual(['archived', 'soft_deleted', 'purged']);
  });

  it('scopes by the canonical workspace predicate and returns nothing shared to it', async () => {
    await GET(searchRequest());

    const contentCalls = (mockNeonQuery.mock.calls as QueryCall[]).filter(([sql]) =>
      /from (web_conversations|user_projects|media_assets|web_messages)/.test(sql),
    );
    expect(contentCalls).toHaveLength(4);
    for (const [sql] of contentCalls) {
      const predicate = workspaceScopeSql(3, sql.includes('from web_messages') ? 'c' : null);
      expect(sql, predicate).toContain(predicate);
      // Search reads only the requester's own content, so no row reaches it
      // through a visibility value. Selecting one here would need the
      // canonical visibility filter beside it.
      expect(sql, 'search selects a visibility column without filtering on it').not.toMatch(
        /\bvisibility\b/u,
      );
    }
  });

  it('never lets a signed-out reader past public visibility', () => {
    expect(readableVisibilities({ userId: null, organizationId: null })).toEqual(['public']);
    expect(readableVisibilities({ userId: 'user-abc', organizationId: null })).toEqual(['public']);
    expect(readableVisibilities({ userId: 'user-abc', organizationId: 'org-1' })).toEqual([
      'public',
      'organization',
    ]);
  });

  it('attributes full-search telemetry to the workspace captured for the request', async () => {
    await GET(searchRequest());

    expect(mockNeonQuery).toHaveBeenCalledWith('select track_search($1, $2, $3, $4)', [
      'user-abc',
      '11111111-1111-4111-8111-111111111111',
      'hello',
      0,
    ]);
  });
});

describe('GET /api/search temporary chats', () => {
  function fileQuery(): QueryCall {
    const call = (mockNeonQuery.mock.calls as QueryCall[]).find(([sql]) =>
      sql.includes('from media_assets'),
    );
    expect(call, 'no media_assets query was issued').toBeDefined();
    return call!;
  }

  // A temporary chat is never stored for search, so each content query must
  // exclude it in its own WHERE clause; nothing downstream filters the rows.
  it.each([
    ['title', sessionQuery, 'coalesce(is_temporary, false) = false'],
    ['file', fileQuery, 'not temporary_chat'],
    ['message', messageQuery, 'coalesce(c.is_temporary, false) = false'],
  ])("keeps a temporary chat's %s out of the query", async (_what, query, clause) => {
    await GET(searchRequest());
    expect(query()[0]).toContain(clause);

    mockNeonQuery.mockClear();
    await GET(searchRequest('&includeArchived=true&startDate=2026-01-01&role=user'));
    expect(query()[0]).toContain(clause);
  });
});
