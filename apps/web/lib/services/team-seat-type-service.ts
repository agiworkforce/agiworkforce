import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  DEFAULT_TEAM_SEAT_TYPE,
  MIN_PURCHASABLE_SEATS,
  isEntitledSubscriptionStatus,
  isPerSeatBillingPlan,
  normalizeBillingPlanTier,
  normalizeTeamSeatType,
  teamSeatPlanTier,
  teamSeatTypeOfPlan,
  totalTeamSeats,
  type TeamSeatBilling,
  type TeamSeatType,
  type TeamSeatTypeChange,
  type TeamSeatTypeSummary,
} from '@agiworkforce/types';
import { persistPurchasedSeatsOnOrganization } from '@/app/api/stripe-webhook/lib/seats';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import {
  hasBillingWaitlistAccess,
  holdsLivePaidSubscription,
  waitlistAccessRequiredResponse,
} from '@/lib/server/billing-waitlist-access';
import { requireMemberPermission } from '@/lib/services/organization-permission-service';
import {
  DEFAULT_CHECKOUT_CURRENCY,
  getConfiguredPriceId,
  getPricePointForPriceId,
} from '@/lib/pricing';
import {
  SeatTypePaymentPendingError,
  applyTeamSeatReduction,
  openTeamSeatBilling,
  quoteTeamSeatReduction,
  type TeamSeatReductionQuote,
  type TeamSeatReductionStripe,
  type TeamSeatStripe,
} from '@/lib/server/stripe-plan-change';
import {
  lockMembership,
  resolveAuthority,
  type MemberAdministrator,
} from '@/lib/services/organization-member-admin-service';
import {
  organizationFundingSubscriptionSql,
  resolveEntitlementBundle,
} from '@/lib/services/entitlement-resolution';
import { getStripeClientOrNull } from '@/lib/server/stripe-client';
import { loadStripePriceRegistry } from '@/lib/stripe-price-registry';
import { withSeatAccountingErrors } from '@/lib/services/organization-seat-service';
import { SubscriptionService, type SubscriptionInfo } from '@/lib/services/subscription-service';

export { SeatTypePaymentPendingError };

export interface SeatTypeChange extends TeamSeatTypeChange {
  previousSeatType: TeamSeatType;
}

export { waitlistAccessRequiredResponse as seatTypeWaitlistResponse };

export class SeatTypeWaitlistError extends Error {
  constructor() {
    super('Paid seat changes are not open to this workspace yet');
    this.name = 'SeatTypeWaitlistError';
  }
}

const SEAT_BILLING_PERMISSION = 'billing.contracts.manage';

const SEAT_BILLING_DENIED_MESSAGE =
  'Only the workspace owner can change what the workspace pays. An admin can assign a Premium seat that is already paid for and not in use. Nothing was changed.';

export const PREMIUM_SEAT_CEILING_CONSTRAINT = 'organization_members_premium_within_license';

const NO_PAID_PREMIUM_SEAT_MESSAGE =
  'Every paid Premium seat is already assigned. Nothing was changed and nothing was charged.';

interface OrganizationBillingRow {
  owner_user_id: string | null;
  billing_plan_tier: string | null;
  stripe_subscription_id: string | null;
  stripe_customer_id: string | null;
}

interface MemberSeatRow {
  user_id: string;
  seat_type: string | null;
  premium_paid_through: string | Date | null;
}

async function ownSubscriptionOf(
  privileged: DatabaseAdapter,
  ownerUserId: string,
): Promise<SubscriptionInfo | null> {
  return (await resolveEntitlementBundle(privileged, ownerUserId, { includeSeats: false }))
    .subscription;
}

/** Whose subscription funds the workspace, which after a transfer is not always its owner's. */
async function readPayerUserId(
  privileged: DatabaseAdapter,
  organizationId: string,
): Promise<string | null> {
  const [row] = await privileged.query<{ payer_user_id: string | null }>(
    `select funding.user_id as payer_user_id
       from public.organizations organization
       join public.subscriptions funding
         on ${organizationFundingSubscriptionSql('organization', 'funding')}
      where organization.id = $1
      limit 1`,
    [organizationId],
  );
  return row?.payer_user_id ?? null;
}

async function readFundingSubscription(
  privileged: DatabaseAdapter,
  organizationId: string,
): Promise<SubscriptionInfo | null> {
  const payerUserId = await readPayerUserId(privileged, organizationId);
  return payerUserId ? ownSubscriptionOf(privileged, payerUserId) : null;
}

function isPremiumCeilingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as Record<string, unknown>;
  if (record['constraint'] === PREMIUM_SEAT_CEILING_CONSTRAINT) return true;
  const text = error instanceof Error ? `${error.message} ${String(error.cause ?? '')}` : '';
  return text.includes('no paid Premium seat left');
}

export interface OwnerSubscriptionIds {
  stripeSubscriptionId: string;
  stripeCustomerId: string | null;
}

/**
 * The Stripe ids an organization owned by `ownerUserId` is billed through: the owner's own
 * subscription, when it is a live per-seat Team plan that no organization is bound to yet.
 * The unique index on `organizations.stripe_subscription_id` allows one organization per
 * subscription, so a subscription already anchored elsewhere returns null.
 */
export async function readUnboundOwnerTeamSubscription(
  db: DatabaseAdapter,
  ownerUserId: string,
): Promise<OwnerSubscriptionIds | null> {
  const [row] = await db.query<{
    plan_tier: string | null;
    status: string | null;
    stripe_subscription_id: string | null;
    stripe_customer_id: string | null;
    bound: boolean;
  }>(
    `select s.plan_tier, s.status, s.stripe_subscription_id, s.stripe_customer_id,
            exists (
              select 1 from public.organizations bound
               where bound.stripe_subscription_id = s.stripe_subscription_id
            ) as bound
       from public.subscriptions s
      where s.user_id = $1
      limit 1`,
    [ownerUserId],
  );
  if (!row?.stripe_subscription_id || row.bound) return null;
  if (!isEntitledSubscriptionStatus(row.status)) return null;
  if (!isPerSeatBillingPlan(row.plan_tier ?? '')) return null;
  return {
    stripeSubscriptionId: row.stripe_subscription_id,
    stripeCustomerId: row.stripe_customer_id,
  };
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as Record<string, unknown>;
  const cause = record['cause'] as Record<string, unknown> | undefined;
  return record['code'] === '23505' || cause?.['code'] === '23505';
}

async function bindOrganizationToOwnerSubscription(
  privileged: DatabaseAdapter,
  organizationId: string,
  ownerUserId: string,
): Promise<boolean> {
  const ids = await readUnboundOwnerTeamSubscription(privileged, ownerUserId);
  if (!ids) return false;
  try {
    const bound = await privileged.query<{ id: string }>(
      `update public.organizations
          set stripe_subscription_id = $2,
              stripe_customer_id = coalesce($3::text, stripe_customer_id)
        where id = $1
          and owner_user_id = $4
          and stripe_subscription_id is null
          and not exists (
            select 1 from public.organizations other where other.stripe_subscription_id = $2
          )
        returning id`,
      [organizationId, ids.stripeSubscriptionId, ids.stripeCustomerId, ownerUserId],
    );
    return bound.length > 0;
  } catch (error) {
    // A concurrent first call for another workspace won the one-organization-per-subscription index.
    if (isUniqueViolation(error)) return false;
    throw error;
  }
}

async function selectOrganizationBilling(
  privileged: DatabaseAdapter,
  organizationId: string,
): Promise<OrganizationBillingRow> {
  const [row] = await privileged.query<OrganizationBillingRow>(
    `select owner_user_id, billing_plan_tier, stripe_subscription_id, stripe_customer_id
       from public.organizations
      where id = $1
      limit 1`,
    [organizationId],
  );
  if (!row) throw createError.notFound('Organization not found');
  return row;
}

async function readOrganizationBilling(
  privileged: DatabaseAdapter,
  organizationId: string,
): Promise<OrganizationBillingRow> {
  const read = () => selectOrganizationBilling(privileged, organizationId);
  let row = await read();
  // A workspace created before this bound it (or by an older build) is bound on first use, but
  // only when it is itself a per-seat Team workspace: a second, unpurchased workspace of the same
  // owner must not take the subscription that the seat-holding workspace needs.
  if (
    !row.stripe_subscription_id &&
    row.owner_user_id &&
    teamSeatTypeOfPlan(normalizeBillingPlanTier(row.billing_plan_tier)) === DEFAULT_TEAM_SEAT_TYPE
  ) {
    if (await bindOrganizationToOwnerSubscription(privileged, organizationId, row.owner_user_id)) {
      row = await read();
    }
  }
  if (
    teamSeatTypeOfPlan(normalizeBillingPlanTier(row.billing_plan_tier)) !==
      DEFAULT_TEAM_SEAT_TYPE ||
    !row.stripe_subscription_id ||
    !row.owner_user_id
  ) {
    throw createError.conflict(
      'Seat types are part of a Team plan billed on the web. This workspace has no Team subscription to change.',
    );
  }
  return row;
}

