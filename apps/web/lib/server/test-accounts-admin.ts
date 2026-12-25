import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getBillingPlanPricing, SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER } from '@agiworkforce/types';

import { TEST_ACCOUNT_REASON_MAX_LENGTH } from '@agiworkforce/cloud-contracts/staff-console';
import { TEST_ACCOUNT_LIST_LIMIT_KEY } from '@/features/admin/lib/settings-definitions';
import { roleHasCapability } from '@/features/admin/lib/staff-capabilities';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { readSetting } from '@/lib/server/settings-registry';
import {
  canCarryTestAccountPlanOverride,
  isRealCustomerEntitlement,
  invalidateTestAccountOverrideIndex,
  isTestAccountPlanOverrideTier,
  REAL_CUSTOMER_PURCHASE_MARKERS_SQL,
  resolveEntitlementBundle,
  type EntitlementBundle,
} from '@/lib/services/entitlement-resolution';
import type { StaffContext } from '@/lib/server/staff-access';
import { assertTargetIsNotStaff, readStaffLimits } from '@/lib/server/staff-limits';
import { auditActorRole } from '@/lib/server/staff-roles-admin';

const TEST_ACCOUNT_RESOURCE = 'test_account';
const TEST_ACCOUNT_EVENT = 'admin_policy_changed';
const PLAN_OVERRIDE_NONE = 'none';
const MS_PER_DAY = 86_400_000;
export { TEST_ACCOUNT_REASON_MAX_LENGTH };

export interface TestAccountActor {
  userId: string;
  staff: StaffContext;
  request: Request;
}

export interface TestAccountEntry {
  id: string;
  userId: string;
  email: string | null;
  reason: string;
  createdBy: string;
  createdAt: string;
  removedAt: string | null;
  removedBy: string | null;
  /** The plan the account is served as while registered, or null. */
  planOverride: string | null;
  overrideUpdatedAt: string | null;
  overrideUpdatedBy: string | null;
  /** When the override stops being served; null when there is none. Past means it already has. */
  overrideExpiresAt: string | null;
}

/** A plan a test account may be served as, named as the billing catalog names it. */
export interface TestAccountPlanOption {
  tier: string;
  label: string;
}

export interface TestAccountsView {
  testAccounts: TestAccountEntry[];
  planOptions: TestAccountPlanOption[];
  /** Whether the viewer may set a plan override: the CEO alone. */
  canSetPlan: boolean;
}

interface TestAccountRow {
  id: string;
  user_id: string;
  reason: string;
  created_by: string;
  created_at: string | Date;
  removed_at: string | Date | null;
  removed_by: string | null;
  plan_override: string | null;
  override_updated_at: string | Date | null;
  override_updated_by: string | null;
  override_expires_at: string | Date | null;
  email: string | null;
}

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function requireTestAccountManager(actor: TestAccountActor): void {
  if (actor.staff.kind === 'staff' && !roleHasCapability(actor.staff.role, 'test_account.manage')) {
    throw createError.forbidden('This needs the CEO or Engineering.');
  }
}

export async function listTestAccounts(
  db: DatabaseAdapter = getNeonDb(),
): Promise<TestAccountEntry[]> {
  const limit = await readSetting(TEST_ACCOUNT_LIST_LIMIT_KEY);
  const rows = await db.query<TestAccountRow>(
    `select t.id, t.user_id, t.reason, t.created_by, t.created_at, t.removed_at, t.removed_by,
            t.plan_override, t.override_updated_at, t.override_updated_by, t.override_expires_at,
            p.email
       from public.test_accounts t
       left join public.profiles p on p.id = t.user_id
      order by (t.removed_at is null) desc, coalesce(t.removed_at, t.created_at) desc
      limit $1`,
    [limit],
  );
  return rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    email: row.email,
    reason: row.reason,
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
    removedAt: row.removed_at ? iso(row.removed_at) : null,
    removedBy: row.removed_by,
    // A removed entry carries nothing: the entitlement owner ignores it.
    planOverride: row.removed_at ? null : row.plan_override,
    overrideUpdatedAt: row.override_updated_at ? iso(row.override_updated_at) : null,
    overrideUpdatedBy: row.override_updated_by,
    overrideExpiresAt:
      !row.removed_at && row.plan_override && row.override_expires_at
        ? iso(row.override_expires_at)
        : null,
  }));
}

export function testAccountPlanOptions(): TestAccountPlanOption[] {
  return SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.map((tier) => ({
    tier,
    label: getBillingPlanPricing(tier).label,
  }));
}

/**
 * Who may be a test account, and so carry a plan override: not the person
 * acting, not a member of staff, an existing account, and not a real customer
 * as its own billing resolves (the override is left out of that resolution, so
 * it can neither hide nor fake a real customer). A billing read that fails
 * refuses, never admits.
 */
