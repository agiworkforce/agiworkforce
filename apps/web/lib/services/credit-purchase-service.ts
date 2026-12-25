import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  FIRST_TOP_UP_SETTLED_DAYS,
  TOP_UP_UNITS_PER_USD,
  creditsFromMicrousd,
  topUpRoomUsd,
} from '@agiworkforce/types';

import { logger } from '@/lib/logger';
import type { Stripe } from '@/lib/stripe-types';
import { customerHasSettledCharge } from '@/lib/server/payments/stripe-provider';
import { pseudonymizeIdentifier } from '@/lib/server/pseudonymize';
import { isStripeResourceMissing } from '@/lib/server/stripe-resource-ids';
import { holdUsageCredits, releaseUsageCredits } from '@/lib/services/prepaid-credit-service';

/**
 * The limits on buying credits, for the checkout, for auto reload and again for
 * the webhook that credits the payment. A buyer whose card payments are all
 * younger than a week holds a small amount, so a stolen card buys little.
 */

export const CREDIT_CHECKOUT_TYPE = 'credit_topup';

const SETTLED_MS = FIRST_TOP_UP_SETTLED_DAYS * 24 * 60 * 60 * 1000;
/** A checkout whose creation never answered. Its session, if any, is closed first. */
const UNANSWERED_CHECKOUT_MS = 2 * 60 * 1000;
const CARD_HASH_LENGTH = 32;
/** Requests racing for the slot give way after this many tries. */
const CLAIM_TURNS = 3;
export const PURCHASE_LIMIT_HOLD_PREFIX = 'limit:';
/** What the ledger calls a purchase, before its receipt. Unique indexes match on it. */
export const CREDIT_PURCHASE_DESCRIPTION_PREFIX = 'Credit top-up purchase ';

/**
 * Whether a card payment of this customer is a week old and still stands. It
 * throws when Stripe cannot say: a payment that is already taken is then left
 * for a later delivery, never treated as one of an unsettled buyer.
 */
export async function readSettledPayment(
  stripe: Stripe,
  customerId: string | null,
): Promise<boolean> {
  if (!customerId) return false;
  return customerHasSettledCharge(stripe, customerId, new Date(Date.now() - SETTLED_MS));
}

/** The same question before a purchase, where not knowing only makes it smaller. */
export async function hasSettledPayment(
  stripe: Stripe,
  customerId: string | null,
): Promise<boolean> {
  try {
    return await readSettledPayment(stripe, customerId);
  } catch (error) {
    logger.warn(
      { error, customerId },
      'Settled payments could not be read; the first limit applies',
    );
    return false;
  }
}

/** Names a card across accounts without keeping what Stripe knows it by. */
export function creditCardHash(fingerprint: string | null | undefined): string | null {
  return fingerprint ? pseudonymizeIdentifier(fingerprint, 'stripe-card', CARD_HASH_LENGTH) : null;
}

const PURCHASED_SQL = `
  select
    coalesce(sum(amount_microusd) filter (
      where created_at >= now() - make_interval(days => $2::integer)
    ), 0) as unsettled_microusd,
    coalesce(sum(amount_microusd) filter (
      where created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'
    ), 0) as today_microusd
  from public.credit_transactions
  where transaction_type = 'purchase'`;

function usdOf(microusd: string | number | null | undefined): number {
  return creditsFromMicrousd(Number(microusd ?? 0)) / TOP_UP_UNITS_PER_USD;
}

async function purchasedUsd(
  db: DatabaseAdapter,
  by: 'user_id' | 'card_hash',
  value: string,
): Promise<{ today: number; unsettled: number }> {
  const [row] = await db.query<{
    unsettled_microusd: string | number | null;
    today_microusd: string | number | null;
  }>(`${PURCHASED_SQL} and ${by === 'user_id' ? 'user_id = $1' : `metadata->>'card_hash' = $1`}`, [
    value,
    FIRST_TOP_UP_SETTLED_DAYS,
  ]);
  return { today: usdOf(row?.today_microusd), unsettled: usdOf(row?.unsettled_microusd) };
}

interface PendingPurchases {
  checkoutKey: string | null;
  checkoutUsd: number;
  checkoutSessionId: string | null;
  checkoutStartedAt: Date | null;
  /** An auto reload that was started and has not been credited or given up. */
  reloadUsd: number;
}