async function raisePremiumAllowance(
  privileged: DatabaseAdapter,
  organizationId: string,
  memberUserId: string,
): Promise<void> {
  try {
    const funding = await readFundingSubscription(privileged, organizationId);
    if (!funding) return;
    const catalogVersion = funding.plan_catalog_version ?? null;
    await SubscriptionService.carryCreditsForUpgradePeriod(
      memberUserId,
      funding.id,
      teamSeatPlanTier('standard'),
      teamSeatPlanTier('premium'),
      funding.current_period_start,
      funding.current_period_end,
      privileged,
      { previous: catalogVersion, next: catalogVersion },
    );
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('No credit account found')) return;
    logger.error(
      { error, memberUserId },
      'The usage ledger of a new Premium seat was not raised to the Premium allowance for this period',
    );
  }
}

function paidThroughStillCovers(
  paidThrough: string | Date | null,
  periodEnd: string | null,
): boolean {
  if (!paidThrough || !periodEnd) return false;
  const until = new Date(paidThrough).getTime();
  return until > Date.now() && until <= new Date(periodEnd).getTime();
}

async function requireSeatBillingAuthority(organizationId: string, actorId: string) {
  await requireMemberPermission(
    organizationId,
    actorId,
    SEAT_BILLING_PERMISSION,
    SEAT_BILLING_DENIED_MESSAGE,
  );
}

/**
 * Ownership can move while the previous owner's card still pays. Nobody may add to
 * that card then: not the new owner, whose card it is not, and not the payer, who
 * no longer decides what the workspace buys.
 */
async function requireOwnerPays(
  privileged: DatabaseAdapter,
  organizationId: string,
  ownerUserId: string,
): Promise<void> {
  const payerUserId = await readPayerUserId(privileged, organizationId);
  if (payerUserId === null || payerUserId === ownerUserId) return;
  throw createError
    .conflict(
      'The plan that pays for this workspace belongs to someone who no longer owns it, so no Premium seat can be added to it. Once that plan ends, the owner can buy a new one with the seats they need. Nothing was changed.',
    )
    .asUserSafe();
}

async function requirePaidChangesOpen(
  privileged: DatabaseAdapter,
  payer: DatabaseAdapter,
  ownerUserId: string,
): Promise<void> {
  if (holdsLivePaidSubscription(await ownSubscriptionOf(privileged, ownerUserId))) return;
  if (await hasBillingWaitlistAccess(payer, ownerUserId)) return;
  throw new SeatTypeWaitlistError();
}

async function recordPaidThrough(
  privileged: DatabaseAdapter,
  input: { organizationId: string; userId: string; paidThrough: string },
): Promise<void> {
  try {
    await privileged.execute(
      `update public.organization_members
          set premium_paid_through = $3::timestamptz
        where organization_id = $1 and user_id = $2 and seat_type = 'standard'`,
      [input.organizationId, input.userId, input.paidThrough],
    );
  } catch (error) {
    logger.error(
      { error, organizationId: input.organizationId, userId: input.userId },
      'The paid Premium period of a seat moved to Standard was not recorded; the member is on Standard limits now',
    );
  }
}

export interface ChangeMemberSeatTypeInput {
  organizationId: string;
  administrator: MemberAdministrator;
  targetUserId: string;
  seatType: TeamSeatType;
  idempotencyKey?: string | null;
}

export interface SeatTypeDependencies {
  privileged: DatabaseAdapter;
  stripe: TeamSeatStripe;
}

