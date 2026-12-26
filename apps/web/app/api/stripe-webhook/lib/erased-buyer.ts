import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { raiseBillingFault } from '@/lib/services/billing-fault-alert';

import { OperatorSettlesStripeEventError } from './unprocessable-event';

export async function isAccountErased(db: DatabaseAdapter, userId: string): Promise<boolean> {
  const [row] = await db.query<{ erased: boolean }>(
    `select exists (select 1 from public.erasure_tombstones where user_id = $1)
            and not exists (select 1 from public.profiles where id = $1) as erased`,
    [userId],
  );
  return row?.erased === true;
}

/**
 * A credit checkout can be paid after its buyer erased the account. There is
 * nothing left to credit and nothing to bring back, so no delivery of the event
 * can ever succeed: a person refunds the payment. They are told once, and the
 * event is kept with its reason and answered as handled.
 */
export async function assertBuyerNotErased(
  db: DatabaseAdapter,
  purchase: {
    userId: string;
    paymentReference: string;
    amountCents: number;
    currency: string;
  },
): Promise<void> {
  if (!(await isAccountErased(db, purchase.userId))) return;

  const amount = `${(purchase.amountCents / 100).toFixed(2)} ${purchase.currency.toUpperCase()}`;
  await raiseBillingFault({
    key: `erased-buyer:${purchase.paymentReference}`,
    event: 'billing_paid_after_erasure',
    summary: 'Credits were paid for after their account was erased; the payment has to be refunded',
    subject: 'credits were paid for after the account was erased',
    lines: [
      `Stripe payment: ${purchase.paymentReference}`,
      `Amount: ${amount}`,
      '',
      'The buyer erased the account before this checkout was paid. No credits were added, and none can be.',
    ],
    nextStep: 'Refund this payment in full in the Stripe Dashboard. Nothing in our system changes.',
    detail: { paymentReference: purchase.paymentReference },
  });
  throw new OperatorSettlesStripeEventError(
    `Payment ${purchase.paymentReference} (${amount}) came after its account was erased; refund it in Stripe`,
  );
}
