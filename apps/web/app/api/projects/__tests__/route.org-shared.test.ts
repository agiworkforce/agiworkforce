import { beforeEach, describe, expect, it, vi } from 'vitest';

type WorkspaceGateModule = typeof import('@/lib/managed-compute-gate');

vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<WorkspaceGateModule>()),
  buildWorkspaceAccessGateResponse: vi.fn(async () => null),
}));
import { MANAGED_CLOUD_ORGANIZATION_HEADER } from '@agiworkforce/cloud-contracts';
type ScanModule0 = typeof import('@/lib/services/org-sharing-service');

vi.mock('server-only', () => ({}));

const {
  mockRlsQuery,
  mockNeonQuery,
  mockResolveSharedProjectScope,
  mockResolveActiveOrganizationId,
  mockSavedOrganizationId,
  mockPermissions,
} = vi.hoisted(() => ({
  mockRlsQuery: vi.fn(),
  mockNeonQuery: vi.fn(),
  mockResolveSharedProjectScope: vi.fn(),
  mockResolveActiveOrganizationId: vi.fn(),
  mockSavedOrganizationId: vi.fn(),
  mockPermissions: vi.fn(),
}));

vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: { query: (...args: unknown[]) => mockRlsQuery(...args) },
    userId: 'member-1',
    organizationId: await mockResolveActiveOrganizationId(),
  })),
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mockNeonQuery(...args),
  })),
}));
vi.mock('@/lib/services/org-sharing-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  resolveSharedProjectScope: mockResolveSharedProjectScope,
}));
vi.mock('@/lib/services/active-workspace-service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  resolveActiveOrganizationId: mockSavedOrganizationId,
}));
vi.mock('@/lib/services/organization-permission-service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  resolveOrganizationPermissions: mockPermissions,
}));

import { GET as LIST_PROJECTS } from '../route';
import { GET as GET_PROJECT } from '../[id]/route';

const ORG = '11111111-1111-4111-8111-111111111111';
const SHARED_PROJECT = '33333333-3333-4333-8333-333333333333';
const FOREIGN_PROJECT = '55555555-5555-4555-8555-555555555555';
const OWNED_PROJECT = '66666666-6666-4666-8666-666666666666';

function projectRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: SHARED_PROJECT,
    user_id: 'owner-1',
    name: 'Roadmap',
    description: '',
    instructions: '',
    color: '#3b82f6',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-02T00:00:00.000Z',
    conversation_count: 0,
    server_version: '7',
    ...overrides,
  };
}

function listRequest(): never {
  return new Request('http://localhost:3000/api/projects') as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRlsQuery.mockReset();
  mockResolveSharedProjectScope.mockResolvedValue(null);
  mockResolveActiveOrganizationId.mockResolvedValue(null);
});

