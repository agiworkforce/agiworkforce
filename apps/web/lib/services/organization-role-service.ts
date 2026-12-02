import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  BUILT_IN_ORGANIZATION_ROLES,
  isGrantableOrganizationPermission,
  missingOrganizationPermissions,
  type BuiltInOrganizationRoleKey,
  type OrganizationPermission,
} from '@agiworkforce/types';
import { createError } from '@/lib/errors';
import { reportRefusedRoleGrant } from '@/lib/services/role-grant-escalation-alert';

export interface OrganizationRoleSummary {
  id: string;
  key: string;
  name: string;
  description: string | null;
  builtIn: boolean;
  assignable: boolean;
  permissions: OrganizationPermission[];
  memberCount: number;
  groupCount: number;
  version: number;
}

interface RoleRow {
  id: string;
  organization_id: string | null;
  key: string;
  name: string;
  description: string | null;
  permissions: string[] | null;
  version: number | string | null;
  member_count: number | string | null;
  group_count: number | string | null;
}

const MAX_CUSTOM_ROLES = 50;

function toCount(value: number | string | null | undefined): number {
  const parsed = typeof value === 'string' ? Number.parseInt(value, 10) : (value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatRole(row: RoleRow): OrganizationRoleSummary {
  const builtIn = row.organization_id === null;
  const builtInDefinition = builtIn
    ? BUILT_IN_ORGANIZATION_ROLES[row.key as BuiltInOrganizationRoleKey]
    : undefined;
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    description: row.description,
    builtIn,
    assignable: builtIn ? Boolean(builtInDefinition?.assignable) : true,
    permissions: (row.permissions ?? []).filter(
      (permission): permission is OrganizationPermission =>
        builtIn || isGrantableOrganizationPermission(permission),
    ),
    memberCount: toCount(row.member_count),
    groupCount: toCount(row.group_count),
    version: toCount(row.version),
  };
}

export async function listOrganizationRoles(
  db: DatabaseAdapter,
  organizationId: string,
): Promise<OrganizationRoleSummary[]> {
  const rows = await db.query<RoleRow>(
    `select r.id, r.organization_id, r.key, r.name, r.description, r.permissions, r.version,
            (select count(*) from public.organization_member_roles mr
              where mr.organization_id = $1 and mr.role_id = r.id) as member_count,
            (select count(*) from public.organization_group_roles gr
              where gr.organization_id = $1 and gr.role_id = r.id) as group_count
       from public.organization_roles r
      where r.organization_id is null or r.organization_id = $1
      order by r.organization_id nulls first, r.name asc`,
    [organizationId],
  );
  return rows.map(formatRole);
}

export function assertPermissionsWithinActor(
  requested: readonly string[],
  actorPermissions: ReadonlySet<string>,
): void {
  const ungrantable = requested.filter(
    (permission) => !isGrantableOrganizationPermission(permission),
  );
  if (ungrantable.length > 0) {
    throw createError
      .validation(
        `Only the Primary Owner can hold ${ungrantable.join(', ')}, so no role can carry it.`,
      )
      .asUserSafe();
  }
  const missing = missingOrganizationPermissions(actorPermissions, requested);
  if (missing.length > 0) {
    throw createError
      .forbidden(`You cannot grant permissions you do not hold yourself: ${missing.join(', ')}.`)
      .asUserSafe();
  }
}

function roleKeyFromName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `custom_${slug || 'role'}`;
}

export interface CustomRoleInput {
  organizationId: string;
  name: string;
  description: string | null;
  permissions: readonly string[];
  actorUserId: string;
  actorPermissions: ReadonlySet<string>;
}

