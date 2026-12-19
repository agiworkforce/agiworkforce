import {
  isStripeCustomerId,
  stripeCustomerIsGone,
  type StripeCustomerReader,
} from '@/lib/server/stripe-resource-ids';

export interface StripeCustomerLinkStore {
  read(userId: string): Promise<string | null>;
  /** Clears the link only while it still names `customerId`. */
  clear(userId: string, customerId: string): Promise<void>;
}

/**
 * A reset account must be able to check out again. A profile still pointing at a customer that
 * Stripe deleted (a test clock removed with its customer, a dashboard deletion) would refuse every
 * checkout, so the dead link is dropped; a live customer keeps its link and its history.
 * Returns the id that was dropped, or null.
 */
export async function dropDeadStripeCustomerLink(
  userId: string,
  store: StripeCustomerLinkStore,
  customers: StripeCustomerReader,
): Promise<string | null> {
  const customerId = await store.read(userId);
  if (!isStripeCustomerId(customerId)) return null;
  if (!(await stripeCustomerIsGone(customers, customerId))) return null;
  await store.clear(userId, customerId);
  return customerId;
}
