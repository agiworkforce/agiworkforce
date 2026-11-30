import type { RateCardFeature } from '@agiworkforce/types';

export type NativeServerTool = 'web_search' | 'web_fetch';

export const NATIVE_SERVER_TOOL_FEATURES: Readonly<
  Record<string, Readonly<Record<NativeServerTool, RateCardFeature | null>>>
> = {
  anthropic: { web_search: 'web_search_anthropic', web_fetch: null },
  openai: { web_search: 'web_search_openai', web_fetch: null },
  // Grounding with Google Search, billed per search query on the models that charge for it.
  google: { web_search: 'web_search_grounding', web_fetch: null },
};

export function nativeSearchFeatureFor(providerId: string): RateCardFeature | null {
  return NATIVE_SERVER_TOOL_FEATURES[providerId]?.web_search ?? null;
}