export async function createCustomRole(
  db: DatabaseAdapter,
  input: CustomRoleInput,
): Promise<OrganizationRoleSummary> {
  const permissions = [...new Set(input.permissions)].sort();
  assertPermissionsWithinActor(permissions, input.actorPermissions);

  const [countRow] = await db.query<{ count: number | string }>(
    `select count(*) as count from public.organization_roles where organization_id = $1`,
    [input.organizationId],
  );
  if (toCount(countRow?.count) >= MAX_CUSTOM_ROLES) {
    throw createError
      .conflict(`A workspace can define at most ${MAX_CUSTOM_ROLES} custom roles.`)
      .asUserSafe();
  }

  try {
    const [row] = await db.query<RoleRow>(
      `insert into public.organization_roles
         (organization_id, key, name, description, permissions, created_by)
       values ($1, $2, $3, $4, $5::text[], $6)
       returning id, organization_id, key, name, description, permissions, version,
                 0 as member_count, 0 as group_count`,
      [
        input.organizationId,
        roleKeyFromName(input.name),
        input.name,
        input.description,
        permissions,
        input.actorUserId,
      ],
    );
    if (!row) throw new Error('organization_roles insert returned no row');
    return formatRole(row);
  } catch (error) {
    if ((error as { code?: string } | null)?.code === '23505') {
      throw createError.conflict('A role with that name already exists.').asUserSafe();
    }
    throw error;
  }
}

async function readCustomRole(
  db: DatabaseAdapter,
  organizationId: string,
  roleId: string,
): Promise<RoleRow> {
  const [row] = await db.query<RoleRow>(
    `select id, organization_id, key, name, description, permissions, version,
            (select count(*) from public.organization_member_roles mr
              where mr.organization_id = $2 and mr.role_id = organization_roles.id) as member_count,
            (select count(*) from public.organization_group_roles gr
              where gr.organization_id = $2 and gr.role_id = organization_roles.id) as group_count
       from public.organization_roles
      where id = $1 and organization_id = $2
      limit 1`,
    [roleId, organizationId],
  );
  if (!row) {
    throw createError.notFound('Custom role not found in this workspace.').asUserSafe();
  }
  return row;
}

function assertRoleVersion(row: RoleRow, expected: number | null | undefined): void {
  if (expected === null || expected === undefined) return;
  if (toCount(row.version) === expected) return;
  throw createError
    .conflict(
      `Another administrator changed the ${row.name} role while you were editing. Reload and reapply your change.`,
    )
    .asUserSafe();
}

export async function updateCustomRole(
  db: DatabaseAdapter,
  input: CustomRoleInput & {
    roleId: string;
    expectedVersion?: number | null;
    /**
     * Runs once the actor is known to be allowed to make this edit and before it is
     * written, with the permissions the role holds now, the ones it will hold and how many
     * members and groups hold it. A throw abandons the edit.
     */
    authorizeChange?: (change: {
      currentPermissions: readonly string[];
      nextPermissions: readonly string[];
      holders: number;
    }) => Promise<void>;
  },
): Promise<OrganizationRoleSummary> {
  const existing = await readCustomRole(db, input.organizationId, input.roleId);
  assertRoleVersion(existing, input.expectedVersion);
  const permissions = [...new Set(input.permissions)].sort();
  assertPermissionsWithinActor(
    [...new Set([...(existing.permissions ?? []), ...permissions])],
    input.actorPermissions,
  );
  await input.authorizeChange?.({
    currentPermissions: existing.permissions ?? [],
    nextPermissions: permissions,
    holders: toCount(existing.member_count) + toCount(existing.group_count),
  });

  const [row] = await db.query<RoleRow>(
    `update public.organization_roles
        set name = $3, description = $4, permissions = $5::text[], version = version + 1
      where id = $1 and organization_id = $2 and version = $6
      returning id, organization_id, key, name, description, permissions, version,
                0 as member_count, 0 as group_count`,
    [
      input.roleId,
      input.organizationId,
      input.name,
      input.description,
      permissions,
      toCount(existing.version),
    ],
  );
  if (!row) {
    throw createError
      .conflict(`The ${existing.name} role changed while this write was in flight.`)
      .asUserSafe();
  }
  return formatRole(row);
}

