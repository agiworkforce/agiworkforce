import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  BILLING_ERROR_REASONS,
  STORE_CHARGE_ID_PREFIX,
  refundingStoreOf,
  STATUTORY_REPAYMENT_DAYS,
  STATUTORY_WITHDRAWAL_DAYS,
  type RefundPolicy,
  type OperatorAccountBilling,
  type OperatorDisputeView,
  type OperatorRefundDecision,
  type OperatorRefundRequestView,
  type OperatorRefundStripeReason,
  type RefundAssessment,
  type RefundChargeKind,
  type RefundRequestReason,
  type RefundRequestStatus,
  type RefundRequestView,
  type RefundableChargeView,
} from '@/lib/billing/refund-requests';
import { MICROUSD_PER_USD } from '@agiworkforce/types';

import { EEA_COUNTRY_CODES } from '@/lib/eu-access';
import { logger } from '@/lib/logger';
import { MICROUSD_PER_LEDGER_CENT } from '@/lib/server/managed-usage-policy';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  SETTINGS_EVENT,
  SETTING_RESOURCE_TYPE,
  readSettingStrict,
} from '@/lib/server/settings-registry';
import { organizationFundingSubscriptionSql } from '@/lib/services/entitlement-resolution';
import {
  CHARGE_REFUND_LEDGER_DESCRIPTION_PREFIX,
  REFUND_REQUEST_METADATA_KEY,
  type NormalizedCharge,
  type NormalizedPeriod,
  type NormalizedRefund,
  type NormalizedRefundReason,
  type NormalizedSubscriptionPayment,
  type NormalizedWithdrawalConsent,
} from '@/lib/server/payments/domain';
import {
  cancelStripeSubscriptionNow,
  findStripeRefundsForRequest,
  listStripeCustomerCharges,
  readStripeCustomerCountry,
  readStripePaymentCustomer,
  readStripeSubscriptionPayment,
  refundStripeCharge,
  retrieveStripeCharge,
  retrieveStripeRefund,
} from '@/lib/server/payments/stripe-provider';
import { isStripeCustomerId, isStripeSubscriptionId } from '@/lib/server/stripe-resource-ids';
import { insertNotification } from '@/lib/services/notification-service';
import { storedCustomerText } from '@/lib/support/stored-text';

const DAY_MS = 86_400_000;
const CUSTOMER_CHARGE_LIMIT = 24;
const OPERATOR_LIST_LIMIT = 100;
const REFUND_REQUEST_LOCK_SQL = `select pg_advisory_xact_lock(hashtextextended('agi:billing-refund-requests:' || $1, 0))`;
const STATUTORY_WITHDRAWAL_COUNTRIES: ReadonlySet<string> = new Set([...EEA_COUNTRY_CODES, 'GB']);
const STRIPE_REFUND_REFUSALS: Readonly<Record<string, string>> = {
  charge_already_refunded: 'This payment is already refunded.',
  charge_disputed: 'This payment is disputed, so Stripe does not allow a refund while it is open.',
  amount_too_large: 'The amount is more than can still be refunded on this payment.',
  refund_disputed_payment: 'This payment is disputed, so Stripe does not allow a refund.',
};

export class RefundRequestRefusal extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
  ) {
    super(message);
    this.name = 'RefundRequestRefusal';
  }
}

/**
 * The discretionary refund policy as the settings registry resolves it now.
 * Null when any value cannot be read or is not valid: the caller then refunds
 * nothing automatically and leaves every request to a person, so a store that
 * cannot be read never widens what is paid (D-2026-12-13-05).
 */
export async function readRefundPolicy(): Promise<RefundPolicy | null> {
  const [window, perAccount, ceiling] = await Promise.all(
    REFUND_POLICY_SETTING_KEYS.map((key) => readSettingStrict(key)),
  );
  if (!window || !perAccount || !ceiling) return null;
  return {
    unusedWindowDays: Number(window.value),
    discretionaryPerAccount: Number(perAccount.value),
    autoCeilingMicrousd: Number(ceiling.value),
  };
}

/** The registry keys of the discretionary refund policy; changing one changes the published refund policy. */
export const REFUND_POLICY_SETTING_KEYS = [
  'REFUND_UNUSED_WINDOW_DAYS',
  'REFUND_DISCRETIONARY_PER_ACCOUNT',
  'REFUND_AUTO_CEILING_MICROUSD',
] as const;

/**
 * When a refund-policy setting last changed (set or rolled back), from the
 * settings audit record, which is the version history of these runtime values.
 * Null when none has changed or the record cannot be read.
 */
export async function readRefundPolicyChangedAt(): Promise<Date | null> {
  try {
    const [row] = await getNeonDb().query<{ changed_at: string | Date | null }>(
      `select max(created_at) as changed_at
         from public.security_audit_logs
        where event_type = $1
          and details->>'resource_type' = $2
          and details->>'resource_id' = any($3::text[])`,
      [SETTINGS_EVENT, SETTING_RESOURCE_TYPE, REFUND_POLICY_SETTING_KEYS],
    );
    return row?.changed_at ? new Date(row.changed_at) : null;
  } catch (error) {
    logger.warn({ error }, 'The refund policy settings history could not be read');
    return null;
  }
}

const MICROUSD_PER_CENT = MICROUSD_PER_USD / 100;

/** Refund metadata naming whether the refund ends the plan it pays back, for a refund that finishes later. */
export const END_PLAN_METADATA_KEY = 'end_plan';

/** Whether an automatic refund of this amount is above the configured ceiling (or cannot be compared to it). */
function exceedsAutoCeiling(policy: RefundPolicy, currency: string, cents: number): boolean {
  if (policy.autoCeilingMicrousd <= 0) return false;
  if (currency.toLowerCase() !== 'usd') return true;
  return cents * MICROUSD_PER_CENT > policy.autoCeilingMicrousd;
}

interface RefundRequestRow {
  id: string;
  /** Null once the account was erased (detached financial record, D-2026-12-13-12). */
  user_id: string | null;
  charge_id: string;
  charge_kind: RefundChargeKind;
  charge_amount_cents: string | number;
  charge_currency: string;
  charge_created_at: string | Date;
  reason: RefundRequestReason;
  details: string | null;
  statutory_withdrawal: boolean;
  billing_country: string | null;
  assessment: RefundAssessment;
  assessed_refund_cents: string | number | null;
  status: RefundRequestStatus;
  refund_amount_cents: string | number | null;
  decision_note: string | null;
  decided_at: string | Date | null;
  created_at: string | Date;
}

interface DisputeRow {
  id: string;
  charge_id: string;
  amount_cents: string | number;
  currency: string;
  reason: string | null;
  stripe_status: string;
  outcome: 'open' | 'won' | 'lost';
  opened_at: string | Date;
  closed_at: string | Date | null;
  restored_at: string | Date | null;
}

interface CreditPeriodFacts {
  allocatedMicrousd: number;
  usedMicrousd: number;
  topUpMicrousd: number;
  unsettledTopUpRefundMicrousd: number;
}

interface UnsettledTopUpRefundRow {
  charge_id: string;
  charge_amount_cents: string | number;
  refund_cents: string | number | null;
}

interface SeatMemberUsage {
  allowanceMicrousd: number;
  usedMicrousd: number;
  /** Licensed seats beyond the filer's and the members' rows: paid for, never used. */
  unusedSeats: number;
  largestSeatAllowanceMicrousd: number;
}

interface RefundFacts {
  credits: CreditPeriodFacts | null;
  planPeriod: NormalizedPeriod | null;
  fundsSeatMembers: boolean;
  seatMemberUsage: SeatMemberUsage;
}

interface RefundDecision {
  assessment: RefundAssessment;
  refundCents: number | null;
}

interface WithdrawalTerms {
  refundCents: number | null;
  prorated: boolean;
}

const REQUEST_COLUMNS = `id, user_id, charge_id, charge_kind, charge_amount_cents, charge_currency,
  charge_created_at, reason, details, statutory_withdrawal, billing_country, assessment,
  assessed_refund_cents, status, refund_amount_cents, decision_note, decided_at, created_at`;

function iso(value: string | Date): string {
  return new Date(value).toISOString();
}

function isoOrNull(value: string | Date | null): string | null {
  return value === null ? null : iso(value);
}

function numberOrNull(value: string | number | null): number | null {
  return value === null ? null : Number(value);
}

function toRefundRequestView(row: RefundRequestRow): RefundRequestView {
  return {
    id: row.id,
    chargeId: row.charge_id,
    chargeKind: row.charge_kind,
    chargeAmountCents: Number(row.charge_amount_cents),
    chargeCurrency: row.charge_currency,
    chargeCreatedAt: iso(row.charge_created_at),
    reason: row.reason,
    details: row.details,
    assessment: row.assessment,
    assessedRefundCents: numberOrNull(row.assessed_refund_cents),
    status: row.status,
    refundAmountCents: numberOrNull(row.refund_amount_cents),
    decisionNote: row.decision_note,
    decidedAt: isoOrNull(row.decided_at),
    createdAt: iso(row.created_at),
  };
}

function toOperatorRequestView(row: RefundRequestRow): OperatorRefundRequestView {
  return {
    ...toRefundRequestView(row),
    userId: row.user_id,
    billingCountry: row.billing_country,
    statutoryWithdrawal: row.statutory_withdrawal,
  };
}

export interface StatutoryRepaymentClock {
  dueAt: string;
  daysRemaining: number;
  overdue: boolean;
}

/**
 * A pending request the law gives a 14-day withdrawal right on. `minimumCents`
 * is what the refund policy says is owed, worked out when the request was
 * filed; null when the records could not price it. `floorCents` is what a
 * reviewer must refund unless they record an override reason: the owed amount,
 * or the whole payment when it could not be priced.
 */
export interface StatutoryWithdrawalTerms {
  minimumCents: number | null;
  floorCents: number;
  repayment: StatutoryRepaymentClock;
}

export interface PendingRefundRequestView extends OperatorRefundRequestView {
  statutory: StatutoryWithdrawalTerms | null;
}

/**
 * A payment as the operator sees it. `statutoryOwedCents` is what a 14-day
 * withdrawal of it is owed under the refund policy, including a seated plan's
 * that the customer view leaves to a person (`withdrawalRefundCents` null).
 */
export interface OperatorRefundableChargeView extends RefundableChargeView {
  statutoryOwedCents: number | null;
  statutoryOwedProrated: boolean;
}

