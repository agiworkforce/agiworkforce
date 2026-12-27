import { beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@/lib/services/org-entitlements');
type RequestContextCacheModule = typeof import('@/lib/server/request-context-cache');

vi.mock('server-only', () => ({}));

const { mockEntitlements, mockNeonQuery, mockCachedRead, mockCachedWrite } = vi.hoisted(() => ({
  mockEntitlements: vi.fn(),
  mockNeonQuery: vi.fn(),
  mockCachedRead: vi.fn(async () => undefined),
  mockCachedWrite: vi.fn(async () => undefined),
}));

vi.mock('@/lib/services/org-entitlements', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getOrganizationEntitlements: mockEntitlements,
}));

vi.mock('@/lib/server/request-context-cache', async (importOriginal) => ({
  ...(await importOriginal<RequestContextCacheModule>()),
  getCachedActiveOrganizationId: mockCachedRead,
  setCachedActiveOrganizationId: mockCachedWrite,
}));

vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: vi.fn(() => ({ query: (...args: unknown[]) => mockNeonQuery(...args) })),
}));

import {
  clearProjectMemberAccess,
  isOrgAdminRole,
  listReadableSharedProjectIds,
  listSharedProjects,
  listWritableSharedProjectIds,
  resolveProjectWriteAccess,
  requireOrgMember,
  requireSharingManager,
  resolveOrgMembership,
  resolveOrgMembershipForOrganization,
  resolveSharedProjectScope,
  setProjectMemberAccess,
  shareProject,
  unshareProject,
} from '../org-sharing-service';

const ORG = '11111111-1111-4111-8111-111111111111';
const OTHER_ORG = '22222222-2222-4222-8222-222222222222';
const PROJECT = '33333333-3333-4333-8333-333333333333';

interface Issued {
  sql: string;
  params: unknown[];
}

function makeDb(handler: (sql: string, params: unknown[]) => unknown[]) {
  const issued: Issued[] = [];
  const db = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      issued.push({ sql, params });
      return handler(sql, params);
    }),
    execute: vi.fn(),
    transaction: vi.fn(),
    withUser: vi.fn(),
    withOrg: vi.fn(),
    dispose: vi.fn(),
  };
  return { db: db as never, issued };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockEntitlements.mockResolvedValue({
    organizationId: ORG,
    plan: 'team',
    sharedProjectLimit: 25,
    sharedConnectorLimit: 25,
  });
  mockNeonQuery.mockResolvedValue([{ permissions: ['content.read', 'content.share'] }]);
});