export async function deleteCustomRole(
  db: DatabaseAdapter,
  input: {
    organizationId: string;
    roleId: string;
    actorPermissions: ReadonlySet<string>;
    reassignToRoleId?: string | null;
    expectedVersion?: number | null;
    /**
     * Runs once the actor is known to be allowed to delete the role and before anything
     * is written, with what the role holds, what its holders keep through the replacement
     * and how many members and groups hold it. A throw abandons the delete.
     */
    authorizeChange?: (change: {
      permissions: readonly string[];
      replacementPermissions: readonly string[];
      holders: number;
    }) => Promise<void>;
  },
): Promise<{ reassignedMembers: number; reassignedGroups: number }> {
  const existing = await readCustomRole(db, input.organizationId, input.roleId);
  assertRoleVersion(existing, input.expectedVersion);
  assertPermissionsWithinActor(existing.permissions ?? [], input.actorPermissions);

  const held = toCount(existing.member_count) + toCount(existing.group_count);
  const replacementId = input.reassignToRoleId ?? null;

  if (held > 0 && replacementId === null) {
    throw createError
      .conflict(
        `${existing.name} is still held by ${toCount(existing.member_count)} member(s) and ${toCount(existing.group_count)} group(s). Move them to another role, or remove the role from them, before deleting it.`,
      )
      .asUserSafe();
  }
  if (replacementId === input.roleId) {
    throw createError.validation('A role cannot be reassigned to itself.').asUserSafe();
  }

  return db.transaction(async (tx) => {
    let reassignedMembers = 0;
    let reassignedGroups = 0;

    let replacementPermissions: readonly string[] = [];
    if (replacementId !== null && held > 0) {
      const [replacement] = await readGrantableRoles(tx, input.organizationId, [replacementId]);
      if (!replacement) {
        throw createError
          .validation('That replacement role does not exist in this workspace.')
          .asUserSafe();
      }
      replacementPermissions = replacement.permissions ?? [];
      assertPermissionsWithinActor(replacementPermissions, input.actorPermissions);
    }
    await input.authorizeChange?.({
      permissions: existing.permissions ?? [],
      replacementPermissions,
      holders: held,
    });

    if (replacementId !== null && held > 0) {
      reassignedMembers = await tx.execute(
        `insert into public.organization_member_roles
           (organization_id, user_id, role_id, granted_by_user_id)
         select organization_id, user_id, $3::uuid, granted_by_user_id
           from public.organization_member_roles
          where organization_id = $1 and role_id = $2
         on conflict do nothing`,
        [input.organizationId, input.roleId, replacementId],
      );
      reassignedGroups = await tx.execute(
        `insert into public.organization_group_roles
           (organization_id, group_id, role_id, granted_by_user_id)
         select organization_id, group_id, $3::uuid, granted_by_user_id
           from public.organization_group_roles
          where organization_id = $1 and role_id = $2
         on conflict do nothing`,
        [input.organizationId, input.roleId, replacementId],
      );
    }

    await tx.query(`delete from public.organization_roles where id = $1 and organization_id = $2`, [
      input.roleId,
      input.organizationId,
    ]);
    return { reassignedMembers, reassignedGroups };
  });
}

async function readGrantableRoles(
  db: DatabaseAdapter,
  organizationId: string,
  roleIds: readonly string[],
): Promise<RoleRow[]> {
  if (roleIds.length === 0) return [];
  const rows = await db.query<RoleRow>(
    `select id, organization_id, key, name, description, permissions, version,
            0 as member_count, 0 as group_count
       from public.organization_roles
      where id = any($1::uuid[])
        and (organization_id = $2 or (organization_id is null and key <> 'primary_owner'))`,
    [roleIds, organizationId],
  );
  if (rows.length !== new Set(roleIds).size) {
    throw createError
      .validation('One of those roles does not exist in this workspace or cannot be granted.')
      .asUserSafe();
  }
  return rows;
}

interface RoleChangeCheck {
  added: string[];
  removed: string[];
  missing: string[];
  escalated: string[];
}

function roleChangesWithinActor(
  current: readonly string[],
  next: readonly string[],
  roles: ReadonlyMap<string, RoleRow>,
  actorPermissions: ReadonlySet<string>,
): RoleChangeCheck {
  const added = next.filter((id) => !current.includes(id));
  const removed = current.filter((id) => !next.includes(id));
  const permissionsOf = (ids: readonly string[]) =>
    ids.flatMap((id) => roles.get(id)?.permissions ?? []);
  return {
    added,
    removed,
    missing: missingOrganizationPermissions(
      actorPermissions,
      permissionsOf([...added, ...removed]),
    ),
    escalated: missingOrganizationPermissions(actorPermissions, permissionsOf(added)),
  };
}