async function readPendingPurchases(
  db: DatabaseAdapter,
  userId: string,
): Promise<PendingPurchases> {
  const [row] = await db.query<{
    credit_checkout_key: string | null;
    credit_checkout_usd: number | null;
    credit_checkout_session_id: string | null;
    credit_checkout_started_at: string | Date | null;
    reload_usd: number | null;
  }>(
    `select profile.credit_checkout_key,
            profile.credit_checkout_usd,
            profile.credit_checkout_session_id,
            profile.credit_checkout_started_at,
            case when reload.reload_attempt_id is not null then reload.amount_usd end as reload_usd
       from public.profiles profile
       left join public.auto_reload_settings reload on reload.user_id = profile.id
      where profile.id = $1`,
    [userId],
  );
  return {
    checkoutKey: row?.credit_checkout_key ?? null,
    checkoutUsd: Number(row?.credit_checkout_usd ?? 0),
    checkoutSessionId: row?.credit_checkout_session_id ?? null,
    checkoutStartedAt: row?.credit_checkout_started_at
      ? new Date(row.credit_checkout_started_at)
      : null,
    reloadUsd: Number(row?.reload_usd ?? 0),
  };
}

/** Purchases of one account take turns, so two never count the same room. */
export async function lockCreditPurchases(db: DatabaseAdapter, userId: string): Promise<void> {
  await db.query(
    "select pg_advisory_xact_lock(hashtextextended('credit-purchase:' || $1::text, 0))",
    [userId],
  );
}

/**
 * How many dollars of credits the account may still buy, with what is on its
 * way counted as bought. Ask it under `lockCreditPurchases`.
 */
export async function creditPurchaseRoomUsd(
  db: DatabaseAdapter,
  userId: string,
  options: { settled: boolean; excluding: 'checkout' | 'reload' },
): Promise<number> {
  const bought = await purchasedUsd(db, 'user_id', userId);
  const pending = await readPendingPurchases(db, userId);
  const onItsWay =
    (options.excluding === 'checkout' ? 0 : pending.checkoutUsd) +
    (options.excluding === 'reload' ? 0 : pending.reloadUsd);
  return (
    topUpRoomUsd({
      hasSettledPayment: options.settled,
      purchasedTodayUsd: bought.today,
      purchasedUnsettledUsd: bought.unsettled,
    }) - onItsWay
  );
}

export type CreditCheckoutClaim =
  | { status: 'claimed'; hasSettledPayment: boolean }
  | { status: 'over_limit'; roomUsd: number; hasSettledPayment: boolean }
  /** Another checkout of this account is being opened at this moment. */
  | { status: 'opening' }
  /** An earlier checkout is paid or awaits the bank, and is not credited yet. */
  | { status: 'settling' };

interface CreditCheckoutRequest {
  db: DatabaseAdapter;
  stripe: Stripe;
  userId: string;
  customerId: string;
  amountUsd: number;
  key: string;
}

/**
 * Takes the one credit checkout an account may have open. The amount is counted
 * against the limits from here on. An earlier checkout is closed first; only the
 * same key with the same amount is the same checkout, asked for again.
 */
export async function claimCreditCheckout(
  input: CreditCheckoutRequest,
): Promise<CreditCheckoutClaim> {
  const settled = await hasSettledPayment(input.stripe, input.customerId);
  for (let turn = 0; turn < CLAIM_TURNS; turn += 1) {
    const attempt = await claimOnce(input, settled);
    if ('claim' in attempt) return attempt.claim;
    const closed = await closeCreditCheckout(input, attempt.occupied);
    if (closed !== 'closed') return { status: closed };
    await clearCreditCheckout(input.db, input.userId, {
      key: attempt.occupied.checkoutKey,
      amountUsd: attempt.occupied.checkoutUsd,
      sessionId: attempt.occupied.checkoutSessionId,
    });
  }
  return { status: 'opening' };
}

async function claimOnce(
  { db, userId, amountUsd, key }: CreditCheckoutRequest,
  settled: boolean,
): Promise<{ claim: CreditCheckoutClaim } | { occupied: PendingPurchases }> {
  return db.transaction(async (tx) => {
    await lockCreditPurchases(tx, userId);
    const pending = await readPendingPurchases(tx, userId);
    const same = pending.checkoutKey === key && pending.checkoutUsd === amountUsd;
    if (pending.checkoutKey !== null && !same) return { occupied: pending };

    const roomUsd = await creditPurchaseRoomUsd(tx, userId, { settled, excluding: 'checkout' });
    if (amountUsd > roomUsd) {
      return { claim: { status: 'over_limit', roomUsd, hasSettledPayment: settled } };
    }
    if (!same) {
      const taken = await tx.query<{ id: string }>(
        `update public.profiles
            set credit_checkout_key = $2,
                credit_checkout_usd = $3,
                credit_checkout_session_id = null,
                credit_checkout_started_at = now()
          where id = $1
          returning id`,
        [userId, key, amountUsd],
      );
      if (taken.length === 0) throw new Error('The account has no profile to buy credits on');
    }
    return { claim: { status: 'claimed', hasSettledPayment: settled } };
  });
}

