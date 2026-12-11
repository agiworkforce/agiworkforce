import { parsePlatformAdminIds, PLATFORM_ADMIN_ENV_VAR } from '../lib/platform-admin-access';

/**
 * The population every staff statistic counts: customer accounts only. Active
 * staff role holders (`staff_roles`), registered test accounts (`test_accounts`)
 * and the platform admins and CEO on the `AGI_PLATFORM_ADMIN_USER_IDS` allowlist
 * are left out, so a tester's chats, plans and spend never read as customer
 * activity (control-plane PRD CP-ANL-03). Rows with no account (a cost event
 * with a null `user_id`, a fee Stripe could not attribute) are kept: they are
 * real spend, and dropping them would hide it.
 *
 * `stats-population.test.ts` enumerates the statistics services and fails when
 * one reads an account-keyed table without this fragment.
 */

/** Carried in every fragment, so a test can see which queries apply it. */
export const COUNTED_ACCOUNT_MARKER = '/* stats:customer-accounts-only */';

// Qualified on purpose: a bare `id` or `user_id` would bind to the
// `staff_roles` or `test_accounts` row inside the subqueries below.
const SQL_COLUMN = /^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/;

/** The platform admin and CEO user ids, read from the allowlist at call time. */
export function platformAdminIds(raw: string | undefined = process.env[PLATFORM_ADMIN_ENV_VAR]) {
  return parsePlatformAdminIds(raw);
}

/**
 * A boolean SQL condition that is true when `column` (an account id, qualified
 * by its table or alias) belongs to a customer, or is null. `adminIdsParam` is the placeholder, such as `$5`,
 * bound to `platformAdminIds()`; an empty list excludes no one by allowlist.
 */
export function countedAccount(column: string, adminIdsParam: string): string {
  if (!SQL_COLUMN.test(column)) {
    throw new Error(`Not a qualified SQL column reference (alias.column): ${column}`);
  }
  if (!/^\$[1-9][0-9]*$/.test(adminIdsParam)) {
    throw new Error(`Not a SQL placeholder: ${adminIdsParam}`);
  }
  return `${COUNTED_ACCOUNT_MARKER} (${column} is null or (
      not (${column} = any(${adminIdsParam}::text[]))
      and not exists (
        select 1 from public.staff_roles internal_staff
         where internal_staff.user_id = ${column} and internal_staff.revoked_at is null)
      and not exists (
        select 1 from public.test_accounts internal_test
         where internal_test.user_id = ${column} and internal_test.removed_at is null)))`;
}