// The refusal is decided inside the transaction and raised after it, so the
// attempt is reported without holding the member row lock.
async function refuseRoleChange(
  db: DatabaseAdapter,
  check: RoleChangeCheck,
  grant: { organizationId: string; granterUserId: string; subjectUserId: string | null },
): Promise<never> {
  if (check.escalated.length > 0) {
    await reportRefusedRoleGrant(db, { ...grant, escalatedPermissions: check.escalated });
  }
  throw createError
    .forbidden(
      `You cannot grant or remove a role carrying permissions you do not hold: ${check.missing.join(', ')}.`,
    )
    .asUserSafe();
}

export async function listMemberRoleGrants(
  db: DatabaseAdapter,
  organizationId: string,
): Promise<Record<string, string[]>> {
  const rows = await db.query<{ user_id: string; role_id: string }>(
    `select user_id, role_id
       from public.organization_member_roles
      where organization_id = $1
      order by user_id asc, role_id asc`,
    [organizationId],
  );
  const grants: Record<string, string[]> = {};
  for (const row of rows) {
    (grants[row.user_id] ??= []).push(row.role_id);
  }
  return grants;
}

export async function setMemberRoles(
  db: DatabaseAdapter,
  input: {
    organizationId: string;
    userId: string;
    roleIds: readonly string[];
    actorUserId: string;
    actorPermissions: ReadonlySet<string>;
  },
): Promise<{ added: string[]; removed: string[] }> {
  const nextIds = [...new Set(input.roleIds)];
  const check = await db.transaction(async (tx) => {
    const [member] = await tx.query<{ user_id: string }>(
      `select user_id from public.organization_members
        where organization_id = $1 and user_id = $2
        for update`,
      [input.organizationId, input.userId],
    );
    if (!member) {
      throw createError.notFound('That person is not a member of this workspace.').asUserSafe();
    }
    const currentRows = await tx.query<{ role_id: string }>(
      `select role_id from public.organization_member_roles
        where organization_id = $1 and user_id = $2`,
      [input.organizationId, input.userId],
    );
    const currentIds = currentRows.map((row) => row.role_id);
    const roles = await readGrantableRoles(tx, input.organizationId, [
      ...new Set([...nextIds, ...currentIds]),
    ]);
    const change = roleChangesWithinActor(
      currentIds,
      nextIds,
      new Map(roles.map((role) => [role.id, role])),
      input.actorPermissions,
    );
    if (change.missing.length > 0) return change;
    if (change.removed.length > 0) {
      await tx.query(
        `delete from public.organization_member_roles
          where organization_id = $1 and user_id = $2 and role_id = any($3::uuid[])`,
        [input.organizationId, input.userId, change.removed],
      );
    }
    for (const roleId of change.added) {
      await tx.query(
        `insert into public.organization_member_roles
           (organization_id, user_id, role_id, granted_by_user_id)
         values ($1, $2, $3, $4)
         on conflict do nothing`,
        [input.organizationId, input.userId, roleId, input.actorUserId],
      );
    }
    return change;
  });
  if (check.missing.length > 0) {
    return refuseRoleChange(db, check, {
      organizationId: input.organizationId,
      granterUserId: input.actorUserId,
      subjectUserId: input.userId,
    });
  }
  return { added: check.added, removed: check.removed };
}

export interface DirectoryGroupRoleSummary {
  id: string;
  displayName: string;
  memberCount: number;
  roleIds: string[];
  managerUserIds: string[];
  source: { kind: 'directory'; connectionName: string | null } | { kind: 'workspace' };
}