export interface OperatorAccountBillingView extends Omit<OperatorAccountBilling, 'charges'> {
  charges: OperatorRefundableChargeView[];
}

type StatutoryRequestFacts = Pick<
  RefundRequestRow,
  'charge_id' | 'reason' | 'billing_country' | 'charge_created_at' | 'created_at'
> & {
  assessed_refund_cents: string | number | null;
  charge_amount_cents: string | number;
};

function statutoryTermsOf(row: StatutoryRequestFacts, now: Date): StatutoryWithdrawalTerms | null {
  const filedAt = new Date(row.created_at);
  if (
    !isStatutoryWithdrawalClaim({
      chargeId: row.charge_id,
      reason: row.reason,
      country: row.billing_country,
      chargeCreatedAt: new Date(row.charge_created_at),
      filedAt,
    })
  ) {
    return null;
  }
  const due = new Date(filedAt.getTime() + STATUTORY_REPAYMENT_DAYS * DAY_MS);
  const minimumCents = numberOrNull(row.assessed_refund_cents);
  const chargeCents = Number(row.charge_amount_cents);
  return {
    minimumCents,
    floorCents: Math.min(minimumCents ?? chargeCents, chargeCents),
    repayment: {
      dueAt: due.toISOString(),
      daysRemaining: Math.ceil((due.getTime() - now.getTime()) / DAY_MS),
      overdue: now.getTime() > due.getTime(),
    },
  };
}

function toDisputeView(row: DisputeRow): OperatorDisputeView {
  return {
    id: row.id,
    chargeId: row.charge_id,
    amountCents: Number(row.amount_cents),
    currency: row.currency,
    reason: row.reason,
    stripeStatus: row.stripe_status,
    outcome: row.outcome,
    openedAt: iso(row.opened_at),
    closedAt: isoOrNull(row.closed_at),
    restoredAt: isoOrNull(row.restored_at),
  };
}

function chargeKindOf(charge: NormalizedCharge): RefundChargeKind {
  return charge.kind === 'top_up' ? 'top_up' : 'plan';
}

function currencyOf(charge: NormalizedCharge): string {
  return charge.amount.currency.toLowerCase();
}

function refundableCentsOf(charge: NormalizedCharge): number {
  return Math.max(0, charge.amount.minorUnits - charge.refundedMinorUnits);
}

function isWithinDays(createdAt: Date, days: number, now: Date): boolean {
  return now.getTime() - createdAt.getTime() <= days * DAY_MS;
}

function isWithdrawalCountry(country: string | null): boolean {
  return country !== null && STATUTORY_WITHDRAWAL_COUNTRIES.has(country);
}

/**
 * Whether a request is a 14-day withdrawal the law gives the filer: billed in
 * the EU, EEA or UK (or saying so when no billing country is known), for a
 * payment it was filed within 14 days of, and not a billing-error claim. The
 * App Store and Google Play sell their purchases themselves, so they owe it.
 */
function isStatutoryWithdrawalClaim(input: {
  chargeId: string;
  reason: RefundRequestReason;
  country: string | null;
  chargeCreatedAt: Date;
  filedAt: Date;
}): boolean {
  if (refundingStoreOf(input.chargeId) || BILLING_ERROR_REASONS.has(input.reason)) return false;
  const country =
    isWithdrawalCountry(input.country) ||
    (input.country === null && input.reason === 'statutory_withdrawal');
  return country && isWithinDays(input.chargeCreatedAt, STATUTORY_WITHDRAWAL_DAYS, input.filedAt);
}

function inWithdrawalWindow(charge: NormalizedCharge, now: Date): boolean {
  return isWithinDays(charge.createdAt, STATUTORY_WITHDRAWAL_DAYS, now);
}

async function readUnsettledTopUpRefunds(
  db: DatabaseAdapter,
  userId: string,
  excludeChargeId: string | null = null,
): Promise<UnsettledTopUpRefundRow[]> {
  return db.query<UnsettledTopUpRefundRow>(
    `select request.charge_id, request.charge_amount_cents,
            coalesce(request.refund_amount_cents, request.assessed_refund_cents) as refund_cents
       from public.billing_refund_requests request
      where request.user_id = $1
        and request.charge_kind = 'top_up'
        and not starts_with(request.charge_id, $2)
        and request.charge_id is distinct from $4
        and (
          request.status = 'refunded'
          or (request.status = 'pending' and request.assessment <> 'needs_review')
        )
        and not exists (
          select 1 from public.credit_transactions clawback
           where clawback.user_id = request.user_id
             and clawback.transaction_type = 'refund'
             and clawback.description = $3 || request.charge_id
        )`,
    [userId, STORE_CHARGE_ID_PREFIX, CHARGE_REFUND_LEDGER_DESCRIPTION_PREFIX, excludeChargeId],
  );
}

async function unsettledRefundMicrousd(
  row: UnsettledTopUpRefundRow,
  topUpMicrousd: number,
): Promise<number> {
  const charge = await retrieveStripeCharge(row.charge_id);
  if (!charge?.purchasedLedgerCents) return topUpMicrousd;
  const purchased = charge.purchasedLedgerCents * MICROUSD_PER_LEDGER_CENT;
  const chargedCents = Number(row.charge_amount_cents);
  const refundCents = Math.max(Number(row.refund_cents ?? 0), charge.refundedMinorUnits);
  if (refundCents >= chargedCents) return purchased;
  return Math.floor((purchased * refundCents) / chargedCents);
}

const NO_SEAT_MEMBER_USAGE: SeatMemberUsage = {
  allowanceMicrousd: 0,
  usedMicrousd: 0,
  unusedSeats: 0,
  largestSeatAllowanceMicrousd: 0,
};

/**
 * Whether this subscription pays for seat members' usage in the current
 * period, how much of their plan allowance they used, and how many licensed
 * seats of the organization it funds have no usage row at all. A member's
 * credit row is keyed to the funding subscription
 * (`ensureSeatMemberCreditAccount`), and a scoped connection cannot see another
 * account's rows or the organization, so this reads on the privileged
 * connection. Both reads are bound to a subscription the caller owns, so a
 * wrong id reads nothing rather than another account's members.
 */
async function readSeatMemberUsage(
  subscriptionId: string,
  userId: string,
): Promise<{ funded: boolean; usage: SeatMemberUsage }> {
  const [row] = await getNeonDb().query<{
    member_rows: string | number;
    allowance_microusd: string | number | null;
    used_microusd: string | number | null;
    largest_allowance_microusd: string | number | null;
    licensed_seats: string | number | null;
  }>(
    `with members as (
       select count(*) as member_rows,
              coalesce(sum(greatest(0, member_credits.credits_allocated_microusd
                                       - member_credits.top_up_allocated_microusd)), 0)
                as allowance_microusd,
              coalesce(sum(least(greatest(0, member_credits.credits_used_microusd),
                                 greatest(0, member_credits.credits_allocated_microusd
                                             - member_credits.top_up_allocated_microusd))), 0)
                as used_microusd,
              coalesce(max(greatest(0, member_credits.credits_allocated_microusd
                                       - member_credits.top_up_allocated_microusd)), 0)
                as largest_allowance_microusd
         from public.token_credits member_credits
         join public.subscriptions owned
           on owned.id = member_credits.subscription_id
          and owned.user_id = $2
        where member_credits.subscription_id = $1
          and member_credits.user_id <> $2
          and member_credits.period_end > now()
     ),
     seats as (
       select max(organization.licensed_seats) as licensed_seats
         from public.subscriptions funding
         join public.organizations organization
           on ${organizationFundingSubscriptionSql('organization', 'funding')}
        where funding.id = $1
          and funding.user_id = $2
     )
     select members.member_rows, members.allowance_microusd, members.used_microusd,
            members.largest_allowance_microusd, seats.licensed_seats
       from members cross join seats`,
    [subscriptionId, userId],
  );
  const memberRows = Number(row?.member_rows ?? 0);
  const licensedSeats = Number(row?.licensed_seats ?? 0);
  return {
    funded: memberRows > 0,
    usage: {
      allowanceMicrousd: Number(row?.allowance_microusd ?? 0),
      usedMicrousd: Number(row?.used_microusd ?? 0),
      unusedSeats: Math.max(0, licensedSeats - 1 - memberRows),
      largestSeatAllowanceMicrousd: Number(row?.largest_allowance_microusd ?? 0),
    },
  };
}

async function readRefundFacts(
  db: DatabaseAdapter,
  userId: string,
  excludeChargeId: string | null = null,
): Promise<RefundFacts> {
  // Read before the balance: a clawback committing between the two reads is then
  // subtracted twice rather than missed, so the purchased pool is never overstated.
  // A request being re-assessed does not reserve against itself.
  const unsettled = await readUnsettledTopUpRefunds(db, userId, excludeChargeId);
  const [credits] = await db.query<{
    credits_allocated_microusd: string | number;
    credits_used_microusd: string | number;
    top_up_allocated_microusd: string | number;
  }>(
    `select credits_allocated_microusd, credits_used_microusd, top_up_allocated_microusd
       from token_credits
      where user_id = $1 and period_end > now()
      order by period_end desc
      limit 1`,
    [userId],
  );
  const [subscription] = await db.query<{
    id: string;
    current_period_start: string | Date | null;
    current_period_end: string | Date | null;
  }>(
    'select id, current_period_start, current_period_end from subscriptions where user_id = $1 limit 1',
    [userId],
  );
  const seatMembers = subscription
    ? await readSeatMemberUsage(subscription.id, userId)
    : { funded: false, usage: NO_SEAT_MEMBER_USAGE };
  const fundsSeatMembers = seatMembers.funded;
  const seatMemberUsage = seatMembers.usage;
  const startsAt = subscription?.current_period_start
    ? new Date(subscription.current_period_start)
    : null;
  const endsAt = subscription?.current_period_end
    ? new Date(subscription.current_period_end)
    : null;
  const planPeriod = startsAt && endsAt ? { startsAt, endsAt } : null;
  if (!credits) return { credits: null, planPeriod, fundsSeatMembers, seatMemberUsage };

  const topUpMicrousd = Number(credits.top_up_allocated_microusd);
  let unsettledTopUpRefundMicrousd = 0;
  for (const row of unsettled) {
    unsettledTopUpRefundMicrousd += await unsettledRefundMicrousd(row, topUpMicrousd);
  }
  return {
    credits: {
      allocatedMicrousd: Number(credits.credits_allocated_microusd),
      usedMicrousd: Number(credits.credits_used_microusd),
      topUpMicrousd,
      unsettledTopUpRefundMicrousd,
    },
    planPeriod,
    fundsSeatMembers,
    seatMemberUsage,
  };
}

