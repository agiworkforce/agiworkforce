import type { AdLanguage, AdTopic, AdUnit } from '@agiworkforce/cloud-contracts';

/**
 * What a provider is asked. There is deliberately no field for text, a user ID
 * or a device: a provider chooses from a topic, a language and a coarse region,
 * and from what the person has already hidden.
 */
export interface AdSelectionRequest {
  topic: AdTopic;
  locale: AdLanguage;
  /** A coarse region, never a country, a city or an address. */
  countryGroup: string | null;
  excludedAdIds: readonly string[];
  hiddenTopics: readonly AdTopic[];
}

export interface AdSelection {
  ad: AdUnit;
  topic: AdTopic;
}

export interface AdProvider {
  /** The id written to `ad_decisions.provider`. */
  readonly id: string;
  /**
   * The topics at least one creative could serve now, in any language. It is
   * read before any model call, so a turn no creative could match costs nothing.
   */
  availableTopics(signal: AbortSignal): Promise<readonly AdTopic[]>;
  /** An ad for the request, or `null` when none matches. */
  select(request: AdSelectionRequest, signal: AbortSignal): Promise<AdSelection | null>;
  /** The ad a decision already chose, so a retried request returns the same card. */
  find(adId: string, signal: AbortSignal): Promise<AdUnit | null>;
}
