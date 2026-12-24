import 'server-only';

import { escapeHtml } from '@/lib/html-escape';
import { logger } from '@/lib/logger';
import { getKeyValueStore } from '@/lib/server/key-value';
import { getHandoffConfig } from '@/lib/support/handoff/config';
import { sendSupportEmail } from '@/lib/support/handoff/resend-client';

const ALERT_KEY_PREFIX = 'agi:billing:removed-plan-charge';
/** A marker outlives any billing interval, so a yearly price does not raise its alert at every renewal. */
const ALERT_MARKER_TTL_SECONDS = 400 * 24 * 60 * 60;

export interface RemovedPlanCharge {
  stripeSubscriptionId: string;
  stripePriceId: string | null;
  userId: string | null;
}

async function claimAlert(key: string): Promise<boolean> {
  const store = getKeyValueStore();
  if (!store) return true;
  try {
    return await store.set(key, 'claimed', {
      onlyIfAbsent: true,
      ttlSeconds: ALERT_MARKER_TTL_SECONDS,
    });
  } catch (error) {
    logger.warn({ error, key }, 'Removed-plan alert marker unavailable; the alert may repeat');
    return true;
  }
}

async function releaseAlert(key: string): Promise<void> {
  try {
    await getKeyValueStore()?.delete(key);
  } catch (error) {
    logger.error({ error, key }, 'Removed-plan alert marker could not be released');
  }
}

/**
 * Stripe is charging someone for a plan that was removed from the product, and
 * the account gets Free for it. That is a billing fault a person must settle
 * (cancel the subscription and refund it), so it reaches the same mailbox as
 * the other billing incidents, once per subscription. An alert that reaches no
 * one gives its marker back, and the next event on the subscription raises it
 * again. It never throws: the account's row must be written either way.
 */
export async function alertRemovedPlanCharge(charge: RemovedPlanCharge): Promise<void> {
  const key = `${ALERT_KEY_PREFIX}:${charge.stripeSubscriptionId}`;
  if (!(await claimAlert(key))) return;

  logger.error(
    { event: 'billing_removed_plan_charged', ...charge },
    'Stripe is charging a subscription to a plan that no longer exists; the account has Free',
  );
  try {
    const environment = process.env['VERCEL_ENV'] ?? process.env['NODE_ENV'] ?? 'unknown';
    const text = [
      `Environment: ${environment}`,
      `Stripe subscription: ${charge.stripeSubscriptionId}`,
      `Stripe price: ${charge.stripePriceId ?? 'unknown'}`,
      `Account: ${charge.userId ?? 'not matched'}`,
      '',
      'This subscription is on a plan that was removed from the product. Stripe still charges for it, and the account has the Free plan.',
      '',
      'NEXT STEP',
      'Cancel the subscription in Stripe and refund the charge, then tell the account holder.',
    ].join('\n');
    const sent = await sendSupportEmail({
      to: getHandoffConfig().fallbackEmail,
      subject: `[AGI WARNING] ${environment} a removed plan is still being charged`,
      text,
      html: `<pre style="font-family:ui-monospace,monospace;white-space:pre-wrap">${escapeHtml(text)}</pre>`,
      idempotencyKey: `removed-plan-charge:${charge.stripeSubscriptionId}`,
    });
    if (sent.delivered) return;
    logger.error(
      {
        event: 'billing_removed_plan_alert_undeliverable',
        stripeSubscriptionId: charge.stripeSubscriptionId,
        reason: sent.reason,
      },
      'The removed-plan billing alert could not be delivered',
    );
  } catch (error) {
    logger.error(
      { error, stripeSubscriptionId: charge.stripeSubscriptionId },
      'The removed-plan billing alert failed',
    );
  }
  await releaseAlert(key);
}