function purchasedRemainingMicrousd(credits: CreditPeriodFacts): number {
  return Math.max(
    0,
    Math.min(credits.topUpMicrousd, credits.allocatedMicrousd - credits.usedMicrousd) -
      credits.unsettledTopUpRefundMicrousd,
  );
}

/**
 * The unused share of a plan's allowance this period across every seat it pays
 * for: the filer's own, each seat member's (use capped at their own allowance,
 * as the filer's is), and each licensed seat with no usage row, counted as
 * wholly unused at the largest seat allowance so the share is never understated.
 * Without seats this is the filer's own share.
 */
function pooledUnusedPlanShare(
  credits: CreditPeriodFacts,
  members: SeatMemberUsage,
): number | null {
  const ownAllowance = Math.max(0, credits.allocatedMicrousd - credits.topUpMicrousd);
  const ownUsed = Math.min(Math.max(0, credits.usedMicrousd), ownAllowance);
  const seatAllowance = Math.max(ownAllowance, members.largestSeatAllowanceMicrousd);
  const allowance = ownAllowance + members.allowanceMicrousd + members.unusedSeats * seatAllowance;
  if (allowance <= 0) return null;
  const used = Math.min(ownUsed + members.usedMicrousd, allowance);
  return (allowance - used) / allowance;
}

function unspentTopUpShare(charge: NormalizedCharge, credits: CreditPeriodFacts): number | null {
  if (charge.purchasedLedgerCents === null) return null;
  const purchased = charge.purchasedLedgerCents * MICROUSD_PER_LEDGER_CENT;
  return Math.min(purchased, purchasedRemainingMicrousd(credits)) / purchased;
}

function coversCurrentPlanPeriod(
  charge: NormalizedCharge,
  servicePeriod: NormalizedPeriod | null,
  planPeriod: NormalizedPeriod | null,
): boolean {
  if (!planPeriod) return false;
  if (servicePeriod) {
    return (
      Math.floor(servicePeriod.endsAt.getTime() / 1000) ===
      Math.floor(planPeriod.endsAt.getTime() / 1000)
    );
  }
  return charge.createdAt >= planPeriod.startsAt && charge.createdAt < planPeriod.endsAt;
}

async function subscriptionPaymentOf(
  charge: NormalizedCharge,
): Promise<NormalizedSubscriptionPayment | null> {
  if (charge.disputed || charge.kind === 'top_up' || !charge.paymentReference) return null;
  return readStripeSubscriptionPayment(charge.paymentReference);
}

function withdrawalConsentOf(
  charge: NormalizedCharge,
  subscriptionPayment: NormalizedSubscriptionPayment | null,
): NormalizedWithdrawalConsent | null {
  return charge.kind === 'top_up'
    ? charge.withdrawalConsent
    : (subscriptionPayment?.withdrawalConsent ?? null);
}

/**
 * What a 14-day withdrawal of this charge is owed under the refund policy: the
 * whole payment when no consent to immediate access is recorded, otherwise the
 * share of what it bought that is still unused. Null when the records cannot
 * price it. A seated plan's share counts every seat member's use.
 */
function statutoryWithdrawalCents(
  charge: NormalizedCharge,
  facts: RefundFacts,
  subscriptionPayment: NormalizedSubscriptionPayment | null,
): number | null {
  if (charge.disputed) return null;
  if (!withdrawalConsentOf(charge, subscriptionPayment)) return refundableCentsOf(charge);
  if (charge.refundedMinorUnits > 0 || !facts.credits) return null;
  let share: number | null = null;
  if (charge.kind === 'top_up') {
    share = unspentTopUpShare(charge, facts.credits);
  } else if (
    coversCurrentPlanPeriod(charge, subscriptionPayment?.servicePeriod ?? null, facts.planPeriod)
  ) {
    share = pooledUnusedPlanShare(facts.credits, facts.seatMemberUsage);
  }
  return share === null ? null : Math.round(charge.amount.minorUnits * share);
}

function withdrawalTermsFor(
  charge: NormalizedCharge,
  facts: RefundFacts,
  subscriptionPayment: NormalizedSubscriptionPayment | null,
): WithdrawalTerms {
  if (charge.disputed) return { refundCents: null, prorated: false };
  // A person decides a plan charge that seat members drew on, whatever its consent record.
  if (charge.kind !== 'top_up' && facts.fundsSeatMembers) {
    return { refundCents: null, prorated: false };
  }
  return {
    refundCents: statutoryWithdrawalCents(charge, facts, subscriptionPayment),
    prorated: Boolean(withdrawalConsentOf(charge, subscriptionPayment)),
  };
}

/**
 * A plan charge can be judged from the filer's own credit row only when that
 * row is the period this charge paid for and no seat member draws on the same
 * subscription; otherwise usage the charge funded is not in the row.
 */
function isOwnUsageTheWholePlanUsage(
  charge: NormalizedCharge,
  facts: RefundFacts,
  subscriptionPayment: NormalizedSubscriptionPayment | null,
): boolean {
  return (
    !facts.fundsSeatMembers &&
    coversCurrentPlanPeriod(charge, subscriptionPayment?.servicePeriod ?? null, facts.planPeriod)
  );
}

function isUnused(
  charge: NormalizedCharge,
  facts: RefundFacts,
  subscriptionPayment: NormalizedSubscriptionPayment | null,
): boolean {
  const credits = facts.credits;
  if (!credits) return false;
  if (charge.kind !== 'top_up') {
    return (
      isOwnUsageTheWholePlanUsage(charge, facts, subscriptionPayment) && credits.usedMicrousd === 0
    );
  }
  const purchased = (charge.purchasedLedgerCents ?? 0) * MICROUSD_PER_LEDGER_CENT;
  return purchased > 0 && purchasedRemainingMicrousd(credits) >= purchased;
}

async function billingCountryOf(charge: NormalizedCharge): Promise<string | null> {
  if (charge.billingCountry) return charge.billingCountry;
  const customerCountry = charge.customerReference
    ? await readStripeCustomerCountry(charge.customerReference)
    : null;
  return customerCountry ?? charge.cardCountry;
}

function assessRefundRequest(input: {
  charge: NormalizedCharge;
  reason: RefundRequestReason;
  country: string | null;
  withdrawalCents: number | null;
  owedOnWithdrawalCents: number | null;
  unused: boolean;
  priorDiscretionaryRefunds: number;
  /** Null when the policy could not be read: nothing then settles automatically. */
  policy: RefundPolicy | null;
  now: Date;
}): RefundDecision {
  const decision = assessUnderPolicy(input);
  if (decision.assessment === 'needs_review' || decision.refundCents === null) return decision;
  if (
    !input.policy ||
    exceedsAutoCeiling(input.policy, currencyOf(input.charge), decision.refundCents)
  ) {
    // A person decides; a statutory amount stays recorded as the floor they must pay.
    return { assessment: 'needs_review', refundCents: decision.refundCents };
  }
  return decision;
}

function assessUnderPolicy(input: {
  charge: NormalizedCharge;
  reason: RefundRequestReason;
  country: string | null;
  withdrawalCents: number | null;
  owedOnWithdrawalCents: number | null;
  unused: boolean;
  priorDiscretionaryRefunds: number;
  policy: RefundPolicy | null;
  now: Date;
}): RefundDecision {
  if (BILLING_ERROR_REASONS.has(input.reason)) {
    return { assessment: 'needs_review', refundCents: null };
  }
  const withdrawalCents =
    input.withdrawalCents === null
      ? null
      : Math.min(input.withdrawalCents, refundableCentsOf(input.charge));
  if (withdrawalCents !== null && withdrawalCents > 0 && isWithdrawalCountry(input.country)) {
    return { assessment: 'statutory_withdrawal', refundCents: withdrawalCents };
  }
  if (
    input.policy &&
    input.unused &&
    input.policy.unusedWindowDays > 0 &&
    input.priorDiscretionaryRefunds < input.policy.discretionaryPerAccount &&
    isWithinDays(input.charge.createdAt, input.policy.unusedWindowDays, input.now)
  ) {
    return { assessment: 'unused_within_policy', refundCents: refundableCentsOf(input.charge) };
  }
  if (
    isStatutoryWithdrawalClaim({
      chargeId: input.charge.reference,
      reason: input.reason,
      country: input.country,
      chargeCreatedAt: input.charge.createdAt,
      filedAt: input.now,
    })
  ) {
    return {
      assessment: 'needs_review',
      refundCents:
        input.owedOnWithdrawalCents === null
          ? null
          : Math.min(input.owedOnWithdrawalCents, refundableCentsOf(input.charge)),
    };
  }
  return {
    assessment: 'needs_review',
    refundCents: input.reason === 'statutory_withdrawal' ? withdrawalCents : null,
  };
}

function toRefundableChargeView(
  charge: NormalizedCharge,
  input: {
    country: string | null;
    withdrawalEligible: boolean;
    withdrawal: WithdrawalTerms | null;
  },
): RefundableChargeView {
  return {
    id: charge.reference,
    kind: chargeKindOf(charge),
    amountCents: charge.amount.minorUnits,
    refundedCents: charge.refundedMinorUnits,
    refundableCents: refundableCentsOf(charge),
    currency: currencyOf(charge),
    createdAt: charge.createdAt.toISOString(),
    billingCountry: input.country,
    disputed: charge.disputed,
    withdrawalEligible: input.withdrawalEligible,
    withdrawalRefundCents: input.withdrawal?.refundCents ?? null,
    withdrawalProrated: input.withdrawal?.prorated ?? false,
    receiptUrl: charge.receiptUrl,
  };
}

