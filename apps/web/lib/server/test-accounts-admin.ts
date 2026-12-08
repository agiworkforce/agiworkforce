import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { isFreeOfChargePlanTier } from '@agiworkforce/types';

import { TEST_ACCOUNT_REASON_MAX_LENGTH } from '@agiworkforce/cloud-contracts/staff-console';
import { roleHasCapability } from '@/features/admin/lib/staff-capabilities';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  resolveEntitlementBundle,
  type EntitlementBundle,
} from '@/lib/services/entitlement-resolution';
import type { StaffContext } from '@/lib/server/staff-access';
import { assertTargetIsNotStaff } from '@/lib/server/staff-limits';
import { auditActorRole } from '@/lib/server/staff-roles-admin';

const TEST_ACCOUNT_RESOURCE = 'test_account';
const TEST_ACCOUNT_EVENT = 'admin_policy_changed';
const LIST_LIMIT = 200;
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
}

interface TestAccountRow {
  id: string;
  user_id: string;
  reason: string;
  created_by: string;
  created_at: string | Date;
  removed_at: string | Date | null;
  removed_by: string | null;
  email: string | null;
}

/**
 * What makes an account a real customer: an entitlement on any tier the billing
 * catalog does not call free of charge, whether it holds that plan itself or
 * through a workspace seat; a payment-provider subscription identifier; a
 * purchased credit transaction; or an expiring credit purchase. The entitlement
 * is the one the metering path resolves, so a seat member is not read as Free.
 */
const PURCHASE_MARKERS = `select
  exists (select 1 from public.credit_transactions t
           where t.user_id = $1 and t.transaction_type = 'purchase') as purchase,
  exists (select 1 from public.expiring_credit_purchases e where e.user_id = $1) as credit_purchase`;

function holdsPaidEntitlement(bundle: EntitlementBundle): boolean {
  const subscription = bundle.subscription;
  return (
    bundle.source === 'seat' ||
    !isFreeOfChargePlanTier(bundle.plan) ||
    Boolean(subscription?.stripe_subscription_id) ||
    Boolean(subscription?.apple_original_transaction_id) ||
    Boolean(subscription?.google_purchase_token)
  );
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
  const rows = await db.query<TestAccountRow>(
    `select t.id, t.user_id, t.reason, t.created_by, t.created_at, t.removed_at, t.removed_by, p.email
       from public.test_accounts t
       left join public.profiles p on p.id = t.user_id
      order by (t.removed_at is null) desc, coalesce(t.removed_at, t.created_at) desc
      limit ${LIST_LIMIT}`,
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
  }));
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

  // A test account carries a plan or model override, so the person who registers
  // one may not pick their own account, whoever they are, or a colleague's.
  if (input.targetUserId === actor.userId) {
    throw createError
      .forbidden('You cannot register your own account as a test account.')
      .asUserSafe();
  }
  await assertTargetIsNotStaff(actor, input.targetUserId, db);

  const [profile] = await db.query<{ id: string }>('select id from public.profiles where id = $1', [
    input.targetUserId,
  ]);
  if (!profile) throw createError.validation('That account does not exist.');

  let entitlement: EntitlementBundle;
  let purchases: { purchase: boolean; credit_purchase: boolean } | undefined;
  try {
    let purchaseRows: Array<{ purchase: boolean; credit_purchase: boolean }>;
    [entitlement, purchaseRows] = await Promise.all([
      resolveEntitlementBundle(db, input.targetUserId),
      db.query<{ purchase: boolean; credit_purchase: boolean }>(PURCHASE_MARKERS, [
        input.targetUserId,
      ]),
    ]);
    purchases = purchaseRows[0];
  } catch (error) {
    logger.error({ error }, 'Test account registration could not read billing state');
    throw createError.serviceUnavailable(
      'The account billing state could not be read, so it was not registered.',
    );
  }
  if (!purchases) {
    throw createError.serviceUnavailable(
      'The account billing state could not be read, so it was not registered.',
    );
  }
  if (holdsPaidEntitlement(entitlement)) {
    throw createError.validation(
      'That account has a paid plan or a payment-provider record, so it is a real customer and cannot be a test account.',
    );
  }
  if (purchases.purchase || purchases.credit_purchase) {
    throw createError.validation(
      'That account has bought credits, so it is a real customer and cannot be a test account.',
    );
  }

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
    const removed = await tx.query<{ reason: string }>(
      `update public.test_accounts
          set removed_at = now(), removed_by = $2
        where user_id = $1 and removed_at is null
        returning reason`,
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
        changedKeys: ['test_account'],
        changesBefore: ['test_account=true'],
        changesAfter: ['test_account=false'],
      },
    });
  });
  return listTestAccounts(db);
}
