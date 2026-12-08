import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { withTimeout } from '@agiworkforce/utils';

import {
  PLATFORM_ADMIN_ENV_VAR,
  isPlatformAdmin,
} from '@/features/admin/lib/platform-admin-access';
import { STAFF_ROLES_LIST_LIMIT_KEY } from '@/features/admin/lib/settings-definitions';
import {
  isStaffRole,
  staffActorRole,
  type StaffRole,
} from '@/features/admin/lib/staff-capabilities';
import {
  STAFF_EMAIL_DOMAINS_ENV_VAR,
  emailDomainIsAllowed,
  parseStaffEmailDomains,
} from '@/features/admin/lib/staff-email-domains';
import { readAccountStatus } from '@/lib/auth/account-lifecycle';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { recordAuditEvent } from '@/lib/security-audit';
import { getIdentityUser } from '@/lib/server/identity';
import { IDENTITY_LOOKUP_TIMEOUT_MS } from '@/lib/server/identity-timeouts';
import { getNeonDb } from '@/lib/server/neon-db';
import { readSetting } from '@/lib/server/settings-registry';
import type { StaffContext } from '@/lib/server/staff-access';

const STAFF_ROLE_RESOURCE = 'staff_role';
const STAFF_ROLE_EVENT = 'admin_policy_changed';

/** Who is changing a role: the account, what the staff console resolved it to, and the request. */
export interface StaffRoleActor {
  userId: string;
  staff: StaffContext;
  request: Request;
}

export interface StaffRoleEntry {
  id: string;
  userId: string;
  email: string | null;
  role: StaffRole;
  grantedBy: string;
  grantedAt: string;
  revokedAt: string | null;
  revokedBy: string | null;
}

export interface StaffRolesView {
  /** False when no company domain is configured, which means nobody can hold a role. */
  emailDomainsConfigured: boolean;
  roles: StaffRoleEntry[];
}

interface StaffRoleRow {
  id: string;
  user_id: string;
  role: string;
  granted_by: string;
  granted_at: string | Date;
  revoked_at: string | Date | null;
  revoked_by: string | null;
  email: string | null;
}

/** What the audit record says about the actor; the CEO has no staff role row. */
export function auditActorRole(staff: StaffContext): string {
  return staffActorRole(staff);
}

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export async function listStaffRoles(db: DatabaseAdapter = getNeonDb()): Promise<StaffRolesView> {
  const limit = await readSetting(STAFF_ROLES_LIST_LIMIT_KEY);
  const rows = await db.query<StaffRoleRow>(
    `select r.id, r.user_id, r.role, r.granted_by, r.granted_at, r.revoked_at, r.revoked_by, p.email
       from public.staff_roles r
       left join public.profiles p on p.id = r.user_id
      order by (r.revoked_at is null) desc, coalesce(r.revoked_at, r.granted_at) desc
      limit $1`,
    [limit],
  );
  return {
    emailDomainsConfigured:
      parseStaffEmailDomains(process.env[STAFF_EMAIL_DOMAINS_ENV_VAR]).length > 0,
    roles: rows.flatMap((row) =>
      isStaffRole(row.role)
        ? [
            {
              id: row.id,
              userId: row.user_id,
              email: row.email,
              role: row.role,
              grantedBy: row.granted_by,
              grantedAt: iso(row.granted_at),
              revokedAt: row.revoked_at ? iso(row.revoked_at) : null,
              revokedBy: row.revoked_by,
            },
          ]
        : [],
    ),
  };
}

function requireCeo(actor: StaffRoleActor): void {
  if (actor.staff.kind !== 'platform_admin') {
    throw createError.forbidden('Only the CEO can grant or change staff roles.');
  }
}

/**
 * The same conditions `resolveStaffContext` demands, checked at grant time so a
 * role is never handed to an account that could not use it. Each refusal says
 * which condition failed. Revoking checks none of this: a suspended person's
 * role must still be removable.
 */