describe('role gates fail closed', () => {
  it('treats only owner and admin as sharing administrators', () => {
    expect(isOrgAdminRole('owner')).toBe(true);
    expect(isOrgAdminRole('admin')).toBe(true);
    expect(isOrgAdminRole('member')).toBe(false);
    expect(isOrgAdminRole('viewer')).toBe(false);
  });

  it('rejects a missing membership with 403, never a 404 that leaks existence', async () => {
    await expect(requireSharingManager(null, 'user-1')).rejects.toThrowError(/not a member/i);
    expect(() => requireOrgMember(null)).toThrowError(/not a member/i);
    mockNeonQuery.mockResolvedValueOnce([{ permissions: ['content.read', 'content.share'] }]);
    await expect(
      requireSharingManager({ organizationId: ORG, role: 'member' }, 'user-1'),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('admits whoever holds sharing.manage, including through a custom role', async () => {
    mockNeonQuery.mockResolvedValueOnce([{ permissions: ['content.read', 'sharing.manage'] }]);
    await expect(
      requireSharingManager({ organizationId: ORG, role: 'member' }, 'user-1'),
    ).resolves.toEqual({ organizationId: ORG, role: 'member' });
    const [sql, params] = mockNeonQuery.mock.calls.at(-1) as [string, unknown[]];
    expect(sql).toContain('organization_member_permissions');
    expect(params).toEqual([ORG, 'user-1']);
  });
});

describe('resolveOrgMembershipForOrganization', () => {
  it('binds only the requested organization, authenticated subject and active status', async () => {
    const { db, issued } = makeDb((sql, params) => {
      expect(sql).not.toMatch(/user_settings/i);
      expect(sql).toMatch(/from public\.organization_members/i);
      expect(sql).toMatch(/where organization_id = \$1 and user_id = \$2/i);
      expect(sql).toMatch(/and status = 'active'/i);
      expect(params).toEqual([OTHER_ORG, 'user-1']);
      return [{ organization_id: OTHER_ORG, role: 'admin' }];
    });
    expect(await resolveOrgMembershipForOrganization(db, 'user-1', OTHER_ORG)).toEqual({
      organizationId: OTHER_ORG,
      role: 'admin',
    });
    expect(issued).toHaveLength(1);
    expect(mockNeonQuery).not.toHaveBeenCalled();
    expect(mockCachedRead).not.toHaveBeenCalled();
    expect(mockCachedWrite).not.toHaveBeenCalled();
  });

  it('keeps Personal null without any membership or saved-selection query', async () => {
    const { db, issued } = makeDb(() => {
      throw new Error('Personal scope must not query');
    });
    expect(await resolveOrgMembershipForOrganization(db, 'user-1', null)).toBeNull();
    expect(issued).toHaveLength(0);
    expect(mockNeonQuery).not.toHaveBeenCalled();
    expect(mockCachedRead).not.toHaveBeenCalled();
    expect(mockCachedWrite).not.toHaveBeenCalled();
  });

  it.each(['missing', 'inactive'])(
    'refuses a %s membership excluded by the active predicate',
    async () => {
      const { db, issued } = makeDb((sql, params) => {
        expect(sql).toMatch(/and status = 'active'/i);
        expect(params).toEqual([OTHER_ORG, 'user-1']);
        return [];
      });
      expect(await resolveOrgMembershipForOrganization(db, 'user-1', OTHER_ORG)).toBeNull();
      expect(issued).toHaveLength(1);
    },
  );

  it('refuses a returned row for a different organization', async () => {
    const { db } = makeDb(() => [{ organization_id: ORG, role: 'owner' }]);
    expect(await resolveOrgMembershipForOrganization(db, 'user-1', OTHER_ORG)).toBeNull();
  });

  it('propagates database failures without falling back to saved scope', async () => {
    const failure = new Error('membership read failed');
    const { db, issued } = makeDb(() => {
      throw failure;
    });
    await expect(resolveOrgMembershipForOrganization(db, 'user-1', OTHER_ORG)).rejects.toBe(
      failure,
    );
    expect(issued).toHaveLength(1);
  });
});

describe('resolveOrgMembership saved-selection wrapper', () => {
  it('resolves the saved selection then uses the same explicit membership predicate', async () => {
    const { db, issued } = makeDb((sql, params) => {
      if (/from public\.user_settings/i.test(sql)) {
        expect(params).toEqual(['user-1']);
        return [{ organization_id: ORG }];
      }
      expect(sql).toMatch(/from public\.organization_members/i);
      expect(sql).toMatch(/where organization_id = \$1 and user_id = \$2/i);
      expect(sql).toMatch(/and status = 'active'/i);
      expect(params).toEqual([ORG, 'user-1']);
      return [{ organization_id: ORG, role: 'admin' }];
    });
    expect(await resolveOrgMembership(db, 'user-1')).toEqual({
      organizationId: ORG,
      role: 'admin',
    });
    expect(issued).toHaveLength(2);
    expect(issued[0]!.sql).toMatch(/join public\.organization_members/i);
  });

  it('returns null when the saved selection resolves Personal', async () => {
    const { db, issued } = makeDb((sql) => {
      expect(sql).toMatch(/from public\.user_settings/i);
      return [];
    });
    expect(await resolveOrgMembership(db, 'user-1')).toBeNull();
    expect(issued).toHaveLength(1);
  });
});

describe('listSharedProjects', () => {
  it('reads the cross-member share list through the bypass connection, not the caller-scoped one', async () => {
    mockNeonQuery.mockResolvedValue([
      {
        organization_id: ORG,
        project_id: PROJECT,
        shared_by_user_id: 'admin-1',
        default_access: 'read',
        created_at: '2026-01-01T00:00:00.000Z',
        name: 'Roadmap',
        user_id: 'owner-1',
      },
    ]);
    const { db, issued } = makeDb(() => [
      { project_id: PROJECT, user_id: 'member-2', access: 'none' },
    ]);

    const shared = await listSharedProjects(db, ORG);

    expect(shared).toHaveLength(1);
    expect(shared[0]).toMatchObject({
      projectId: PROJECT,
      organizationId: ORG,
      name: 'Roadmap',
      ownerUserId: 'owner-1',
      memberGrants: [{ userId: 'member-2', access: 'none' }],
    });
    expect(issued.every(({ sql }) => !/organization_shared_projects/i.test(sql))).toBe(true);
  });

  it('binds the organization on both the share read and the grant read', async () => {
    mockNeonQuery.mockResolvedValue([
      {
        organization_id: ORG,
        project_id: PROJECT,
        shared_by_user_id: 'admin-1',
        default_access: 'read',
        created_at: '2026-01-01T00:00:00.000Z',
        name: 'Roadmap',
        user_id: 'owner-1',
      },
    ]);
    const { db, issued } = makeDb(() => [
      { project_id: PROJECT, user_id: 'member-2', access: 'none' },
    ]);

    await listSharedProjects(db, ORG);

    const [sharesSql, sharesParams] = mockNeonQuery.mock.calls[0]!;
    expect(sharesSql).toMatch(/organization_id = \$1/i);
    expect((sharesParams as unknown[])[0]).toBe(ORG);
    for (const { sql, params } of issued) {
      expect(sql).toMatch(/organization_id = \$1/i);
      expect(params[0]).toBe(ORG);
    }
  });

  it('skips the grant read entirely when nothing is shared', async () => {
    mockNeonQuery.mockResolvedValue([]);
    const { db, issued } = makeDb(() => []);
    expect(await listSharedProjects(db, ORG)).toEqual([]);
    expect(issued).toHaveLength(0);
    expect(mockNeonQuery).toHaveBeenCalledTimes(1);
  });

  it('hides soft-deleted projects so a deleted project cannot linger in the org view', async () => {
    mockNeonQuery.mockResolvedValue([]);
    const { db } = makeDb(() => []);
    await listSharedProjects(db, ORG);
    expect(String(mockNeonQuery.mock.calls[0]![0])).toMatch(/p\.deleted_at is null/i);
  });
});

describe('listReadableSharedProjectIds', () => {
  it('excludes a project the member is denied, by their grant or the share default', async () => {
    const { db, issued } = makeDb(() => [{ project_id: PROJECT }]);
    const ids = await listReadableSharedProjectIds(db, ORG, 'member-1');
    expect(ids).toEqual([PROJECT]);
    expect(issued[0]!.sql).toMatch(/organization_project_access/);
    expect(issued[0]!.sql).toMatch(/s\.default_access\s*\)\s*<> 'none'/);
    expect(issued[0]!.params).toEqual([ORG, 'member-1']);
  });
});

describe('listWritableSharedProjectIds', () => {
  it('counts only an explicit per-member write grant, never the share default', async () => {
    const { db, issued } = makeDb(() => [{ project_id: PROJECT }]);

    expect(await listWritableSharedProjectIds(db, ORG, 'member-1')).toEqual([PROJECT]);
    expect(issued[0]!.sql).toMatch(/a\.access = 'write'/);
    expect(issued[0]!.sql).not.toMatch(/default_access/);
    expect(issued[0]!.params).toEqual([ORG, 'member-1']);
  });
});

describe('resolveSharedProjectScope', () => {
  it.each([
    ['member', true, ['content.read', 'content.share'], [PROJECT]],
    ['member', false, ['content.read', 'content.share'], []],
    ['viewer', true, ['content.read'], []],
  ] as const)(
    'uses captured organization B rather than saved A for %s with explicit write %s',
    async (role, explicitWrite, permissions, writableProjectIds) => {
      mockNeonQuery.mockResolvedValue([{ permissions: [...permissions] }]);
      const { db, issued } = makeDb((sql, params) => {
        if (/user_settings/i.test(sql)) return [{ organization_id: ORG }];
        expect(params).toEqual([OTHER_ORG, 'member-1']);
        if (/from public\.organization_members/i.test(sql)) {
          expect(sql).toMatch(/where organization_id = \$1 and user_id = \$2/i);
          expect(sql).toMatch(/and status = 'active'/i);
          return [{ organization_id: OTHER_ORG, role }];
        }
        expect(sql).toMatch(/where s\.organization_id = \$1/i);
        if (/a\.access = 'write'/.test(sql)) {
          return explicitWrite ? [{ project_id: PROJECT }] : [];
        }
        expect(sql).toMatch(/\) <> 'none'/);
        return [{ project_id: PROJECT }];
      });

      expect(await resolveSharedProjectScope(db, 'member-1', OTHER_ORG)).toEqual({
        organizationId: OTHER_ORG,
        projectIds: [PROJECT],
        writableProjectIds: [...writableProjectIds],
      });
      expect(issued).toHaveLength(3);
      expect(issued.every(({ sql }) => !/user_settings/i.test(sql))).toBe(true);
      expect(mockCachedRead).not.toHaveBeenCalled();
      expect(mockCachedWrite).not.toHaveBeenCalled();
      if (explicitWrite) {
        expect(mockNeonQuery).toHaveBeenCalledWith(
          expect.stringContaining('organization_member_permissions'),
          [OTHER_ORG, 'member-1'],
        );
      } else {
        expect(mockNeonQuery).not.toHaveBeenCalled();
      }
    },
  );

  it('keeps captured Personal empty even when the saved selection is A', async () => {
    const { db, issued } = makeDb(() => [{ organization_id: ORG, role: 'owner' }]);
    expect(await resolveSharedProjectScope(db, 'member-1', null)).toBeNull();
    expect(issued).toHaveLength(0);
    expect(mockCachedRead).not.toHaveBeenCalled();
    expect(mockCachedWrite).not.toHaveBeenCalled();
    expect(mockNeonQuery).not.toHaveBeenCalled();
  });

  it.each(['missing', 'inactive', 'mismatched'])(
    'refuses %s captured membership without saved-selection fallback',
    async (state) => {
      const { db, issued } = makeDb((sql, params) => {
        expect(sql).toMatch(/from public\.organization_members/i);
        expect(sql).not.toMatch(/user_settings/i);
        expect(sql).toMatch(/and status = 'active'/i);
        expect(params).toEqual([OTHER_ORG, 'member-1']);
        return state === 'mismatched' ? [{ organization_id: ORG, role: 'owner' }] : [];
      });
      expect(await resolveSharedProjectScope(db, 'member-1', OTHER_ORG)).toBeNull();
      expect(issued).toHaveLength(1);
      expect(mockCachedRead).not.toHaveBeenCalled();
      expect(mockCachedWrite).not.toHaveBeenCalled();
      expect(mockNeonQuery).not.toHaveBeenCalled();
    },
  );

  it('propagates an exact membership error without consulting saved selection', async () => {
    const failure = new Error('captured membership unavailable');
    const { db, issued } = makeDb((sql, params) => {
      expect(sql).toMatch(/from public\.organization_members/i);
      expect(sql).not.toMatch(/user_settings/i);
      expect(params).toEqual([OTHER_ORG, 'member-1']);
      throw failure;
    });
    await expect(resolveSharedProjectScope(db, 'member-1', OTHER_ORG)).rejects.toBe(failure);
    expect(issued).toHaveLength(1);
    expect(mockCachedRead).not.toHaveBeenCalled();
    expect(mockCachedWrite).not.toHaveBeenCalled();
    expect(mockNeonQuery).not.toHaveBeenCalled();
  });

  it('stops after an empty readable set in the captured organization', async () => {
    const { db, issued } = makeDb((sql, params) => {
      expect(params).toEqual([OTHER_ORG, 'member-1']);
      expect(sql).not.toMatch(/user_settings/i);
      if (/from public\.organization_members/i.test(sql)) {
        expect(sql).toMatch(/where organization_id = \$1 and user_id = \$2/i);
        expect(sql).toMatch(/and status = 'active'/i);
        return [{ organization_id: OTHER_ORG, role: 'member' }];
      }
      expect(sql).toMatch(/from public\.organization_shared_projects s/i);
      expect(sql).toMatch(/where s\.organization_id = \$1/i);
      expect(sql).toMatch(/\) <> 'none'/);
      expect(sql).not.toMatch(/a\.access = 'write'/);
      return [];
    });

    expect(await resolveSharedProjectScope(db, 'member-1', OTHER_ORG)).toBeNull();
    expect(issued).toHaveLength(2);
    expect(mockNeonQuery).not.toHaveBeenCalled();
    expect(mockCachedRead).not.toHaveBeenCalled();
    expect(mockCachedWrite).not.toHaveBeenCalled();
  });

  it('returns the caller’s org, readable ids and the subset they may edit', async () => {
    const { db } = makeDb((sql) => {
      if (/organization_members/i.test(sql)) return [{ organization_id: ORG, role: 'member' }];
      return /a\.access = 'write'/.test(sql) ? [] : [{ project_id: PROJECT }];
    });
    expect(await resolveSharedProjectScope(db, 'member-1', ORG)).toEqual({
      organizationId: ORG,
      projectIds: [PROJECT],
      writableProjectIds: [],
    });
  });

  it('carries the editor grant through', async () => {
    const { db } = makeDb((sql) =>
      /organization_members/i.test(sql)
        ? [{ organization_id: ORG, role: 'member' }]
        : [{ project_id: PROJECT }],
    );
    expect((await resolveSharedProjectScope(db, 'member-1', ORG))?.writableProjectIds).toEqual([
      PROJECT,
    ]);
  });
});