async function readOperatorRefundableCharges(
  db: DatabaseAdapter,
  userId: string,
  customerId: string,
  now: Date,
): Promise<OperatorRefundableChargeView[]> {
  const charges = (await listStripeCustomerCharges(customerId, CUSTOMER_CHARGE_LIMIT)).filter(
    (charge) => charge.settled,
  );
  const recent = charges.filter((charge) => inWithdrawalWindow(charge, now));
  const customerCountry = recent.some((charge) => charge.billingCountry === null)
    ? await readStripeCustomerCountry(customerId)
    : null;
  const facts = recent.length > 0 ? await readRefundFacts(db, userId) : null;

  const views: OperatorRefundableChargeView[] = [];
  for (const charge of charges) {
    const country = charge.billingCountry ?? customerCountry ?? charge.cardCountry;
    const withdrawalEligible = isWithdrawalCountry(country) && inWithdrawalWindow(charge, now);
    const subscriptionPayment =
      withdrawalEligible && facts ? await subscriptionPaymentOf(charge) : null;
    const withdrawal =
      withdrawalEligible && facts ? withdrawalTermsFor(charge, facts, subscriptionPayment) : null;
    const owed =
      withdrawalEligible && facts
        ? statutoryWithdrawalCents(charge, facts, subscriptionPayment)
        : null;
    views.push({
      ...toRefundableChargeView(charge, { country, withdrawalEligible, withdrawal }),
      statutoryOwedCents: owed === null ? null : Math.min(owed, refundableCentsOf(charge)),
      statutoryOwedProrated:
        owed !== null && Boolean(withdrawalConsentOf(charge, subscriptionPayment)),
    });
  }
  return views;
}

export async function listRefundableCharges(
  db: DatabaseAdapter,
  userId: string,
  customerId: string,
  now: Date = new Date(),
): Promise<RefundableChargeView[]> {
  const charges = await readOperatorRefundableCharges(db, userId, customerId, now);
  return charges.map(
    ({ statutoryOwedCents: _owed, statutoryOwedProrated: _prorated, ...view }) => view,
  );
}

async function countDiscretionaryRefunds(
  db: DatabaseAdapter,
  userId: string,
  excludeChargeId: string | null = null,
): Promise<number> {
  const [row] = await db.query<{ refunds: string | number }>(
    `select count(*) as refunds from public.billing_refund_requests
      where user_id = $1
        and status in ('pending', 'refunded')
        and assessment = 'unused_within_policy'
        and charge_id is distinct from $2`,
    [userId, excludeChargeId],
  );
  return Number(row?.refunds ?? 0);
}

export async function listRefundRequests(
  db: DatabaseAdapter,
  userId: string,
): Promise<RefundRequestView[]> {
  const rows = await db.query<RefundRequestRow>(
    `select ${REQUEST_COLUMNS} from public.billing_refund_requests
      where user_id = $1
      order by created_at desc
      limit 50`,
    [userId],
  );
  return rows.map(toRefundRequestView);
}

async function findRequestForCharge(
  db: DatabaseAdapter,
  userId: string,
  chargeId: string,
): Promise<RefundRequestRow | null> {
  const [row] = await db.query<RefundRequestRow>(
    `select ${REQUEST_COLUMNS} from public.billing_refund_requests
      where user_id = $1 and charge_id = $2
      order by created_at desc
      limit 1`,
    [userId, chargeId],
  );
  return row ?? null;
}

async function recordRefundDecision(
  db: DatabaseAdapter,
  input: {
    requestId: string;
    status: 'refunded' | 'declined';
    decidedBy: 'automatic' | 'operator';
    decidedByUserId: string | null;
    refundAmountCents: number | null;
    stripeRefundId: string | null;
    note: string | null;
  },
): Promise<RefundRequestRow | null> {
  const [row] = await db.query<RefundRequestRow>(
    `update public.billing_refund_requests
        set status = $2,
            decided_by = $3,
            decided_by_user_id = $4,
            refund_amount_cents = $5,
            stripe_refund_id = $6,
            decision_note = $7,
            decided_at = now(),
            updated_at = now()
      where id = $1 and status = 'pending'
      returning ${REQUEST_COLUMNS}`,
    [
      input.requestId,
      input.status,
      input.decidedBy,
      input.decidedByUserId,
      input.refundAmountCents,
      input.stripeRefundId,
      input.note,
    ],
  );
  return row ?? null;
}

async function notifyRefundDecision(db: DatabaseAdapter, row: RefundRequestRow): Promise<boolean> {
  // A detached request has no account left to tell.
  if (!row.user_id) return false;
  const refunded = row.status === 'refunded';
  const store = refundingStoreOf(row.charge_id);
  try {
    const write = await insertNotification(db, {
      userId: row.user_id,
      category: 'billing',
      severity: refunded ? 'info' : 'warning',
      title: refunded ? 'Your refund is on its way' : 'Your refund request was declined',
      message: refunded
        ? store
          ? `${store} refunded this purchase to the payment method you used there. ${store} sets how long it takes to show.`
          : 'We refunded your payment to the card you paid with. Your bank usually shows it within 5 to 10 business days.'
        : `We could not refund this payment. ${row.decision_note ?? ''}`.trim(),
      target: { kind: 'settings', id: 'billing' },
      dedupeKey: `refund-request:${row.id}:${row.status}`,
    });
    return write === 'inserted' || write === 'duplicate';
  } catch (error) {
    logger.warn(
      { error, requestId: row.id, status: row.status },
      'Refund decision notification could not be recorded',
    );
    return false;
  }
}

async function endPlanAfterRefund(
  subscriptionId: string | null,
  context: Record<string, unknown>,
): Promise<boolean> {
  if (!isStripeSubscriptionId(subscriptionId)) return false;
  try {
    return await cancelStripeSubscriptionNow(subscriptionId);
  } catch (error) {
    logger.error(
      { ...context, error, subscriptionId },
      'Refunded plan could not be canceled in Stripe; the refund stands and the subscription needs an operator',
    );
    return false;
  }
}

interface PendingRequestSettlement {
  requestId: string;
  chargeId: string;
  amountCents: number;
  stripeReason: NormalizedRefundReason;
  metadata: Readonly<Record<string, string>>;
  decidedBy: 'automatic' | 'operator';
  decidedByUserId: string | null;
  note: string | null;
  endPlan: () => Promise<boolean>;
}

type PendingRequestSettlementOutcome =
  | { kind: 'decided'; row: RefundRequestRow; refund: NormalizedRefund; planEnded: boolean }
  | { kind: 'pending'; refund: NormalizedRefund }
  | { kind: 'rejected'; code: string | null }
  | { kind: 'not_pending'; row: RefundRequestRow | null };

function refundAttemptKey(requestId: string, failedAttempts: number): string {
  return failedAttempts === 0
    ? `refund-request:${requestId}`
    : `refund-request:${requestId}:${failedAttempts}`;
}

async function lockRefundRequest(
  tx: DatabaseAdapter,
  requestId: string,
): Promise<RefundRequestRow | null> {
  const [row] = await tx.query<RefundRequestRow>(
    `select ${REQUEST_COLUMNS} from public.billing_refund_requests
      where id = $1
      for update`,
    [requestId],
  );
  return row ?? null;
}

async function settlePendingRequest(
  ownerDb: DatabaseAdapter,
  input: PendingRequestSettlement,
): Promise<PendingRequestSettlementOutcome> {
  return ownerDb.transaction(async (tx) => {
    const locked = await lockRefundRequest(tx, input.requestId);
    if (!locked || locked.status !== 'pending') return { kind: 'not_pending', row: locked };

    const prior = await findStripeRefundsForRequest(input.chargeId, input.requestId);
    const result =
      prior.active ??
      (await refundStripeCharge({
        chargeReference: input.chargeId,
        amountMinorUnits: input.amountCents,
        reason: input.stripeReason,
        metadata: { ...input.metadata, [REFUND_REQUEST_METADATA_KEY]: input.requestId },
        idempotencyKey: refundAttemptKey(input.requestId, prior.failedAttempts),
      }));
    if (result.outcome === 'rejected') return { kind: 'rejected', code: result.code };
    if (result.outcome === 'pending') return { kind: 'pending', refund: result.refund };

    const planEnded = await input.endPlan();
    const decided = await recordRefundDecision(tx, {
      requestId: input.requestId,
      status: 'refunded',
      decidedBy: input.decidedBy,
      decidedByUserId: input.decidedByUserId,
      refundAmountCents: result.refund.amount.minorUnits,
      stripeRefundId: result.refund.reference,
      note: input.note,
    });
    if (!decided) return { kind: 'not_pending', row: locked };
    return { kind: 'decided', row: decided, refund: result.refund, planEnded };
  });
}

/** Where a request was filed from; a support filing names its conversation and case. */
export interface RefundRequestOrigin {
  requestedVia: 'form' | 'support_assistant' | 'staff';
  supportSessionId: string | null;
  supportTicketId: string | null;
}

const FORM_ORIGIN: RefundRequestOrigin = {
  requestedVia: 'form',
  supportSessionId: null,
  supportTicketId: null,
};

export interface FileRefundRequestInput {
  db: DatabaseAdapter;
  userId: string;
  customerId: string;
  chargeId: string;
  reason: RefundRequestReason;
  details: string | null;
  origin?: RefundRequestOrigin;
  /**
   * What the customer was shown and confirmed (the support card): filing refuses
   * when its own assessment, made under the account lock, comes out different.
   */
  expect?: { outcome: 'automatic' | 'review'; amountCents: number | null };
  now?: Date;
}

/**
 * What happened at the payment provider when a request was filed, so a caller
 * can tell the customer the truth: refunded (the provider confirmed it),
 * provider_pending (the provider holds the refund but has not finished it),
 * provider_rejected (the provider refused; a person completes it), failed (the
 * provider could not be reached; the request stays pending), review (a person
 * decides; nothing was sent), existing (the charge already had a request).
 */
export type RefundSettlement =
  'refunded' | 'provider_pending' | 'provider_rejected' | 'failed' | 'review' | 'existing';

/** What became of the plan a refund paid back. `unknown` when ending it was asked for and not confirmed. */
export type RefundedPlan = 'ended' | 'kept' | 'unknown';

export interface FiledRefundRequest {
  request: RefundRequestView;
  created: boolean;
  settlement: RefundSettlement;
  /** The provider's state of the refund when one exists (pending, requires_action, succeeded, failed, canceled). */
  providerRefundStatus: string | null;
  plan: RefundedPlan;
}

const DETAILS_MAX_CHARS = 2_000;

