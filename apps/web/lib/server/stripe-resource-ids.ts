const STRIPE_SUBSCRIPTION_ID = /^sub_[A-Za-z0-9]+$/;
const STRIPE_CUSTOMER_ID = /^cus_[A-Za-z0-9]+$/;
const STRIPE_CHECKOUT_SESSION_ID = /^cs_(?:test|live)_[A-Za-z0-9]+$/;

export function isStripeSubscriptionId(value: unknown): value is string {
  return typeof value === 'string' && STRIPE_SUBSCRIPTION_ID.test(value);
}

export function isStripeCustomerId(value: unknown): value is string {
  return typeof value === 'string' && STRIPE_CUSTOMER_ID.test(value);
}

export function isStripeCheckoutSessionId(value: unknown): value is string {
  return typeof value === 'string' && STRIPE_CHECKOUT_SESSION_ID.test(value);
}

// Stripe answers `resource_missing` when the id names nothing in this account,
// which is a definite answer about the object rather than an outage.
export function isStripeResourceMissing(error: unknown): boolean {
  return (
    !!error &&
    typeof error === 'object' &&
    'code' in error &&
    (error as { code?: unknown }).code === 'resource_missing'
  );
}

export interface StripeCustomerReader {
  retrieve(customerId: string): Promise<{ id: string; deleted?: unknown }>;
}

/**
 * Whether a stored customer id no longer names a usable Stripe customer. Stripe answers a
 * subscription list for a deleted customer with an empty page rather than an error, while
 * Checkout refuses it, so only reading the customer itself tells a dead link apart. Any other
 * failure is an outage, not an answer, and is thrown.
 */
export async function stripeCustomerIsGone(
  customers: StripeCustomerReader,
  customerId: string,
): Promise<boolean> {
  try {
    return (await customers.retrieve(customerId)).deleted === true;
  } catch (error) {
    if (isStripeResourceMissing(error)) return true;
    throw error;
  }
}