describe('project reads with real shared scope and mocked request-scope receipt', () => {
  const SAVED_ORG = '22222222-2222-4222-8222-222222222222';

  beforeEach(async () => {
    const real = await vi.importActual<ScanModule0>('@/lib/services/org-sharing-service');
    mockResolveSharedProjectScope.mockImplementation(real.resolveSharedProjectScope);
    mockSavedOrganizationId.mockResolvedValue(SAVED_ORG);
    mockPermissions.mockResolvedValue(new Set());
    mockResolveActiveOrganizationId.mockResolvedValue(ORG);
  });

  function request(detail: boolean, explicit: boolean): never {
    return new Request(`http://localhost:3000/api/projects${detail ? `/${SHARED_PROJECT}` : ''}`, {
      headers: explicit ? { [MANAGED_CLOUD_ORGANIZATION_HEADER]: ORG } : {},
    }) as never;
  }

  function respondWithMembership(membership: unknown[], failure?: Error) {
    mockRlsQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('from public.organization_members')) {
        if (failure) throw failure;
        return membership;
      }
      if (sql.includes('from public.organization_shared_projects')) {
        return sql.includes("a.access = 'write'") ? [] : [{ project_id: SHARED_PROJECT }];
      }
      if (sql.includes('p.user_id = $2')) return [];
      if (sql.includes('from user_projects p')) {
        return [projectRow({ organization_id: ORG, is_org_shared: true })];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });
  }

  it.each([
    ['list explicit', false, true],
    ['list headerless', false, false],
    ['detail explicit', true, true],
    ['detail headerless', true, false],
  ] as const)(
    'reads B with a mocked %s receipt despite saved A',
    async (_label, detail, explicit) => {
      respondWithMembership([{ organization_id: ORG, role: 'member' }]);
      const response = detail
        ? await GET_PROJECT(request(detail, explicit), {
            params: Promise.resolve({ id: SHARED_PROJECT }),
          })
        : await LIST_PROJECTS(request(detail, explicit));

      expect(response.status).toBe(200);
      const body = await response.json();
      expect(detail ? body.project.id : body.projects[0].id).toBe(SHARED_PROJECT);
      expect(mockResolveSharedProjectScope).toHaveBeenCalledWith(
        expect.anything(),
        'member-1',
        ORG,
      );
      expect(mockSavedOrganizationId).not.toHaveBeenCalled();
      expect(mockNeonQuery).not.toHaveBeenCalled();
      expect(mockPermissions).not.toHaveBeenCalled();
      const membership = mockRlsQuery.mock.calls.find(([sql]) =>
        sql.includes('from public.organization_members'),
      )!;
      expect(membership[0]).toMatch(
        /organization_id = \$1 and user_id = \$2[\s\S]*status = 'active'/,
      );
      expect(membership[1]).toEqual([ORG, 'member-1']);
      for (const [sql, params] of mockRlsQuery.mock.calls) {
        expect(params).not.toContain(SAVED_ORG);
        if (sql.includes('from public.organization_shared_projects')) {
          expect(sql).toMatch(/s\.organization_id = \$1/);
          expect(params).toEqual([ORG, 'member-1']);
        }
      }
      const [sql, params] = mockRlsQuery.mock.calls.at(-1)!;
      expect(sql).toMatch(
        detail
          ? /p\.organization_id is not distinct from \$4::uuid/
          : /p\.organization_id is not distinct from \$4::uuid/,
      );
      expect(params[2]).toEqual([SHARED_PROJECT]);
      expect(params[3]).toBe(ORG);
    },
  );

  it.each([
    ['missing', []],
    ['mismatched', [{ organization_id: SAVED_ORG, role: 'member' }]],
  ])('does not read shares for %s exact membership', async (_label, membership) => {
    respondWithMembership(membership as unknown[]);
    const response = await GET_PROJECT(request(true, false), {
      params: Promise.resolve({ id: SHARED_PROJECT }),
    });
    expect(response.status).toBe(404);
    expect(mockRlsQuery).toHaveBeenCalledTimes(2);
    expect(
      mockRlsQuery.mock.calls.some(([sql]) => sql.includes('organization_shared_projects')),
    ).toBe(false);
    expect(mockSavedOrganizationId).not.toHaveBeenCalled();
  });

  it('fails closed on membership errors without querying shares', async () => {
    respondWithMembership([], new Error('membership unavailable'));
    const response = await LIST_PROJECTS(request(false, true));
    expect(response.status).toBe(500);
    expect(mockRlsQuery).toHaveBeenCalledTimes(1);
    expect(mockSavedOrganizationId).not.toHaveBeenCalled();
  });

  it('keeps Personal list and detail free of organization lookups despite saved A', async () => {
    mockResolveActiveOrganizationId.mockResolvedValue(null);
    mockRlsQuery.mockResolvedValue([]);
    const list = await LIST_PROJECTS(request(false, false));
    const detail = await GET_PROJECT(request(true, false), {
      params: Promise.resolve({ id: SHARED_PROJECT }),
    });
    expect(list.status).toBe(200);
    expect(detail.status).toBe(404);
    expect(mockRlsQuery).toHaveBeenCalledTimes(2);
    expect(mockRlsQuery.mock.calls[0]![1][2]).toEqual([]);
    expect(mockRlsQuery.mock.calls[0]![1][3]).toBeNull();
    expect(mockRlsQuery.mock.calls[1]![1]).toEqual([SHARED_PROJECT, 'member-1', null]);
    expect(mockSavedOrganizationId).not.toHaveBeenCalled();
  });
});

