import 'server-only';

import { NextResponse } from 'next/server';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';

import type { EventDeliveryHistory } from './unprocessable-event';

export async function checkIdempotency(
  db: DatabaseAdapter,
  eventId: string,
): Promise<
  | { shouldProcess: true }
  | { shouldProcess: false; state: 'succeeded' | 'processing' }
  | { error: NextResponse }
> {
  try {
    const rows = await db.query<{ process_stripe_event_idempotent: boolean }>(
      'select * from process_stripe_event_idempotent($1)',
      [eventId],
    );
    const shouldProcess = Boolean(rows[0]?.process_stripe_event_idempotent);

    if (shouldProcess) {
      return { shouldProcess: true };
    }

    const eventRows = await db.query<{ status: string }>(
      'select status from processed_stripe_events where event_id = $1 limit 1',
      [eventId],
    );
    const status = eventRows[0]?.status;
    if (status === 'succeeded') {
      logger.warn({ eventId }, 'Stripe event already processed (idempotent skip)');
      return { shouldProcess: false, state: 'succeeded' };
    }
    if (status === 'processing') {
      logger.warn({ eventId }, 'Stripe event is already being processed');
      return { shouldProcess: false, state: 'processing' };
    }

    logger.error({ eventId, status }, 'Stripe idempotency function returned an invalid state');
    return {
      error: NextResponse.json({ error: 'Idempotency state invalid' }, { status: 500 }),
    };
  } catch (idempotencyError) {
    logger.error({ eventId, error: idempotencyError }, 'Failed to check event idempotency');
    return { error: NextResponse.json({ error: 'Idempotency check failed' }, { status: 500 }) };
  }
}

export async function markEventSucceeded(db: DatabaseAdapter, eventId: string): Promise<void> {
  try {
    await db.execute('select mark_stripe_event_succeeded($1)', [eventId]);
  } catch (markError) {
    logger.error({ error: markError, eventId }, 'Failed to mark Stripe event as succeeded');
    throw markError;
  }
}

export async function markEventFailed(
  db: DatabaseAdapter,
  eventId: string,
  errorMessage: string,
): Promise<void> {
  try {
    await db.execute('select mark_stripe_event_failed($1, $2)', [eventId, errorMessage]);
  } catch (markError) {
    logger.error({ error: markError, eventId }, 'Failed to mark Stripe event as failed');
  }
}

/**
 * Records a permanently unprocessable event so Stripe stops delivering it. It
 * throws when the record cannot be written: the caller then fails the delivery
 * and the event is retried rather than lost without a trace.
 */
export async function markEventUnprocessable(
  db: DatabaseAdapter,
  eventId: string,
  reason: string,
): Promise<void> {
  await db.execute('select mark_stripe_event_unprocessable($1, $2)', [eventId, reason]);
}

/**
 * When this deployment first saw the event and how often it has tried it.
 * `processed_at` is written once, on the first attempt, and never moved by a
 * retake. Null when it cannot be read: the caller then keeps retrying.
 */
export async function readEventDeliveryHistory(
  db: DatabaseAdapter,
  eventId: string,
): Promise<EventDeliveryHistory | null> {
  try {
    const [row] = await db.query<{ first_seen: string | number; attempts: string | number }>(
      `select date_part('epoch', processed_at)::bigint as first_seen, attempts
         from processed_stripe_events where event_id = $1 limit 1`,
      [eventId],
    );
    const firstSeenSeconds = Number(row?.first_seen);
    const attempts = Number(row?.attempts);
    if (!Number.isFinite(firstSeenSeconds) || !Number.isFinite(attempts)) return null;
    return { firstSeenSeconds, attempts };
  } catch (error) {
    logger.error({ eventId, error }, 'Could not read the delivery history of a Stripe event');
    return null;
  }
}