describe('a Viewer is read-only on shared projects', () => {
  const viewerPermissions = [{ permissions: ['content.read'] }];

  it('drops an edit grant a member kept after being moved to Viewer', async () => {
    mockNeonQuery.mockResolvedValue(viewerPermissions);
    const { db } = makeDb((sql) => {
      if (/from user_projects/i.test(sql)) return [];
      if (/organization_members/i.test(sql)) return [{ organization_id: ORG, role: 'viewer' }];
      return [{ project_id: PROJECT }];
    });

    expect(
      await resolveProjectWriteAccess(db, {
        projectId: PROJECT,
        userId: 'viewer-1',
        organizationId: ORG,
      }),
    ).toBeNull();
    expect((await resolveSharedProjectScope(db, 'viewer-1', ORG))?.writableProjectIds).toEqual([]);
    const [sql, params] = mockNeonQuery.mock.calls.at(-1) as [string, unknown[]];
    expect(sql).toContain('organization_member_permissions');
    expect(params).toEqual([ORG, 'viewer-1']);
  });

  it('still lets a Viewer open what is shared with them', async () => {
    mockNeonQuery.mockResolvedValue(viewerPermissions);
    const { db } = makeDb((sql) => {
      if (/organization_members/i.test(sql)) return [{ organization_id: ORG, role: 'viewer' }];
      return [{ project_id: PROJECT }];
    });

    expect((await resolveSharedProjectScope(db, 'viewer-1', ORG))?.projectIds).toEqual([PROJECT]);
  });

  it('refuses to give a Viewer edit access, and says how to change it', async () => {
    mockNeonQuery.mockResolvedValue(viewerPermissions);
    const { db, issued } = makeDb(() => [{ user_id: 'viewer-1', access: 'write' }]);

    await expect(
      setProjectMemberAccess(db, {
        organizationId: ORG,
        projectId: PROJECT,
        targetUserId: 'viewer-1',
        access: 'write',
        grantedByUserId: 'admin-1',
      }),
    ).rejects.toMatchObject({ statusCode: 403, message: expect.stringMatching(/Viewer/) });
    expect(issued).toHaveLength(0);
  });

  it('still lets a Viewer be given read access', async () => {
    mockNeonQuery.mockResolvedValue(viewerPermissions);
    const { db } = makeDb(() => [{ user_id: 'viewer-1', access: 'read' }]);

    await expect(
      setProjectMemberAccess(db, {
        organizationId: ORG,
        projectId: PROJECT,
        targetUserId: 'viewer-1',
        access: 'read',
        grantedByUserId: 'admin-1',
      }),
    ).resolves.toEqual({ userId: 'viewer-1', access: 'read' });
  });
});