async function insertRefundRequest(
  db: DatabaseAdapter,
  input: FileRefundRequestInput,
  charge: NormalizedCharge,
  country: string | null,
  decision: RefundDecision,
): Promise<{ row: RefundRequestRow; created: boolean }> {
  const [row] = await db.query<RefundRequestRow>(
    `insert into public.billing_refund_requests (
       user_id, charge_id, charge_kind, charge_amount_cents, charge_currency,
       charge_created_at, reason, details, statutory_withdrawal, billing_country, assessment,
       assessed_refund_cents, requested_via, support_session_id, support_ticket_id
     ) values ($1, $2, $3, $4, $5, $6::timestamptz, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     on conflict do nothing
     returning ${REQUEST_COLUMNS}`,
    [
      input.userId,
      charge.reference,
      chargeKindOf(charge),
      charge.amount.minorUnits,
      currencyOf(charge),
      charge.createdAt.toISOString(),
      input.reason,
      input.details && storedCustomerText(input.details, DETAILS_MAX_CHARS),
      input.reason === 'statutory_withdrawal',
      country,
      decision.assessment,
      decision.refundCents,
      (input.origin ?? FORM_ORIGIN).requestedVia,
      (input.origin ?? FORM_ORIGIN).supportSessionId,
      (input.origin ?? FORM_ORIGIN).supportTicketId,
    ],
  );
  if (row) return { row, created: true };
  const existing = await findRequestForCharge(db, input.userId, charge.reference);
  if (!existing) throw new Error('Refund request conflicts with a request on another account');
  return { row: existing, created: false };
}

interface AutomaticSettlement {
  row: RefundRequestRow;
  settlement: RefundSettlement;
  providerRefundStatus: string | null;
  plan: RefundedPlan;
}

async function settleAutomatically(
  input: FileRefundRequestInput,
  row: RefundRequestRow,
): Promise<AutomaticSettlement> {
  const amountCents = numberOrNull(row.assessed_refund_cents);
  if (amountCents === null || amountCents <= 0) {
    return { row, settlement: 'review', providerRefundStatus: null, plan: 'unknown' };
  }

  const ownerDb = getNeonDb();
  let outcome: PendingRequestSettlementOutcome;
  try {
    const subscriptionId =
      row.charge_kind === 'plan' ? await subscriptionOfPlanCharge(row.charge_id) : null;
    outcome = await settlePendingRequest(ownerDb, {
      requestId: row.id,
      chargeId: row.charge_id,
      amountCents,
      stripeReason: 'requested_by_customer',
      // The plan ends with the refund (the refund policy); a refund Stripe finishes later reads this.
      metadata: {
        assessment: row.assessment,
        [END_PLAN_METADATA_KEY]: String(row.charge_kind === 'plan'),
      },
      decidedBy: 'automatic',
      decidedByUserId: null,
      note: null,
      endPlan: async () => {
        if (row.charge_kind !== 'plan') return false;
        if (!isStripeSubscriptionId(subscriptionId)) {
          logger.warn(
            { requestId: row.id, chargeId: row.charge_id, userId: input.userId },
            'A refunded plan payment could not be traced to its subscription, so no subscription was canceled',
          );
          return false;
        }
        return cancelStripeSubscriptionNow(subscriptionId);
      },
    });
  } catch (error) {
    logger.error(
      { error, requestId: row.id, chargeId: row.charge_id, userId: input.userId },
      'Automatic refund could not be completed; the request stays pending and is retried when it is filed again or an operator completes it',
    );
    return { row, settlement: 'failed', providerRefundStatus: null, plan: 'unknown' };
  }
  if (outcome.kind === 'rejected') {
    logger.warn(
      { requestId: row.id, chargeId: row.charge_id, code: outcome.code },
      'Stripe refused an automatic refund; the request waits for an operator',
    );
    return { row, settlement: 'provider_rejected', providerRefundStatus: null, plan: 'unknown' };
  }
  if (outcome.kind === 'pending') {
    logger.info(
      {
        requestId: row.id,
        chargeId: row.charge_id,
        refundId: outcome.refund.reference,
        refundStatus: outcome.refund.status,
      },
      'Stripe has not finished an automatic refund; the request stays pending until it succeeds',
    );
    await recordProviderRefundState(ownerDb, row.id, {
      reference: outcome.refund.reference,
      status: outcome.refund.status,
      failureReason: null,
    });
    return {
      row,
      settlement: 'provider_pending',
      providerRefundStatus: outcome.refund.status,
      plan: 'unknown',
    };
  }
  if (outcome.kind === 'not_pending') {
    const current = outcome.row ?? row;
    return {
      row: current,
      settlement: current.status === 'refunded' ? 'refunded' : 'existing',
      providerRefundStatus: null,
      plan: 'unknown',
    };
  }
  await recordProviderRefundState(ownerDb, outcome.row.id, {
    reference: outcome.refund.reference,
    status: outcome.refund.status,
    failureReason: null,
  });
  await notifyRefundDecision(ownerDb, outcome.row);
  return {
    row: outcome.row,
    settlement: 'refunded',
    providerRefundStatus: outcome.refund.status,
    plan: outcome.planEnded ? 'ended' : 'unknown',
  };
}

async function subscriptionOfPlanCharge(chargeId: string): Promise<string | null> {
  const charge = await retrieveStripeCharge(chargeId);
  const payment = charge ? await subscriptionPaymentOf(charge) : null;
  return payment?.subscriptionReference ?? null;
}

export interface RefundChargeAssessment {
  charge: NormalizedCharge;
  country: string | null;
  decision: RefundDecision;
}

/**
 * The payment as the provider holds it, checked against the account: it must
 * be the account's own, settled, undisputed and not already refunded.
 */
async function refundableChargeOf(customerId: string, chargeId: string): Promise<NormalizedCharge> {
  const charge = await retrieveStripeCharge(chargeId);
  if (!charge || charge.customerReference !== customerId) {
    throw new RefundRequestRefusal('That payment is not on your account.', 404);
  }
  if (!charge.settled) {
    throw new RefundRequestRefusal(
      'That payment did not complete, so there is nothing to refund.',
      409,
    );
  }
  if (charge.disputed) {
    throw new RefundRequestRefusal(
      'That payment is disputed with your bank, and the bank decides its outcome, so it cannot also be refunded here.',
      409,
    );
  }
  if (refundableCentsOf(charge) <= 0) {
    throw new RefundRequestRefusal('That payment has already been refunded.', 409);
  }
  return charge;
}

/** The one assessment both a preview and a filing use, read on `db` (the filing's locked transaction). */
async function assessChargeOn(
  db: DatabaseAdapter,
  input: {
    userId: string;
    reason: RefundRequestReason;
    now: Date;
    policy: RefundPolicy | null;
    /** The request being re-assessed, which must not count against itself. */
    reassessing?: string | null;
  },
  charge: NormalizedCharge,
  country: string | null,
  subscriptionPayment: NormalizedSubscriptionPayment | null,
): Promise<RefundDecision> {
  const withdrawalWindow = inWithdrawalWindow(charge, input.now);
  const facts = await readRefundFacts(db, input.userId, input.reassessing ?? null);
  return assessRefundRequest({
    charge,
    reason: input.reason,
    country,
    withdrawalCents: withdrawalWindow
      ? withdrawalTermsFor(charge, facts, subscriptionPayment).refundCents
      : null,
    owedOnWithdrawalCents: withdrawalWindow
      ? statutoryWithdrawalCents(charge, facts, subscriptionPayment)
      : null,
    unused: isUnused(charge, facts, subscriptionPayment),
    priorDiscretionaryRefunds: await countDiscretionaryRefunds(
      db,
      input.userId,
      input.reassessing ?? null,
    ),
    policy: input.policy,
    now: input.now,
  });
}

/**
 * What filing a refund request for this payment would decide now, without
 * filing it: the confirmation card shows this, and filing refuses to go ahead
 * when its own assessment no longer matches what the customer was shown.
 */
export async function previewRefundAssessment(input: {
  db: DatabaseAdapter;
  userId: string;
  customerId: string;
  chargeId: string;
  reason: RefundRequestReason;
  now?: Date;
}): Promise<RefundChargeAssessment> {
  const charge = await refundableChargeOf(input.customerId, input.chargeId);
  const now = input.now ?? new Date();
  const policy = await readRefundPolicy();
  const country = await billingCountryOf(charge);
  const subscriptionPayment = inWithdrawalWindow(charge, now)
    ? await subscriptionPaymentOf(charge)
    : null;
  const decision = await assessChargeOn(
    input.db,
    { userId: input.userId, reason: input.reason, now, policy },
    charge,
    country,
    subscriptionPayment,
  );
  return { charge, country, decision };
}

/** The already-filed request for a payment on this account, if any. */
export async function findRefundRequestForCharge(
  db: DatabaseAdapter,
  userId: string,
  chargeId: string,
): Promise<RefundRequestView | null> {
  const row = await findRequestForCharge(db, userId, chargeId);
  return row ? toRefundRequestView(row) : null;
}

function isAutomatic(decision: RefundDecision): boolean {
  return decision.assessment !== 'needs_review' && (decision.refundCents ?? 0) > 0;
}

const CHANGED_SINCE_OFFERED =
  'Something about this payment changed since the refund was offered, so nothing was refunded. Ask again to see the current offer.';

function assertExpected(input: FileRefundRequestInput, decision: RefundDecision): void {
  if (!input.expect) return;
  const outcome = isAutomatic(decision) ? 'automatic' : 'review';
  if (outcome !== input.expect.outcome || decision.refundCents !== input.expect.amountCents) {
    throw new RefundRequestRefusal(CHANGED_SINCE_OFFERED, 409);
  }
}

/**
 * A pending request the policy settled automatically is assessed again before it
 * is settled on a later filing: credits spent since, or another refund since, can
 * change what is owed. Under the account lock, like a first filing. A request
 * Stripe already holds a refund for is left alone (that refund is what settles
 * it). Returns the request as it now stands; one that is no longer automatic is
 * moved to review with its new amount.
 */
async function reassessPendingRequest(
  input: FileRefundRequestInput,
  existing: RefundRequestRow,
): Promise<RefundRequestRow> {
  const { active } = await findStripeRefundsForRequest(existing.charge_id, existing.id);
  if (active) return existing;
  const charge = await retrieveStripeCharge(existing.charge_id);
  if (!charge || charge.customerReference !== input.customerId) {
    throw new RefundRequestRefusal('That payment is not on your account.', 404);
  }
  const now = input.now ?? new Date();
  const policy = await readRefundPolicy();
  const country = await billingCountryOf(charge);
  const subscriptionPayment = inWithdrawalWindow(charge, now)
    ? await subscriptionPaymentOf(charge)
    : null;
  return input.db.transaction(async (tx) => {
    await tx.query(REFUND_REQUEST_LOCK_SQL, [input.userId]);
    const decision = await assessChargeOn(
      tx,
      {
        userId: input.userId,
        reason: existing.reason,
        now,
        policy,
        reassessing: existing.charge_id,
      },
      charge,
      country,
      subscriptionPayment,
    );
    assertExpected(input, decision);
    const assessed = numberOrNull(existing.assessed_refund_cents);
    if (decision.assessment === existing.assessment && decision.refundCents === assessed) {
      return existing;
    }
    const [updated] = await tx.query<RefundRequestRow>(
      `update public.billing_refund_requests
          set assessment = $2, assessed_refund_cents = $3, updated_at = now()
        where id = $1 and user_id = $4 and status = 'pending'
        returning ${REQUEST_COLUMNS}`,
      [existing.id, decision.assessment, decision.refundCents, input.userId],
    );
    return updated ?? existing;
  });
}