export async function changeMemberSeatType(
  db: DatabaseAdapter,
  dependencies: SeatTypeDependencies,
  input: ChangeMemberSeatTypeInput,
): Promise<SeatTypeChange> {
  const { privileged, stripe } = dependencies;
  if (input.administrator.kind !== 'member') {
    throw createError
      .forbidden(
        'A workspace API key cannot change seat types, because a seat type changes what the workspace pays. Change it in the workspace console.',
      )
      .asUserSafe();
  }

  const actorId = input.administrator.userId;
  let ownerUserId: string | null = null;
  let stripeIds: { subscriptionId: string; customerId: string | null } | null = null;

  const change = await withSeatAccountingErrors(() =>
    db.transaction(async (tx): Promise<SeatTypeChange> => {
      await lockMembership(tx, input.organizationId);
      await resolveAuthority(tx, input.organizationId, input.administrator);

      const [member] = await tx.query<MemberSeatRow>(
        `select user_id, seat_type, premium_paid_through
           from public.organization_members
          where organization_id = $1 and user_id = $2 and status = 'active'
          limit 1`,
        [input.organizationId, input.targetUserId],
      );
      if (!member) throw createError.notFound('Member not found in this organization');

      const organization = await readOrganizationBilling(privileged, input.organizationId);
      ownerUserId = organization.owner_user_id;
      const subscriptionId = organization.stripe_subscription_id as string;
      stripeIds = { subscriptionId, customerId: organization.stripe_customer_id };

      const billing = await openTeamSeatBilling(stripe, subscriptionId);
      const seats = billing.seats;
      const previousSeatType = normalizeTeamSeatType(member.seat_type);

      if (previousSeatType === input.seatType) {
        return {
          seatType: input.seatType,
          previousSeatType,
          billing: 'none',
          premiumPaidThrough: null,
          seats,
        };
      }

      billing.assertChangeable();

      if (input.seatType === 'premium') {
        const [assigned] = await tx.query<{ assigned: string }>(
          `select count(*)::text as assigned
             from public.organization_members
            where organization_id = $1 and seat_type = 'premium' and status = 'active'`,
          [input.organizationId],
        );
        const assignedPremium = Number.parseInt(assigned?.assigned ?? '0', 10);
        const paidSeatFree = seats.premium > assignedPremium;
        const restored = paidThroughStillCovers(member.premium_paid_through, billing.paidThrough);
        if (!paidSeatFree && seats.standard < 1) {
          throw createError.conflict(NO_PAID_PREMIUM_SEAT_MESSAGE);
        }
        if (!paidSeatFree) {
          await requireOwnerPays(
            privileged,
            input.organizationId,
            organization.owner_user_id as string,
          );
          await requireSeatBillingAuthority(input.organizationId, actorId);
          if (!restored)
            await requirePaidChangesOpen(privileged, tx, organization.owner_user_id as string);
        }
        const nextSeats = paidSeatFree
          ? seats
          : await billing.moveSeat({
              seats: { standard: seats.standard - 1, premium: seats.premium + 1 },
              charge: !restored,
              idempotencyKey: input.idempotencyKey ?? null,
            });

        await persistPurchasedSeatsOnOrganization(privileged, {
          ownerUserId: organization.owner_user_id as string,
          seats: totalTeamSeats(nextSeats),
          premiumSeats: nextSeats.premium,
          planTier: teamSeatPlanTier('standard'),
          stripeSubscriptionId: subscriptionId,
          stripeCustomerId: organization.stripe_customer_id,
        });

        try {
          await tx.execute(
            `update public.organization_members
                set seat_type = 'premium', premium_paid_through = null
              where organization_id = $1 and user_id = $2`,
            [input.organizationId, input.targetUserId],
          );
        } catch (error) {
          if (isPremiumCeilingError(error)) {
            throw createError.conflict(NO_PAID_PREMIUM_SEAT_MESSAGE);
          }
          throw error;
        }

        return {
          seatType: 'premium',
          previousSeatType,
          billing: paidSeatFree
            ? 'uses_paid_seat'
            : restored
              ? 'restored_paid_seat'
              : 'charged_now',
          premiumPaidThrough: null,
          seats: nextSeats,
        };
      }

      if (!billing.paidThrough) {
        throw createError.conflict(
          'The billing period of this subscription could not be read. Nothing was changed.',
        );
      }
      const paidSeat = seats.premium >= 1;
      const paidThrough = paidSeat ? billing.paidThrough : null;
      if (paidSeat) await requireSeatBillingAuthority(input.organizationId, actorId);

      // Written before Stripe is asked to lower the count: the membership trigger locks the
      // organization row, so the subscription webhook reconciling the lower count waits for this
      // commit and sees this member already on Standard instead of demoting a different one.
      await tx.execute(
        `update public.organization_members
            set seat_type = 'standard'
          where organization_id = $1 and user_id = $2`,
        [input.organizationId, input.targetUserId],
      );

      const nextSeats = paidSeat
        ? await billing.moveSeat({
            seats: { standard: seats.standard + 1, premium: seats.premium - 1 },
            charge: false,
            idempotencyKey: input.idempotencyKey ?? null,
          })
        : seats;

      return {
        seatType: 'standard',
        previousSeatType,
        billing: paidSeat ? 'reduced_at_renewal' : 'none',
        premiumPaidThrough: paidThrough,
        seats: nextSeats,
      };
    }),
  );

  if (change.premiumPaidThrough) {
    await recordPaidThrough(privileged, {
      organizationId: input.organizationId,
      userId: input.targetUserId,
      paidThrough: change.premiumPaidThrough,
    });
  }

  if (change.billing === 'reduced_at_renewal' && ownerUserId && stripeIds) {
    const ids: { subscriptionId: string; customerId: string | null } = stripeIds;
    await persistPurchasedSeatsOnOrganization(privileged, {
      ownerUserId,
      seats: totalTeamSeats(change.seats),
      premiumSeats: change.seats.premium,
      planTier: teamSeatPlanTier('standard'),
      stripeSubscriptionId: ids.subscriptionId,
      stripeCustomerId: ids.customerId,
    }).catch((error: unknown) => {
      logger.error(
        { error, organizationId: input.organizationId },
        'Seat counts were not stored after a seat returned to Standard; the subscription webhook stores them',
      );
    });
  }

  if (change.billing === 'charged_now' || change.billing === 'uses_paid_seat') {
    await raisePremiumAllowance(privileged, input.organizationId, input.targetUserId);
  }

  return change;
}

