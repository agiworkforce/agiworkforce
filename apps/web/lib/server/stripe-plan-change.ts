import 'server-only';

import {
  currentPlanKey,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  TEAM_SEAT_TYPE_LABELS,
  getBillingPlanPricing,
  isEntitledSubscriptionStatus,
  isPerSeatBillingPlan,
  isSelfServeIndividualPlanTier,
  normalizeBillingPlanTier,
  planOffersBillingInterval,
  teamSeatPlanTier,
  totalTeamSeats,
  type BillingInterval,
  type BillingPlanTier,
  type SelfServeIndividualPlanTier,
  type TeamSeatQuantities,
  type TeamSeatType,
} from '@agiworkforce/types';
import type Stripe from 'stripe';
import type {
  DowngradeBlock,
  DowngradeTarget,
  PlanChangeState,
  RecurringPrice,
  ScheduledPlanChange,
} from '@/features/billing/lib/billing-account-types';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import {
  primarySeatLineItem,
  resolveSeatQuantities,
  seatLineItemOfType,
  seatTypeOfLineItem,
} from '@/lib/billing/team-seat-items';
import { resolvePlanTier } from '@/lib/price-tier-mapping';
import { getPriceSelectionForCurrency } from '@/lib/server/localized-pricing-service';
import { ACCOUNT_SUSPENSION_RENEWAL_METADATA_KEY } from '@/lib/server/payments/stripe-provider';
import { upcomingPhaseOf } from '@/lib/server/stripe-subscription-schedule';
import type { ManagedStripeSubscription } from '@/lib/server/stripe-upgrade-subscription';
import { getSubscriptionPeriod } from '@/lib/stripe-types';

export type CheckoutBillingInterval = 'monthly' | 'yearly';

export function checkoutBillingIntervalFromStripePrice(
  recurring: Stripe.Price.Recurring | null | undefined,
): CheckoutBillingInterval | null {
  if (!recurring || recurring.interval_count !== 1) return null;
  if (recurring.interval === 'month') return 'monthly';
  if (recurring.interval === 'year') return 'yearly';
  return null;
}

export function assertUpgradeBillingInterval(
  recurring: Stripe.Price.Recurring | null | undefined,
  requestedInterval: CheckoutBillingInterval,
  targetPlan: string,
): void {
  const currentInterval = checkoutBillingIntervalFromStripePrice(recurring);
  if (!currentInterval) {
    throw new Error('The current Stripe billing interval could not be verified');
  }
  if (currentInterval === requestedInterval) return;
  if (!planOffersBillingInterval(targetPlan, currentInterval)) return;
  throw new Error(
    `Mid-cycle upgrades keep your current ${currentInterval} billing cadence. Select ${currentInterval} billing to upgrade now.`,
  );
}

function sellsCadence(plan: BillingPlanTier, price: RecurringPrice): boolean {
  return planOffersBillingInterval(plan, price.interval);
}

export const TIER_ORDER: Readonly<Record<string, number>> = Object.freeze({
  free: 0,
  premium: 1,
  team: 1.5,
  max: 2,
  ultra: 3,
  enterprise: 4,
});

export function isUpgrade(from: string, to: string): boolean {
  return (TIER_ORDER[currentPlanKey(to)] ?? -1) > (TIER_ORDER[currentPlanKey(from)] ?? -1);
}

export type PlanChangeKind = 'tier_upgrade' | 'seat_increase';

export type PlanChangeAnchor = 'now' | 'unchanged';

export function planChangeAnchor(kind: PlanChangeKind): PlanChangeAnchor {
  return kind === 'seat_increase' ? 'unchanged' : 'now';
}

/**
 * The preview and the charge must use the same anchor or the number quoted and
 * the number charged come from different rules. A tier upgrade restarts the
 * cycle, and Stripe refuses to pin that to the quoted instant: "You cannot
 * specify `proration_date` when `billing_cycle_anchor=now`" (production,
 * 2026-08-14). Its reset to a chosen time is a public preview for flexible
 * billing mode only (docs.stripe.com/billing/subscriptions/billing-cycle, read
 * 2026-12-25); once released, it can replace the drift allowance below. A seat
 * increase keeps the renewal date, so the added seats co-term with the seats
 * already held, and `proration_date` pins the charge to the quoted instant.
 */
export function planChangeProration(
  anchor: PlanChangeAnchor,
  prorationDate: number,
):
  | { proration_behavior: 'always_invoice'; billing_cycle_anchor: 'now' }
  | {
      proration_behavior: 'always_invoice';
      billing_cycle_anchor: 'unchanged';
      proration_date: number;
    } {
  return anchor === 'unchanged'
    ? {
        proration_behavior: 'always_invoice',
        billing_cycle_anchor: 'unchanged',
        proration_date: prorationDate,
      }
    : { proration_behavior: 'always_invoice', billing_cycle_anchor: 'now' };
}