describe('resolveProjectWriteAccess', () => {
  it.each([null, OTHER_ORG])('preserves the owner path in workspace %s', async (organizationId) => {
    const { db, issued } = makeDb((sql, params) => {
      expect(sql).toMatch(/from user_projects/i);
      expect(sql).toMatch(/user_id = \$2/i);
      expect(sql).toMatch(/organization_id is not distinct from \$3::uuid/i);
      expect(sql).toMatch(/deleted_at is null/i);
      expect(params).toEqual([PROJECT, 'owner-1', organizationId]);
      return [{ id: PROJECT }];
    });
    expect(
      await resolveProjectWriteAccess(db, {
        projectId: PROJECT,
        userId: 'owner-1',
        organizationId,
      }),
    ).toBe('owner');
    expect(issued).toHaveLength(1);
    expect(mockCachedRead).not.toHaveBeenCalled();
    expect(mockCachedWrite).not.toHaveBeenCalled();
    expect(mockNeonQuery).not.toHaveBeenCalled();
  });

  it('keeps a non-owner Personal request out of organization grants', async () => {
    const { db, issued } = makeDb(() => []);
    expect(
      await resolveProjectWriteAccess(db, {
        projectId: PROJECT,
        userId: 'member-1',
        organizationId: null,
      }),
    ).toBeNull();
    expect(issued).toHaveLength(1);
    expect(mockCachedRead).not.toHaveBeenCalled();
    expect(mockNeonQuery).not.toHaveBeenCalled();
  });

  it('calls the row’s own user the owner', async () => {
    const { db } = makeDb(() => [{ id: PROJECT }]);

    expect(
      await resolveProjectWriteAccess(db, {
        projectId: PROJECT,
        userId: 'owner-1',
        organizationId: ORG,
      }),
    ).toBe('owner');
  });

  it('calls a member holding a write grant an editor', async () => {
    const { db, issued } = makeDb((sql, params) => {
      if (/user_settings/i.test(sql)) return [{ organization_id: ORG }];
      if (/from user_projects/i.test(sql)) {
        expect(params).toEqual([PROJECT, 'member-1', OTHER_ORG]);
        return [];
      }
      expect(params).toEqual([OTHER_ORG, 'member-1']);
      if (/organization_members/i.test(sql))
        return [{ organization_id: OTHER_ORG, role: 'member' }];
      return [{ project_id: PROJECT }];
    });

    expect(
      await resolveProjectWriteAccess(db, {
        projectId: PROJECT,
        userId: 'member-1',
        organizationId: OTHER_ORG,
      }),
    ).toBe('editor');
    expect(issued).toHaveLength(4);
    expect(issued.every(({ sql }) => !/user_settings/i.test(sql))).toBe(true);
    expect(mockCachedRead).not.toHaveBeenCalled();
    expect(mockCachedWrite).not.toHaveBeenCalled();
    expect(mockNeonQuery).toHaveBeenCalledWith(
      expect.stringContaining('organization_member_permissions'),
      [OTHER_ORG, 'member-1'],
    );
  });

  it('refuses a reader on a shared project', async () => {
    const { db } = makeDb((sql) => {
      if (/from user_projects/i.test(sql)) return [];
      if (/organization_members/i.test(sql)) return [{ organization_id: ORG, role: 'member' }];
      return /a\.access = 'write'/.test(sql) ? [] : [{ project_id: PROJECT }];
    });

    expect(
      await resolveProjectWriteAccess(db, {
        projectId: PROJECT,
        userId: 'member-1',
        organizationId: ORG,
      }),
    ).toBeNull();
  });

  it('refuses an editor grant issued in a different organization', async () => {
    const { db } = makeDb((sql) => {
      if (/from user_projects/i.test(sql)) return [];
      if (/organization_members/i.test(sql))
        return [{ organization_id: OTHER_ORG, role: 'member' }];
      return [{ project_id: PROJECT }];
    });

    expect(
      await resolveProjectWriteAccess(db, {
        projectId: PROJECT,
        userId: 'member-1',
        organizationId: ORG,
      }),
    ).toBeNull();
  });
});

