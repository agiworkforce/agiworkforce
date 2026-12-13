type OriginalPermissionModule = typeof import('@/lib/services/organization-permission-service');
type OriginalObjectStorageModule = typeof import('@/lib/server/object-storage');
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// WEB-SHARED-PROJECT-EDITOR-SOURCE-WRITES-01: a member with an editor grant sees
// Delete, Retry index and Refresh on a shared project's sources. Each route runs
// here against the real write-access check, with the database answering by
// statement text the way it would for the owner, an editor, a viewer and a
// member of no share.

const mocks = vi.hoisted(() => ({
  query: vi.fn<(sql: string, params: unknown[]) => Promise<unknown[]>>(),
  permissions: vi.fn(),
  requestReindex: vi.fn(),
  readStates: vi.fn(),
  dispatch: vi.fn(),
  driveAccess: vi.fn(),
  serviceQuery: vi.fn<(sql: string, params: unknown[]) => Promise<unknown[]>>(),
  audit: vi.fn(async () => undefined),
}));

const CALLER = 'caller-1';
const ORG = '11111111-1111-4111-8111-111111111111';
const PROJECT = '33333333-3333-4333-8333-333333333333';
const FILE = '44444444-4444-4444-8444-444444444444';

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
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  recordAuditEvent: mocks.audit,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getNeonDb: () => ({
    query: (sql: string, params: unknown[]) => mocks.serviceQuery(sql, params),
  }),
}));
vi.mock('@/lib/services/organization-permission-service', async (importOriginal) => ({
  ...(await importOriginal<OriginalPermissionModule>()),
  resolveOrganizationPermissions: mocks.permissions,
}));
vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<OriginalObjectStorageModule>()),
  isPrivateObjectStorageConfigured: vi.fn(() => true),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => {
  const db = {
    query: (sql: string, params: unknown[]) => mocks.query(sql, params),
    transaction: (run: (tx: unknown) => unknown) => run(db),
  };
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    getUserScopedDb: vi.fn(async () => ({ db, userId: CALLER, organizationId: ORG })),
  };
});
vi.mock('@/lib/services/retrieval-index-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requestProjectKnowledgeReindex: mocks.requestReindex,
  readProjectKnowledgeIndexStates: mocks.readStates,
}));
vi.mock('@/lib/workflows/start-retrieval-index-workflow', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  dispatchRetrievalIndexWorkflows: mocks.dispatch,
  startRetrievalIndexWorkflow: vi.fn(),
}));
vi.mock('@/lib/connectors/connector-capability', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  assertConnectorsReleased: () => undefined,
}));
vi.mock('@/lib/connectors/oauth-access', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveConnectorAccessToken: mocks.driveAccess,
}));

import { DELETE } from '../route';
import { POST as REINDEX } from '../reindex/route';
import { POST as REFRESH } from '../refresh/route';

type Role = 'owner' | 'editor' | 'viewer' | 'non-member';

/** What app_project_content_held (0419) raises for anyone but the owner. */
function contentAccessRefused(): Error {
  return Object.assign(new Error('Project content access is unavailable'), { code: '42501' });
}

/**
 * Postgres as each role would see it. The owner-only statements the routes used
 * to send (`user_id = $2` with no share) find a row only for the owner; the
 * readable scope finds one for the owner and every member, and the editor grant
 * exists only for the editor. `shared` says whether the project has a share row.
 */
function answerAs(role: Role, options: { shared?: boolean; held?: boolean } = {}) {
  const shared = options.shared ?? role !== 'owner';
  const held = options.held ?? false;
  const member = role === 'editor' || role === 'viewer';
  const reachable = role !== 'non-member';
  mocks.permissions.mockResolvedValue(
    new Set(role === 'editor' ? ['content.read', 'content.share'] : ['content.read']),
  );
  // The service connection is trusted by the hold function and answers truly.
  mocks.serviceQuery.mockImplementation(async (sql, params) => {
    if (sql.includes('public.app_project_content_held($1::uuid, $2)')) {
      expect(params).toEqual([PROJECT, 'project_file']);
      return [{ held }];
    }
    throw new Error(`Unexpected service SQL: ${sql}`);
  });
  mocks.query.mockImplementation(async (sql, params) => {
    const sharedScope = sql.includes('organization_shared_projects');
    if (sql.includes('pg_advisory_xact_lock_shared')) return [];
    // On the caller's own connection the hold function answers only the owner.
    const asksHold = sql.includes('public.app_project_content_held(');
    if (asksHold && role !== 'owner') throw contentAccessRefused();
    const boundHeld = sql.includes('$5::boolean') ? params[4] === true : held;
    if (sql.includes('update project_knowledge_files')) {
      if (boundHeld) return [];
      if (sharedScope) return reachable ? [{ id: FILE }] : [];
      return role === 'owner' ? [{ id: FILE }] : [];
    }
    if (sql.includes('select f.deleted_at')) {
      return boundHeld && reachable ? [{ deleted_at: null, held: true }] : [];
    }
    if (sql.includes('select f.file_name')) {
      return role === 'owner' ? [{ file_name: 'handbook.pdf' }] : [];
    }
    if (sql.includes('from project_knowledge_files file')) {
      return role === 'owner' ? [{ provider: 'notion', external_id: 'page-1', version: null }] : [];
    }
    if (sql.includes('from user_projects p') && sharedScope) {
      return reachable
        ? [{ id: PROJECT, user_id: role === 'owner' ? CALLER : 'owner-1', is_archived: false }]
        : [];
    }
    if (sql.includes('from user_projects')) {
      return role === 'owner' && /\buser_id = \$2/.test(sql) ? [{ id: PROJECT }] : [];
    }
    if (sql.includes('from public.organization_members')) {
      return member ? [{ organization_id: ORG, role: 'member' }] : [];
    }
    if (
      sql.includes('from public.organization_shared_projects') &&
      sql.includes('project_id = $1')
    ) {
      return shared ? [{ project_id: PROJECT }] : [];
    }
    if (sharedScope) {
      if (sql.includes("a.access = 'write'"))
        return role === 'editor' ? [{ project_id: PROJECT }] : [];
      return member ? [{ project_id: PROJECT }] : [];
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });
}

const context = { params: Promise.resolve({ id: PROJECT, fileId: FILE }) };
const url = `http://localhost/api/projects/${PROJECT}/knowledge-files/${FILE}`;

function removeSource(): Promise<Response> {
  return DELETE(new NextRequest(url, { method: 'DELETE' }), context);
}
function reindexSource(): Promise<Response> {
  return REINDEX(new NextRequest(`${url}/reindex`, { method: 'POST' }), context);
}
function refreshSource(): Promise<Response> {
  return REFRESH(new NextRequest(`${url}/refresh`, { method: 'POST' }), context);
}

function retirements(): string[] {
  return mocks.query.mock.calls
    .map(([sql]) => sql)
    .filter((sql) => sql.includes('update project_knowledge_files'));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requestReindex.mockResolvedValue('doc-1');
  mocks.readStates.mockResolvedValue(new Map());
  mocks.dispatch.mockResolvedValue({ started: 1, failed: 0 });
  mocks.driveAccess.mockResolvedValue({ status: 'ready', accessToken: 't', accountKey: 'k' });
});