/**
 * What Stripe will actually charge the moment the upgrade is confirmed.
 *
 * NOT `preview.amount_due`. `invoices.createPreview` defaults to
 * `preview_mode: 'next'`, so its total also carries the NEXT period's recurring
 * subscription line, a line that is not billed today, so quoting it overstates
 * the charge by one full period of the new plan.
 *
 * `subscriptions.update` with `proration_behavior: 'always_invoice'` raises an
 * invoice containing the proration lines only, with no renewal line.
 *
 * Stripe's guidance is to select `parent.subscription_item_details.proration`,
 * and tax is summed per line because the figure shown must be the amount taken,
 * which is tax-inclusive.
 */
export interface UpgradeChargeBreakdown {
  /** One row per proration line, in Stripe's order, for an itemized receipt. */
  lineItems: { description: string; amountCents: number }[];
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  /** Invoice total before the customer balance is applied. */
  totalCents: number;
  /**
   * Stripe's customer balance, signed as Stripe signs it: positive is owed and
   * increases what is taken, negative is credit and reduces it. Separate from
   * the total because it is not part of the invoice, it is settled against it.
   */
  appliedBalanceCents: number;
  totalDueTodayCents: number;
  creditToBalanceCents: number;
  /** End of the period being started, so the UI can state the renewal date. */
  renewsAt: string | null;
}

/**
 * Under `billing_cycle_anchor: 'now'` the invoice holds two kinds of line, and
 * both are due today:
 *
 *   proration=true   -$1.05   Unused time on Premium
 *   proration=false  $20.00   1 x Premium (at $20.00 / month)
 *
 * The new plan's charge is NOT a proration line, because the cycle restarts and
 * a full period is being bought outright. Filtering to proration lines would
 * therefore show the credit and drop the charge it offsets, quoting -$1.05.
 * Every line on this preview belongs on the bill.
 */
function isProrationLine(line: Stripe.InvoiceLineItem): boolean {
  return (
    line.parent?.subscription_item_details?.proration === true ||
    line.parent?.invoice_item_details?.proration === true
  );
}

/**
 * A seat increase co-terms: the added seats are charged only for the rest of
 * the current period and renew with the seats already held, so the renewal
 * date does not move. That preview carries the next period's recurring line
 * as well, which is not billed today, so only proration lines are due now.
 */
export function immediateProrationBreakdown(
  preview: Stripe.Invoice,
  anchor: PlanChangeAnchor,
): UpgradeChargeBreakdown {
  const allLines = preview.lines?.data ?? [];
  const lines = anchor === 'unchanged' ? allLines.filter(isProrationLine) : allLines;

  let subtotalCents = 0;
  let discountCents = 0;
  let taxCents = 0;
  const lineItems = lines.map((line) => {
    const tax = (line.taxes ?? []).reduce(
      (sum: number, entry: { amount?: number }) => sum + (entry.amount ?? 0),
      0,
    );
    subtotalCents += line.amount;
    discountCents += (line.discount_amounts ?? []).reduce((sum, entry) => sum + entry.amount, 0);
    taxCents += tax;
    return { description: line.description ?? '', amountCents: line.amount };
  });

  // The charge line is the positive one; credits for unused time are negative.
  // Its period end is the new renewal date, which the anchor reset has moved.
  const chargeLine = lines.find((line) => line.amount > 0);
  const periodEnd = (chargeLine as { period?: { end?: number } } | undefined)?.period?.end;

  const totalCents = subtotalCents - discountCents + taxCents;
  const appliedBalanceCents = preview.starting_balance ?? 0;
  const netCents = totalCents + appliedBalanceCents;

  return {
    lineItems,
    subtotalCents,
    discountCents,
    taxCents,
    totalCents,
    appliedBalanceCents,
    totalDueTodayCents: Math.max(0, netCents),
    creditToBalanceCents: Math.max(0, -netCents),
    renewsAt: typeof periodEnd === 'number' ? new Date(periodEnd * 1000).toISOString() : null,
  };
}

const ROUNDING_CENTS = 2;

/**
 * How far today's figures may move only because time passed. A plan change is prorated by Stripe
 * at the moment it is applied, so the credit for the current plan shrinks by the second; the
 * doubling leaves room for tax on it. A seat change is pinned to the quoted instant.
 */
