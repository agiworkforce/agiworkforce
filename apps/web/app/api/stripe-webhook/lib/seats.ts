import 'server-only';

import type Stripe from 'stripe';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  MAX_PURCHASABLE_SEATS,
  isEntitledSubscriptionStatus,
  isEnterprisePlanTier,
  isEntitledSubscriptionStatusForTier,
  isPerSeatBillingPlan,
  totalTeamSeats,
} from '@agiworkforce/types';
import { resolveSeatQuantities, type SeatLineItem } from '@/lib/billing/team-seat-items';
import { logger } from '@/lib/logger';
import { recordAuditEvent } from '@/lib/security-audit';
import { readOrganizationCollectionState } from '@/lib/services/enterprise-collection-state';
import { organizationFundingSubscriptionSql } from '@/lib/services/entitlement-resolution';

const SEAT_EXPANSION_BLOCKED_AUDIT_REASON = 'seat_expansion_blocked';

interface SeatedSubscription {
  items?: { data?: SeatLineItem[] } | null;
}

export function resolveSubscriptionSeats(subscription: SeatedSubscription): number {
  const seatTypes = resolveSeatQuantities(subscription.items?.data);
  const quantity = seatTypes ? totalTeamSeats(seatTypes) : subscription.items?.data?.[0]?.quantity;
  if (typeof quantity !== 'number' || !Number.isInteger(quantity)) return 1;
  if (quantity < 1) return 1;
  return Math.min(quantity, MAX_PURCHASABLE_SEATS);
}

export function resolveSubscriptionPremiumSeats(subscription: SeatedSubscription): number {
  return resolveSeatQuantities(subscription.items?.data)?.premium ?? 0;
}

export function resolveCheckoutSessionSeats(session: {
  line_items?: { data?: SeatLineItem[] } | null;
}): number | null {
  const seatTypes = resolveSeatQuantities(session.line_items?.data);
  const quantity = seatTypes ? totalTeamSeats(seatTypes) : session.line_items?.data?.[0]?.quantity;
  if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1) return null;
  return Math.min(quantity, MAX_PURCHASABLE_SEATS);
}

export interface PurchasedSeatRecord {
  planTier: string;
  seats: number;
  premiumSeats: number;
  perSeat: boolean;
}

export function buildPurchasedSeatRecord(
  planTier: string,
  subscription: Stripe.Subscription | SeatedSubscription,
): PurchasedSeatRecord {
  const perSeat = isPerSeatBillingPlan(planTier) || isEnterprisePlanTier(planTier.toLowerCase());
  const seats = perSeat ? resolveSubscriptionSeats(subscription) : 1;
  return {
    planTier,
    seats,
    premiumSeats: isPerSeatBillingPlan(planTier)
      ? Math.min(resolveSubscriptionPremiumSeats(subscription), seats)
      : 0,
    perSeat,
  };
}

export type SeatPersistenceOutcome =
  | 'persisted'
  | 'no_organization'
  | 'subscription_mismatch'
  | 'ambiguous_organization'
  | 'seat_expansion_blocked';

/**
 * The one organization a seat event for this subscription may write: the one
 * anchored to it, else the owner's only unbound organization. Keying on the
 * owner alone matched every organization they own, and binding two of them to
 * one subscription violates `idx_organizations_stripe_subscription`, which
 * rolled back the whole webhook event. The anchored organization is written
 * even after its ownership moved, because this subscription still pays for it.
 *
 * Both arguments are SQL placeholders, never input.
 */
function seatTargetOrganizationSql(subscriptionParam: string, ownerParam: string): string {
  const subscription = `${subscriptionParam}::text`;
  const owner = `${ownerParam}::text`;
  return `(
      (${subscription} is not null and target.stripe_subscription_id = ${subscription})
      or (
        not exists (
          select 1
            from public.organizations anchored
           where ${subscription} is not null
             and anchored.stripe_subscription_id = ${subscription}
        )
        and target.owner_user_id = ${owner}
        and (target.stripe_subscription_id is null or ${subscription} is null)
        and not exists (
          select 1
            from public.organizations sibling
           where sibling.owner_user_id = ${owner}
             and sibling.id <> target.id
             and (sibling.stripe_subscription_id is null or ${subscription} is null)
        )
      )
    )`;
}

async function readSeatTargetOrganization(
  db: DatabaseAdapter,
  ownerUserId: string,
  stripeSubscriptionId: string | null,
): Promise<{ id: string; licensed_seats: number } | null> {
  const [organization] = await db.query<{ id: string; licensed_seats: number }>(
    `select id, licensed_seats
       from public.organizations target
      where ${seatTargetOrganizationSql('$1', '$2')}`,
    [stripeSubscriptionId, ownerUserId],
  );
  return organization ?? null;
}

function toLicensedSeatsNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

