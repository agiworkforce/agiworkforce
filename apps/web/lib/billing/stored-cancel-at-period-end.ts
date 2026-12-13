/**
 * The stored `cancel_at_period_end` flag means "this subscription ends with the
 * period it has paid for". Stripe states that two ways: the boolean, which the
 * API and Checkout set, and `cancel_at`, which the Customer Portal sets while
 * leaving the boolean false. A `cancel_at` beyond the current period end is a
 * later, multi-period schedule and does not end the paid period, so it is not a
 * pending cancellation of it. Every subscription writer derives the flag here.
 */
export function storedCancelAtPeriodEnd(
  subscription: { cancel_at_period_end: boolean; cancel_at: number | null },
  periodEndSeconds: number | null | undefined,
): boolean {
  if (subscription.cancel_at_period_end) return true;
  const cancelAt = subscription.cancel_at;
  return (
    typeof cancelAt === 'number' &&
    typeof periodEndSeconds === 'number' &&
    cancelAt <= periodEndSeconds
  );
}
