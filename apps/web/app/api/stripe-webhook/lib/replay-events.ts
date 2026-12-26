import 'server-only';

import type { Stripe } from '@/lib/stripe-types';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';
import { isStripeResourceMissing } from '@/lib/server/stripe-resource-ids';
import { loadStripePriceRegistry } from '@/lib/stripe-price-registry';
import { isAccountErased } from './erased-buyer';
import { HANDLED_EVENT_TYPES, MONEY_EVENT_TYPES } from './handlers';
import { markEventUnprocessable } from './idempotency';
import { processStripeEvent } from './process-event';
import { OperatorSettlesStripeEventError } from './unprocessable-event';

const HOUR_SECONDS = 60 * 60;
/** Stripe lists an event for 30 days; the day left over covers a run that comes late. */
const REPLAY_WINDOW_SECONDS = 29 * 24 * HOUR_SECONDS;
/** Younger events are still being delivered. */
const MIN_EVENT_AGE_SECONDS = HOUR_SECONDS;
/** Stripe delivers an event for three days, so one made before a backup may have been handled after it. */
const DELIVERY_SECONDS = 3 * 24 * HOUR_SECONDS;
const EVENT_PAGE_SIZE = 100;
const MAX_EVENT_PAGES = 50;
/** Opens the reason of a refusal nobody has been told about, which the next run reports again. */
const UNREPORTED = 'Report pending: ';

export interface ReplayedEvent {
  id: string;
  type: string;
}

export interface StripeEventReplaySummary {
  /** Events that no earlier run or delivery settled here. */
  outstanding: number;
  replayed: number;
  failed: ReplayedEvent[];
  /** Refused for good: a person has to decide. */
  needsPerson: ReplayedEvent[];
  /** Left for the next run by this run's limits, or because another attempt still holds the event. */
  deferred: number;
  /** Older events were not read: more than one run reads, or longer ago than Stripe lists. */
  listingTruncated: boolean;
}

async function readSettledIds(
  db: DatabaseAdapter,
  eventIds: readonly string[],
): Promise<Set<string>> {
  const rows = await db.query<{ event_id: string }>(
    `select event_id from public.processed_stripe_events
      where event_id = any($1::text[])
        and (status = 'succeeded'
             or (status = 'unprocessable' and not starts_with(coalesce(last_error, ''), $2)))`,
    [eventIds, UNREPORTED],
  );
  return new Set(rows.map((row) => row.event_id));
}

/**
 * An event that failed or was cut short here and that Stripe holds as delivered: the
 * listing of what was not delivered never names it again.
 */
async function readFailedEvents(
  db: DatabaseAdapter,
  stripe: Stripe,
  listed: ReadonlySet<string>,
  nowSeconds: number,
): Promise<Stripe.Event[]> {
  const rows = await db.query<{ event_id: string }>(
    `select event_id from public.processed_stripe_events
      where (status = 'failed'
             or (status = 'processing'
                 and coalesce(locked_at, processed_at) < now() - interval '10 minutes'))
        and processed_at between to_timestamp($1) and to_timestamp($2)
      order by processed_at limit $3`,
    [nowSeconds - REPLAY_WINDOW_SECONDS, nowSeconds - MIN_EVENT_AGE_SECONDS, EVENT_PAGE_SIZE],
  );
  const events: Stripe.Event[] = [];
  for (const { event_id: id } of rows) {
    if (listed.has(id)) continue;
    try {
      const event = await stripe.events.retrieve(id);
      if (HANDLED_EVENT_TYPES.has(event.type)) events.push(event);
    } catch (error) {
      if (!isStripeResourceMissing(error)) throw error;
    }
  }
  return events;
}

/**
 * Replaying an event here does not change its delivery state at Stripe, which
 * keeps listing it, so what is already settled is dropped before the limit counts.
 * So is every type nothing here acts on.
 */
async function listOutstandingEvents(
  db: DatabaseAdapter,
  stripe: Stripe,
  nowSeconds: number,
  restoredTo: Date | undefined,
): Promise<{ events: Stripe.Event[]; truncated: boolean }> {
  const oldest = nowSeconds - REPLAY_WINDOW_SECONDS;
  const from = restoredTo ? Math.floor(restoredTo.getTime() / 1000) - DELIVERY_SECONDS : oldest;
  const filter = restoredTo
    ? { created: { gte: Math.max(oldest, from) } }
    : {
        delivery_success: false,
        created: { gte: oldest, lte: nowSeconds - MIN_EVENT_AGE_SECONDS },
      };
  const events: Stripe.Event[] = [];
  let startingAfter: string | undefined;
  for (let page = 0; page < MAX_EVENT_PAGES; page += 1) {
    const listed = await stripe.events.list({
      ...filter,
      limit: EVENT_PAGE_SIZE,
      ...(startingAfter ? { starting_after: startingAfter } : {}),
    });
    const handled = listed.data.filter((event) => HANDLED_EVENT_TYPES.has(event.type));
    if (handled.length > 0) {
      const settled = await readSettledIds(
        db,
        handled.map((event) => event.id),
      );
      events.push(...handled.filter((event) => !settled.has(event.id)));
    }
    startingAfter = listed.data.at(-1)?.id;
    if (!listed.has_more || !startingAfter)
      return { events: events.reverse(), truncated: from < oldest };
  }
  return { events: events.reverse(), truncated: true };
}

