import 'server-only';

import { raiseBillingFault } from '@/lib/services/billing-fault-alert';

export interface RemovedPlanCharge {
  stripeSubscriptionId: string;
  stripePriceId: string | null;
  userId: string | null;
}

/**
 * Stripe is charging someone for a plan that was removed from the product, and
 * the account gets Free for it. A person has to cancel the subscription and
 * refund it.
 */
export function alertRemovedPlanCharge(charge: RemovedPlanCharge): Promise<void> {
  return raiseBillingFault({
    key: `removed-plan-charge:${charge.stripeSubscriptionId}`,
    event: 'billing_removed_plan_charged',
    summary:
      'Stripe is charging a subscription to a plan that no longer exists; the account has Free',
    subject: 'a removed plan is still being charged',
    lines: [
      `Stripe subscription: ${charge.stripeSubscriptionId}`,
      `Stripe price: ${charge.stripePriceId ?? 'unknown'}`,
      `Account: ${charge.userId ?? 'not matched'}`,
      '',
      'This subscription is on a plan that was removed from the product. Stripe still charges for it, and the account has the Free plan.',
    ],
    nextStep:
      'Cancel the subscription in Stripe and refund the charge, then tell the account holder.',
    detail: { ...charge },
  });
}