export async function fileRefundRequest(
  input: FileRefundRequestInput,
): Promise<FiledRefundRequest> {
  const existing = await findRequestForCharge(input.db, input.userId, input.chargeId);
  if (existing) {
    if (
      existing.status === 'pending' &&
      existing.assessment !== 'needs_review' &&
      !refundingStoreOf(existing.charge_id)
    ) {
      const current = await reassessPendingRequest(input, existing);
      if (current.assessment === 'needs_review') {
        return {
          request: toRefundRequestView(current),
          created: false,
          settlement: 'review',
          providerRefundStatus: null,
          plan: 'unknown',
        };
      }
      const settled = await settleAutomatically(input, current);
      return {
        request: toRefundRequestView(settled.row),
        created: false,
        settlement: settled.settlement,
        providerRefundStatus: settled.providerRefundStatus,
        plan: settled.plan,
      };
    }
    return {
      request: toRefundRequestView(existing),
      created: false,
      settlement: 'existing',
      providerRefundStatus: null,
      plan: 'unknown',
    };
  }

  const charge = await refundableChargeOf(input.customerId, input.chargeId);
  const now = input.now ?? new Date();
  const policy = await readRefundPolicy();
  const country = await billingCountryOf(charge);
  const subscriptionPayment = inWithdrawalWindow(charge, now)
    ? await subscriptionPaymentOf(charge)
    : null;

  // A pending request reserves what it will refund until the webhook claws the
  // credits back, so concurrent filings must assess one at a time per account.
  const { row, created } = await input.db.transaction(async (tx) => {
    await tx.query(REFUND_REQUEST_LOCK_SQL, [input.userId]);
    const filed = await findRequestForCharge(tx, input.userId, charge.reference);
    if (filed) return { row: filed, created: false };

    const decision = await assessChargeOn(
      tx,
      { userId: input.userId, reason: input.reason, now, policy },
      charge,
      country,
      subscriptionPayment,
    );
    assertExpected(input, decision);
    return insertRefundRequest(tx, input, charge, country, decision);
  });
  if (!created || row.assessment === 'needs_review') {
    return {
      request: toRefundRequestView(row),
      created,
      settlement: created ? 'review' : 'existing',
      providerRefundStatus: null,
      plan: 'unknown',
    };
  }
  const settled = await settleAutomatically(input, row);
  return {
    request: toRefundRequestView(settled.row),
    created,
    settlement: settled.settlement,
    providerRefundStatus: settled.providerRefundStatus,
    plan: settled.plan,
  };
}

const PROVIDER_REFUND_STATUSES: ReadonlySet<string> = new Set([
  'pending',
  'requires_action',
  'succeeded',
  'failed',
  'canceled',
]);

/**
 * What the payment provider last said about a request's refund (0478). It is a
 * record of the provider's state, not the decision: a failed refund leaves the
 * request pending for a person, and only a succeeded one records it refunded.
 */
async function recordProviderRefundState(
  db: DatabaseAdapter,
  requestId: string,
  refund: { reference: string; status: string | null; failureReason: string | null },
): Promise<void> {
  if (!refund.status || !PROVIDER_REFUND_STATUSES.has(refund.status)) return;
  try {
    await db.execute(
      `update public.billing_refund_requests
          set provider_refund_id = $2,
              provider_refund_status = $3,
              provider_failure_reason = $4,
              provider_refund_checked_at = now(),
              updated_at = now()
        where id = $1
          -- A late report never moves the same refund backwards: 'pending' never
          -- overwrites a final state, and a failed or canceled refund stays failed
          -- (Stripe moves succeeded to failed, never failed to succeeded).
          and not (
            provider_refund_id is not distinct from $2
            and (
              (provider_refund_status in ('succeeded', 'failed', 'canceled')
                and $3 in ('pending', 'requires_action'))
              or provider_refund_status in ('failed', 'canceled')
            )
          )`,
      [requestId, refund.reference, refund.status, refund.failureReason?.slice(0, 64) ?? null],
    );
  } catch (error) {
    logger.warn({ error, requestId }, 'The provider refund state could not be recorded');
  }
}

export interface RefundRequestLink {
  requestId: string;
  /** Null for a request detached when its account was erased. */
  userId: string | null;
  status: RefundRequestStatus;
  supportSessionId: string | null;
  supportTicketId: string | null;
  providerRefundId: string | null;
  providerRefundStatus: string | null;
}

export interface ProviderRefundReconciliation {
  link: RefundRequestLink;
  request: RefundRequestView;
  /** What changed in the request: refunded (now recorded), reopened (a refund that had succeeded failed), none. */
  change: 'refunded' | 'reopened' | 'failed_while_pending' | 'none';
  /** The plan the refund paid back was ended in Stripe by this reconciliation. */
  planEnded: boolean;
  plan: RefundedPlan;
}

/**
 * Brings a request in line with a refund the provider reports (a webhook, or a
 * read-back when a webhook is late). Succeeded records the refund once;
 * failed or canceled after it had been recorded puts the request back to
 * pending for a person, since the money did not go back; pending records only
 * the provider state. Safe to repeat: each change applies only from the state
 * it expects.
 */
export interface ProviderRefundReport {
  reference: string;
  requestId: string;
  chargeReference: string | null;
  status: string | null;
  amountMinorUnits: number;
  failureReason: string | null;
  operatorUserId: string | null;
  /** The refund was made to end the plan it pays back (its metadata says so). */
  endPlan: boolean;
}

/** As `reconcileProviderRefund`, inside a transaction the caller holds (the webhook's event transaction). */
export async function reconcileProviderRefundIn(
  tx: DatabaseAdapter,
  refund: ProviderRefundReport,
): Promise<ProviderRefundReconciliation | null> {
  const locked = await lockRefundRequest(tx, refund.requestId);
  if (!locked || (refund.chargeReference && locked.charge_id !== refund.chargeReference)) {
    return null;
  }
  if (locked.user_id === null) {
    // Detached at erasure and closed (D-2026-12-13-12): the provider's state is kept on
    // the financial record, but the request is never reopened, decided or announced.
    await recordProviderRefundState(tx, locked.id, refund);
    const link = await readRefundRequestLink(tx, locked.id);
    return link
      ? {
          link,
          request: toRefundRequestView(locked),
          change: 'none',
          planEnded: false,
          plan: 'unknown',
        }
      : null;
  }
  let row = locked;
  let change: ProviderRefundReconciliation['change'] = 'none';
  const [recorded] = await tx.query<{
    provider_refund_id: string | null;
    provider_refund_status: string | null;
  }>(
    'select provider_refund_id, provider_refund_status from public.billing_refund_requests where id = $1',
    [locked.id],
  );
  // A success reported after the same refund was seen failed is stale: no money moved.
  const knownFailed =
    recorded?.provider_refund_id === refund.reference &&
    (recorded.provider_refund_status === 'failed' ||
      recorded.provider_refund_status === 'canceled');
  if (refund.status === 'succeeded' && locked.status === 'pending' && !knownFailed) {
    const decided = await recordRefundDecision(tx, {
      requestId: locked.id,
      status: 'refunded',
      decidedBy: refund.operatorUserId ? 'operator' : 'automatic',
      decidedByUserId: refund.operatorUserId,
      refundAmountCents: refund.amountMinorUnits,
      stripeRefundId: refund.reference,
      note: null,
    });
    if (decided) {
      row = decided;
      change = 'refunded';
    }
  } else if (
    (refund.status === 'failed' || refund.status === 'canceled') &&
    locked.status === 'refunded'
  ) {
    const [reopened] = await tx.query<RefundRequestRow>(
      `update public.billing_refund_requests
          set status = 'pending', decided_by = null, decided_by_user_id = null,
              decided_at = null, refund_amount_cents = null, stripe_refund_id = null,
              updated_at = now()
        where id = $1 and status = 'refunded' and stripe_refund_id = $2
        returning ${REQUEST_COLUMNS}`,
      [locked.id, refund.reference],
    );
    if (reopened) {
      row = reopened;
      change = 'reopened';
    }
  } else if (
    (refund.status === 'failed' || refund.status === 'canceled') &&
    locked.status === 'pending'
  ) {
    change = 'failed_while_pending';
  }
  await recordProviderRefundState(tx, locked.id, refund);
  const link = await readRefundRequestLink(tx, locked.id);
  if (!link) return null;
  let planEnded = false;
  if (change === 'refunded') {
    // A refund Stripe finished later than it was made ends the plan only now, as the
    // decision that made it said; settling a pending refund leaves that to this step.
    if (refund.endPlan && locked.charge_kind === 'plan') {
      planEnded = await endPlanAfterRefund(await subscriptionOfPlanCharge(locked.charge_id), {
        requestId: locked.id,
        chargeId: locked.charge_id,
      });
    }
    await notifyRefundDecision(tx, row);
  }
  return {
    link,
    request: toRefundRequestView(row),
    change,
    planEnded,
    plan: planEnded ? 'ended' : refund.endPlan ? 'unknown' : 'kept',
  };
}

/**
 * Brings a request in line with a refund the provider reports (a webhook, or a
 * read-back when a webhook is late). Succeeded records the refund once;
 * failed or canceled after it had been recorded puts the request back to
 * pending for a person, since the money did not go back; pending records only
 * the provider state. Safe to repeat: each change applies only from the state
 * it expects.
 */
export async function reconcileProviderRefund(
  db: DatabaseAdapter,
  refund: ProviderRefundReport,
): Promise<ProviderRefundReconciliation | null> {
  return db.transaction((tx) => reconcileProviderRefundIn(tx, refund));
}

/**
 * Reads a pending request's refund back from the provider and reconciles it,
 * for when the provider's webhook is late or was lost. Null when the provider
 * holds no refund for the request.
 */
