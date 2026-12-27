import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { logger } from '@/lib/logger';
import { moveStripeCustomerEmail } from '@/lib/server/payments/stripe-provider';

/**
 * Moves the person's Stripe customer to their new account email, so receipts stop
 * going to a mailbox they may have lost. An address that was not the old account
 * email was chosen for billing and stays. The email change is already done, so a
 * failure is logged and never undoes it.
 */
export async function moveBillingEmail(
  db: DatabaseAdapter,
  change: { userId: string; previousEmail: string | null; nextEmail: string },
): Promise<void> {
  const { userId, previousEmail, nextEmail } = change;
  if (!previousEmail) return;
  try {
    const [row] = await db.query<{ customer: string | null }>(
      `select coalesce(profile.stripe_customer_id, subscription.stripe_customer_id) as customer
         from public.profiles profile
         left join public.subscriptions subscription on subscription.user_id = profile.id
        where profile.id = $1
        limit 1`,
      [userId],
    );
    if (!row?.customer) return;
    await moveStripeCustomerEmail(row.customer, { from: previousEmail, to: nextEmail });
  } catch (error) {
    logger.error(
      { error, userId },
      'The Stripe customer kept its old email after an account email change; receipts go there until it is changed in Stripe',
    );
  }
}