describe('DELETE a source of a shared project', () => {
  it.each(['owner', 'editor'] as const)('removes the source for the %s', async (role) => {
    answerAs(role);

    const response = await removeSource();

    expect(response.status).toBe(200);
    expect(retirements()).toHaveLength(1);
  });

  it.each(['viewer', 'non-member'] as const)(
    'answers the %s with 404 and never sends the removal',
    async (role) => {
      answerAs(role);

      const response = await removeSource();

      expect(response.status).toBe(404);
      expect(retirements()).toHaveLength(0);
      expect(mocks.serviceQuery).not.toHaveBeenCalled();
    },
  );

  it('asks the owner hold inside the statement on the owner connection', async () => {
    answerAs('owner');

    await removeSource();

    expect(retirements()[0]).toContain('not public.app_project_content_held(p.id, $5)');
    expect(mocks.serviceQuery).not.toHaveBeenCalled();
  });

  it('reads the editor hold after the hold lock and binds it into the removal', async () => {
    answerAs('editor');
    const order: string[] = [];
    mocks.query.mockImplementation(
      ((original) => async (sql: string, params: unknown[]) => {
        if (sql.includes('pg_advisory_xact_lock_shared')) order.push('lock');
        if (sql.includes('update project_knowledge_files')) order.push('update');
        return original(sql, params);
      })(mocks.query.getMockImplementation()!),
    );
    mocks.serviceQuery.mockImplementation(
      ((original) => async (sql: string, params: unknown[]) => {
        order.push('hold');
        return original(sql, params);
      })(mocks.serviceQuery.getMockImplementation()!),
    );

    const response = await removeSource();

    expect(response.status).toBe(200);
    expect(order).toEqual(['lock', 'hold', 'update']);
    expect(retirements()[0]).toContain('not $5::boolean');
  });

  it.each(['owner', 'editor'] as const)(
    'refuses the %s a held source with 403 and records the attempt',
    async (role) => {
      answerAs(role, { held: true });

      const response = await removeSource();

      expect(response.status).toBe(403);
      expect(mocks.audit).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'deletion_blocked_by_legal_hold',
          userId: CALLER,
          detail: expect.objectContaining({ resourceType: 'project_file', resourceId: FILE }),
        }),
      );
    },
  );
});

describe('POST reindex on a shared project source', () => {
  it('resets the source for the owner', async () => {
    answerAs('owner');

    const response = await reindexSource();

    expect(response.status).toBe(202);
    expect(mocks.requestReindex).toHaveBeenCalledTimes(1);
  });

  it('tells an editor plainly that the owner holds indexing, instead of a 404', async () => {
    answerAs('editor');

    const response = await reindexSource();

    expect(response.status).toBe(403);
    expect(JSON.stringify(await response.json())).toContain(
      'Only the project owner can retry indexing a source.',
    );
    expect(mocks.requestReindex).not.toHaveBeenCalled();
  });

  it.each(['viewer', 'non-member'] as const)('answers the %s with 404', async (role) => {
    answerAs(role);

    const response = await reindexSource();

    expect(response.status).toBe(404);
    expect(mocks.requestReindex).not.toHaveBeenCalled();
  });
});

describe('POST refresh on a shared project source', () => {
  it('lets the owner of an unshared project reach the source', async () => {
    answerAs('owner', { shared: false });

    const response = await refreshSource();

    // Past the project gate: the source is found and judged on its provider.
    expect(response.status).toBe(409);
    expect(JSON.stringify(await response.json())).toContain(
      'Only sources added from Google Drive can be refreshed.',
    );
  });

  it.each(['owner', 'editor'] as const)(
    'keeps Drive off a shared project for the %s, as the product decided',
    async (role) => {
      answerAs(role, { shared: true });

      const response = await refreshSource();

      expect(response.status).toBe(409);
      expect(JSON.stringify(await response.json())).toContain(
        'Google Drive files can be added only to a project that is not shared',
      );
    },
  );

  it.each(['viewer', 'non-member'] as const)(
    'answers the %s with 404 without saying the project is shared',
    async (role) => {
      answerAs(role, { shared: true });

      const response = await refreshSource();

      expect(response.status).toBe(404);
    },
  );
});