export async function refreshRefundRequestFromProvider(
  db: DatabaseAdapter,
  requestId: string,
): Promise<ProviderRefundReconciliation | null> {
  const [row] = await db.query<{
    charge_id: string;
    stripe_refund_id: string | null;
    provider_refund_id: string | null;
  }>(
    'select charge_id, stripe_refund_id, provider_refund_id from public.billing_refund_requests where id = $1',
    [requestId],
  );
  if (!row || refundingStoreOf(row.charge_id)) return null;
  // The refund the request already names (a recorded or a pending one), else the
  // active one Stripe holds for it under the request's metadata.
  const known = row.stripe_refund_id ?? row.provider_refund_id;
  let reference = known;
  if (!reference) {
    const { active } = await findStripeRefundsForRequest(row.charge_id, requestId);
    reference = active && active.outcome !== 'rejected' ? active.refund.reference : null;
  }
  const read = reference ? await retrieveStripeRefund(reference) : null;
  const report: ProviderRefundReport | null =
    read && read.requestId === requestId && read.chargeReference === row.charge_id
      ? {
          reference: read.refund.reference,
          requestId,
          chargeReference: row.charge_id,
          status: read.refund.status,
          amountMinorUnits: read.refund.amount.minorUnits,
          failureReason: read.failureReason,
          operatorUserId: read.metadata['operator_user_id'] ?? null,
          endPlan: read.metadata[END_PLAN_METADATA_KEY] === 'true',
        }
      : null;
  return report ? reconcileProviderRefund(db, report) : null;
}

/** A support case's refund request as Finance reviews it: the request, its statutory terms and where it came from. */
export interface RefundReviewRecord {
  request: PendingRefundRequestView;
  chargeId: string;
  link: RefundRequestLink;
  providerRefundCheckedAt: string | null;
  providerFailureReason: string | null;
  requestedVia: string;
}

/**
 * The refund request a support case reviews: the pending one linked to the
 * case, else the newest. Staff only; the caller checks the capability.
 */
export async function readRefundRequestForCase(
  db: DatabaseAdapter,
  input: { ticketId: string; requestId?: string },
  now: Date = new Date(),
): Promise<RefundReviewRecord | null> {
  const [row] = await db.query<
    RefundRequestRow & {
      support_session_id: string | null;
      support_ticket_id: string | null;
      provider_refund_id: string | null;
      provider_refund_status: string | null;
      provider_refund_checked_at: string | Date | null;
      provider_failure_reason: string | null;
      requested_via: string;
    }
  >(
    `select ${REQUEST_COLUMNS}, support_session_id, support_ticket_id, provider_refund_id,
            provider_refund_status, provider_refund_checked_at, provider_failure_reason,
            requested_via
       from public.billing_refund_requests
      where support_ticket_id = $1 and ($2::uuid is null or id = $2::uuid)
      order by (status = 'pending') desc, created_at desc
      limit 1`,
    [input.ticketId, input.requestId ?? null],
  );
  if (!row) return null;
  return {
    request: { ...toOperatorRequestView(row), statutory: statutoryTermsOf(row, now) },
    chargeId: row.charge_id,
    link: {
      requestId: row.id,
      userId: row.user_id,
      status: row.status,
      supportSessionId: row.support_session_id,
      supportTicketId: row.support_ticket_id,
      providerRefundId: row.provider_refund_id,
      providerRefundStatus: row.provider_refund_status,
    },
    providerRefundCheckedAt: row.provider_refund_checked_at
      ? iso(row.provider_refund_checked_at)
      : null,
    providerFailureReason: row.provider_failure_reason,
    requestedVia: row.requested_via,
  };
}

/**
 * Whether Stripe made a refund for this operator action, for the staff limit to
 * decide whether a failed attempt still counts: a request's refund is found by its
 * metadata, a direct charge refund by the refunded amount having grown.
 */
export async function operatorRefundWasMade(input: {
  chargeId: string;
  requestId: string | null;
  refundedBeforeCents: number | null;
}): Promise<boolean> {
  if (input.requestId) {
    return (await findStripeRefundsForRequest(input.chargeId, input.requestId)).active !== null;
  }
  const charge = await retrieveStripeCharge(input.chargeId);
  if (!charge || input.refundedBeforeCents === null) return true;
  return charge.refundedMinorUnits > input.refundedBeforeCents;
}

/** How much of a payment is already refunded, read before an operator refund runs. */
export async function refundedCentsOf(chargeId: string): Promise<number | null> {
  return (await retrieveStripeCharge(chargeId))?.refundedMinorUnits ?? null;
}

/** The conversation and provider state of a request, for support views. */
export async function readRefundRequestLink(
  db: DatabaseAdapter,
  requestId: string,
): Promise<RefundRequestLink | null> {
  const [row] = await db.query<{
    id: string;
    user_id: string;
    status: RefundRequestStatus;
    support_session_id: string | null;
    support_ticket_id: string | null;
    provider_refund_id: string | null;
    provider_refund_status: string | null;
  }>(
    `select id, user_id, status, support_session_id, support_ticket_id, provider_refund_id,
            provider_refund_status
       from public.billing_refund_requests where id = $1`,
    [requestId],
  );
  return row
    ? {
        requestId: row.id,
        userId: row.user_id,
        status: row.status,
        supportSessionId: row.support_session_id,
        supportTicketId: row.support_ticket_id,
        providerRefundId: row.provider_refund_id,
        providerRefundStatus: row.provider_refund_status,
      }
    : null;
}

export async function listPendingRefundRequests(
  db: DatabaseAdapter,
  now: Date = new Date(),
): Promise<PendingRefundRequestView[]> {
  const rows = await db.query<RefundRequestRow>(
    `select ${REQUEST_COLUMNS} from public.billing_refund_requests
      where status = 'pending'
      order by created_at asc
      limit ${OPERATOR_LIST_LIMIT}`,
  );
  return rows.map((row) => ({
    ...toOperatorRequestView(row),
    statutory: statutoryTermsOf(row, now),
  }));
}

async function customerOfLookup(query: string): Promise<string | null> {
  if (/^(ch|py)_[A-Za-z0-9]+$/.test(query)) {
    return (await retrieveStripeCharge(query))?.customerReference ?? null;
  }
  if (/^pi_[A-Za-z0-9]+$/.test(query)) return readStripePaymentCustomer(query);
  return isStripeCustomerId(query) ? query : null;
}

async function resolveOperatorQuery(
  db: DatabaseAdapter,
  query: string,
): Promise<{ id: string; email: string | null; stripe_customer_id: string | null } | null> {
  const customerId = await customerOfLookup(query);
  const [profile] = customerId
    ? await db.query<{ id: string; email: string | null; stripe_customer_id: string | null }>(
        'select id, email, stripe_customer_id from profiles where stripe_customer_id = $1 limit 1',
        [customerId],
      )
    : await db.query<{ id: string; email: string | null; stripe_customer_id: string | null }>(
        `select id, email, stripe_customer_id from profiles
          where id = $1 or lower(email) = lower($1)
          order by (id = $1) desc
          limit 1`,
        [query],
      );
  return profile ?? null;
}

export async function lookupAccountBilling(
  db: DatabaseAdapter,
  rawQuery: string,
  now: Date = new Date(),
): Promise<OperatorAccountBillingView | null> {
  const profile = await resolveOperatorQuery(db, rawQuery.trim());
  if (!profile) return null;

  const [subscription] = await db.query<{
    plan_tier: string | null;
    status: string | null;
    stripe_customer_id: string | null;
  }>('select plan_tier, status, stripe_customer_id from subscriptions where user_id = $1 limit 1', [
    profile.id,
  ]);
  const customerId = isStripeCustomerId(profile.stripe_customer_id)
    ? profile.stripe_customer_id
    : isStripeCustomerId(subscription?.stripe_customer_id)
      ? subscription.stripe_customer_id
      : null;

  const charges = customerId
    ? await readOperatorRefundableCharges(db, profile.id, customerId, now)
    : [];
  const requests = await db.query<RefundRequestRow>(
    `select ${REQUEST_COLUMNS} from public.billing_refund_requests
      where user_id = $1 order by created_at desc limit ${OPERATOR_LIST_LIMIT}`,
    [profile.id],
  );
  const disputes = await db.query<DisputeRow>(
    `select id, charge_id, amount_cents, currency, reason, stripe_status, outcome,
            opened_at, closed_at, restored_at
       from public.billing_disputes
      where user_id = $1
      order by opened_at desc
      limit ${OPERATOR_LIST_LIMIT}`,
    [profile.id],
  );

  const [credits] = await db.query<{ held_charges: string[] | null }>(
    'select usage_credits_hold_references as held_charges from public.profiles where id = $1',
    [profile.id],
  );

  return {
    userId: profile.id,
    email: profile.email,
    stripeCustomerId: customerId,
    planTier: subscription?.plan_tier ?? null,
    subscriptionStatus: subscription?.status ?? null,
    charges,
    requests: requests.map(toOperatorRequestView),
    disputes: disputes.map(toDisputeView),
    creditHoldChargeIds: credits?.held_charges ?? [],
  };
}

export interface OperatorRefundInput {
  operatorUserId: string;
  chargeId: string;
  amountCents: number | null;
  note: string;
  stripeReason: OperatorRefundStripeReason;
  requestId: string | null;
  endPlan: boolean;
  idempotencyKey: string;
  statutoryOverrideReason?: string | null;
}

export interface OperatorRefundResult {
  refundId: string;
  refundStatus: string | null;
  amountCents: number;
  currency: string;
  userId: string | null;
  planEnded: boolean;
  request: OperatorRefundRequestView | null;
}

async function readPendingRequest(
  db: DatabaseAdapter,
  requestId: string,
  chargeId?: string,
): Promise<{
  userId: string;
  assessment: RefundAssessment;
  assessedCents: number | null;
  statutory: StatutoryWithdrawalTerms | null;
}> {
  const [pending] = await db.query<
    StatutoryRequestFacts & {
      user_id: string;
      status: string;
      assessment: RefundAssessment;
    }
  >(
    `select user_id, charge_id, status, assessment, assessed_refund_cents,
            charge_amount_cents, reason, billing_country, charge_created_at, created_at
       from public.billing_refund_requests
      where id = $1`,
    [requestId],
  );
  if (
    !pending ||
    (chargeId !== undefined && pending.charge_id !== chargeId) ||
    pending.status !== 'pending'
  ) {
    throw new RefundRequestRefusal('That refund request is not pending for this payment.', 409);
  }
  return {
    userId: pending.user_id,
    assessment: pending.assessment,
    assessedCents: numberOrNull(pending.assessed_refund_cents),
    statutory: statutoryTermsOf(pending, new Date()),
  };
}