/** Expires the checkout in the slot at Stripe, or says why it has to stay. */
async function closeCreditCheckout(
  { db, stripe, userId, customerId }: CreditCheckoutRequest,
  occupied: PendingPurchases,
): Promise<'closed' | 'opening' | 'settling'> {
  if (!occupied.checkoutSessionId) {
    const age = Date.now() - (occupied.checkoutStartedAt?.getTime() ?? 0);
    if (age < UNANSWERED_CHECKOUT_MS) return 'opening';
    const open = await stripe.checkout.sessions.list({
      customer: customerId,
      status: 'open',
      limit: 100,
    });
    for (const session of open.data) {
      if (session.metadata?.['type'] !== CREDIT_CHECKOUT_TYPE) continue;
      await stripe.checkout.sessions.expire(session.id);
    }
    return 'closed';
  }
  // What is credited is over, whatever became of the event that said so.
  if (await isCreditPurchaseApplied(db, userId, occupied.checkoutSessionId)) return 'closed';
  try {
    const session = await stripe.checkout.sessions.retrieve(occupied.checkoutSessionId);
    if (session.status === 'complete') return 'settling';
    if (session.status === 'open') await stripe.checkout.sessions.expire(session.id);
    return 'closed';
  } catch (error) {
    if (isStripeResourceMissing(error)) return 'closed';
    throw error;
  }
}

/** Whether the purchase with this receipt (a checkout session or a payment) is credited. */
export async function isCreditPurchaseApplied(
  db: DatabaseAdapter,
  userId: string,
  receiptId: string,
): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    `select id from credit_transactions
      where user_id = $1 and transaction_type = 'purchase' and description = $2
      limit 1`,
    [userId, `${CREDIT_PURCHASE_DESCRIPTION_PREFIX}${receiptId}`],
  );
  return rows.length > 0;
}

/**
 * Names the session in the slot. False when another checkout took the slot: a
 * key names a checkout only together with its amount. A session whose credits
 * are booked is over, so it never goes back into the slot.
 */
export async function recordCreditCheckout(
  db: DatabaseAdapter,
  userId: string,
  checkout: { key: string; amountUsd: number; sessionId: string },
): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    `update public.profiles
        set credit_checkout_session_id = $4
      where id = $1 and credit_checkout_key = $2 and credit_checkout_usd = $3
        and not exists (
          select 1 from public.credit_transactions
           where user_id = $1 and transaction_type = 'purchase' and description = $5
        )
      returning id`,
    [
      userId,
      checkout.key,
      checkout.amountUsd,
      checkout.sessionId,
      `${CREDIT_PURCHASE_DESCRIPTION_PREFIX}${checkout.sessionId}`,
    ],
  );
  return rows.length > 0;
}

/**
 * Empties the slot, but only of the checkout named, because another one may be
 * in it by now: by its session, or by its key and amount while it has none.
 */
export async function clearCreditCheckout(
  db: DatabaseAdapter,
  userId: string,
  checkout: { key?: string | null; amountUsd?: number | null; sessionId?: string | null },
): Promise<void> {
  await db.execute(
    `update public.profiles
        set credit_checkout_key = null,
            credit_checkout_usd = null,
            credit_checkout_session_id = null,
            credit_checkout_started_at = null
      where id = $1
        and (credit_checkout_session_id = $2
             or (credit_checkout_session_id is null
                 and credit_checkout_key = $3 and credit_checkout_usd = $4))`,
    [
      userId,
      checkout.sessionId ?? null,
      checkout.key ?? null,
      Number.isInteger(checkout.amountUsd) ? checkout.amountUsd : null,
    ],
  );
}

/** Empties the slot of a checkout Stripe reports as paid, failed or expired. */
export async function clearReportedCheckout(
  db: DatabaseAdapter,
  session: Stripe.Checkout.Session,
): Promise<void> {
  const userId = session.metadata?.['user_id'];
  if (!userId) return;
  await clearCreditCheckout(db, userId, {
    sessionId: session.id,
    key: session.metadata?.['attempt'] ?? null,
    amountUsd: Number(session.metadata?.['amount_usd']),
  });
}

