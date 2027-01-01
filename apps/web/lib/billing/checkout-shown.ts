import 'server-only';

import { CHECKOUT_LEVER, platformLeverShownOn } from '@/lib/feature-flags/platform-levers';
import { getOptionalEnv } from '@shared/utils/env';

/**
 * What the pricing page says about checkout. Nothing is charged on this answer:
 * a charge asks `checkoutChargesEnabled`, which reads the switch itself.
 */
export async function checkoutShownOpen(): Promise<boolean> {
  if (!getOptionalEnv('STRIPE_SECRET_KEY')) return false;
  return platformLeverShownOn(CHECKOUT_LEVER);
}