export async function listDirectoryGroupsWithRoles(
  db: DatabaseAdapter,
  organizationId: string,
  onlyManagedBy?: string,
): Promise<DirectoryGroupRoleSummary[]> {
  const rows = await db.query<{
    id: string;
    display_name: string;
    member_count: number | string;
    role_ids: string[] | null;
    manager_user_ids: string[] | null;
    connection_name: string | null;
    source: string;
  }>(
    `select g.id, g.display_name, g.source,
            (select c.display_name from public.directory_sync_connections c
              where c.id = g.connection_id) as connection_name,
            case g.source
              when 'workspace' then (select count(*) from public.organization_group_members w
                                      where w.group_id = g.id and w.organization_id = g.organization_id)
              else (select count(*) from public.scim_group_members m
                     where m.group_id = g.id and m.organization_id = g.organization_id)
            end as member_count,
            array(select gr.role_id::text from public.organization_group_roles gr
                   where gr.group_id = g.id and gr.organization_id = g.organization_id
                   order by gr.role_id) as role_ids,
            array(select gm.user_id from public.organization_group_managers gm
                   where gm.group_id = g.id and gm.organization_id = g.organization_id
                   order by gm.user_id) as manager_user_ids
       from public.scim_groups g
      where g.organization_id = $1
        and ($2::text is null or exists (
          select 1 from public.organization_group_managers gm
           where gm.group_id = g.id and gm.organization_id = g.organization_id
             and gm.user_id = $2
        ))
      order by lower(g.display_name) asc`,
    [organizationId, onlyManagedBy ?? null],
  );
  return rows.map((row) => ({
    id: row.id,
    displayName: row.display_name,
    memberCount: toCount(row.member_count),
    roleIds: row.role_ids ?? [],
    managerUserIds: row.manager_user_ids ?? [],
    source:
      row.source === 'workspace'
        ? { kind: 'workspace' }
        : { kind: 'directory', connectionName: row.connection_name },
  }));
}

export const MAX_WORKSPACE_GROUP_NAME_CHARS = 255;

function workspaceGroupName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > MAX_WORKSPACE_GROUP_NAME_CHARS) {
    throw createError
      .validation(`A group name is 1 to ${MAX_WORKSPACE_GROUP_NAME_CHARS} characters.`)
      .asUserSafe();
  }
  return trimmed;
}

async function requireWorkspaceGroup(
  db: DatabaseAdapter,
  organizationId: string,
  groupId: string,
): Promise<void> {
  const rows = await db.query<{ source: string }>(
    `select source from public.scim_groups where id = $1 and organization_id = $2 limit 1`,
    [groupId, organizationId],
  );
  const row = rows[0];
  if (!row) throw createError.notFound('Group not found in this workspace.').asUserSafe();
  if (row.source !== 'workspace') {
    throw createError
      .conflict('This group comes from your identity provider. Change it there.')
      .asUserSafe();
  }
}

export async function createWorkspaceGroup(
  db: DatabaseAdapter,
  input: { organizationId: string; name: string; actorUserId: string },
): Promise<{ id: string }> {
  try {
    const rows = await db.query<{ id: string }>(
      `insert into public.scim_groups
         (organization_id, connection_id, source, display_name, created_by_user_id)
       values ($1, null, 'workspace', $2, $3)
       returning id`,
      [input.organizationId, workspaceGroupName(input.name), input.actorUserId],
    );
    const row = rows[0];
    if (!row) throw new Error('workspace group insert returned no row');
    return row;
  } catch (error) {
    if ((error as { code?: string } | null)?.code === '23505') {
      throw createError.conflict('A group with that name already exists.').asUserSafe();
    }
    throw error;
  }
}

export async function renameWorkspaceGroup(
  db: DatabaseAdapter,
  input: { organizationId: string; groupId: string; name: string },
): Promise<void> {
  await requireWorkspaceGroup(db, input.organizationId, input.groupId);
  try {
    await db.query(
      `update public.scim_groups
          set display_name = $3, version = version + 1, updated_at = now()
        where id = $1 and organization_id = $2 and source = 'workspace'`,
      [input.groupId, input.organizationId, workspaceGroupName(input.name)],
    );
  } catch (error) {
    if ((error as { code?: string } | null)?.code === '23505') {
      throw createError.conflict('A group with that name already exists.').asUserSafe();
    }
    throw error;
  }
}

export async function deleteWorkspaceGroup(
  db: DatabaseAdapter,
  input: { organizationId: string; groupId: string },
): Promise<void> {
  await requireWorkspaceGroup(db, input.organizationId, input.groupId);
  await db.query(
    `delete from public.scim_groups
      where id = $1 and organization_id = $2 and source = 'workspace'`,
    [input.groupId, input.organizationId],
  );
}

export async function readWorkspaceGroupMembers(
  db: DatabaseAdapter,
  organizationId: string,
  groupId: string,
): Promise<string[]> {
  await requireWorkspaceGroup(db, organizationId, groupId);
  const rows = await db.query<{ user_id: string }>(
    `select user_id from public.organization_group_members
      where organization_id = $1 and group_id = $2
      order by user_id`,
    [organizationId, groupId],
  );
  return rows.map((row) => row.user_id);
}

