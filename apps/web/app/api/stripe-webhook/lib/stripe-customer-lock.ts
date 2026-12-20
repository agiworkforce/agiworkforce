import type { DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * Serialises every webhook write for one Stripe customer within the event's
 * transaction. Stripe delivers a dispute, a checkout completion and the
 * subscription events of one purchase concurrently; without this a writer can
 * pass the open-dispute check before the dispute commits and then overwrite
 * the hold. Taken before any check that reads billing state, released at
 * commit. Re-entrant within one transaction.
 */
export async function lockStripeCustomer(
  db: DatabaseAdapter,
  stripeCustomerId: string | null,
): Promise<void> {
  if (!stripeCustomerId) return;
  await db.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `stripe_customer:${stripeCustomerId}`,
  ]);
}