export function upgradeQuoteDriftCents(input: {
  anchor: PlanChangeAnchor;
  item: Stripe.SubscriptionItem;
  quotedAtSeconds: number;
  nowSeconds: number;
}): number {
  const { anchor, item, quotedAtSeconds, nowSeconds } = input;
  if (anchor === 'unchanged') return 0;
  const periodSeconds = item.current_period_end - item.current_period_start;
  const periodCents = (item.price.unit_amount ?? 0) * (item.quantity ?? 1);
  if (!(periodSeconds > 0) || periodCents <= 0) return ROUNDING_CENTS;
  const elapsedSeconds = Math.max(0, nowSeconds - quotedAtSeconds);
  return Math.ceil((2 * periodCents * elapsedSeconds) / periodSeconds) + ROUNDING_CENTS;
}

const PERSONAL_TO_ORGANIZATION_REFUSAL =
  'Team starts as a new plan, so a personal plan cannot be upgraded to it here. Nothing was charged. Contact sales to move, or buy Team on the pricing page after your current plan ends.';

/** Why no upgrade leads from one plan to the other, or null when one does. */
export function upgradeRefusal(from: string, to: string): string | null {
  const perSeatTarget = isPerSeatBillingPlan(to);
  if (perSeatTarget && currentPlanKey(from) === currentPlanKey(to)) return null;
  if (perSeatTarget && !isPerSeatBillingPlan(from)) return PERSONAL_TO_ORGANIZATION_REFUSAL;
  return isUpgrade(from, to)
    ? null
    : `Cannot upgrade from ${from} to ${to}. Use the billing portal to change or downgrade your plan.`;
}

export type PlanChangeDecision =
  { allowed: true; kind: PlanChangeKind } | { allowed: false; reason: string };

export function classifyPlanChange(input: {
  currentTier: string;
  targetPlan: string;
  requestedSeats: number;
  currentSeats: number;
}): PlanChangeDecision {
  const { currentTier, targetPlan, requestedSeats, currentSeats } = input;

  if (currentTier === targetPlan && isPerSeatBillingPlan(targetPlan)) {
    if (requestedSeats > currentSeats) return { allowed: true, kind: 'seat_increase' };
    if (requestedSeats === currentSeats) {
      return {
        allowed: false,
        reason: `Your subscription already has ${currentSeats} ${currentSeats === 1 ? 'seat' : 'seats'}.`,
      };
    }
    return {
      allowed: false,
      reason:
        'Reduce seats from Settings, Workspace, where seats in use and pending invitations are checked first.',
    };
  }

  if (isPerSeatBillingPlan(currentTier)) {
    return {
      allowed: false,
      reason:
        'Changing an organization plan is handled in billing management so seats and member access stay in step.',
    };
  }
  const refusal = upgradeRefusal(currentTier, targetPlan);
  if (refusal) return { allowed: false, reason: refusal };

  return { allowed: true, kind: 'tier_upgrade' };
}

export function currentSeatsFromStripeItem(quantity: number | null | undefined): number {
  return typeof quantity === 'number' && Number.isInteger(quantity) && quantity >= 1 ? quantity : 1;
}

export interface SeatChangeBasis {
  item: Stripe.SubscriptionItem;
  currentSeats: number;
  premiumSeats: number;
  premiumRecurringCents: number;
}

export function seatChangeBasis(subscription: Stripe.Subscription): SeatChangeBasis | null {
  const item = primarySeatLineItem(subscription.items.data);
  if (!item) return null;
  const seatTypes = resolveSeatQuantities(subscription.items.data);
  const premiumLine = seatLineItemOfType(subscription.items.data, 'premium');
  const premiumSeats = seatTypes?.premium ?? 0;
  return {
    item,
    currentSeats: seatTypes
      ? Math.max(totalTeamSeats(seatTypes), 1)
      : currentSeatsFromStripeItem(item.quantity),
    premiumSeats,
    premiumRecurringCents: (premiumLine?.price.unit_amount ?? 0) * premiumSeats,
  };
}

export function planChangeItems(
  basis: SeatChangeBasis,
  priceId: string,
  requestedSeats: number,
): Array<{ id?: string; price: string; quantity: number }> {
  const quantity = requestedSeats - basis.premiumSeats;
  return seatTypeOfLineItem(basis.item) === 'premium'
    ? [{ price: priceId, quantity }]
    : [{ id: basis.item.id, price: priceId, quantity }];
}

export function planChangeApplied(
  subscription: Stripe.Subscription,
  priceId: string,
  requestedSeats: number,
): boolean {
  const applied = seatChangeBasis(subscription);
  return (
    applied !== null &&
    subscription.items.data.some((line) => line.price.id === priceId) &&
    applied.currentSeats === requestedSeats
  );
}

const STRIPE_INTERVAL: Readonly<Record<BillingInterval, 'month' | 'year'>> = {
  monthly: 'month',
  yearly: 'year',
};