/**
 * Asked again as the payment is credited, for the account and for the card: a
 * checkout from before a limit, or one card on many accounts, reaches this
 * point without having passed the first check. The payment is taken, so the
 * credits are given, but they wait until the payment is a week old or a person
 * clears it. A payment that names no card cannot be counted against one, so it
 * waits too. Ask it with the credit account locked, before the credits are added.
 */
export async function purchaseWaitsToSettle(
  db: DatabaseAdapter,
  purchase: {
    userId: string;
    amountUsd: number;
    cardHash: string | null;
    settledBuyer: boolean;
  },
): Promise<boolean> {
  if (purchase.settledBuyer) return false;
  if (!purchase.cardHash) return true;
  const limited = { hasSettledPayment: false, purchasedTodayUsd: 0 };
  const own = await purchasedUsd(db, 'user_id', purchase.userId);
  if (purchase.amountUsd > topUpRoomUsd({ ...limited, purchasedUnsettledUsd: own.unsettled })) {
    return true;
  }
  await db.query("select pg_advisory_xact_lock(hashtextextended('credit-card:' || $1::text, 0))", [
    purchase.cardHash,
  ]);
  const card = await purchasedUsd(db, 'card_hash', purchase.cardHash);
  return purchase.amountUsd > topUpRoomUsd({ ...limited, purchasedUnsettledUsd: card.unsettled });
}

/** Holds a purchase that passed the first limit, under its own receipt. */
export async function holdPurchaseOverLimit(
  db: DatabaseAdapter,
  userId: string,
  receiptId: string,
): Promise<void> {
  await holdUsageCredits(db, userId, `${PURCHASE_LIMIT_HOLD_PREFIX}${receiptId}`);
  logger.warn({ userId, receiptId }, 'Credits of a purchase that has to settle first are held');
}

/** A purchase that is back with its buyer in full holds nothing any more. */
export async function releasePurchaseHolds(
  db: DatabaseAdapter,
  userId: string,
  chargeId: string,
): Promise<void> {
  await releaseUsageCredits(db, userId, chargeId);
  const purchases = await db.query<{ receipt: string }>(
    `select substr(description, length($3) + 1) as receipt
       from public.credit_transactions
      where user_id = $1 and transaction_type = 'purchase' and metadata->>'charge_id' = $2`,
    [userId, chargeId, CREDIT_PURCHASE_DESCRIPTION_PREFIX],
  );
  for (const { receipt } of purchases) {
    await releaseUsageCredits(db, userId, `${PURCHASE_LIMIT_HOLD_PREFIX}${receipt}`);
  }
}

/** Clears the holds of purchases that are a week old and still stand. */
export async function releaseSettledPurchaseHolds(
  db: DatabaseAdapter,
  maxHolds: number,
): Promise<{ released: number; failed: number }> {
  const due = await db.query<{ user_id: string; reference: string }>(
    `select profile.id as user_id, held.reference
       from public.profiles profile
      cross join lateral unnest(profile.usage_credits_hold_references) held(reference)
       join public.credit_transactions purchase
         on purchase.user_id = profile.id
        and purchase.transaction_type = 'purchase'
        and purchase.description = $5 || substr(held.reference, $2::integer)
      where profile.usage_credits_held_at is not null
        and held.reference like $1 || '%'
        and purchase.created_at < now() - make_interval(days => $3::integer)
        and not exists (
          select 1 from public.billing_disputes dispute
           where dispute.charge_id = purchase.metadata->>'charge_id' and dispute.outcome <> 'won'
        )
      limit $4`,
    [
      PURCHASE_LIMIT_HOLD_PREFIX,
      PURCHASE_LIMIT_HOLD_PREFIX.length + 1,
      FIRST_TOP_UP_SETTLED_DAYS,
      maxHolds,
      CREDIT_PURCHASE_DESCRIPTION_PREFIX,
    ],
  );
  const summary = { released: 0, failed: 0 };
  for (const hold of due) {
    try {
      await releaseUsageCredits(db, hold.user_id, hold.reference);
      summary.released += 1;
    } catch (error) {
      summary.failed += 1;
      logger.error({ error, userId: hold.user_id }, 'A settled purchase could not be released');
    }
  }
  return summary;
}