/**
 * Joining a workspace group confers every role the group holds, so changing its
 * members is a role grant: the actor must hold what those roles carry, exactly
 * as `setMemberRoles` requires for a direct grant.
 */
export async function setWorkspaceGroupMembers(
  db: DatabaseAdapter,
  input: {
    organizationId: string;
    groupId: string;
    userIds: readonly string[];
    actorUserId: string;
    actorPermissions: ReadonlySet<string>;
    /**
     * Runs when the membership changes, once the actor is known to hold what the group's
     * roles carry and before anything is written, with those permissions. A throw
     * abandons the change.
     */
    authorizeChange?: (change: { conferredPermissions: readonly string[] }) => Promise<void>;
  },
): Promise<{ added: string[]; removed: string[] }> {
  const next = [...new Set(input.userIds)];
  const outcome = await db.transaction<
    { refused: RoleChangeCheck } | { change: { added: string[]; removed: string[] } }
  >(async (tx) => {
    await requireWorkspaceGroup(tx, input.organizationId, input.groupId);
    if (next.length > 0) {
      const members = await tx.query<{ user_id: string }>(
        `select user_id from public.organization_members
          where organization_id = $1 and user_id = any($2::text[])`,
        [input.organizationId, next],
      );
      if (members.length !== next.length) {
        throw createError
          .validation('Every group member must be a member of this workspace.')
          .asUserSafe();
      }
    }
    const current = (
      await tx.query<{ user_id: string }>(
        `select user_id from public.organization_group_members
          where organization_id = $1 and group_id = $2`,
        [input.organizationId, input.groupId],
      )
    ).map((row) => row.user_id);
    const added = next.filter((id) => !current.includes(id));
    const removed = current.filter((id) => !next.includes(id));
    if (added.length > 0 || removed.length > 0) {
      const conferred = await tx.query<{ permissions: string[] | null }>(
        `select r.permissions
           from public.organization_group_roles gr
           join public.organization_roles r on r.id = gr.role_id
          where gr.organization_id = $1 and gr.group_id = $2`,
        [input.organizationId, input.groupId],
      );
      const conferredPermissions = conferred.flatMap((role) => role.permissions ?? []);
      const missing = missingOrganizationPermissions(input.actorPermissions, conferredPermissions);
      if (missing.length === 0) await input.authorizeChange?.({ conferredPermissions });
      if (missing.length > 0) {
        const refused: RoleChangeCheck = {
          added,
          removed,
          missing,
          escalated: added.length > 0 ? missing : [],
        };
        return { refused };
      }
    }
    if (removed.length > 0) {
      await tx.query(
        `delete from public.organization_group_members
          where organization_id = $1 and group_id = $2 and user_id = any($3::text[])`,
        [input.organizationId, input.groupId, removed],
      );
    }
    for (const userId of added) {
      await tx.query(
        `insert into public.organization_group_members
           (organization_id, group_id, user_id, added_by_user_id)
         values ($1, $2, $3, $4)
         on conflict do nothing`,
        [input.organizationId, input.groupId, userId, input.actorUserId],
      );
    }
    return { change: { added, removed } };
  });
  if ('refused' in outcome) {
    return refuseRoleChange(db, outcome.refused, {
      organizationId: input.organizationId,
      granterUserId: input.actorUserId,
      subjectUserId: outcome.refused.added.includes(input.actorUserId) ? input.actorUserId : null,
    });
  }
  return outcome.change;
}

export async function isDirectoryGroupManager(
  db: DatabaseAdapter,
  organizationId: string,
  groupId: string,
  userId: string,
): Promise<boolean> {
  const rows = await db.query<{ user_id: string }>(
    `select gm.user_id
       from public.organization_group_managers gm
       join public.organization_members m
         on m.organization_id = gm.organization_id and m.user_id = gm.user_id
      where gm.organization_id = $1 and gm.group_id = $2 and gm.user_id = $3
      limit 1`,
    [organizationId, groupId, userId],
  );
  return rows.length > 0;
}

