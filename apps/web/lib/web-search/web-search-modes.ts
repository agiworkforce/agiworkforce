import { RATE_CARD_FEATURES, type RateCardFeature } from '@agiworkforce/types';

import providerConfig from './web-search-providers.json';

/** One way to buy a search: a company, the kind of search asked of it, and the rate it is billed at. */
export interface WebSearchMode {
  readonly id: string;
  readonly label: string;
  readonly providerId: string;
  readonly apiKeyEnv: string;
  /** What the provider's own request field for the kind of search is set to. */
  readonly searchType: string;
  readonly rateCardFeature: RateCardFeature;
}

interface WebSearchModeConfigEntry {
  id: string;
  label: string;
  searchType: string;
  rateCardFeature: string;
}

function rateCardFeatureOf(entry: WebSearchModeConfigEntry): RateCardFeature {
  const feature = RATE_CARD_FEATURES.find((candidate) => candidate === entry.rateCardFeature);
  if (!feature) throw new Error(`Search mode ${entry.id} names no rate card feature.`);
  return feature;
}

/** Every declared mode, in the order the providers file lists them. */
export const WEB_SEARCH_MODES: readonly WebSearchMode[] = (
  providerConfig as {
    providers: Array<{ id: string; apiKeyEnv: string; modes: WebSearchModeConfigEntry[] }>;
  }
).providers.flatMap((provider) =>
  provider.modes.map((entry) => ({
    id: entry.id,
    label: entry.label,
    providerId: provider.id,
    apiKeyEnv: provider.apiKeyEnv,
    searchType: entry.searchType,
    rateCardFeature: rateCardFeatureOf(entry),
  })),
);

/** The first mode listed: what runs while nobody has chosen another. */
export const DEFAULT_WEB_SEARCH_MODE: WebSearchMode = WEB_SEARCH_MODES[0]!;

export const WEB_SEARCH_MODE_FEATURES: readonly RateCardFeature[] = [
  ...new Set(WEB_SEARCH_MODES.map((mode) => mode.rateCardFeature)),
];

export function webSearchMode(id: string): WebSearchMode {
  return WEB_SEARCH_MODES.find((mode) => mode.id === id) ?? DEFAULT_WEB_SEARCH_MODE;
}