async function readSeatBilling(
  privileged: DatabaseAdapter,
  organizationId: string,
): Promise<TeamSeatBilling | null> {
  const funding = await readFundingSubscription(privileged, organizationId);
  await loadStripePriceRegistry(getStripeClientOrNull());
  const point = funding?.stripe_price_id ? getPricePointForPriceId(funding.stripe_price_id) : null;
  if (!point || teamSeatTypeOfPlan(point.plan) === null) return null;
  return {
    interval: point.interval,
    currency: point.currency,
    premiumSeatsSold:
      point.currency === DEFAULT_CHECKOUT_CURRENCY &&
      getConfiguredPriceId(teamSeatPlanTier('premium'), point.interval) !== undefined,
  };
}

export async function readSeatTypeSummary(
  privileged: DatabaseAdapter,
  organizationId: string,
): Promise<TeamSeatTypeSummary | null> {
  const [row] = await privileged.query<{
    billing_plan_tier: string | null;
    licensed_premium_seats: number | string | null;
    premium_seats_assigned: number | string | null;
  }>(
    `select organization.billing_plan_tier,
            organization.licensed_premium_seats,
            (
              select count(*)
                from public.organization_members member
               where member.organization_id = organization.id
                 and member.seat_type = 'premium'
                 and member.status = 'active'
            ) as premium_seats_assigned
       from public.organizations organization
      where organization.id = $1
      limit 1`,
    [organizationId],
  );
  if (
    !row ||
    teamSeatTypeOfPlan(normalizeBillingPlanTier(row.billing_plan_tier)) !== DEFAULT_TEAM_SEAT_TYPE
  ) {
    return null;
  }
  const billing = await readSeatBilling(privileged, organizationId);
  const licensedPremiumSeats = Number(row.licensed_premium_seats ?? 0);
  if (!billing || (!billing.premiumSeatsSold && licensedPremiumSeats === 0)) return null;
  return {
    licensedPremiumSeats,
    premiumSeatsAssigned: Number(row.premium_seats_assigned ?? 0),
    billing,
  };
}

export interface SeatReductionRequest {
  organizationId: string;
  actorId: string;
  seats: number;
  prorationDate?: number;
  idempotencyKey?: string;
}

export interface SeatReductionPreview extends TeamSeatReductionQuote {
  seatsInUse: number;
  pendingInvitations: number;
  minimumSeats: number;
}

const SEAT_REDUCTION_DENIED_MESSAGE =
  'Only the workspace owner can change what the workspace pays. Nothing was changed.';

async function readSeatsHeld(
  db: DatabaseAdapter,
  organizationId: string,
): Promise<{ members: number; pendingInvitations: number; consumed: number }> {
  const [row] = await db.query<{
    members: number | string;
    pending: number | string;
    consumed: number | string | null;
  }>(
    `select (select count(*) from public.organization_members
              where organization_id = $1 and status = 'active') as members,
            (select count(*) from public.organization_invitations
              where organization_id = $1 and status = 'pending' and expires_at > now()) as pending,
            (select seats_consumed from public.organizations where id = $1) as consumed`,
    [organizationId],
  );
  return {
    members: Number(row?.members ?? 0),
    pendingInvitations: Number(row?.pending ?? 0),
    consumed: Number(row?.consumed ?? 0),
  };
}

