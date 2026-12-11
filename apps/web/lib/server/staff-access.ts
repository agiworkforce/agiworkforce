import 'server-only';

import type { IdentityUser } from '@agiworkforce/identity';
import { withTimeout } from '@agiworkforce/utils';

import {
  PLATFORM_ADMIN_ENV_VAR,
  isPlatformAdmin,
} from '@/features/admin/lib/platform-admin-access';
import {
  STAFF_IDENTITY_CACHE_KEY,
  settingDefinition,
} from '@/features/admin/lib/settings-definitions';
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
import { readSetting } from '@/lib/server/settings-registry';

export type StaffContext =
  { kind: 'platform_admin' } | { kind: 'staff'; role: StaffRole; email: string };

/**
 * How long one identity read is reused. A burst of requests (a dashboard fetches
 * a dozen routes at once) otherwise reads the identity provider once per request
 * and meets its rate limit, which fails closed for a legitimate staff member.
 * The bound is the longest an email or two-factor change can lag; nothing else
 * is held back by it (see `resolveStaffContext`).
 */
export const STAFF_IDENTITY_CACHE_TTL_MS =
  Number(settingDefinition(STAFF_IDENTITY_CACHE_KEY)?.default ?? 0) * 1000;
const STAFF_IDENTITY_CACHE_MAX_ENTRIES = 500;

type IdentitySnapshot = Pick<
  IdentityUser,
  'twoFactorEnabled' | 'primaryEmailVerification' | 'primaryEmail'
>;

// Per process, per subject. Holds a successful read of a record that names the
// subject and nothing else: no error, no timeout and no missing record is kept,
// so a provider outage is retried on the next request instead of replayed.
const identityCache = new Map<string, { snapshot: IdentitySnapshot; cachedAt: number }>();

/** Drops every cached identity read. Tests use it so cases do not share state. */
export function clearStaffIdentityCache(): void {
  identityCache.clear();
}

function rememberIdentity(subject: string, snapshot: IdentitySnapshot, now: number): void {
  if (identityCache.size >= STAFF_IDENTITY_CACHE_MAX_ENTRIES) {
    // No entry is kept past the longest window there has ever been.
    for (const [key, entry] of identityCache) {
      if (now - entry.cachedAt >= STAFF_IDENTITY_CACHE_TTL_MS) identityCache.delete(key);
    }
    // Still full of live entries: drop the oldest, which a Map keeps first.
    if (identityCache.size >= STAFF_IDENTITY_CACHE_MAX_ENTRIES) {
      const oldest = identityCache.keys().next();
      if (!oldest.done) identityCache.delete(oldest.value);
    }
  }
  identityCache.delete(subject);
  identityCache.set(subject, { snapshot, cachedAt: now });
}

/**
 * The window is read at the moment of the lookup, not when the entry was stored, so shortening
 * it takes effect for entries already held: one older than the new window is dropped here and
 * the provider is asked again. The registry's reading never exceeds the default, and a window
 * of zero keeps nothing.
 */
async function readIdentitySnapshot(subject: string): Promise<IdentitySnapshot | null> {
  const now = Date.now();
  const ttlMs = (await readSetting(STAFF_IDENTITY_CACHE_KEY)) * 1000;
  const cached = identityCache.get(subject);
  if (cached) {
    if (ttlMs > 0 && now - cached.cachedAt < ttlMs) return cached.snapshot;
    identityCache.delete(subject);
  }
  if (ttlMs <= 0) identityCache.clear();

  const identity = await withTimeout(() => getIdentityUser(subject), IDENTITY_LOOKUP_TIMEOUT_MS);
  if (!identity || identity.id !== subject) return null;
  const snapshot: IdentitySnapshot = {
    twoFactorEnabled: identity.twoFactorEnabled,
    primaryEmailVerification: identity.primaryEmailVerification,
    primaryEmail: identity.primaryEmail,
  };
  if (ttlMs > 0) rememberIdentity(subject, snapshot, now);
  return snapshot;
}

const ACTIVE_ROLE = `
  select role
    from public.staff_roles
   where user_id = $1 and revoked_at is null
   limit 1`;

/**
 * Who this account is in the staff console, or null for nobody. The role row,
 * the account status, the platform-admin check and the domain list run on every
 * call, so revoking a role, changing a domain or suspending an account takes
 * effect on the next request. Only the identity read (two-factor sign-in, email
 * verification and the address) is reused for up to `STAFF_IDENTITY_CACHE_TTL_MS`
 * per subject, so a change there can lag by that long.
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
    const identity = await readIdentitySnapshot(identitySubject);
    if (!identity) return null;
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
