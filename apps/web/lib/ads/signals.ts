import type { AdMatchSignal } from '@agiworkforce/cloud-contracts';

import { AD_PROVIDER_HOUSE } from './constants';

/**
 * What a provider matched on, derived from the provider alone so "why this
 * ad" is the same on the card and in the controls history, with nothing
 * stored per decision. The house catalogue matches on the turn's topic and
 * its language; it uses no region.
 */
export function matchSignalsFor(provider: string | null): AdMatchSignal[] {
  return provider === AD_PROVIDER_HOUSE ? ['current_turn', 'language'] : ['current_turn'];
}