async function assertTestAccountTarget(
  actor: TestAccountActor,
  targetUserId: string,
  db: DatabaseAdapter,
  outcome: 'registered' | 'changed',
): Promise<void> {
  if (targetUserId === actor.userId) {
    throw createError
      .forbidden('You cannot make your own account a test account or change its plan.')
      .asUserSafe();
  }
  await assertTargetIsNotStaff(actor, targetUserId, db);

  const [profile] = await db.query<{ id: string }>('select id from public.profiles where id = $1', [
    targetUserId,
  ]);
  if (!profile) throw createError.validation('That account does not exist.');

  const unreadable = `The account billing state could not be read, so it was not ${outcome}.`;
  let entitlement: EntitlementBundle;
  let purchases: { purchase: boolean; credit_purchase: boolean } | undefined;
  try {
    let purchaseRows: Array<{ purchase: boolean; credit_purchase: boolean }>;
    [entitlement, purchaseRows] = await Promise.all([
      resolveEntitlementBundle(db, targetUserId, { includeTestAccountOverride: false }),
      db.query<{ purchase: boolean; credit_purchase: boolean }>(
        REAL_CUSTOMER_PURCHASE_MARKERS_SQL,
        [targetUserId],
      ),
    ]);
    purchases = purchaseRows[0];
  } catch (error) {
    logger.error({ error }, 'Test account check could not read billing state');
    throw createError.serviceUnavailable(unreadable);
  }
  if (!purchases) throw createError.serviceUnavailable(unreadable);
  if (isRealCustomerEntitlement(entitlement)) {
    throw createError.validation(
      'That account has a paid plan or a payment-provider record, so it is a real customer and cannot be a test account.',
    );
  }
  if (purchases.purchase || purchases.credit_purchase) {
    throw createError.validation(
      'That account has bought credits, so it is a real customer and cannot be a test account.',
    );
  }
  if (outcome === 'changed' && !canCarryTestAccountPlanOverride(entitlement)) {
    throw createError.validation(
      'That account runs on local models or its own key, so a plan override would not apply to it.',
    );
  }
}

/**
 * Register an existing account as a test account. A real customer is refused:
 * an account with a paid subscription, a purchase or a payment-provider marker
 * stays out of the registry, because the registry is the only place a plan or
 * model override may land. A billing read that fails refuses too, never admits.
 */
export async function registerTestAccount(
  actor: TestAccountActor,
  input: { targetUserId: string; reason: string },
  db: DatabaseAdapter = getNeonDb(),
): Promise<TestAccountEntry[]> {
  requireTestAccountManager(actor);
  const reason = input.reason.trim();
  if (reason.length === 0 || reason.length > TEST_ACCOUNT_REASON_MAX_LENGTH) {
    throw createError.validation(
      `Give a reason of 1 to ${TEST_ACCOUNT_REASON_MAX_LENGTH} characters.`,
    );
  }

  await assertTestAccountTarget(actor, input.targetUserId, db, 'registered');

  // The registration and its audit record commit together: no record, no registry entry.
  await db.transaction(async (tx) => {
    const inserted = await tx.query<{ id: string }>(
      `insert into public.test_accounts (user_id, reason, created_by)
       values ($1, $2, $3)
       on conflict (user_id) where removed_at is null do nothing
       returning id`,
      [input.targetUserId, reason, actor.userId],
    );
    if (inserted.length === 0) {
      throw createError.conflict('That account is already registered as a test account.');
    }

    await recordAuditEvent({
      userId: actor.userId,
      eventType: TEST_ACCOUNT_EVENT,
      severity: 'warning',
      request: actor.request,
      surface: 'operator',
      db: tx,
      required: true,
      detail: {
        resourceType: TEST_ACCOUNT_RESOURCE,
        resourceId: input.targetUserId,
        targetUserId: input.targetUserId,
        actorRole: auditActorRole(actor.staff),
        status: 'registered',
        reason,
        changedKeys: ['test_account'],
        changesBefore: ['test_account=false'],
        changesAfter: ['test_account=true'],
      },
    });
  });
  return listTestAccounts(db);
}