async function assertCanHoldRole(targetUserId: string, db: DatabaseAdapter): Promise<void> {
  if (isPlatformAdmin(targetUserId, process.env[PLATFORM_ADMIN_ENV_VAR])) {
    throw createError.validation(
      'A platform operator already holds every capability and cannot be made staff.',
    );
  }

  const domains = parseStaffEmailDomains(process.env[STAFF_EMAIL_DOMAINS_ENV_VAR]);
  if (domains.length === 0) {
    throw createError.validation(
      `No company email domain is configured (${STAFF_EMAIL_DOMAINS_ENV_VAR}), so no one can hold a staff role.`,
    );
  }

  const [profile] = await db.query<{ id: string }>('select id from public.profiles where id = $1', [
    targetUserId,
  ]);
  if (!profile) throw createError.validation('That account does not exist.');

  let status: string | null;
  try {
    status = await readAccountStatus(targetUserId);
  } catch (error) {
    logger.error({ error }, 'Staff role grant could not read the account status');
    throw createError.serviceUnavailable('The account status could not be read. Nothing changed.');
  }
  if (status !== 'active') {
    throw createError.validation('That account is not active, so it cannot be given a role.');
  }

  let identity;
  try {
    identity = await withTimeout(() => getIdentityUser(targetUserId), IDENTITY_LOOKUP_TIMEOUT_MS);
  } catch (error) {
    logger.error({ error }, 'Staff role grant could not read the identity provider');
    throw createError.serviceUnavailable(
      'The account email could not be checked. Nothing changed.',
    );
  }
  if (!identity || identity.id !== targetUserId) {
    throw createError.validation('That account does not exist.');
  }
  if (identity.twoFactorEnabled !== true) {
    throw createError.validation(
      'The account has no two-factor sign-in, so it cannot be given a role. Ask them to turn it on first.',
    );
  }
  if (identity.primaryEmailVerification !== 'verified') {
    throw createError.validation(
      'The account has no verified primary email address, so it cannot be given a role.',
    );
  }
  if (!emailDomainIsAllowed(identity.primaryEmail, domains)) {
    throw createError.validation(
      'The primary email address is not on a configured company domain, so the account cannot be given a role.',
    );
  }
}

export async function grantStaffRole(
  actor: StaffRoleActor,
  input: { targetUserId: string; role: StaffRole },
  db: DatabaseAdapter = getNeonDb(),
): Promise<StaffRolesView> {
  requireCeo(actor);
  if (!isStaffRole(input.role)) throw createError.validation('That is not a staff role.');
  await assertCanHoldRole(input.targetUserId, db);

  // The grant and its audit record commit together: no record, no role.
  await db.transaction(async (tx) => {
    const [current] = await tx.query<{ role: string }>(
      'select role from public.staff_roles where user_id = $1 and revoked_at is null',
      [input.targetUserId],
    );
    if (current) {
      throw createError.conflict(
        `That account already holds the ${current.role} role. Revoke it before granting another.`,
      );
    }

    // The partial unique index is the arbiter: a concurrent grant lands here as no row.
    const inserted = await tx.query<{ id: string }>(
      `insert into public.staff_roles (user_id, role, granted_by)
       values ($1, $2, $3)
       on conflict (user_id) where revoked_at is null do nothing
       returning id`,
      [input.targetUserId, input.role, actor.userId],
    );
    if (inserted.length === 0) {
      throw createError.conflict(
        'That account already holds a role. Revoke it before granting another.',
      );
    }

    await recordAuditEvent({
      userId: actor.userId,
      eventType: STAFF_ROLE_EVENT,
      severity: 'warning',
      request: actor.request,
      surface: 'operator',
      db: tx,
      required: true,
      detail: {
        resourceType: STAFF_ROLE_RESOURCE,
        resourceId: input.targetUserId,
        targetUserId: input.targetUserId,
        actorRole: auditActorRole(actor.staff),
        role: input.role,
        status: 'granted',
        changedKeys: ['role'],
        changesBefore: ['role=none'],
        changesAfter: [`role=${input.role}`],
      },
    });
  });
  return listStaffRoles(db);
}

export async function revokeStaffRole(
  actor: StaffRoleActor,
  input: { targetUserId: string },
  db: DatabaseAdapter = getNeonDb(),
): Promise<StaffRolesView> {
  requireCeo(actor);

  await db.transaction(async (tx) => {
    const revoked = await tx.query<{ role: string }>(
      `update public.staff_roles
          set revoked_at = now(), revoked_by = $2
        where user_id = $1 and revoked_at is null
        returning role`,
      [input.targetUserId, actor.userId],
    );
    const previous = revoked[0];
    if (!previous) throw createError.validation('That account holds no active staff role.');

    await recordAuditEvent({
      userId: actor.userId,
      eventType: STAFF_ROLE_EVENT,
      severity: 'warning',
      request: actor.request,
      surface: 'operator',
      db: tx,
      required: true,
      detail: {
        resourceType: STAFF_ROLE_RESOURCE,
        resourceId: input.targetUserId,
        targetUserId: input.targetUserId,
        actorRole: auditActorRole(actor.staff),
        previousRole: previous.role,
        status: 'revoked',
        changedKeys: ['role'],
        changesBefore: [`role=${previous.role}`],
        changesAfter: ['role=none'],
      },
    });
  });
  return listStaffRoles(db);
}
