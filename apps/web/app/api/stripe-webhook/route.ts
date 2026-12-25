import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getStripeWebhookDb } from '@/lib/server/neon-db';
import { logger } from '@/lib/logger';
import { withSpan, type ActiveSpan } from '@/lib/observability/span';
import { getStripeClientOrNull } from '@/lib/server/stripe-client';
import { loadStripePriceRegistry } from '@/lib/stripe-price-registry';
import { checkRateLimit, verifyStripeSignature } from './lib/verify';
import {
  checkIdempotency,
  markEventSucceeded,
  markEventFailed,
  markEventUnprocessable,
  readEventDeliveryHistory,
} from './lib/idempotency';
import {
  isPermanentlyUnprocessable,
  UnprocessableStripeEventError,
} from './lib/unprocessable-event';
import { dispatchStripeEvent } from './lib/handlers';

const STRIPE_SECRET_KEY = process.env['STRIPE_SECRET_KEY'];
const STRIPE_WEBHOOK_SECRET = process.env['STRIPE_WEBHOOK_SECRET'];

if (!STRIPE_SECRET_KEY || !STRIPE_WEBHOOK_SECRET) {
  logger.error(
    'Stripe webhook is not fully configured. Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in Vercel environment variables.',
  );
}

const stripe = getStripeClientOrNull();

function isLiveStripeKey(key: string | undefined): boolean {
  return /^(sk|rk)_live_/.test(key ?? '');
}

export async function POST(request: NextRequest) {
  return withSpan('stripe.webhook', { kind: 'server', domain: 'billing' }, (span) =>
    handleStripeWebhook(request, span),
  );
}

async function handleStripeWebhook(request: NextRequest, span: ActiveSpan) {
  const rateLimitResponse = await checkRateLimit(request);
  if (rateLimitResponse) {
    span.setAttributes({ 'stripe.webhook.outcome': 'rate_limited' });
    return rateLimitResponse;
  }

  if (!stripe || !STRIPE_WEBHOOK_SECRET) {
    logger.error('Stripe not configured');
    span.setAttributes({ 'stripe.webhook.outcome': 'not_configured' });
    return NextResponse.json({ error: 'Stripe not configured' }, { status: 500 });
  }

  const db = getStripeWebhookDb();

  const verifyResult = await verifyStripeSignature(request, stripe, STRIPE_WEBHOOK_SECRET);
  if ('error' in verifyResult) {
    span.setAttributes({ 'stripe.webhook.outcome': 'signature_rejected' });
    return verifyResult.error;
  }
  const { event } = verifyResult;
  span.setAttributes({ 'stripe.event.id': event.id, 'stripe.event.type': event.type });

  if ((event.livemode === true) !== isLiveStripeKey(STRIPE_SECRET_KEY)) {
    logger.error(
      { eventId: event.id, eventType: event.type, livemode: event.livemode },
      'SECURITY: Stripe event refused: its mode does not match the mode of our key',
    );
    span.setAttributes({ 'stripe.webhook.outcome': 'mode_mismatch' });
    return NextResponse.json({ error: 'Event mode does not match' }, { status: 400 });
  }

  const idempotencyResult = await checkIdempotency(db, event.id);
  if ('error' in idempotencyResult) {
    span.setAttributes({ 'stripe.webhook.outcome': 'idempotency_error' });
    return idempotencyResult.error;
  }
  if (!idempotencyResult.shouldProcess) {
    span.setAttributes({ 'stripe.webhook.outcome': `skipped_${idempotencyResult.state}` });
    if (idempotencyResult.state === 'processing') {
      return NextResponse.json(
        { error: 'Event processing is still in progress' },
        { status: 503, headers: { 'Retry-After': '10' } },
      );
    }
    return NextResponse.json({ received: true, message: 'Event already processed' });
  }

  // Price ids resolve to plans through the account's own price list; a price
  // this snapshot misses is refused and the event retried, never guessed.
  await loadStripePriceRegistry(stripe);

  try {
    await db.transaction(async (tx) => {
      await dispatchStripeEvent(tx, stripe, event);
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
        span.setAttributes({ 'stripe.webhook.outcome': 'unprocessable' });
        return NextResponse.json({ received: true, unprocessable: true }, { status: 200 });
      } catch (markError) {
        logger.error(
          { eventId: event.id, error: markError },
          'Could not record an unprocessable Stripe event; failing the delivery so it is retried',
        );
      }
    }

    await markEventFailed(db, event.id, errorMessage);
    span.setAttributes({ 'stripe.webhook.outcome': 'dispatch_failed' });

    return new NextResponse(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
    });
  }

  logger.info({ eventType: event.type, eventId: event.id }, 'Webhook processed successfully');
  span.setAttributes({ 'stripe.webhook.outcome': 'processed' });
  return NextResponse.json({ received: true, eventType: event.type }, { status: 200 });
}
