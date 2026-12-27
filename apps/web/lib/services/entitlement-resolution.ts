import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  BILLING_PLAN_UNRECOGNIZED_CODE,
  isContractPricedPlan,
  isEntitledSubscriptionStatus,
  isBillingPlanTier,
  isEntitledSubscriptionStatusForTier,
  isFreeBillingPlanTier,
  isFreeOfChargePlanTier,
  isPerSeatBillingPlan,
  isSelfServeIndividualPlanTier,
  isUnrecognizedBillingPlanError,
  requireBillingPlanTier,
  subscriptionPlanTierOf,
  type BillingPlanTier,
  type CapabilityDenialReason,
  type SelfServeIndividualPlanTier,
} from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { recordCapabilityDenial } from '@/lib/observability/denials';
import { getNeonDb } from '@/lib/server/neon-db';
import { getPlanUsageBudgetCents } from '@/lib/server/managed-usage-policy';
import { resolveManagedUsagePeriod } from '@/lib/server/managed-usage-period';
import { resolveEffectiveSubscriptionBillingStatus } from '@/lib/server/subscription-billing-owner';
import { CreditService } from '@/lib/services/credit-service';
import { readOrganizationCollectionState } from '@/lib/services/enterprise-collection-state';
import { resolveEnterpriseFundingOrganizationId } from '@/lib/services/enterprise-funding-organization';
import { resolveSubscriberPlan } from '@/lib/services/plan-catalog-service';
import { SubscriptionService, type SubscriptionInfo } from '@/lib/services/subscription-service';
import {
  SEAT_ASSIGNMENT_COLUMNS_SQL,
  resolveOwnerSeatPlanTier,
  seatHolderPlanTier,
  type SeatAssignmentColumns,
} from '@/lib/services/team-seat-entitlement';

export function isSeatBearingBillingPlan(planTier: string | null | undefined): boolean {
  const tier = requireBillingPlanTier(planTier);
  return isPerSeatBillingPlan(tier) || isContractPricedPlan(tier);
}

/**
 * The one rule for which subscription funds an organization, shared by every
 * query that asks (organization entitlement, seat entitlement, seat billing).
 * The organization's Stripe anchor wins when a subscriptions row carries it.
 * Otherwise the owner's own subscription funds it, unless another organization
 * has claimed that subscription, so one subscription never funds two
 * organizations. The anchor alone is not enough: an owner who resubscribed
 * under a new Stripe id leaves the old id on the organization.
 *
 * `organization` and `subscription` are table aliases in the calling query,
 * never input.
 */
export function organizationFundingSubscriptionSql(
  organization: string,
  subscription: string,
): string {
  const o = organization;
  const s = subscription;
  return `(
           (
             ${o}.stripe_subscription_id is not null
             and ${s}.stripe_subscription_id = ${o}.stripe_subscription_id
           ) or (
             (
               ${o}.stripe_subscription_id is null
               or not exists (
                 select 1
                   from public.subscriptions anchored
                  where anchored.stripe_subscription_id = ${o}.stripe_subscription_id
               )
             )
             and ${s}.user_id = ${o}.owner_user_id
             and (
               ${s}.stripe_subscription_id is null
               or not exists (
                 select 1
                   from public.organizations claimed
                 where claimed.stripe_subscription_id = ${s}.stripe_subscription_id
               )
             )
             and (
               ${s}.stripe_subscription_id is not null
               or not exists (
                 select 1
                   from public.organizations claimed_owner
                  where claimed_owner.id <> ${o}.id
                    and claimed_owner.stripe_subscription_id is null
                    and claimed_owner.owner_user_id = ${o}.owner_user_id
               )
             )
           )
         )`;
}

interface SeatCandidateRow extends SeatAssignmentColumns {
  organization_id: string;
  owner_user_id: string;
  billing_plan_tier: string | null;
  licensed_seats: number | string | null;
  seat_rank: number | string | null;
  subscription_id: string;
  funding_plan_tier: string | null;
  status: string;
  current_period_start: string | Date | null;
  current_period_end: string | Date | null;
  cancel_at_period_end: boolean | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  stripe_price_id: string | null;
  apple_original_transaction_id: string | null;
  google_purchase_token: string | null;
  plan_catalog_version: number | null;
}