/** Removal is always allowed: it only narrows what an account may carry. */
export async function removeTestAccount(
  actor: TestAccountActor,
  input: { targetUserId: string },
  db: DatabaseAdapter = getNeonDb(),
): Promise<TestAccountEntry[]> {
  requireTestAccountManager(actor);
  await db.transaction(async (tx) => {
    const removed = await tx.query<{ reason: string; plan_override: string | null }>(
      `update public.test_accounts
          set removed_at = now(), removed_by = $2
        where user_id = $1 and removed_at is null
        returning reason, plan_override`,
      [input.targetUserId, actor.userId],
    );
    if (removed.length === 0) throw createError.validation('That account is not a test account.');

    await recordAuditEvent({
      userId: actor.userId,
      eventType: TEST_ACCOUNT_EVENT,
      severity: 'warning',
      request: actor.request,
      surface: 'operator',
      db: tx,
      required: true,
      detail: {
        resourceType: TEST_ACCOUNT_RESOURCE,
        resourceId: input.targetUserId,
        targetUserId: input.targetUserId,
        actorRole: auditActorRole(actor.staff),
        status: 'removed',
        changedKeys: ['test_account', 'plan_override'],
        changesBefore: [
          'test_account=true',
          `plan_override=${removed[0]?.plan_override ?? PLAN_OVERRIDE_NONE}`,
        ],
        changesAfter: ['test_account=false', `plan_override=${PLAN_OVERRIDE_NONE}`],
      },
    });
  });
  invalidateTestAccountOverrideIndex();
  return listTestAccounts(db);
}

/**
 * Set or clear the plan a registered test account is served as. Only the CEO
 * may: an override grants a paid plan without a payment, so Engineering, who
 * may register and remove test accounts, cannot give one to an account on its
 * own (D-2026-12-08-13). Every override ends: it lasts the stored staff limit
 * `test_account_override_days`, read in the same transaction as the write and
 * recorded with the expiry. Setting the same plan again renews it. The registry
 * and the account's own billing are checked again on every write, and the
 * entitlement owner checks both and the expiry again on every read, so an
 * account that becomes a real customer, or whose override has run out, stops
 * carrying it at once.
 */
export async function setTestAccountPlanOverride(
  actor: TestAccountActor,
  input: { targetUserId: string; planOverride: string | null },
  db: DatabaseAdapter = getNeonDb(),
): Promise<TestAccountEntry[]> {
  requireTestAccountManager(actor);
  if (actor.staff.kind !== 'platform_admin') {
    throw createError.forbidden("Only the CEO can set a test account's plan.").asUserSafe();
  }
  const planOverride = input.planOverride;
  if (planOverride !== null && !isTestAccountPlanOverrideTier(planOverride)) {
    throw createError.validation('A test account can be served only as a self-serve plan.');
  }
  await assertTestAccountTarget(actor, input.targetUserId, db, 'changed');

  // The change and its audit record commit together: no record, no override.
  await db.transaction(async (tx) => {
    const [entry] = await tx.query<{
      id: string;
      plan_override: string | null;
      override_expires_at: string | Date | null;
    }>(
      `select id, plan_override, override_expires_at
         from public.test_accounts
        where user_id = $1 and removed_at is null
        for update`,
      [input.targetUserId],
    );
    if (!entry) throw createError.validation('That account is not a test account.');
    const before = entry.plan_override;
    if (before === null && planOverride === null) return;

    const days =
      planOverride === null ? null : (await readStaffLimits(tx)).test_account_override_days;
    const expiresAt = days === null ? null : new Date(Date.now() + days * MS_PER_DAY);

    await tx.query(
      `update public.test_accounts
          set plan_override = $2, override_expires_at = $5,
              override_updated_at = now(), override_updated_by = $3
        where id = $1 and user_id = $4 and removed_at is null`,
      [entry.id, planOverride, actor.userId, input.targetUserId, expiresAt],
    );

    const beforeExpiry =
      before && entry.override_expires_at ? iso(entry.override_expires_at) : null;
    await recordAuditEvent({
      userId: actor.userId,
      eventType: TEST_ACCOUNT_EVENT,
      severity: 'warning',
      request: actor.request,
      surface: 'operator',
      db: tx,
      required: true,
      detail: {
        resourceType: TEST_ACCOUNT_RESOURCE,
        resourceId: input.targetUserId,
        targetUserId: input.targetUserId,
        actorRole: auditActorRole(actor.staff),
        status: planOverride === null ? 'plan_override_cleared' : 'plan_override_set',
        changedKeys: ['plan_override', 'plan_override_expires_at'],
        changesBefore: [
          `plan_override=${before ?? PLAN_OVERRIDE_NONE}`,
          `plan_override_expires_at=${beforeExpiry ?? PLAN_OVERRIDE_NONE}`,
        ],
        changesAfter: [
          `plan_override=${planOverride ?? PLAN_OVERRIDE_NONE}`,
          `plan_override_expires_at=${expiresAt?.toISOString() ?? PLAN_OVERRIDE_NONE}`,
        ],
      },
    });
  });
  invalidateTestAccountOverrideIndex();
  return listTestAccounts(db);
}