async function requireDirectoryGroup(
  db: DatabaseAdapter,
  organizationId: string,
  groupId: string,
): Promise<void> {
  const rows = await db.query<{ id: string }>(
    `select id from public.scim_groups where id = $1 and organization_id = $2 limit 1`,
    [groupId, organizationId],
  );
  if (rows.length === 0) {
    throw createError.notFound('Directory group not found in this workspace.').asUserSafe();
  }
}

export async function setDirectoryGroupRoles(
  db: DatabaseAdapter,
  input: {
    organizationId: string;
    groupId: string;
    roleIds: readonly string[];
    actorUserId: string;
    actorPermissions: ReadonlySet<string>;
    /**
     * Runs when the roles change, once the actor is known to hold what they carry and
     * before anything is written, with the permissions of every role added or removed.
     * A throw abandons the change.
     */
    authorizeChange?: (change: { changedPermissions: readonly string[] }) => Promise<void>;
  },
): Promise<{ added: string[]; removed: string[] }> {
  const nextIds = [...new Set(input.roleIds)];
  const check = await db.transaction(async (tx) => {
    await requireDirectoryGroup(tx, input.organizationId, input.groupId);
    const currentRows = await tx.query<{ role_id: string }>(
      `select role_id from public.organization_group_roles
        where organization_id = $1 and group_id = $2`,
      [input.organizationId, input.groupId],
    );
    const currentIds = currentRows.map((row) => row.role_id);
    const roles = await readGrantableRoles(tx, input.organizationId, [
      ...new Set([...nextIds, ...currentIds]),
    ]);
    const change = roleChangesWithinActor(
      currentIds,
      nextIds,
      new Map(roles.map((role) => [role.id, role])),
      input.actorPermissions,
    );
    if (change.missing.length > 0) return change;
    if (change.added.length > 0 || change.removed.length > 0) {
      const byId = new Map(roles.map((role) => [role.id, role]));
      await input.authorizeChange?.({
        changedPermissions: [...change.added, ...change.removed].flatMap(
          (id) => byId.get(id)?.permissions ?? [],
        ),
      });
    }
    if (change.removed.length > 0) {
      await tx.query(
        `delete from public.organization_group_roles
          where organization_id = $1 and group_id = $2 and role_id = any($3::uuid[])`,
        [input.organizationId, input.groupId, change.removed],
      );
    }
    for (const roleId of change.added) {
      await tx.query(
        `insert into public.organization_group_roles
           (organization_id, group_id, role_id, granted_by_user_id)
         values ($1, $2, $3, $4)
         on conflict do nothing`,
        [input.organizationId, input.groupId, roleId, input.actorUserId],
      );
    }
    return change;
  });
  if (check.missing.length > 0) {
    return refuseRoleChange(db, check, {
      organizationId: input.organizationId,
      granterUserId: input.actorUserId,
      subjectUserId: null,
    });
  }
  return { added: check.added, removed: check.removed };
}

export async function setDirectoryGroupManagers(
  db: DatabaseAdapter,
  input: {
    organizationId: string;
    groupId: string;
    userIds: readonly string[];
    actorUserId: string;
  },
): Promise<string[]> {
  const nextIds = [...new Set(input.userIds)].sort();
  return db.transaction(async (tx) => {
    await requireDirectoryGroup(tx, input.organizationId, input.groupId);
    if (nextIds.length > 0) {
      const members = await tx.query<{ user_id: string }>(
        `select user_id from public.organization_members
          where organization_id = $1 and user_id = any($2::text[])`,
        [input.organizationId, nextIds],
      );
      if (members.length !== nextIds.length) {
        throw createError
          .validation('A group manager must be a member of this workspace.')
          .asUserSafe();
      }
    }
    await tx.query(
      `delete from public.organization_group_managers
        where organization_id = $1 and group_id = $2 and not (user_id = any($3::text[]))`,
      [input.organizationId, input.groupId, nextIds],
    );
    for (const userId of nextIds) {
      await tx.query(
        `insert into public.organization_group_managers
           (organization_id, group_id, user_id, granted_by_user_id)
         values ($1, $2, $3, $4)
         on conflict do nothing`,
        [input.organizationId, input.groupId, userId, input.actorUserId],
      );
    }
    return nextIds;
  });
}
