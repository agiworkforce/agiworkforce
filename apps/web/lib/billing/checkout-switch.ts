import 'server-only';

import { CHECKOUT_LEVER, platformLeverOn } from '@/lib/feature-flags/platform-levers';
import { getOptionalEnv } from '@shared/utils/env';

/**
 * Whether the server takes a checkout, a top-up or an auto-reload charge. The
 * founder console's checkout lever decides, under STRIPE_CHECKOUT_ENABLED as
 * its break-glass, and nothing is charged without a Stripe key.
 */
export async function checkoutChargesEnabled(): Promise<boolean> {
  if (!getOptionalEnv('STRIPE_SECRET_KEY')) return false;
  return platformLeverOn(CHECKOUT_LEVER);
}