describe('GET /api/projects · shared projects', () => {
  it.each([
    ['Personal', null],
    ['organization', ORG],
  ] as const)('scopes owned rows to the active %s workspace', async (_label, organizationId) => {
    mockResolveActiveOrganizationId.mockResolvedValue(organizationId);
    mockRlsQuery.mockResolvedValue([]);

    await LIST_PROJECTS(listRequest());

    const [sql, params] = mockRlsQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/p\.organization_id is not distinct from \$4::uuid/i);
    expect(params[3]).toBe(organizationId);
  });

  it('reads the owned-or-shared row set through the caller-scoped connection', async () => {
    mockResolveSharedProjectScope.mockResolvedValue({
      organizationId: ORG,
      projectIds: [SHARED_PROJECT],
      writableProjectIds: [],
    });
    mockResolveActiveOrganizationId.mockResolvedValue(ORG);
    mockRlsQuery.mockResolvedValue([projectRow({ is_org_shared: true })]);

    const response = await LIST_PROJECTS(listRequest());

    expect(response.status).toBe(200);
    expect(mockRlsQuery).toHaveBeenCalledTimes(1);
    expect(mockNeonQuery).not.toHaveBeenCalled();
  });

  it('binds the server-derived shared id set and keeps the ownership predicate', async () => {
    mockResolveSharedProjectScope.mockResolvedValue({
      organizationId: ORG,
      projectIds: [SHARED_PROJECT],
      writableProjectIds: [],
    });
    mockResolveActiveOrganizationId.mockResolvedValue(ORG);
    mockRlsQuery.mockResolvedValue([projectRow({ is_org_shared: true })]);

    const response = await LIST_PROJECTS(listRequest());
    expect(response.status).toBe(200);

    const [sql, params] = mockRlsQuery.mock.calls[0]!;
    expect(sql).toMatch(/p\.user_id = \$1 or p\.id = any\(\$3::uuid\[\]\)/i);
    expect(sql).toMatch(/p\.organization_id is not distinct from \$4::uuid/i);
    expect((params as unknown[])[0]).toBe('member-1');
    expect((params as unknown[])[2]).toEqual([SHARED_PROJECT]);
    expect((params as unknown[])[3]).toBe(ORG);
  });

  it('binds an EMPTY id set for a user in no organization, so nothing widens', async () => {
    mockRlsQuery.mockResolvedValue([]);

    await LIST_PROJECTS(listRequest());

    const [, params] = mockRlsQuery.mock.calls[0]!;
    expect((params as unknown[])[2]).toEqual([]);
  });

  it('keeps conversations personal inside a shared project', async () => {
    mockResolveSharedProjectScope.mockResolvedValue({
      organizationId: ORG,
      projectIds: [SHARED_PROJECT],
      writableProjectIds: [],
    });
    mockRlsQuery.mockResolvedValue([projectRow({ is_org_shared: true })]);

    await LIST_PROJECTS(listRequest());

    const [sql] = mockRlsQuery.mock.calls[0]!;
    expect(sql).toMatch(/from web_conversations c[\s\S]*?and c\.user_id = \$1/i);
  });

  it('marks a shared project so a client does not render owner-only controls', async () => {
    mockResolveSharedProjectScope.mockResolvedValue({
      organizationId: ORG,
      projectIds: [SHARED_PROJECT],
      writableProjectIds: [],
    });
    mockResolveActiveOrganizationId.mockResolvedValue(ORG);
    mockRlsQuery.mockResolvedValue([
      projectRow({ is_org_shared: true }),
      projectRow({ id: 'own-1', user_id: 'member-1', is_org_shared: false }),
    ]);

    const response = await LIST_PROJECTS(listRequest());
    const body = (await response.json()) as { projects: { id: string; isOrgShared: boolean }[] };

    expect(body.projects.find((p) => p.id === SHARED_PROJECT)?.isOrgShared).toBe(true);
    expect(body.projects.find((p) => p.id === 'own-1')?.isOrgShared).toBe(false);
  });
});