function seatFloor(held: { members: number; pendingInvitations: number; consumed: number }): {
  inUse: number;
  minimumSeats: number;
} {
  const inUse = Math.max(held.members + held.pendingInvitations, held.consumed);
  return { inUse, minimumSeats: Math.max(MIN_PURCHASABLE_SEATS, inUse) };
}

async function requireReducibleSeats(
  db: DatabaseAdapter,
  request: SeatReductionRequest,
): Promise<ReturnType<typeof seatFloor> & { pendingInvitations: number }> {
  await requireMemberPermission(
    request.organizationId,
    request.actorId,
    SEAT_BILLING_PERMISSION,
    SEAT_REDUCTION_DENIED_MESSAGE,
  );
  const held = await readSeatsHeld(db, request.organizationId);
  const floor = seatFloor(held);
  if (request.seats < floor.minimumSeats) {
    throw createError.conflict(
      `${floor.inUse} ${floor.inUse === 1 ? 'seat is' : 'seats are'} in use, counting members and pending invitations, and a Team plan has at least ${MIN_PURCHASABLE_SEATS}. Remove members or revoke invitations first. Nothing was changed.`,
    );
  }
  return { ...floor, pendingInvitations: held.pendingInvitations };
}

export async function previewSeatReduction(
  privileged: DatabaseAdapter,
  stripe: TeamSeatReductionStripe,
  request: SeatReductionRequest,
): Promise<SeatReductionPreview> {
  const floor = await requireReducibleSeats(privileged, request);
  const organization = await readOrganizationBilling(privileged, request.organizationId);
  const quote = await quoteTeamSeatReduction(
    stripe,
    organization.stripe_subscription_id as string,
    request.seats,
  );
  return {
    ...quote,
    seatsInUse: floor.inUse,
    pendingInvitations: floor.pendingInvitations,
    minimumSeats: floor.minimumSeats,
  };
}

// A quote is good for as long as the upgrade preview token is (10 minutes). The date comes from the
// browser, so it is bounded here: a back-dated value would credit seats the workspace already used.
const MAX_PRORATION_DATE_AGE_SECONDS = 10 * 60;
const MAX_PRORATION_DATE_SKEW_SECONDS = 60;

function requireFreshProrationDate(prorationDate: number): void {
  const now = Math.floor(Date.now() / 1000);
  if (
    prorationDate > now + MAX_PRORATION_DATE_SKEW_SECONDS ||
    prorationDate < now - MAX_PRORATION_DATE_AGE_SECONDS
  ) {
    throw createError.validation(
      'This seat quote has expired. Review the credit again and confirm. Nothing was changed.',
    );
  }
}

export async function reduceTeamSeats(
  db: DatabaseAdapter,
  dependencies: { privileged: DatabaseAdapter; stripe: TeamSeatReductionStripe },
  request: SeatReductionRequest & { prorationDate: number; idempotencyKey: string },
): Promise<{ standard: number; premium: number }> {
  const { privileged, stripe } = dependencies;
  requireFreshProrationDate(request.prorationDate);
  return withSeatAccountingErrors(() =>
    db.transaction(async (tx) => {
      // Members and invitations are frozen while the count is checked and lowered, so a seat
      // taken a moment ago cannot end up past the new licence.
      await lockMembership(tx, request.organizationId);
      await requireReducibleSeats(tx, request);
      const organization = await readOrganizationBilling(privileged, request.organizationId);
      const subscriptionId = organization.stripe_subscription_id as string;
      const applied = await applyTeamSeatReduction(stripe, subscriptionId, request.seats, {
        prorationDate: request.prorationDate,
        idempotencyKey: request.idempotencyKey,
      });
      await persistPurchasedSeatsOnOrganization(privileged, {
        ownerUserId: organization.owner_user_id as string,
        seats: totalTeamSeats(applied),
        premiumSeats: applied.premium,
        planTier: teamSeatPlanTier('standard'),
        stripeSubscriptionId: subscriptionId,
        stripeCustomerId: organization.stripe_customer_id,
      });
      return applied;
    }),
  );
}