/** What an operator refund would move and who it moves it to, read from the payment, never from the client. */
export interface OperatorRefundExposure {
  currency: string;
  /** In the smallest unit of `currency`; zero or less when nothing is left to refund. */
  minorUnits: number;
  /** The account the money goes to, or null when no account owns the payment. */
  targetUserId: string | null;
}

/**
 * The amount and the account of a refund before it is issued, for the staff
 * limits. An omitted amount is the whole refundable balance. A charge refund
 * reads the payment from the provider and finds its owner by the customer
 * reference; a request refund reads the request, which names both.
 */
export async function resolveOperatorRefundExposure(
  db: DatabaseAdapter,
  input:
    | { kind: 'charge'; chargeId: string; amountCents: number | null }
    | { kind: 'request'; requestId: string; amountCents: number | null },
): Promise<OperatorRefundExposure> {
  if (input.kind === 'charge') {
    const charge = await retrieveStripeCharge(input.chargeId);
    if (!charge) throw new RefundRequestRefusal('No payment has that charge id.', 404);
    const [owner] = charge.customerReference
      ? await db.query<{ user_id: string }>(
          'select id as user_id from public.profiles where stripe_customer_id = $1 limit 1',
          [charge.customerReference],
        )
      : [];
    return {
      currency: charge.amount.currency,
      minorUnits: input.amountCents ?? Math.max(0, refundableCentsOf(charge)),
      targetUserId: owner?.user_id ?? null,
    };
  }
  const [row] = await db.query<{
    user_id: string;
    charge_amount_cents: number | string;
    charge_currency: string;
  }>(
    `select user_id, charge_amount_cents, charge_currency
       from public.billing_refund_requests
      where id = $1`,
    [input.requestId],
  );
  if (!row) throw new RefundRequestRefusal('That refund request does not exist.', 404);
  return {
    currency: row.charge_currency,
    minorUnits: input.amountCents ?? Number(row.charge_amount_cents),
    targetUserId: row.user_id,
  };
}

export async function issueOperatorRefund(
  db: DatabaseAdapter,
  input: OperatorRefundInput,
): Promise<OperatorRefundResult> {
  const charge = await retrieveStripeCharge(input.chargeId);
  if (!charge) throw new RefundRequestRefusal('No payment has that charge id.', 404);
  const pending = input.requestId
    ? await readPendingRequest(db, input.requestId, charge.reference)
    : null;
  const requestRefunds =
    input.requestId === null
      ? null
      : await findStripeRefundsForRequest(charge.reference, input.requestId);

  const refundable = refundableCentsOf(charge);
  const amountCents = input.amountCents ?? refundable;
  if (!requestRefunds?.active) {
    if (charge.disputed) {
      throw new RefundRequestRefusal(
        'This payment is disputed. Stripe does not allow a refund while the dispute is open; answer or accept the dispute instead.',
        409,
      );
    }
    if (refundable <= 0) throw new RefundRequestRefusal('This payment is already refunded.', 409);
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > refundable) {
      throw new RefundRequestRefusal(
        `The refund must be between 1 and ${refundable} in the smallest currency unit.`,
        400,
      );
    }
    const statutoryFloor =
      pending?.assessment === 'statutory_withdrawal' ? (pending.assessedCents ?? 0) : 0;
    if (amountCents < Math.min(statutoryFloor, refundable)) {
      throw new RefundRequestRefusal(
        `This is a statutory withdrawal, so the refund must be at least ${statutoryFloor} in the smallest currency unit.`,
        400,
      );
    }
    const owed = pending?.statutory ? Math.min(pending.statutory.floorCents, refundable) : 0;
    if (amountCents < owed && !input.statutoryOverrideReason?.trim()) {
      throw new RefundRequestRefusal(
        `This is a 14-day withdrawal, which is owed at least ${owed} in the smallest currency unit. Refund that much, or give an override reason for paying less.`,
        400,
      );
    }
  }

  const [owner] = charge.customerReference
    ? await db.query<{ user_id: string; stripe_subscription_id: string | null }>(
        `select profile.id as user_id, subscription.stripe_subscription_id
           from profiles profile
           left join subscriptions subscription on subscription.user_id = profile.id
          where profile.stripe_customer_id = $1
          limit 1`,
        [charge.customerReference],
      )
    : [];

  // The plan this payment paid for, never whatever subscription the account holds
  // now (which may be a later or a different plan).
  const endPlan = async (): Promise<boolean> =>
    input.endPlan && chargeKindOf(charge) === 'plan'
      ? endPlanAfterRefund((await subscriptionPaymentOf(charge))?.subscriptionReference ?? null, {
          chargeId: charge.reference,
          operatorUserId: input.operatorUserId,
        })
      : false;
  const refusal = (code: string | null) => {
    logger.warn({ chargeId: charge.reference, code }, 'Stripe refused an operator refund');
    return new RefundRequestRefusal(
      STRIPE_REFUND_REFUSALS[code ?? ''] ??
        'Stripe refused the refund. Open the payment in the Stripe dashboard to see why.',
      409,
    );
  };
  const receipt = (
    refund: NormalizedRefund,
    planEnded: boolean,
    request: OperatorRefundRequestView | null,
  ): OperatorRefundResult => ({
    refundId: refund.reference,
    refundStatus: refund.status,
    amountCents: refund.amount.minorUnits,
    currency: refund.amount.currency.toLowerCase(),
    userId: owner?.user_id ?? null,
    planEnded,
    request,
  });

  if (input.requestId) {
    let planEnded = false;
    const outcome = await settlePendingRequest(db, {
      requestId: input.requestId,
      chargeId: charge.reference,
      amountCents,
      stripeReason: input.stripeReason,
      metadata: {
        operator_user_id: input.operatorUserId,
        [END_PLAN_METADATA_KEY]: String(input.endPlan && chargeKindOf(charge) === 'plan'),
      },
      decidedBy: 'operator',
      decidedByUserId: input.operatorUserId,
      note: input.note,
      endPlan: async () => {
        planEnded = await endPlan();
        return planEnded;
      },
    });
    if (outcome.kind === 'not_pending') {
      throw new RefundRequestRefusal('That refund request is not pending for this payment.', 409);
    }
    if (outcome.kind === 'rejected') throw refusal(outcome.code);
    await recordProviderRefundState(db, input.requestId, {
      reference: outcome.refund.reference,
      status: outcome.refund.status,
      failureReason: null,
    });
    if (outcome.kind === 'pending') return receipt(outcome.refund, false, null);
    await notifyRefundDecision(db, outcome.row);
    return receipt(outcome.refund, planEnded, toOperatorRequestView(outcome.row));
  }

  const result = await refundStripeCharge({
    chargeReference: charge.reference,
    amountMinorUnits: amountCents,
    reason: input.stripeReason,
    metadata: {
      operator_user_id: input.operatorUserId,
      [END_PLAN_METADATA_KEY]: String(input.endPlan && chargeKindOf(charge) === 'plan'),
    },
    idempotencyKey: `operator-refund:${charge.reference}:${input.idempotencyKey}`,
  });
  if (result.outcome === 'rejected') throw refusal(result.code);
  return receipt(result.refund, result.outcome === 'refunded' ? await endPlan() : false, null);
}

/**
 * Close a request for a store charge once the store has returned the money.
 * Nothing is refunded here: the App Store and Google Play hold the payment, so
 * this records a refund that already happened there.
 */
export async function recordStoreRefund(
  db: DatabaseAdapter,
  input: { operatorUserId: string; requestId: string; amountCents: number | null; note: string },
): Promise<OperatorRefundDecision> {
  const pending = await readPendingRequest(db, input.requestId);
  const [decided] = await db.query<RefundRequestRow>(
    `update public.billing_refund_requests
        set status = 'refunded',
            decided_by = 'operator',
            decided_by_user_id = $2,
            refund_amount_cents = coalesce($3::bigint, charge_amount_cents),
            stripe_refund_id = null,
            decision_note = $4,
            decided_at = now(),
            updated_at = now()
      where id = $1
        and user_id = $6
        and status = 'pending'
        and starts_with(charge_id, $5)
        and ($3::bigint is null or $3::bigint <= charge_amount_cents)
      returning ${REQUEST_COLUMNS}`,
    [
      input.requestId,
      input.operatorUserId,
      input.amountCents,
      input.note,
      STORE_CHARGE_ID_PREFIX,
      pending.userId,
    ],
  );
  if (!decided) {
    throw new RefundRequestRefusal(
      'That request is not a pending store charge, or the amount is more than was charged.',
      409,
    );
  }
  const customerNotified = await notifyRefundDecision(db, decided);
  return { request: toOperatorRequestView(decided), customerNotified };
}

export async function declineRefundRequest(
  db: DatabaseAdapter,
  input: {
    operatorUserId: string;
    requestId: string;
    note: string;
    statutoryOverrideReason?: string | null;
  },
): Promise<OperatorRefundDecision> {
  const decided = await db.transaction(async (tx) => {
    const locked = await lockRefundRequest(tx, input.requestId);
    if (!locked || locked.status !== 'pending') return null;
    const statutory = statutoryTermsOf(locked, new Date());
    if (statutory && statutory.floorCents > 0 && !input.statutoryOverrideReason?.trim()) {
      throw new RefundRequestRefusal(
        'This is a 14-day withdrawal with an amount owed, so declining it needs an override reason.',
        400,
      );
    }
    if (!refundingStoreOf(locked.charge_id)) {
      const { active } = await findStripeRefundsForRequest(locked.charge_id, locked.id);
      if (active) {
        throw new RefundRequestRefusal(
          'Stripe already holds a refund for this request. Complete the refund instead of declining it.',
          409,
        );
      }
    }
    return recordRefundDecision(tx, {
      requestId: input.requestId,
      status: 'declined',
      decidedBy: 'operator',
      decidedByUserId: input.operatorUserId,
      refundAmountCents: null,
      stripeRefundId: null,
      note: input.note,
    });
  });
  if (!decided) throw new RefundRequestRefusal('That refund request is no longer pending.', 409);
  const customerNotified = await notifyRefundDecision(db, decided);
  return { request: toOperatorRequestView(decided), customerNotified };
}