const DOWNGRADE_BLOCK_MESSAGE: Readonly<Record<DowngradeBlock, string>> = {
  pending_cancellation:
    'This plan is set to end, so it cannot switch plans. Resume it first, then choose a smaller plan.',
  organization_plan:
    'Organization plans change in Manage billing, so seats and member access stay in step.',
  lowest_plan: 'This is already the smallest paid plan. Cancel the plan to stop paying for it.',
};

interface ResolvedTargetPrice {
  priceId: string;
  price: RecurringPrice;
}

function isoFromSeconds(seconds: number | null | undefined): string | null {
  return typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
    ? new Date(seconds * 1000).toISOString()
    : null;
}

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : value.id;
}

function isLivePrice(price: string | Stripe.Price | Stripe.DeletedPrice): price is Stripe.Price {
  return typeof price !== 'string' && price.deleted !== true;
}

function recurringPriceOf(
  price: Stripe.Price | null | undefined,
  quantity: number,
): RecurringPrice | null {
  if (!price || typeof price.unit_amount !== 'number') return null;
  const interval = checkoutBillingIntervalFromStripePrice(price.recurring);
  return interval
    ? { amountCents: price.unit_amount * quantity, currency: price.currency, interval }
    : null;
}

function currentItemOf(subscription: Stripe.Subscription): Stripe.SubscriptionItem | null {
  return primarySeatLineItem(subscription.items.data);
}

function currentPriceOf(subscription: Stripe.Subscription): RecurringPrice | null {
  const item = currentItemOf(subscription);
  const price = recurringPriceOf(item?.price, item?.quantity ?? 1);
  if (!price || !resolveSeatQuantities(subscription.items.data)) return price;
  const amountCents = subscription.items.data.reduce(
    (total, line) =>
      seatTypeOfLineItem(line) === null
        ? total
        : total + (line.price.unit_amount ?? 0) * (line.quantity ?? 0),
    0,
  );
  return { ...price, amountCents };
}

function cancelAtOf(subscription: Stripe.Subscription): string | null {
  return (
    isoFromSeconds(subscription.cancel_at) ??
    (subscription.cancel_at_period_end
      ? isoFromSeconds(currentItemOf(subscription)?.current_period_end)
      : null)
  );
}

/** Stripe's portal cancels with `cancel_at` and leaves the boolean false. */
export function isSetToEnd(
  subscription: Pick<Stripe.Subscription, 'cancel_at_period_end' | 'cancel_at'>,
): boolean {
  return subscription.cancel_at_period_end === true || Boolean(subscription.cancel_at);
}

export function currentPlanOf(managed: ManagedStripeSubscription): BillingPlanTier {
  const priceId = currentItemOf(managed.subscription)?.price.id;
  return normalizeBillingPlanTier(
    resolvePlanTier(managed.subscription.metadata, priceId) ?? managed.row.plan_tier,
  );
}

function downgradeBlockOf(plan: BillingPlanTier, cancelAt: string | null): DowngradeBlock | null {
  if (!isSelfServeIndividualPlanTier(plan)) return 'organization_plan';
  if (cancelAt) return 'pending_cancellation';
  return SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.indexOf(plan) === 0 ? 'lowest_plan' : null;
}

function lowerPlansThan(plan: SelfServeIndividualPlanTier): SelfServeIndividualPlanTier[] {
  return SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.slice(
    0,
    SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.indexOf(plan),
  ).reverse();
}

async function resolveTargetPrice(
  plan: SelfServeIndividualPlanTier,
  current: RecurringPrice,
): Promise<ResolvedTargetPrice | null> {
  const intervals: BillingInterval[] =
    current.interval === 'yearly' && planOffersBillingInterval(plan, 'yearly')
      ? ['yearly', 'monthly']
      : ['monthly'];
  for (const interval of intervals) {
    const selection = await getPriceSelectionForCurrency(plan, interval, current.currency);
    if (selection && selection.currency.toLowerCase() === current.currency.toLowerCase()) {
      return {
        priceId: selection.priceId,
        price: { amountCents: selection.amountMinor, currency: selection.currency, interval },
      };
    }
  }
  return null;
}

async function cadenceSwitchOf(
  plan: BillingPlanTier,
  current: RecurringPrice | null,
  cancelAt: string | null,
): Promise<DowngradeTarget | null> {
  if (!current || cancelAt || !isSelfServeIndividualPlanTier(plan) || sellsCadence(plan, current)) {
    return null;
  }
  const targetPrice = await resolveTargetPrice(plan, current);
  return targetPrice ? { plan, price: targetPrice.price } : null;
}