// `public.subscriptions` and `public.organizations` force row-level security, so
// a caller-scoped connection can never see the owner's billing row. Seat
// entitlement is an organization-level fact about someone else's subscription:
// it resolves on the privileged connection, scoped explicitly by the membership
// predicate below, exactly as `resolveOrganizationEntitlementPlan` does.
//
// The person left out is the funding subscriber, whose own row entitles them.
// It is not the owner: after a transfer the workspace can still be paid by the
// previous owner, and the new one then holds a seat like any other member.
//
/**
 * A member's place in the organization's seat order: the owner first, then
 * members by join time and user id. A member holds a seat while this is at most
 * `licensed_seats`, so an organization whose purchased seats fall below the
 * seats in use keeps the owner and its earliest members seated and no one else.
 * Seat entitlement and the monthly seat ledger sweep both rank with it.
 *
 * `organization` and `membership` are table aliases in the calling query.
 */
export function seatRankSql(organization: string, membership: string): string {
  return `(
      select count(*)
        from public.organization_members peer
       where peer.organization_id = ${organization}.id
         and (
           peer.user_id = ${organization}.owner_user_id
           or (
             ${membership}.user_id <> ${organization}.owner_user_id
             and (peer.joined_at, peer.user_id) <= (${membership}.joined_at, ${membership}.user_id)
           )
         )
    )`;
}

const SEAT_CANDIDATES_SQL = `
  select
    organization.id as organization_id,
    organization.owner_user_id as owner_user_id,
    organization.billing_plan_tier as billing_plan_tier,
    organization.licensed_seats as licensed_seats,
    ${seatRankSql('organization', 'membership')} as seat_rank,${SEAT_ASSIGNMENT_COLUMNS_SQL},
    owner_subscription.id as subscription_id,
    owner_subscription.plan_tier as funding_plan_tier,
    owner_subscription.status as status,
    owner_subscription.current_period_start as current_period_start,
    owner_subscription.current_period_end as current_period_end,
    owner_subscription.cancel_at_period_end as cancel_at_period_end,
    owner_subscription.stripe_customer_id as stripe_customer_id,
    owner_subscription.stripe_subscription_id as stripe_subscription_id,
    owner_subscription.stripe_price_id as stripe_price_id,
    owner_subscription.apple_original_transaction_id as apple_original_transaction_id,
    owner_subscription.google_purchase_token as google_purchase_token,
    owner_subscription.plan_catalog_version as plan_catalog_version
  from public.organization_members membership
  join public.organizations organization
    on organization.id = membership.organization_id
  join public.subscriptions owner_subscription
    on ${organizationFundingSubscriptionSql('organization', 'owner_subscription')}
  where membership.user_id = $1
    and membership.status = 'active'
    and organization.owner_user_id is not null
    and owner_subscription.user_id <> membership.user_id
  order by membership.joined_at asc, organization.id asc`;

