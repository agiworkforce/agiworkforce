import 'server-only';

import type { NextResponse } from 'next/server';
import type { Stripe } from '@/lib/stripe-types';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';
import { loadStripePriceRegistry } from '@/lib/stripe-price-registry';
import { dispatchStripeEvent } from './handlers';
import {
  checkIdempotency,
  markEventFailed,
  markEventSucceeded,
  markEventUnprocessable,
  readEventDeliveryHistory,
} from './idempotency';
import { isPermanentlyUnprocessable, UnprocessableStripeEventError } from './unprocessable-event';

export type StripeEventResult =
  | { state: 'processed' }
  | { state: 'skipped'; reason: 'succeeded' | 'processing' }
  | { state: 'unprocessable' }
  | { state: 'failed' }
  | { state: 'idempotency_error'; response: NextResponse };

/**
 * The one path an authentic Stripe event takes, whether Stripe delivered it or
 * the replay job read it back. `refresh` reads a late event's object again once the
 * event is recorded here, so a failed read is a failed event that is tried again.
 * `admit` runs first inside the event's own transaction and refuses it by throwing.
 */
export async function processStripeEvent(
  db: DatabaseAdapter,
  stripe: Stripe,
  event: Stripe.Event,
  options: {
    refresh?: (event: Stripe.Event) => Promise<Stripe.Event>;
    admit?: (tx: DatabaseAdapter, event: Stripe.Event) => Promise<void>;
  } = {},
): Promise<StripeEventResult> {
  const idempotency = await checkIdempotency(db, event.id);
  if ('error' in idempotency) return { state: 'idempotency_error', response: idempotency.error };
  if (!idempotency.shouldProcess) return { state: 'skipped', reason: idempotency.state };

  // Price ids resolve to plans through the account's own price list; a price
  // this snapshot misses is refused and the event retried, never guessed.
  await loadStripePriceRegistry(stripe);

  try {
    const current = options.refresh ? await options.refresh(event) : event;
    await db.transaction(async (tx) => {
      await options.admit?.(tx, current);
      await dispatchStripeEvent(tx, stripe, current);
      await markEventSucceeded(tx, event.id);
    });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : 'Unknown error';
    logger.error(
      {
        error: errorMessage,
        eventType: event.type,
        eventId: event.id,
        stack: err instanceof Error ? err.stack : undefined,
      },
      'Error handling Stripe webhook event',
    );

    if (
      err instanceof UnprocessableStripeEventError &&
      isPermanentlyUnprocessable(err, await readEventDeliveryHistory(db, event.id))
    ) {
      try {
        await markEventUnprocessable(db, event.id, errorMessage);
        logger.warn(
          { eventType: event.type, eventId: event.id },
          'Stripe event can never be processed here; acknowledged so Stripe stops retrying',
        );
        return { state: 'unprocessable' };
      } catch (markError) {
        logger.error(
          { eventId: event.id, error: markError },
          'Could not record an unprocessable Stripe event; failing the delivery so it is retried',
        );
      }
    }

    await markEventFailed(db, event.id, errorMessage);
    return { state: 'failed' };
  }

  logger.info({ eventType: event.type, eventId: event.id }, 'Webhook processed successfully');
  return { state: 'processed' };
}
