import 'server-only';

import { withTimeout } from '@agiworkforce/utils';

import {
  PLATFORM_ADMIN_ENV_VAR,
  isPlatformAdmin,
} from '@/features/admin/lib/platform-admin-access';
import { isStaffRole, type StaffRole } from '@/features/admin/lib/staff-capabilities';
import {
  STAFF_EMAIL_DOMAINS_ENV_VAR,
  emailDomainIsAllowed,
  parseStaffEmailDomains,
} from '@/features/admin/lib/staff-email-domains';
import { readAccountStatus } from '@/lib/auth/account-lifecycle';
import { logger } from '@/lib/logger';
import { getIdentityUser } from '@/lib/server/identity';
import { IDENTITY_LOOKUP_TIMEOUT_MS } from '@/lib/server/identity-timeouts';
import { getNeonDb } from '@/lib/server/neon-db';

export type StaffContext =
  { kind: 'platform_admin' } | { kind: 'staff'; role: StaffRole; email: string };

const ACTIVE_ROLE = `
  select role
    from public.staff_roles
   where user_id = $1 and revoked_at is null
   limit 1`;

/**
 * Who this account is in the staff console, or null for nobody. Every check runs
 * on every call and nothing is cached, so revoking a role, changing a domain or
 * suspending an account takes effect on the next request.
 *
 * A platform admin passes with no domain, role or second factor: the founder
 * signs in with a personal address. Anyone else needs, in the order the cheap
 * checks come first: an active role row the CEO granted, an account in the plain
 * `active` state, and an identity record read for the subject that signed this
 * request in (never for a stored account id, which could name someone else) that
 * has two-factor sign-in on, a primary email the identity provider reports as
 * `verified` (`unknown` is a denial), and that email's domain on the configured
 * list. An error anywhere denies; this never falls back to a looser answer, and
 * it deliberately does not honour ACCOUNT_STATUS_FAIL_OPEN.
 *
 * `identitySubject` is the subject of the session identity (`AuthResult.sessionIdentity`);
 * a request without one cannot be shown to belong to the identity, so staff is denied.
 */
export async function resolveStaffContext(
  userId: string | null | undefined,
  identitySubject: string | null | undefined,
): Promise<StaffContext | null> {
  if (!userId) return null;
  try {
    if (isPlatformAdmin(userId, process.env[PLATFORM_ADMIN_ENV_VAR])) {
      return { kind: 'platform_admin' };
    }

    const domains = parseStaffEmailDomains(process.env[STAFF_EMAIL_DOMAINS_ENV_VAR]);
    if (domains.length === 0) return null;

    const [row] = await getNeonDb().query<{ role: string }>(ACTIVE_ROLE, [userId]);
    if (!row || !isStaffRole(row.role)) return null;

    if ((await readAccountStatus(userId)) !== 'active') return null;

    if (!identitySubject) return null;
    const identity = await withTimeout(
      () => getIdentityUser(identitySubject),
      IDENTITY_LOOKUP_TIMEOUT_MS,
    );
    if (!identity || identity.id !== identitySubject) return null;
    if (identity.twoFactorEnabled !== true) return null;
    if (identity.primaryEmailVerification !== 'verified') return null;
    if (!identity.primaryEmail || !emailDomainIsAllowed(identity.primaryEmail, domains)) {
      return null;
    }
    return { kind: 'staff', role: row.role, email: identity.primaryEmail };
  } catch (error) {
    logger.error({ error }, 'Staff access could not be resolved; denying');
    return null;
  }
}