function toCount(value: number | string | null | undefined, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/**
 * The organization's stored seat tier is what was bought, not what is paid for
 * now: it is never cleared when the funding subscription is cancelled or moves
 * to a plan without seats. Seats hold only while the funding subscription is
 * itself a seat plan of the same family.
 */
export function fundingPlanBearsSeats(
  fundingTier: string | null | undefined,
  orgTier: BillingPlanTier,
): boolean {
  if (!isBillingPlanTier(fundingTier) || !isSeatBearingBillingPlan(fundingTier)) return false;
  return subscriptionPlanTierOf(fundingTier) === subscriptionPlanTierOf(orgTier);
}

async function isSeatEntitled(row: SeatCandidateRow, orgTier: BillingPlanTier): Promise<boolean> {
  if (!fundingPlanBearsSeats(row.funding_plan_tier, orgTier)) return false;
  if (toCount(row.seat_rank, Number.MAX_SAFE_INTEGER) > toCount(row.licensed_seats, 0)) {
    return false;
  }
  const status = resolveEffectiveSubscriptionBillingStatus({
    plan_tier: orgTier,
    status: row.status,
    stripe_subscription_id: row.stripe_subscription_id,
    apple_original_transaction_id: row.apple_original_transaction_id,
    google_purchase_token: row.google_purchase_token,
    current_period_end: row.current_period_end,
  });
  const collectionReadOnly = isContractPricedPlan(orgTier)
    ? (await readOrganizationCollectionState(getNeonDb(), row.organization_id)).readOnly
    : false;
  return isEntitledSubscriptionStatusForTier(orgTier, status, collectionReadOnly);
}

function workspaceFirst(
  rows: readonly SeatCandidateRow[],
  workspaceOrganizationId: string | null,
): SeatCandidateRow[] {
  if (!workspaceOrganizationId) return [...rows];
  return [
    ...rows.filter((row) => row.organization_id === workspaceOrganizationId),
    ...rows.filter((row) => row.organization_id !== workspaceOrganizationId),
  ];
}

async function resolveSeatSubscription(
  userId: string,
  workspaceOrganizationId: string | null,
): Promise<SubscriptionInfo | null> {
  const rows = await getNeonDb().query<SeatCandidateRow>(SEAT_CANDIDATES_SQL, [userId]);

  for (const row of workspaceFirst(rows, workspaceOrganizationId)) {
    const orgTier = requireBillingPlanTier(row.billing_plan_tier);
    if (!isSeatBearingBillingPlan(orgTier)) continue;
    if (!(await isSeatEntitled(row, orgTier))) continue;

    // The member shares the owner's period, resolved by the same owner as the
    // owner's own row: a plan granted by hand with no stored end rolls monthly
    // instead of reading as the Unix epoch and refusing every seat.
    const period = SubscriptionService.resolvePeriod({
      plan_tier: row.funding_plan_tier,
      status: row.status,
      current_period_start: row.current_period_start,
      current_period_end: row.current_period_end,
      cancel_at_period_end: row.cancel_at_period_end,
      stripe_customer_id: row.stripe_customer_id,
      stripe_subscription_id: row.stripe_subscription_id,
      apple_original_transaction_id: row.apple_original_transaction_id,
      google_purchase_token: row.google_purchase_token,
    });

    return {
      id: row.subscription_id,
      user_id: userId,
      plan_tier: seatHolderPlanTier(orgTier, row, period.end),
      status: resolveEffectiveSubscriptionBillingStatus({
        plan_tier: orgTier,
        status: row.status,
        stripe_subscription_id: row.stripe_subscription_id,
        apple_original_transaction_id: row.apple_original_transaction_id,
        google_purchase_token: row.google_purchase_token,
        current_period_end: row.current_period_end,
      }),
      current_period_start: period.start,
      current_period_end: period.end,
      cancel_at_period_end: row.cancel_at_period_end ?? false,
      stripe_subscription_id: row.stripe_subscription_id,
      stripe_price_id: row.stripe_price_id,
      plan_catalog_version: row.plan_catalog_version,
      seat_source: { organizationId: row.organization_id, ownerUserId: row.owner_user_id },
    };
  }

  return null;
}

// The members whose usage ledgers a subscription funds: members of every
// organization it funds under the funding rule, holding a seat in the order
// seat entitlement uses, under a funding plan that bears that organization's
// seats. The monthly ledger sweep opens a ledger for exactly these.
const SEATED_MEMBERS_FUNDED_BY_SQL = `
  select
    organization.id as organization_id,
    organization.billing_plan_tier as billing_plan_tier,
    funding.plan_tier as funding_plan_tier,
    membership.user_id as user_id,${SEAT_ASSIGNMENT_COLUMNS_SQL}
  from public.subscriptions funding
  join public.organizations organization
    on ${organizationFundingSubscriptionSql('organization', 'funding')}
  join public.organization_members membership
    on membership.organization_id = organization.id
  where funding.id = $1
    and organization.owner_user_id is not null
    and membership.user_id <> funding.user_id
    and ${seatRankSql('organization', 'membership')} <= organization.licensed_seats
    and not exists (
      select 1
        from public.subscriptions member_subscription
       where member_subscription.user_id = membership.user_id
    )`;

export interface SeatedMemberRow extends SeatAssignmentColumns {
  organization_id: string;
  billing_plan_tier: string | null;
  funding_plan_tier: string | null;
  user_id: string;
}

export async function listSeatedMembersFundedBy(
  db: DatabaseAdapter,
  subscriptionId: string,
): Promise<SeatedMemberRow[]> {
  const rows = await db.query<SeatedMemberRow>(SEATED_MEMBERS_FUNDED_BY_SQL, [subscriptionId]);
  return rows.filter(
    (row) =>
      isBillingPlanTier(row.billing_plan_tier) &&
      fundingPlanBearsSeats(row.funding_plan_tier, row.billing_plan_tier),
  );
}

export async function ensureSeatMemberCreditAccount(
  db: DatabaseAdapter,
  subscription: SubscriptionInfo,
): Promise<void> {
  if (!subscription.seat_source) return;
  const budgetCents = getPlanUsageBudgetCents(
    {
      tier: subscription.plan_tier,
      catalogVersion: subscription.plan_catalog_version,
    },
    'monthly',
  );
  if (budgetCents <= 0) return;

  try {
    const period = resolveManagedUsagePeriod({
      subscriptionPeriodStart: subscription.current_period_start,
      subscriptionPeriodEnd: subscription.current_period_end,
    });
    await CreditService.getOrCreateAccount(
      subscription.user_id,
      subscription.id,
      period.periodStart,
      period.periodEnd,
      budgetCents,
      db,
      subscription.plan_catalog_version,
    );
  } catch (error) {
    logger.error(
      {
        error,
        userId: subscription.user_id,
        organizationId: subscription.seat_source.organizationId,
        planTier: subscription.plan_tier,
      },
      'Seat member usage ledger could not be provisioned',
    );
  }
}

/**
 * `test_account` is a plan override on a registered test account
 * (D-2026-12-08-07): no subscriptions row, no payment-provider record and no
 * credit ledger stands behind it, so nothing about it outlives the registry
 * entry.
 */
export type EntitlementSource = 'subscription' | 'seat' | 'test_account' | 'none';

/**
 * What one account is entitled to, as one object. Every entitlement question
 * resolves here so two services cannot compute two answers for one user.
 */
export interface EntitlementBundle {
  userId: string;
  plan: BillingPlanTier;
  catalogVersion: number | null;
  status: string | null;
  entitled: boolean;
  source: EntitlementSource;
  seatSource: { organizationId: string; ownerUserId: string } | null;
  subscription: SubscriptionInfo | null;
  denialReason: CapabilityDenialReason | null;
}

export interface UsageAllowanceSubject {
  tier: string;
  catalogVersion: number | null;
}

/**
 * The plan the usage windows are held to, by the rule the chat gate applies: the
 * row's own tier while it is entitled, and Free once it has lapsed. Meters,
 * resets and quotas that describe those windows must read the same plan.
 */
export function usageAllowanceSubject(bundle: EntitlementBundle): UsageAllowanceSubject {
  const subscription = bundle.entitled ? bundle.subscription : null;
  return {
    tier: subscription?.plan_tier || 'free',
    catalogVersion: subscription?.plan_catalog_version ?? null,
  };
}

export interface EntitlementResolutionOptions {
  /**
   * Off for questions about what a person holds in their own right, such as an
   * ownership-transfer candidate, whose seat in the organization being handed
   * over would otherwise entitle them to receive it.
   */
  includeSeats?: boolean;
  workspaceOrganizationId?: string | null;
  /**
   * A reply that tells a client its plan throws when the seat lookup fails for
   * someone who belongs to a workspace, rather than reporting that member's own
   * free row as their plan. A person with no membership keeps their own plan.
   */
  throwOnSeatLookupError?: boolean;
  /**
   * Off to ask what the account's own billing is, as the test-account registry
   * does before it lets an override be set: the override itself must never
   * make an account look like a real customer, or like one that is not.
   */
  includeTestAccountOverride?: boolean;
  /**
   * On when somebody else reads the plan, as the staff console does. A request the person made
   * themselves counts a denial and opens the usage ledger of a seat; a look at the account must
   * leave both as they are.
   */
  readOnly?: boolean;
}

function buildBundle(
  userId: string,
  subscription: SubscriptionInfo | null,
  source: EntitlementSource,
  entitled: boolean,
): EntitlementBundle {
  if (!subscription) {
    return {
      userId,
      plan: 'free',
      catalogVersion: null,
      status: null,
      entitled: false,
      source: 'none',
      seatSource: null,
      subscription: null,
      denialReason: 'entitlement_missing',
    };
  }

  const held = entitled ? resolveHeldPlan(userId, subscription) : null;
  return {
    userId,
    plan: held?.effective ?? 'free',
    catalogVersion: held?.soldUnderCatalogVersion ?? null,
    status: subscription.status,
    entitled,
    source,
    seatSource: subscription.seat_source ?? null,
    subscription,
    denialReason: entitled ? null : 'payment_required',
  };
}

/**
 * The plan an entitled row holds. A stored key the catalog does not name is
 * refused loudly: the row is a paying subscription, so reading it as Free
 * would take away what the customer pays for, and reading it as any paid plan
 * could grant what they do not.
 */
function resolveHeldPlan(userId: string, subscription: SubscriptionInfo) {
  try {
    return resolveSubscriberPlan({
      tier: subscription.plan_tier,
      soldUnderCatalogVersion: subscription.plan_catalog_version ?? null,
    });
  } catch (error) {
    if (isUnrecognizedBillingPlanError(error)) {
      logger.error(
        {
          userId,
          subscriptionId: subscription.id,
          storedPlanSpelling: error.raw,
          reconcile: BILLING_PLAN_UNRECOGNIZED_CODE,
        },
        'Stored plan key is not in the billing catalog; entitlement refused until it is reconciled',
      );
    }
    throw error;
  }
}

async function isEnterpriseCollectionReadOnly(userId: string): Promise<boolean> {
  try {
    const db = getNeonDb();
    const organizationId = await resolveEnterpriseFundingOrganizationId(db, userId);
    if (!organizationId) return false;
    return (await readOrganizationCollectionState(db, organizationId)).readOnly;
  } catch (error) {
    logger.error(
      { error, userId },
      'Enterprise collection state read failed; entitlement unavailable',
    );
    throw error;
  }
}

async function isOwnSubscriptionEntitled(
  userId: string,
  subscription: SubscriptionInfo,
): Promise<boolean> {
  const tier = requireBillingPlanTier(subscription.plan_tier);
  if (!isContractPricedPlan(tier)) return isEntitledSubscriptionStatus(subscription.status);
  return isEntitledSubscriptionStatusForTier(
    tier,
    subscription.status,
    await isEnterpriseCollectionReadOnly(userId),
  );
}

async function holdsWorkspaceMembership(db: DatabaseAdapter, userId: string): Promise<boolean> {
  const rows = await db.query<{ member: number }>(
    'select 1 as member from public.organization_members where user_id = $1 limit 1',
    [userId],
  );
  return rows.length > 0;
}

async function withOwnerSeat(userId: string, own: SubscriptionInfo): Promise<SubscriptionInfo> {
  try {
    const planTier = await resolveOwnerSeatPlanTier(
      getNeonDb(),
      userId,
      own.plan_tier,
      own.stripe_subscription_id,
      own.current_period_end,
    );
    return planTier === own.plan_tier ? own : { ...own, plan_tier: planTier };
  } catch (error) {
    logger.error({ error, userId }, 'Owner seat type lookup failed; entitled at the Standard seat');
    return own;
  }
}

/**
 * What makes an account a real customer, as its own billing resolves without
 * any test-account override: an entitlement on a tier the catalog does not call
 * free of charge, held itself or through a workspace seat; an own row on such a
 * tier even once it has lapsed; or a payment-provider identifier. Purchases are
 * the other half, read by `REAL_CUSTOMER_PURCHASE_MARKERS_SQL`.
 */
export function isRealCustomerEntitlement(bundle: EntitlementBundle): boolean {
  const subscription = bundle.subscription;
  return (
    bundle.source === 'seat' ||
    !isFreeOfChargePlanTier(bundle.plan) ||
    (subscription !== null && !isFreeOfChargePlanTier(subscription.plan_tier)) ||
    Boolean(subscription?.stripe_subscription_id) ||
    Boolean(subscription?.apple_original_transaction_id) ||
    Boolean(subscription?.google_purchase_token)
  );
}

/** `$1` is the account. True when it has bought credits, on the web or in a store. */
export const REAL_CUSTOMER_PURCHASE_MARKERS_SQL = `select
  exists (select 1 from public.credit_transactions t
           where t.user_id = $1 and t.transaction_type = 'purchase') as purchase,
  exists (select 1 from public.expiring_credit_purchases e where e.user_id = $1) as credit_purchase`;

/**
 * Whether an account's own resolution leaves room for a test-account plan
 * override: not a real customer, and no own row on any plan but Free (a Local
 * or BYOK row is the person's own choice of how to run, which an override
 * would silently replace). The write path and the read path ask this one rule.
 */
export function canCarryTestAccountPlanOverride(own: EntitlementBundle): boolean {
  if (isRealCustomerEntitlement(own)) return false;
  return own.subscription === null || isFreeBillingPlanTier(own.subscription.plan_tier);
}

/** The plans a test account may be served as: the self-serve individual plans of the catalog. */
export function isTestAccountPlanOverrideTier(
  value: string | null | undefined,
): value is SelfServeIndividualPlanTier {
  return isSelfServeIndividualPlanTier(value);
}

/** Marks the subscription a test-account override synthesises; never a `subscriptions` row id. */
export const TEST_ACCOUNT_SUBSCRIPTION_ID_PREFIX = 'test-account:';

// The registry entry, read with the purchase markers in one statement so the
// override and the check that no purchase exists come from one snapshot. An
// override with no expiry, or one that has passed, is no override: the clock is
// the database's, so no instance can disagree about it.
const TEST_ACCOUNT_PLAN_OVERRIDE_SQL = `
  select entry.id, entry.plan_override
    from public.test_accounts entry
   where entry.user_id = $1
     and entry.removed_at is null
     and entry.plan_override is not null
     and entry.override_expires_at > now()
     and not exists (select 1 from public.credit_transactions t
                      where t.user_id = $1 and t.transaction_type = 'purchase')
     and not exists (select 1 from public.expiring_credit_purchases e where e.user_id = $1)
   limit 1`;

// Postgres: undefined column, undefined table. The override columns arrive in
// migration 0471; before it is applied there is simply no override.
const OVERRIDE_SCHEMA_ABSENT_CODES = new Set(['42703', '42P01']);

function postgresCode(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : null;
}

// Every plan check of a free account asks whether it carries an override, and
// almost none do. The registry is small and changes by a CEO action, so each
// instance keeps the set of accounts that hold a live override for a few
// seconds and an ordinary account is answered from memory, with no database
// read. An account in the set still gets the exact read above (the purchase
// check included), so the set only ever narrows who is asked. A write through
// the registry clears it on that instance; another instance sees the change
// within the lifetime below, and an override is never served past its own
// database-clock expiry because the exact read re-checks it.
const OVERRIDE_INDEX_SQL = `
  select entry.user_id
    from public.test_accounts entry
   where entry.removed_at is null
     and entry.plan_override is not null
     and entry.override_expires_at > now()`;
const OVERRIDE_INDEX_TTL_MS = 15_000;
const OVERRIDE_INDEX_FAILURE_TTL_MS = 5_000;

let overrideIndex: { ids: ReadonlySet<string>; expiresAt: number } | null = null;
let overrideIndexLoad: Promise<ReadonlySet<string>> | null = null;

/** Forget the cached set of override holders: called after every registry write. */
export function invalidateTestAccountOverrideIndex(): void {
  overrideIndex = null;
}

async function loadOverrideIndex(): Promise<ReadonlySet<string>> {
  if (overrideIndex && overrideIndex.expiresAt > Date.now()) return overrideIndex.ids;
  overrideIndexLoad ??= (async () => {
    try {
      const rows = await getNeonDb().query<{ user_id: string }>(OVERRIDE_INDEX_SQL);
      const ids = new Set(rows.map((row) => row.user_id));
      overrideIndex = { ids, expiresAt: Date.now() + OVERRIDE_INDEX_TTL_MS };
      return ids;
    } catch (error) {
      if (!OVERRIDE_SCHEMA_ABSENT_CODES.has(postgresCode(error) ?? '')) {
        logger.warn({ error }, 'Test account override index read failed; own billing applies');
      }
      const ids: ReadonlySet<string> = new Set();
      overrideIndex = { ids, expiresAt: Date.now() + OVERRIDE_INDEX_FAILURE_TTL_MS };
      return ids;
    } finally {
      overrideIndexLoad = null;
    }
  })();
  return overrideIndexLoad;
}

/**
 * The plan a registered test account is served as, or null. Read on the
 * service connection: callers pass a customer-scoped handle, and the registry
 * is not readable as the customer. A read that fails yields no override, so a
 * registry fault can only ever leave an account on its own billing.
 */
async function readTestAccountPlanOverride(
  userId: string,
): Promise<{ testAccountId: string; tier: SelfServeIndividualPlanTier } | null> {
  if (!(await loadOverrideIndex()).has(userId)) return null;
  try {
    const [row] = await getNeonDb().query<{ id: string; plan_override: string | null }>(
      TEST_ACCOUNT_PLAN_OVERRIDE_SQL,
      [userId],
    );
    if (!row || !isTestAccountPlanOverrideTier(row.plan_override)) return null;
    return { testAccountId: row.id, tier: row.plan_override };
  } catch (error) {
    if (!OVERRIDE_SCHEMA_ABSENT_CODES.has(postgresCode(error) ?? '')) {
      logger.warn({ error, userId }, 'Test account override read failed; own billing applies');
    }
    return null;
  }
}

/**
 * The plan override for a free account that is a registered test account, or
 * null when its own resolution stands. The override never replaces a real
 * customer's billing, whatever the registry says.
 */
async function testAccountOverride(
  userId: string,
  own: EntitlementBundle,
): Promise<EntitlementBundle | null> {
  if (!canCarryTestAccountPlanOverride(own)) return null;
  const override = await readTestAccountPlanOverride(userId);
  if (!override) return null;

  const now = new Date();
  const periodEnd = new Date(now);
  periodEnd.setUTCDate(periodEnd.getUTCDate() + 30);
  return buildBundle(
    userId,
    {
      id: `${TEST_ACCOUNT_SUBSCRIPTION_ID_PREFIX}${override.testAccountId}`,
      user_id: userId,
      plan_tier: override.tier,
      status: 'active',
      current_period_start: now,
      current_period_end: periodEnd,
      cancel_at_period_end: false,
      stripe_subscription_id: null,
      stripe_price_id: null,
      apple_original_transaction_id: null,
      google_purchase_token: null,
      plan_catalog_version: null,
    },
    'test_account',
    true,
  );
}

/**
 * Whether a metered turn for this subscription skips the monthly credit ledger
 * (its allocation and its monthly-limit refusal). Only a plan override on a
 * registered test account does: nothing stands behind it in `subscriptions`, so
 * no ledger row can be keyed to it, and the five-hour and weekly windows stay
 * its limit. The answer is the entitlement owner's, re-resolved here: the id
 * prefix only spares every other account the extra read, it never decides.
 */
export async function servesTestAccountWithoutMonthlyLedger(
  db: DatabaseAdapter,
  userId: string,
  subscription: Pick<SubscriptionInfo, 'id' | 'user_id' | 'plan_tier'>,
): Promise<boolean> {
  if (!subscription.id.startsWith(TEST_ACCOUNT_SUBSCRIPTION_ID_PREFIX)) return false;
  if (subscription.user_id !== userId) return false;
  try {
    const bundle = await resolveEntitlementBundle(db, userId);
    return (
      bundle.source === 'test_account' &&
      bundle.subscription?.id === subscription.id &&
      bundle.plan === subscription.plan_tier
    );
  } catch (error) {
    logger.warn({ error, userId }, 'Test account override re-check failed; the ledger applies');
    return false;
  }
}

/**
 * The one entitlement-resolution entry point. A team member holds no
 * `subscriptions` row of their own, so precedence is: the user's own entitled
 * paid row, then a seat (the active workspace's first, then the earliest-joined
 * organization) that has a seat-bearing plan, an entitled owner subscription
 * and a seat for them within `licensed_seats`, then the user's own lapsed or
 * free row, then none. Last, a registered test account with no billing of its
 * own is served as its plan override, unless the question is what the person
 * holds in their own right (`includeSeats: false`) or the seat lookup failed.
 */
export async function resolveEntitlementBundle(
  db: DatabaseAdapter,
  userId: string,
  options: EntitlementResolutionOptions = {},
): Promise<EntitlementBundle> {
  const bundle = await findEntitlementBundle(db, userId, options);
  if (bundle.denialReason && !options.readOnly) {
    recordCapabilityDenial({
      layer: 'entitlement',
      reason: bundle.denialReason,
      organizationId: bundle.seatSource?.organizationId ?? null,
    });
  }
  return bundle;
}

async function findEntitlementBundle(
  db: DatabaseAdapter,
  userId: string,
  options: EntitlementResolutionOptions,
): Promise<EntitlementBundle> {
  const own = await SubscriptionService.getSubscription(db, userId);
  const ownEntitled = own ? await isOwnSubscriptionEntitled(userId, own) : false;
  const settleOnOwn = (): EntitlementBundle =>
    own
      ? buildBundle(userId, own, 'subscription', ownEntitled)
      : buildBundle(userId, null, 'none', false);
  if (own && ownEntitled && !isFreeBillingPlanTier(requireBillingPlanTier(own.plan_tier))) {
    if (options.includeSeats === false) return settleOnOwn();
    return buildBundle(userId, await withOwnerSeat(userId, own), 'subscription', true);
  }
  if (options.includeSeats === false) return settleOnOwn();

  let seat: SubscriptionInfo | null = null;
  try {
    seat = await resolveSeatSubscription(userId, options.workspaceOrganizationId ?? null);
  } catch (error) {
    logger.error({ error, userId }, 'Seat entitlement lookup failed; falling back to no seat');
    if (options.throwOnSeatLookupError && (await holdsWorkspaceMembership(db, userId))) throw error;
    return settleOnOwn();
  }

  if (!seat) {
    if (options.includeTestAccountOverride === false) return settleOnOwn();
    const base = settleOnOwn();
    return (await testAccountOverride(userId, base)) ?? base;
  }
  if (!options.readOnly) await ensureSeatMemberCreditAccount(db, seat);
  return buildBundle(userId, seat, 'seat', true);
}

/**
 * Entitlement as the metering path must see it. Stripe portal, checkout and
 * account-deletion callers keep asking `getSubscription`: those act on the row
 * the user personally owns, and a seat is not one.
 */
export async function resolveEffectiveSubscription(
  db: DatabaseAdapter,
  userId: string,
): Promise<SubscriptionInfo | null> {
  return (await resolveEntitlementBundle(db, userId)).subscription;
}

/**
 * What one account is entitled to, expressed as a plan tier. Callers that only
 * need the tier resolve through the same bundle as everyone else.
 */
export async function resolveEntitledPlanTier(
  db: DatabaseAdapter,
  userId: string,
  options: EntitlementResolutionOptions = {},
): Promise<BillingPlanTier> {
  return (await resolveEntitlementBundle(db, userId, options)).plan;
}