describe('GET /api/projects/[id] · shared project detail', () => {
  function detailRequest(id: string): never {
    return new Request(`http://localhost:3000/api/projects/${id}`) as never;
  }

  it('falls back to the shared read only after the owner read misses, still caller-scoped', async () => {
    mockResolveSharedProjectScope.mockResolvedValue({
      organizationId: ORG,
      projectIds: [SHARED_PROJECT],
      writableProjectIds: [],
    });
    mockResolveActiveOrganizationId.mockResolvedValue(ORG);
    mockRlsQuery
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([projectRow({ is_org_shared: true })]);

    const response = await GET_PROJECT(detailRequest(SHARED_PROJECT), {
      params: Promise.resolve({ id: SHARED_PROJECT }),
    });
    expect(response.status).toBe(200);

    const body = (await response.json()) as { project: { id: string; isOrgShared: boolean } };
    expect(body.project.isOrgShared).toBe(true);

    expect(mockRlsQuery).toHaveBeenCalledTimes(2);
    expect(mockNeonQuery).not.toHaveBeenCalled();
    const [sharedSql, sharedParams] = mockRlsQuery.mock.calls[1]!;
    expect(sharedSql).toMatch(/p\.id = any\(\$3::uuid\[\]\)/i);
    expect(sharedSql).toMatch(/p\.organization_id is not distinct from \$4::uuid/i);
    expect((sharedParams as unknown[])[2]).toEqual([SHARED_PROJECT]);
  });

  it('404s for a project the organization does not share, even by exact uuid', async () => {
    mockResolveSharedProjectScope.mockResolvedValue({
      organizationId: ORG,
      projectIds: [SHARED_PROJECT],
      writableProjectIds: [],
    });
    mockResolveActiveOrganizationId.mockResolvedValue(ORG);
    mockRlsQuery.mockResolvedValue([]);
    mockNeonQuery.mockResolvedValue([]);

    const response = await GET_PROJECT(detailRequest(FOREIGN_PROJECT), {
      params: Promise.resolve({ id: FOREIGN_PROJECT }),
    });

    expect(response.status).toBe(404);
    const [, sharedParams] = mockRlsQuery.mock.calls[1]!;
    expect((sharedParams as unknown[])[0]).toBe(FOREIGN_PROJECT);
    expect((sharedParams as unknown[])[2]).toEqual([SHARED_PROJECT]);
  });

  it('does not issue a shared read at all when the caller shares nothing', async () => {
    mockRlsQuery.mockResolvedValue([]);

    await GET_PROJECT(detailRequest(FOREIGN_PROJECT), {
      params: Promise.resolve({ id: FOREIGN_PROJECT }),
    }).catch(() => undefined);

    expect(mockRlsQuery).toHaveBeenCalledTimes(1);
    expect(mockNeonQuery).not.toHaveBeenCalled();
  });
});