async function downgradeTargetsOf(
  plan: SelfServeIndividualPlanTier,
  current: RecurringPrice,
): Promise<DowngradeTarget[]> {
  const resolved = await Promise.all(
    lowerPlansThan(plan).map(async (target) => {
      const targetPrice = await resolveTargetPrice(target, current);
      return targetPrice ? { plan: target, price: targetPrice.price } : null;
    }),
  );
  return resolved.filter((target): target is DowngradeTarget => target !== null);
}

function currentPhaseOf(
  schedule: Stripe.SubscriptionSchedule,
): Stripe.SubscriptionSchedule.Phase | null {
  const current = schedule.current_phase;
  if (!current) return null;
  return schedule.phases.find((phase) => phase.start_date === current.start_date) ?? null;
}

async function readScheduledChange(
  stripe: Stripe,
  subscription: Stripe.Subscription,
  plan: BillingPlanTier,
  current: RecurringPrice | null,
): Promise<ScheduledPlanChange | null> {
  const scheduleId = idOf(subscription.schedule);
  if (!scheduleId) return null;
  const schedule = await stripe.subscriptionSchedules.retrieve(scheduleId, {
    expand: ['phases.items.price'],
  });
  const phase = upcomingPhaseOf(schedule);
  const item = phase?.items[0];
  if (!phase || !item) return null;
  const nextTier = resolvePlanTier(phase.metadata, idOf(item.price));
  if (!nextTier) return null;
  const nextPlan = normalizeBillingPlanTier(nextTier);
  const price = isLivePrice(item.price) ? recurringPriceOf(item.price, item.quantity ?? 1) : null;
  if (nextPlan === plan && (!price || price.interval === current?.interval)) return null;
  return {
    plan: nextPlan,
    effectiveAt: new Date(phase.start_date * 1000).toISOString(),
    price,
  };
}

export async function readPlanChangeState(
  stripe: Stripe,
  managed: ManagedStripeSubscription,
): Promise<PlanChangeState> {
  const { subscription } = managed;
  const plan = currentPlanOf(managed);
  const price = currentPriceOf(subscription);
  const cancelAt = cancelAtOf(subscription);
  const downgradeBlock = downgradeBlockOf(plan, cancelAt);
  const [scheduledChange, downgradeTargets, cadenceSwitch] = await Promise.all([
    readScheduledChange(stripe, subscription, plan, price),
    !downgradeBlock && price && isSelfServeIndividualPlanTier(plan)
      ? downgradeTargetsOf(plan, price)
      : Promise.resolve([]),
    cadenceSwitchOf(plan, price, cancelAt),
  ]);

  return {
    plan,
    status: subscription.status,
    price,
    periodEnd: isoFromSeconds(currentItemOf(subscription)?.current_period_end),
    trialStart: isoFromSeconds(subscription.trial_start),
    trialEnd: isoFromSeconds(subscription.trial_end),
    cancelAt,
    scheduledChange,
    downgradeTargets,
    downgradeBlock,
    cadenceSwitch,
  };
}

function phaseItemsOf(
  phase: Stripe.SubscriptionSchedule.Phase,
): Stripe.SubscriptionScheduleUpdateParams.Phase.Item[] {
  return phase.items.map((item) => ({
    price: typeof item.price === 'string' ? item.price : item.price.id,
    quantity: item.quantity ?? 1,
  }));
}

function phaseDiscountsOf(
  phase: Stripe.SubscriptionSchedule.Phase,
): Stripe.SubscriptionScheduleUpdateParams.Phase.Discount[] {
  return phase.discounts.flatMap<Stripe.SubscriptionScheduleUpdateParams.Phase.Discount>(
    (entry) => {
      const discount = idOf(entry.discount);
      if (discount) return [{ discount }];
      const coupon = idOf(entry.coupon);
      if (coupon) return [{ coupon }];
      const promotionCode = idOf(entry.promotion_code);
      return promotionCode ? [{ promotion_code: promotionCode }] : [];
    },
  );
}