/**
 * A replayed event can be weeks old. The objects that decide access, or that a
 * customer is told about, are read again so that it applies what is true now.
 */
async function withCurrentObject(stripe: Stripe, event: Stripe.Event): Promise<Stripe.Event> {
  const { id } = event.data.object as { id: string };
  let current: Stripe.Checkout.Session | Stripe.Subscription | Stripe.Invoice;
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      current = await stripe.checkout.sessions.retrieve(id);
      break;
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.pending_update_applied':
      current = await stripe.subscriptions.retrieve(id);
      break;
    case 'invoice.payment_failed':
      current = await stripe.invoices.retrieve(id);
      break;
    default:
      return event;
  }
  return { ...event, data: { ...event.data, object: current } } as Stripe.Event;
}

function accountNamedBy(event: Stripe.Event): string | null {
  const object = event.data.object as {
    client_reference_id?: string | null;
    metadata?: Stripe.Metadata | null;
    parent?: Stripe.Invoice['parent'];
  };
  return (
    object.metadata?.['user_id'] ??
    object.client_reference_id ??
    object.parent?.subscription_details?.metadata?.['user_id'] ??
    null
  );
}

/** The events whose handling can create an account's profile or plan row. */
const PROVISIONING_EVENTS: ReadonlySet<string> = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.pending_update_applied',
  'invoice.paid',
  'invoice.payment_succeeded',
]);

/** An account can be erased in the weeks an event is late, and handling it would create the profile again. */
async function assertAccountNotErased(db: DatabaseAdapter, event: Stripe.Event): Promise<void> {
  if (!PROVISIONING_EVENTS.has(event.type)) return;
  const userId = accountNamedBy(event);
  if (userId && (await isAccountErased(db, userId))) {
    throw new OperatorSettlesStripeEventError(
      `The account of ${event.type} was erased before the event was replayed`,
    );
  }
}

/**
 * Runs what Stripe could not deliver through the webhook's own path: the events that
 * change what a customer holds before the rest, and each group oldest first.
 *
 * `restoredTo` is set after the database went back to that moment. It forgot what Stripe
 * delivered since, so every event from then on is read, delivered or not.
 */
export async function replayUndeliveredStripeEvents(input: {
  db: DatabaseAdapter;
  stripe: Stripe;
  maxEvents: number;
  deadlineMs: number;
  restoredTo?: Date;
}): Promise<StripeEventReplaySummary> {
  const { db, stripe } = input;
  // A price list that cannot be read makes every price look foreign, and an
  // event refused for that often enough is given up for good.
  if (!(await loadStripePriceRegistry(stripe))) {
    throw new Error('The Stripe price list could not be read; no event was replayed');
  }
  const nowSeconds = Math.floor(Date.now() / 1000);
  const { events: listed, truncated } = await listOutstandingEvents(
    db,
    stripe,
    nowSeconds,
    input.restoredTo,
  );
  const listedIds = new Set(listed.map((event) => event.id));
  const failedHere = await readFailedEvents(db, stripe, listedIds, nowSeconds);
  const events = [...failedHere, ...listed].sort((a, b) => a.created - b.created);

  const failed: ReplayedEvent[] = [];
  const needsPerson: ReplayedEvent[] = [];
  let replayed = 0;
  let attempted = 0;
  let stillRunning = 0;
  const moneyFirst = [
    ...events.filter((event) => MONEY_EVENT_TYPES.has(event.type)),
    ...events.filter((event) => !MONEY_EVENT_TYPES.has(event.type)),
  ];
  for (const event of moneyFirst) {
    if (attempted >= input.maxEvents || Date.now() >= input.deadlineMs) break;
    attempted += 1;
    const reference = { id: event.id, type: event.type };
    try {
      const result = await processStripeEvent(db, stripe, event, {
        refresh: (late) => withCurrentObject(stripe, late),
        admit: assertAccountNotErased,
      });
      if (result.state === 'processed') replayed += 1;
      else if (result.state === 'unprocessable') needsPerson.push(reference);
      else if (result.state !== 'skipped') failed.push(reference);
      else if (result.reason === 'processing') stillRunning += 1;
    } catch (error) {
      logger.error({ error, ...reference }, 'An undelivered Stripe event could not be replayed');
      failed.push(reference);
    }
  }

  return {
    outstanding: events.length,
    replayed,
    failed,
    needsPerson,
    deferred: events.length - attempted + stillRunning,
    listingTruncated: truncated,
  };
}

/**
 * Puts refused events back in the queue when nobody could be told about them. They
 * stay `unprocessable`: a refusal is a decision, and `failed` is for what went wrong.
 */
export async function requeueUnreportedEvents(
  db: DatabaseAdapter,
  events: readonly ReplayedEvent[],
): Promise<void> {
  for (const event of events) {
    await markEventUnprocessable(
      db,
      event.id,
      `${UNREPORTED}refused on replay, and the report reached no one`,
    );
  }
}