describe('the payload says which projects the caller may write', () => {
  function detailRequest(id: string): never {
    return new Request(`http://localhost:3000/api/projects/${id}`) as never;
  }

  it('marks a shared row shared and an owned row owned in the list body', async () => {
    mockResolveSharedProjectScope.mockResolvedValue({
      organizationId: ORG,
      projectIds: [SHARED_PROJECT],
      writableProjectIds: [],
    });
    mockResolveActiveOrganizationId.mockResolvedValue(ORG);
    mockRlsQuery.mockResolvedValue([
      projectRow({ is_org_shared: true }),
      projectRow({ id: OWNED_PROJECT, user_id: 'member-1', is_org_shared: false }),
    ]);

    const response = await LIST_PROJECTS(listRequest());
    const body = (await response.json()) as {
      projects: { id: string; isOrgShared: boolean }[];
    };

    expect(body.projects.find((p) => p.id === SHARED_PROJECT)?.isOrgShared).toBe(true);
    expect(body.projects.find((p) => p.id === OWNED_PROJECT)?.isOrgShared).toBe(false);
  });

  // Live defect 4 (PR 697): the project page reads the list, so a list without
  // the editor grant showed an editor the viewer's Sources with no Add or Remove.
  it('tells an editor row from a viewer row in the list body, as the detail does', async () => {
    const READ_ONLY_PROJECT = '77777777-7777-4777-8777-777777777777';
    mockResolveSharedProjectScope.mockResolvedValue({
      organizationId: ORG,
      projectIds: [SHARED_PROJECT, READ_ONLY_PROJECT],
      writableProjectIds: [SHARED_PROJECT],
    });
    mockResolveActiveOrganizationId.mockResolvedValue(ORG);
    // Answers as Postgres would: shared_access exists only if the statement
    // selects it, from the writable id set it binds.
    mockRlsQuery.mockImplementation(async (sql: string, params: unknown[]) => {
      const writable = /when p\.id = any\(\$(\d+)::uuid\[\]\) then 'write'/.exec(sql);
      return [
        projectRow(),
        projectRow({ id: READ_ONLY_PROJECT }),
        projectRow({ id: OWNED_PROJECT, user_id: 'member-1' }),
      ].map((row) => {
        const owned = row['user_id'] === params[0];
        const writableIds = writable ? (params[Number(writable[1]) - 1] as string[]) : [];
        return {
          ...row,
          is_org_shared: !owned,
          ...(writable
            ? {
                shared_access: owned
                  ? null
                  : writableIds.includes(String(row['id']))
                    ? 'write'
                    : 'read',
              }
            : {}),
        };
      });
    });

    const response = await LIST_PROJECTS(listRequest());
    const body = (await response.json()) as {
      projects: { id: string; sharedAccess: string | null }[];
    };
    const accessOf = (id: string) => body.projects.find((p) => p.id === id)?.sharedAccess;

    expect(response.status).toBe(200);
    expect(accessOf(SHARED_PROJECT)).toBe('write');
    expect(accessOf(READ_ONLY_PROJECT)).toBe('read');
    expect(accessOf(OWNED_PROJECT)).toBeNull();
  });

  it('marks the detail body shared when the row came from the shared read', async () => {
    mockResolveSharedProjectScope.mockResolvedValue({
      organizationId: ORG,
      projectIds: [SHARED_PROJECT],
      writableProjectIds: [],
    });
    mockResolveActiveOrganizationId.mockResolvedValue(ORG);
    mockRlsQuery
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([projectRow({ is_org_shared: true })]);

    const response = await GET_PROJECT(detailRequest(SHARED_PROJECT), {
      params: Promise.resolve({ id: SHARED_PROJECT }),
    });
    const body = (await response.json()) as {
      project: { isOrgShared: boolean; serverVersion: string };
    };

    expect(response.status).toBe(200);
    expect(body.project.isOrgShared).toBe(true);
    expect(body.project.serverVersion).toBe('7');
  });

  it('marks an owned detail body not shared', async () => {
    mockResolveActiveOrganizationId.mockResolvedValue(ORG);
    mockRlsQuery.mockResolvedValueOnce([projectRow({ id: OWNED_PROJECT, user_id: 'member-1' })]);

    const response = await GET_PROJECT(detailRequest(OWNED_PROJECT), {
      params: Promise.resolve({ id: OWNED_PROJECT }),
    });
    const body = (await response.json()) as { project: { isOrgShared: boolean } };

    expect(body.project.isOrgShared).toBe(false);
    expect(mockResolveSharedProjectScope).not.toHaveBeenCalled();
  });
});

type ImportedModule0 = typeof import('@/lib/services/active-workspace-service');
type ImportedModule1 = typeof import('@/lib/services/organization-permission-service');
