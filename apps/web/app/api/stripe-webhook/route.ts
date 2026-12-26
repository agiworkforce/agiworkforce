import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { getStripeWebhookDb } from '@/lib/server/neon-db';
import { logger } from '@/lib/logger';
import { withSpan, type ActiveSpan } from '@/lib/observability/span';
import { getStripeClientOrNull } from '@/lib/server/stripe-client';
import { checkRateLimit, verifyStripeSignature } from './lib/verify';
import { processStripeEvent } from './lib/process-event';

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

  const result = await processStripeEvent(db, stripe, event);
  switch (result.state) {
    case 'idempotency_error':
      span.setAttributes({ 'stripe.webhook.outcome': 'idempotency_error' });
      return result.response;
    case 'skipped':
      span.setAttributes({ 'stripe.webhook.outcome': `skipped_${result.reason}` });
      if (result.reason === 'processing') {
        return NextResponse.json(
          { error: 'Event processing is still in progress' },
          { status: 503, headers: { 'Retry-After': '10' } },
        );
      }
      return NextResponse.json({ received: true, message: 'Event already processed' });
    case 'unprocessable':
      span.setAttributes({ 'stripe.webhook.outcome': 'unprocessable' });
      return NextResponse.json({ received: true, unprocessable: true }, { status: 200 });
    case 'failed':
      span.setAttributes({ 'stripe.webhook.outcome': 'dispatch_failed' });
      return new NextResponse(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
      });
    case 'processed':
      span.setAttributes({ 'stripe.webhook.outcome': 'processed' });
      return NextResponse.json({ received: true, eventType: event.type }, { status: 200 });
  }
}