describe('resolveSharedProjectScope failure modes', () => {
  it('returns null for a user in no organization, so project reads stay personal', async () => {
    const { db } = makeDb(() => []);
    expect(await resolveSharedProjectScope(db, 'solo-user', null)).toBeNull();
  });

  it('surfaces a missing sharing table instead of reading it as no shared scope', async () => {
    const db = {
      query: vi.fn(async (sql: string) => {
        if (/from public\.organization_members/i.test(sql)) {
          return [{ organization_id: ORG, role: 'member' }];
        }
        const error: Error & { code?: string } = new Error(
          'relation "organization_shared_projects" does not exist',
        );
        error.code = '42P01';
        throw error;
      }),
    } as never;
    await expect(resolveSharedProjectScope(db, 'user-1', ORG)).rejects.toMatchObject({
      code: '42P01',
    });
  });

  it('re-throws a real database failure instead of silently widening scope', async () => {
    const db = {
      query: vi.fn(async () => {
        throw new Error('connection terminated');
      }),
    } as never;
    await expect(resolveSharedProjectScope(db, 'user-1', ORG)).rejects.toThrow(
      /connection terminated/,
    );
  });
});

describe('shareProject', () => {
  it('shares only a project the ACTOR owns, and enforces the ceiling in the database', async () => {
    const { db, issued } = makeDb(() => [
      {
        organization_id: ORG,
        project_id: PROJECT,
        shared_by_user_id: 'admin-1',
        default_access: 'read',
        created_at: '2026-01-01T00:00:00.000Z',
        name: 'Roadmap',
        user_id: 'admin-1',
      },
    ]);

    const shared = await shareProject(db, {
      organizationId: ORG,
      projectId: PROJECT,
      actorUserId: 'admin-1',
      defaultAccess: 'read',
    });

    expect(shared.projectId).toBe(PROJECT);
    const { sql, params } = issued[0]!;
    expect(sql).toMatch(/from public\.user_projects\s+where id = \$2\s+and user_id = \$3/i);
    expect(sql).toMatch(/public\.assert_org_resource_limit\('org_shared_projects', \$1, \$5\)/i);
    expect(params).toEqual([ORG, PROJECT, 'admin-1', 'read', 25]);
  });

  it('never shares a project that belongs to another organization into this one', async () => {
    const { db, issued } = makeDb(() => []);

    await expect(
      shareProject(db, {
        organizationId: ORG,
        projectId: PROJECT,
        actorUserId: 'admin-1',
        defaultAccess: 'read',
      }),
    ).rejects.toMatchObject({ statusCode: 404 });

    const { sql, params } = issued[0]!;
    expect(sql).toMatch(
      /where id = \$2\s+and user_id = \$3\s+and \(organization_id is null or organization_id = \$1\)/i,
    );
    expect(params[0]).toBe(ORG);
  });

  it('answers 404 when the project is not the actor’s, never a silent success', async () => {
    const { db } = makeDb(() => []);
    await expect(
      shareProject(db, {
        organizationId: ORG,
        projectId: PROJECT,
        actorUserId: 'admin-1',
        defaultAccess: 'read',
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('maps the ceiling violation to 409, not 500', async () => {
    const db = {
      query: vi.fn(async () => {
        const error: Error & { code?: string } = new Error('org_resource_limit_reached');
        error.code = 'P0001';
        throw error;
      }),
    } as never;

    await expect(
      shareProject(db, {
        organizationId: ORG,
        projectId: PROJECT,
        actorUserId: 'admin-1',
        defaultAccess: 'read',
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('refuses before touching the database when the org plan includes no shared projects', async () => {
    mockEntitlements.mockResolvedValue({
      organizationId: ORG,
      plan: 'free',
      sharedProjectLimit: 0,
      sharedConnectorLimit: 0,
    });
    const { db, issued } = makeDb(() => []);
    await expect(
      shareProject(db, {
        organizationId: ORG,
        projectId: PROJECT,
        actorUserId: 'admin-1',
        defaultAccess: 'read',
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(issued).toHaveLength(0);
  });
});

describe('unshareProject / member access', () => {
  it('deletes only within the caller’s organization', async () => {
    const { db, issued } = makeDb(() => [{ project_id: PROJECT }]);
    expect(await unshareProject(db, ORG, PROJECT)).toBe(true);
    expect(issued[0]!.sql).toMatch(/where organization_id = \$1\s+and project_id = \$2/i);
    expect(issued[0]!.params).toEqual([ORG, PROJECT]);
  });

  it('reports a miss rather than pretending the un-share happened', async () => {
    const { db } = makeDb(() => []);
    expect(await unshareProject(db, OTHER_ORG, PROJECT)).toBe(false);
  });

  it('upserts a per-member grant bound to the caller’s organization', async () => {
    const { db, issued } = makeDb(() => [{ user_id: 'member-2', access: 'none' }]);
    const grant = await setProjectMemberAccess(db, {
      organizationId: ORG,
      projectId: PROJECT,
      targetUserId: 'member-2',
      access: 'none',
      grantedByUserId: 'admin-1',
    });
    expect(grant).toEqual({ userId: 'member-2', access: 'none' });
    expect(issued[0]!.params).toEqual([ORG, PROJECT, 'member-2', 'none', 'admin-1']);
    expect(issued[0]!.sql).toMatch(
      /on conflict \(organization_id, project_id, user_id\) do update/i,
    );
  });

  it('404s when the FK refuses, the project is not shared, or the target is not a member', async () => {
    const { db } = makeDb(() => []);
    await expect(
      setProjectMemberAccess(db, {
        organizationId: ORG,
        projectId: PROJECT,
        targetUserId: 'stranger',
        access: 'read',
        grantedByUserId: 'admin-1',
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('clears an override so the member falls back to the share default', async () => {
    const { db, issued } = makeDb(() => [{ user_id: 'member-2' }]);
    expect(await clearProjectMemberAccess(db, ORG, PROJECT, 'member-2')).toBe(true);
    expect(issued[0]!.sql).toMatch(
      /where organization_id = \$1\s+and project_id = \$2\s+and user_id = \$3/i,
    );
    expect(issued[0]!.params).toEqual([ORG, PROJECT, 'member-2']);
  });
});