export async function scheduleDowngrade(
  stripe: Stripe,
  managed: ManagedStripeSubscription,
  target: SelfServeIndividualPlanTier,
  idempotencyKey: string,
): Promise<void> {
  const plan = currentPlanOf(managed);
  const block = downgradeBlockOf(plan, cancelAtOf(managed.subscription));
  const current = currentPriceOf(managed.subscription);
  const switchesCadence = target === plan && current !== null && !sellsCadence(plan, current);
  // The smallest plan has no plan below it, yet a cadence no longer sold can still be left.
  if (block && !(block === 'lowest_plan' && switchesCadence)) {
    throw createError.conflict(DOWNGRADE_BLOCK_MESSAGE[block]);
  }

  if (
    !current ||
    !isSelfServeIndividualPlanTier(plan) ||
    !(switchesCadence || lowerPlansThan(plan).includes(target))
  ) {
    throw createError.validation(
      `${getBillingPlanPricing(target).label} is not a smaller plan than your current one.`,
    );
  }

  const targetPrice = await resolveTargetPrice(target, current);
  if (!targetPrice) {
    throw createError.conflict(
      `${getBillingPlanPricing(target).label} is not available in your billing currency. Nothing was changed.`,
    );
  }

  const existingScheduleId = idOf(managed.subscription.schedule);
  const schedule = existingScheduleId
    ? await stripe.subscriptionSchedules.retrieve(existingScheduleId)
    : await stripe.subscriptionSchedules.create(
        { from_subscription: managed.subscription.id },
        { idempotencyKey: `${idempotencyKey}:schedule` },
      );
  const phase = currentPhaseOf(schedule);
  if (!phase) {
    throw createError
      .serviceUnavailable(
        'Your billing period could not be read. Nothing was changed; please try again.',
      )
      .asUserSafe();
  }

  const discounts = phaseDiscountsOf(phase);
  await stripe.subscriptionSchedules.update(
    schedule.id,
    {
      end_behavior: 'release',
      proration_behavior: 'none',
      phases: [
        {
          start_date: phase.start_date,
          end_date: phase.end_date,
          items: phaseItemsOf(phase),
          discounts,
          ...(phase.trial_end ? { trial_end: phase.trial_end } : {}),
        },
        {
          items: [{ price: targetPrice.priceId, quantity: 1 }],
          discounts,
          duration: { interval: STRIPE_INTERVAL[targetPrice.price.interval], interval_count: 1 },
          metadata: { plan_tier: target },
        },
      ],
    },
    { idempotencyKey: `${idempotencyKey}:phases` },
  );
}

export interface KeptPlan {
  managed: ManagedStripeSubscription;
  cancelAtPeriodEnd: boolean;
  canceledAt: string | null;
}

export async function keepCurrentPlan(
  stripe: Stripe,
  managed: ManagedStripeSubscription,
  idempotencyKey: string,
): Promise<KeptPlan> {
  const subscription = await releaseAndResume(stripe, managed.subscription, idempotencyKey);
  return {
    managed: { ...managed, subscription },
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    canceledAt: isoFromSeconds(subscription.canceled_at),
  };
}

export class ScheduledChangeReleasedError extends Error {
  constructor(cause: unknown) {
    super('The scheduled plan change was released, but the plan could not be resumed', { cause });
    this.name = 'ScheduledChangeReleasedError';
  }
}

async function releaseAndResume(
  stripe: Stripe,
  subscription: Stripe.Subscription,
  idempotencyKey: string,
): Promise<Stripe.Subscription> {
  const scheduleId = idOf(subscription.schedule);
  if (!scheduleId) return resumeSubscription(stripe, subscription, idempotencyKey);
  await stripe.subscriptionSchedules.release(
    scheduleId,
    {},
    { idempotencyKey: `${idempotencyKey}:release` },
  );
  try {
    return await resumeSubscription(stripe, subscription, idempotencyKey);
  } catch (error) {
    throw new ScheduledChangeReleasedError(error);
  }
}

async function resumeSubscription(
  stripe: Stripe,
  subscription: Stripe.Subscription,
  idempotencyKey: string,
): Promise<Stripe.Subscription> {
  const expand = ['items.data.price'];
  if (subscription.cancel_at_period_end) {
    return stripe.subscriptions.update(
      subscription.id,
      {
        cancel_at_period_end: false,
        // A cancellation after this one is the customer's, so no suspension may claim it.
        ...(subscription.metadata?.[ACCOUNT_SUSPENSION_RENEWAL_METADATA_KEY]
          ? { metadata: { [ACCOUNT_SUSPENSION_RENEWAL_METADATA_KEY]: '' } }
          : {}),
        expand,
      },
      { idempotencyKey: `${idempotencyKey}:resume` },
    );
  }
  if (subscription.cancel_at) {
    return stripe.subscriptions.update(
      subscription.id,
      { cancel_at: '', expand },
      { idempotencyKey: `${idempotencyKey}:resume` },
    );
  }
  return stripe.subscriptions.retrieve(subscription.id, { expand });
}

export type TeamSeatStripe = Pick<Stripe, 'subscriptions'>;

export class SeatTypePaymentPendingError extends Error {
  readonly paymentUrl: string | null;

  constructor(pending: { paymentUrl: string | null }) {
    super('The Premium seat charge has not completed');
    this.name = 'SeatTypePaymentPendingError';
    this.paymentUrl = pending.paymentUrl;
  }
}

