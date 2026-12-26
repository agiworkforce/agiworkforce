import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { stripeIdOf } from '@/app/api/stripe-webhook/lib/stripe-ref';
import { logger } from '@/lib/logger';
import type { Stripe } from '@/lib/stripe-types';
import {
  resyncSubscriptionFromStripe,
  type ResyncRefusalCode,
} from '@/lib/support/actions/resync-subscription';

const HOUR_SECONDS = 60 * 60;
/** Three times what Stripe keeps an event for, so an outage longer than the event replay reaches is covered. */
const RECOVERY_WINDOW_SECONDS = 90 * 24 * HOUR_SECONDS;
/** A purchase younger than this is still on its way through the webhook. */
const MIN_SUBSCRIPTION_AGE_SECONDS = HOUR_SECONDS;
const PAGE_SIZE = 100;
/** Per status, newest first. */
const MAX_PAGES = 10;
const PAID_STATUSES = ['active', 'trialing'] as const;

export interface RecoveredSubscription {
  stripeSubscriptionId: string;
  userId: string;
  plan: string;
}

export interface UnresolvedSubscription {
  stripeSubscriptionId: string;
  userId: string | null;
  code: ResyncRefusalCode;
  message: string;
}

export interface PaidSubscriptionRecoverySummary {
  listed: number;
  unheld: number;
  applied: RecoveredSubscription[];
  unresolved: UnresolvedSubscription[];
  /** Found, and left for the next run by this run's limits. */
  deferred: number;
  /** Stripe holds more paid subscriptions than one run reads. */
  listingTruncated: boolean;
}

async function readHeldIds(db: DatabaseAdapter, ids: readonly string[]): Promise<Set<string>> {
  const rows = await db.query<{ stripe_subscription_id: string }>(
    `select stripe_subscription_id from public.subscriptions
      where stripe_subscription_id = any($1::text[])`,
    [ids],
  );
  return new Set(rows.map((row) => row.stripe_subscription_id));
}

async function listUnheldSubscriptions(
  db: DatabaseAdapter,
  stripe: Stripe,
): Promise<{ listed: number; unheld: Stripe.Subscription[]; truncated: boolean }> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const unheld: Stripe.Subscription[] = [];
  let listed = 0;
  let truncated = false;
  for (const status of PAID_STATUSES) {
    let startingAfter: string | undefined;
    let more = true;
    for (let page = 0; page < MAX_PAGES && more; page += 1) {
      const result = await stripe.subscriptions.list({
        status,
        created: {
          gte: nowSeconds - RECOVERY_WINDOW_SECONDS,
          lte: nowSeconds - MIN_SUBSCRIPTION_AGE_SECONDS,
        },
        limit: PAGE_SIZE,
        ...(startingAfter ? { starting_after: startingAfter } : {}),
      });
      listed += result.data.length;
      startingAfter = result.data.at(-1)?.id;
      more = result.has_more && startingAfter !== undefined;
      if (result.data.length === 0) continue;
      const held = await readHeldIds(
        db,
        result.data.map((subscription) => subscription.id),
      );
      unheld.push(...result.data.filter((subscription) => !held.has(subscription.id)));
    }
    truncated ||= more;
  }
  return { listed, unheld: unheld.sort((a, b) => a.created - b.created), truncated };
}

async function accountOf(
  db: DatabaseAdapter,
  subscription: Stripe.Subscription,
): Promise<string | null> {
  const named = subscription.metadata?.['user_id'];
  if (named) return named;
  const customerId = stripeIdOf(subscription.customer);
  if (!customerId) return null;
  const [profile] = await db.query<{ id: string }>(
    'select id from public.profiles where stripe_customer_id = $1 limit 1',
    [customerId],
  );
  return profile?.id ?? null;
}

/**
 * Finds buyers who paid and have no plan because no event about the purchase ever
 * reached us. The other nightly checks start from the subscriptions we hold, and
 * the event replay from events Stripe tried to deliver, so neither sees a purchase
 * made while no webhook endpoint was set, or one older than Stripe keeps events.
 *
 * Each candidate goes through the same resync a customer can ask for, which decides
 * whether it is theirs, paid and safe to apply. What it refuses is returned to be
 * reported, never applied.
 */
export async function recoverUnheldPaidSubscriptions(input: {
  db: DatabaseAdapter;
  stripe: Stripe;
  maxApplied: number;
  deadlineMs: number;
}): Promise<PaidSubscriptionRecoverySummary> {
  const { db, stripe } = input;
  const { listed, unheld, truncated } = await listUnheldSubscriptions(db, stripe);
  const applied: RecoveredSubscription[] = [];
  const unresolved: UnresolvedSubscription[] = [];
  let examined = 0;

  for (const subscription of unheld) {
    if (applied.length >= input.maxApplied || Date.now() >= input.deadlineMs) break;
    examined += 1;
    const stripeSubscriptionId = subscription.id;
    let userId: string | null = null;
    try {
      userId = await accountOf(db, subscription);
      if (!userId) {
        unresolved.push({
          stripeSubscriptionId,
          userId,
          code: 'account_not_found',
          message: 'No account is named on this subscription or linked to its customer.',
        });
        continue;
      }
      const outcome = await resyncSubscriptionFromStripe(db, {
        userId,
        subscriptionId: stripeSubscriptionId,
        source: 'nightly_recovery',
      });
      if (outcome.kind === 'refused') {
        unresolved.push({
          stripeSubscriptionId,
          userId,
          code: outcome.code,
          message: outcome.message,
        });
      } else if (outcome.kind === 'applied') {
        applied.push({ stripeSubscriptionId, userId, plan: outcome.planAfter });
        logger.warn(
          { stripeSubscriptionId, userId, plan: outcome.planAfter },
          'Applied a paid Stripe subscription no webhook event had reported',
        );
      }
    } catch (error) {
      logger.error(
        { error, stripeSubscriptionId, userId },
        'A paid Stripe subscription without a plan here could not be checked',
      );
      unresolved.push({
        stripeSubscriptionId,
        userId,
        code: 'apply_failed',
        message: 'The check itself failed; the next run tries again.',
      });
    }
  }

  return {
    listed,
    unheld: unheld.length,
    applied,
    unresolved,
    deferred: unheld.length - examined,
    listingTruncated: truncated,
  };
}