async function guardEnterpriseSeatExpansion(
  db: DatabaseAdapter,
  ownerUserId: string,
  stripeSubscriptionId: string | null,
  requestedSeats: number,
): Promise<{ blocked: boolean }> {
  const organization = await readSeatTargetOrganization(db, ownerUserId, stripeSubscriptionId);
  if (!organization) return { blocked: false };
  if (requestedSeats <= toLicensedSeatsNumber(organization.licensed_seats))
    return { blocked: false };

  const collectionState = await readOrganizationCollectionState(db, organization.id);
  if (!collectionState.seatExpansionBlocked) return { blocked: false };

  logger.warn(
    {
      organizationId: organization.id,
      ownerUserId,
      requestedSeats,
      licensedSeats: organization.licensed_seats,
      stage: collectionState.stage,
    },
    'Refusing enterprise seat expansion while billing collection blocks new commitments',
  );
  await recordAuditEvent({
    organizationId: organization.id,
    eventType: 'plan_changed',
    severity: 'warning',
    surface: 'stripe_webhook',
    detail: {
      resourceType: 'organization',
      resourceId: organization.id,
      reason: SEAT_EXPANSION_BLOCKED_AUDIT_REASON,
      status: collectionState.stage,
    },
  });
  return { blocked: true };
}

async function applyPremiumSeatCount(
  db: DatabaseAdapter,
  organizationId: string,
  premiumSeats: number,
): Promise<void> {
  await db.query(
    `update public.organizations
        set licensed_premium_seats = $1
      where id = $2
        and licensed_premium_seats is distinct from $1`,
    [premiumSeats, organizationId],
  );
  const demoted = await db.query<{ user_id: string }>(
    `update public.organization_members as member
        set seat_type = 'standard',
            premium_paid_through = greatest(
              member.premium_paid_through,
              (
                select owner_period.current_period_end
                  from public.organizations organization
                  join public.subscriptions owner_period
                    on ${organizationFundingSubscriptionSql('organization', 'owner_period')}
                 where organization.id = member.organization_id
                 limit 1
              )
            )
      where member.organization_id = $1
        and member.seat_type = 'premium'
        and member.status = 'active'
        and (
          select count(*)
            from public.organization_members peer
           where peer.organization_id = member.organization_id
             and peer.seat_type = 'premium'
             and peer.status = 'active'
             and (coalesce(peer.seat_type_changed_at, peer.joined_at), peer.user_id)
                 <= (coalesce(member.seat_type_changed_at, member.joined_at), member.user_id)
        ) > $2
      returning member.user_id`,
    [organizationId, premiumSeats],
  );
  if (demoted.length > 0) {
    logger.warn(
      { organizationId, premiumSeats, demotedMembers: demoted.length },
      'Paid Premium seats fell below the assigned Premium seats; the latest assignments returned to Standard and keep Premium to the end of the paid period',
    );
  }
}

export async function persistPurchasedSeatsOnOrganization(
  db: DatabaseAdapter,
  input: {
    ownerUserId: string;
    seats: number;
    premiumSeats: number;
    planTier: string;
    stripeSubscriptionId: string | null;
    stripeCustomerId: string | null;
  },
): Promise<SeatPersistenceOutcome> {
  if (isEnterprisePlanTier(input.planTier.toLowerCase())) {
    const guard = await guardEnterpriseSeatExpansion(
      db,
      input.ownerUserId,
      input.stripeSubscriptionId,
      input.seats,
    );
    if (guard.blocked) return 'seat_expansion_blocked';
  }

  // The purchased count is written even below the seats in use: entitlement then
  // seats the owner and the earliest members up to it (`SEAT_CANDIDATES_SQL`),
  // and the membership triggers refuse any new seat until the organization is
  // back under its licence (0467).
  const updated = await db.query<{ id: string; licensed_seats: number; seats_consumed: number }>(
    `update public.organizations
        set licensed_seats = $1,
            billing_plan_tier = $2,
            stripe_subscription_id = coalesce($3::text, stripe_subscription_id),
            stripe_customer_id = coalesce($4::text, stripe_customer_id),
            seat_billing_updated_at = now()
      where id = (
              select target.id
                from public.organizations target
               where ${seatTargetOrganizationSql('$3', '$5')}
            )
      returning id, licensed_seats, seats_consumed`,
    [
      input.seats,
      input.planTier,
      input.stripeSubscriptionId,
      input.stripeCustomerId,
      input.ownerUserId,
    ],
  );

  if (updated[0]) {
    await applyPremiumSeatCount(db, updated[0].id, input.premiumSeats);
    logger.info(
      {
        organizationId: updated[0].id,
        ownerUserId: input.ownerUserId,
        licensedSeats: updated[0].licensed_seats,
        licensedPremiumSeats: input.premiumSeats,
        planTier: input.planTier,
      },
      'Persisted purchased seat count onto organization',
    );
    if (toLicensedSeatsNumber(updated[0].seats_consumed) > updated[0].licensed_seats) {
      logger.warn(
        {
          organizationId: updated[0].id,
          licensedSeats: updated[0].licensed_seats,
          seatsConsumed: updated[0].seats_consumed,
        },
        'Purchased seats are below the seats in use; members past the licence hold no seat until seats are freed or bought',
      );
    }
    return 'persisted';
  }

  const owned = await db.query<{ id: string; stripe_subscription_id: string | null }>(
    `select id, stripe_subscription_id
       from public.organizations
      where ($2::text is not null and stripe_subscription_id = $2::text)
         or owner_user_id = $1
      order by id asc`,
    [input.ownerUserId, input.stripeSubscriptionId],
  );
  const unbound = owned.filter((row) => !input.stripeSubscriptionId || !row.stripe_subscription_id);

  if (unbound.length > 1) {
    logger.error(
      {
        ownerUserId: input.ownerUserId,
        incomingSubscriptionId: input.stripeSubscriptionId,
        organizationIds: unbound.map((row) => row.id),
      },
      'CRITICAL: per-seat event matches more than one unbound organization of this owner; seats left unchanged',
    );
    return 'ambiguous_organization';
  }

  if (owned.length === 0) {
    logger.warn(
      { ownerUserId: input.ownerUserId, seats: input.seats, planTier: input.planTier },
      'Per-seat subscription has no organization to attach seats to yet',
    );
    return 'no_organization';
  }

  logger.error(
    {
      organizationId: owned[0]?.id,
      ownerUserId: input.ownerUserId,
      boundSubscriptionId: owned[0]?.stripe_subscription_id,
      incomingSubscriptionId: input.stripeSubscriptionId,
    },
    'CRITICAL: per-seat event targets an organization already bound to a different Stripe subscription',
  );
  return 'subscription_mismatch';
}