export interface TeamSeatMove {
  seats: TeamSeatQuantities;
  charge: boolean;
  idempotencyKey: string | null;
}

export interface TeamSeatBillingHandle {
  seats: TeamSeatQuantities;
  paidThrough: string | null;
  assertChangeable(): void;
  moveSeat(move: TeamSeatMove): Promise<TeamSeatQuantities>;
}

function requireSeatQuantities(subscription: Stripe.Subscription): TeamSeatQuantities {
  const seats = resolveSeatQuantities(subscription.items.data);
  if (!seats) {
    throw createError.conflict(
      'This subscription is not billed at a current Team seat price, so its seat types cannot be changed here. Nothing was changed.',
    );
  }
  return seats;
}

function requireChangeableSubscription(subscription: Stripe.Subscription): void {
  if (!isEntitledSubscriptionStatus(subscription.status)) {
    throw createError.conflict(
      'Resolve the current billing status in Manage billing before changing seat types. Nothing was changed.',
    );
  }
  if (isSetToEnd(subscription)) {
    throw createError.conflict(
      'This plan is scheduled to end, so seat types cannot be changed. Resume the subscription from billing first. Nothing was charged.',
    );
  }
  if (subscription.pending_update) {
    throw createError.conflict(
      'An earlier seat change is waiting for its payment to complete. Finish or cancel that payment in Manage billing first.',
    );
  }
}

async function seatPriceId(
  seatType: TeamSeatType,
  subscription: Stripe.Subscription,
): Promise<string> {
  const interval = checkoutBillingIntervalFromStripePrice(
    subscription.items.data[0]?.price.recurring,
  );
  const selection = interval
    ? await getPriceSelectionForCurrency(
        teamSeatPlanTier(seatType),
        interval,
        subscription.currency,
      )
    : null;
  if (!selection || selection.currency.toLowerCase() !== subscription.currency.toLowerCase()) {
    throw createError.conflict(
      `${TEAM_SEAT_TYPE_LABELS[seatType]} seats are not sold in ${subscription.currency.toUpperCase()} with this billing period. Nothing was changed.`,
    );
  }
  return selection.priceId;
}

async function seatLineUpdate(
  subscription: Stripe.Subscription,
  seatType: TeamSeatType,
  quantity: number,
): Promise<Stripe.SubscriptionUpdateParams.Item> {
  const line = seatLineItemOfType(subscription.items.data, seatType);
  return line
    ? { id: line.id, quantity }
    : { price: await seatPriceId(seatType, subscription), quantity };
}

function hostedInvoiceUrl(subscription: Stripe.Subscription): string | null {
  const invoice = subscription.latest_invoice;
  return invoice && typeof invoice === 'object' ? (invoice.hosted_invoice_url ?? null) : null;
}

// Both quantities are written as absolute values: an increment here would charge twice on a
// retried request.
async function moveTeamSeat(
  stripe: TeamSeatStripe,
  subscription: Stripe.Subscription,
  move: TeamSeatMove,
): Promise<TeamSeatQuantities> {
  const items = [
    await seatLineUpdate(subscription, 'standard', move.seats.standard),
    await seatLineUpdate(subscription, 'premium', move.seats.premium),
  ];
  const updated = await stripe.subscriptions.update(
    subscription.id,
    move.charge
      ? {
          items,
          proration_behavior: 'always_invoice',
          billing_cycle_anchor: 'unchanged',
          payment_behavior: 'pending_if_incomplete',
          expand: ['latest_invoice'],
        }
      : { items, proration_behavior: 'none' },
    move.idempotencyKey
      ? { idempotencyKey: `seat-type:${subscription.id}:${move.idempotencyKey}` }
      : undefined,
  );
  if (updated.pending_update) {
    throw new SeatTypePaymentPendingError({ paymentUrl: hostedInvoiceUrl(updated) });
  }
  const applied = requireSeatQuantities(updated);
  if (applied.standard !== move.seats.standard || applied.premium !== move.seats.premium) {
    logger.error(
      { subscriptionId: subscription.id, expected: move.seats, applied },
      'Stripe returned a seat type change without the requested quantities applied',
    );
    throw createError.internal('The seat change could not be verified with the payment provider');
  }
  return applied;
}

export async function openTeamSeatBilling(
  stripe: TeamSeatStripe,
  subscriptionId: string,
): Promise<TeamSeatBillingHandle> {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
    expand: ['items.data.price'],
  });
  const period = getSubscriptionPeriod(subscription);
  return {
    seats: requireSeatQuantities(subscription),
    paidThrough: period ? new Date(period.end * 1000).toISOString() : null,
    assertChangeable: () => requireChangeableSubscription(subscription),
    moveSeat: (move) => moveTeamSeat(stripe, subscription, move),
  };
}