export type SubscriptionSeatReader = Pick<Stripe, 'subscriptions'>;

export interface OwnerPurchasedSeats {
  seats: number;
  premiumSeats: number;
  planTier: string;
}

export async function resolvePurchasedSeatsForOwner(
  db: DatabaseAdapter,
  getStripe: () => SubscriptionSeatReader,
  ownerUserId: string,
): Promise<OwnerPurchasedSeats | null> {
  const [row] = await db.query<{
    plan_tier: string | null;
    status: string | null;
    stripe_subscription_id: string | null;
  }>(
    `select plan_tier, status, stripe_subscription_id
       from public.subscriptions
      where user_id = $1
      limit 1`,
    [ownerUserId],
  );

  if (!row?.stripe_subscription_id) return null;
  const planTier = row.plan_tier ?? '';

  if (isEnterprisePlanTier(planTier.toLowerCase())) {
    const [organization] = await db.query<{ id: string }>(
      `select id from public.organizations target
        where ${seatTargetOrganizationSql('$1', '$2')}`,
      [row.stripe_subscription_id, ownerUserId],
    );
    const collectionReadOnly = organization
      ? (await readOrganizationCollectionState(db, organization.id)).readOnly
      : false;
    if (!isEntitledSubscriptionStatusForTier(planTier, row.status, collectionReadOnly)) return null;
  } else {
    if (!isEntitledSubscriptionStatus(row.status)) return null;
    if (!isPerSeatBillingPlan(planTier)) return null;
  }

  const subscription = await getStripe().subscriptions.retrieve(row.stripe_subscription_id);
  const purchased = buildPurchasedSeatRecord(planTier, subscription);

  return { seats: purchased.seats, premiumSeats: purchased.premiumSeats, planTier };
}

/**
 * Returns the organizations a deleted Stripe subscription funded to the unpaid
 * baseline: no paid tier, no Premium seats, and a licence of one seat or the
 * seats in use, whichever is larger, because `organizations_seats_within_license`
 * refuses a licence below the members already seated. The subscription link is
 * cleared in the same statement so a replay finds nothing left to reset.
 */
export async function releaseOrganizationSeatsOfEndedSubscription(
  db: DatabaseAdapter,
  stripeSubscriptionId: string,
): Promise<string[]> {
  const released = await db.query<{ id: string }>(
    `update public.organizations
        set stripe_subscription_id = null,
            billing_plan_tier = null,
            licensed_seats = greatest(1, seats_consumed),
            seat_billing_updated_at = now()
      where stripe_subscription_id = $1
      returning id`,
    [stripeSubscriptionId],
  );
  for (const organization of released) {
    await applyPremiumSeatCount(db, organization.id, 0);
    // Premium time paid for inside the ended subscription ends with it.
    await db.query(
      `update public.organization_members
          set premium_paid_through = null
        where organization_id = $1
          and premium_paid_through is not null`,
      [organization.id],
    );
  }
  return released.map((organization) => organization.id);
}