export type TeamSeatReductionStripe = Pick<Stripe, 'subscriptions' | 'invoices'>;

export interface TeamSeatReductionQuote {
  seats: TeamSeatQuantities;
  currentSeats: TeamSeatQuantities;
  currency: string;
  interval: CheckoutBillingInterval;
  /** Unused time on the removed seats, credited toward the next invoice. Never refunded to the card. */
  creditCents: number;
  /** What every renewal costs after the change, before tax. */
  recurringCents: number;
  renewsAt: string | null;
  prorationDate: number;
}

function isProrationInvoiceLine(line: Stripe.InvoiceLineItem): boolean {
  return (
    line.parent?.subscription_item_details?.proration === true ||
    line.parent?.invoice_item_details?.proration === true
  );
}

/**
 * Seat reduction removes Standard seats only: Premium seats are bought and assigned on purpose,
 * so a reduction never silently takes one away. The credit is Stripe's own proration for the
 * unused part of the period, applied to the next invoice, because the removed seats stop at once;
 * the preview and the change share `prorationDate` so the number quoted is the number credited.
 */
async function reducedSeatItems(
  subscription: Stripe.Subscription,
  requestedTotal: number,
): Promise<{
  current: TeamSeatQuantities;
  next: TeamSeatQuantities;
  items: Stripe.SubscriptionUpdateParams.Item[];
}> {
  requireChangeableSubscription(subscription);
  const current = requireSeatQuantities(subscription);
  const next = { standard: requestedTotal - current.premium, premium: current.premium };
  if (next.standard < 0 || requestedTotal >= totalTeamSeats(current)) {
    throw createError.validation('Choose fewer seats than the workspace pays for now.');
  }
  return {
    current,
    next,
    items: [await seatLineUpdate(subscription, 'standard', next.standard)],
  };
}

export async function quoteTeamSeatReduction(
  stripe: TeamSeatReductionStripe,
  subscriptionId: string,
  requestedTotal: number,
  prorationDate: number = Math.floor(Date.now() / 1000),
): Promise<TeamSeatReductionQuote> {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
    expand: ['items.data.price'],
  });
  const { current, next, items } = await reducedSeatItems(subscription, requestedTotal);
  const interval = checkoutBillingIntervalFromStripePrice(
    subscription.items.data[0]?.price.recurring,
  );
  if (!interval) {
    throw createError.conflict('The billing period of this subscription could not be read.');
  }
  const customer =
    typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id;
  const preview = await stripe.invoices.createPreview({
    customer,
    subscription: subscription.id,
    subscription_details: {
      items,
      proration_behavior: 'create_prorations',
      proration_date: prorationDate,
    },
  });
  const credit = (preview.lines?.data ?? [])
    .filter(isProrationInvoiceLine)
    .reduce((sum, line) => sum + line.amount, 0);
  const unit = (type: TeamSeatType) =>
    seatLineItemOfType(subscription.items.data, type)?.price.unit_amount ?? 0;
  const period = getSubscriptionPeriod(subscription);
  return {
    seats: next,
    currentSeats: current,
    currency: subscription.currency,
    interval,
    creditCents: Math.max(0, -credit),
    recurringCents: unit('standard') * next.standard + unit('premium') * next.premium,
    renewsAt: period ? new Date(period.end * 1000).toISOString() : null,
    prorationDate,
  };
}

export async function applyTeamSeatReduction(
  stripe: TeamSeatReductionStripe,
  subscriptionId: string,
  requestedTotal: number,
  options: { prorationDate: number; idempotencyKey: string },
): Promise<TeamSeatQuantities> {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
    expand: ['items.data.price'],
  });
  const held = resolveSeatQuantities(subscription.items.data);
  if (held && totalTeamSeats(held) === requestedTotal) return held;
  const { next, items } = await reducedSeatItems(subscription, requestedTotal);
  const updated = await stripe.subscriptions.update(
    subscription.id,
    {
      items,
      proration_behavior: 'create_prorations',
      proration_date: options.prorationDate,
    },
    { idempotencyKey: `seat-reduce:${subscription.id}:${options.idempotencyKey}` },
  );
  const applied = requireSeatQuantities(updated);
  if (applied.standard !== next.standard || applied.premium !== next.premium) {
    logger.error(
      { subscriptionId: subscription.id, expected: next, applied },
      'Stripe returned a seat reduction without the requested quantities applied',
    );
    throw createError.internal('The seat change could not be verified with the payment provider');
  }
  return applied;
}
