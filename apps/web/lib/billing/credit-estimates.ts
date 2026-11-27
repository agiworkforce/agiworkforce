import { ManagedMediaVideoGenerationRequestSchema } from '@agiworkforce/cloud-contracts';
import {
  chargeCreditsForMicrousd,
  customerChargeMicrousd,
  formatCreditsPerMillionTokens,
  getModelMetadataById,
  resolveEffectiveModelPricingForInputTokens,
  videoGenerationCostMicrousd,
  type ModelMetadata,
  type RateCardFeature,
} from '@agiworkforce/types';
import { nativeSearchFeatureFor } from '@/lib/web-search/native-search-features';

export interface TokenProfile {
  input: number;
  output: number;
}

export const TYPICAL_MESSAGE_TOKENS: Readonly<TokenProfile> = Object.freeze({
  input: 1_200,
  output: 450,
});

// The ceiling: every gathering round the run may take at its largest measured
// size (49,000 tokens read), and a long report.
export const TYPICAL_RESEARCH_ROUND_TOKENS: Readonly<TokenProfile> = Object.freeze({
  input: 50_000,
  output: 1_500,
});

export const RESEARCH_SYNTHESIS_TOKENS: Readonly<TokenProfile> = Object.freeze({
  input: 15_000,
  output: 4_000,
});

// What a default-depth run read, wrote and searched on the 2026-11-27 local run
// (two gathering calls and the report turn, six hosted search calls), which
// settled at 49.78 credits.
export const TYPICAL_RESEARCH_RUN_TOKENS: Readonly<TokenProfile> = Object.freeze({
  input: 80_000,
  output: 3_500,
});
export const TYPICAL_RESEARCH_SEARCH_CALLS = 6;

const FUNCTION_SEARCH_FEATURE: RateCardFeature = 'web_search_perplexity';

function isPublishedTokenPrice(pricing: { inputCost: number; outputCost: number }): boolean {
  return (
    Number.isFinite(pricing.inputCost) &&
    Number.isFinite(pricing.outputCost) &&
    pricing.inputCost >= 0 &&
    pricing.outputCost >= 0 &&
    pricing.inputCost + pricing.outputCost > 0
  );
}

function tokenCostMicrousd(model: ModelMetadata, tokens: TokenProfile, now: Date): number | null {
  const pricing = resolveEffectiveModelPricingForInputTokens(model, now, tokens.input);
  if (!isPublishedTokenPrice(pricing)) return null;
  return tokens.input * pricing.inputCost + tokens.output * pricing.outputCost;
}

export function estimateMessageCredits(modelId: string, now: Date = new Date()): number | null {
  const model = getModelMetadataById(modelId);
  if (!model) return null;
  const microusd = tokenCostMicrousd(model, TYPICAL_MESSAGE_TOKENS, now);
  return microusd === null ? null : chargeCreditsForMicrousd(microusd);
}

export function creditsPerMillionTokens(
  modelId: string,
  now: Date = new Date(),
): { input: number; output: number } | null {
  const model = getModelMetadataById(modelId);
  if (!model) return null;
  const pricing = resolveEffectiveModelPricingForInputTokens(model, now, 0);
  if (!isPublishedTokenPrice(pricing)) return null;
  return {
    input: formatCreditsPerMillionTokens(pricing.inputCost),
    output: formatCreditsPerMillionTokens(pricing.outputCost),
  };
}

const GROUNDED_SEARCH_FEATURES: Readonly<Record<string, RateCardFeature>> = {
  google: 'web_search_grounding',
};

export function researchSearchFeature(model: ModelMetadata): RateCardFeature {
  if (model.capabilities?.search === false) return FUNCTION_SEARCH_FEATURE;
  return (
    nativeSearchFeatureFor(model.provider) ??
    GROUNDED_SEARCH_FEATURES[model.provider] ??
    FUNCTION_SEARCH_FEATURE
  );
}

function researchSearchCredits(model: ModelMetadata): number {
  return chargeCreditsForMicrousd(customerChargeMicrousd(researchSearchFeature(model)));
}

export function researchNextRoundMicrousd(modelId: string, now: Date = new Date()): number | null {
  const model = getModelMetadataById(modelId);
  if (!model) return null;
  const round = tokenCostMicrousd(model, TYPICAL_RESEARCH_ROUND_TOKENS, now);
  const synthesis = tokenCostMicrousd(model, RESEARCH_SYNTHESIS_TOKENS, now);
  if (round === null || synthesis === null) return null;
  return (
    round +
    synthesis +
    customerChargeMicrousd(researchSearchFeature(model)) * TYPICAL_RESEARCH_SEARCH_CALLS
  );
}

export interface ResearchCreditEstimate {
  modelCredits: number;
  searchCredits: number;
  total: number;
  typical: number;
}

export function roundedCredits(credits: number): number {
  if (credits < 20) return Math.max(1, Math.round(credits));
  return Math.round(credits / 5) * 5;
}

export function estimateResearchCredits(
  input: { modelId: string; rounds: number; searches: number },
  now: Date = new Date(),
): ResearchCreditEstimate | null {
  const model = getModelMetadataById(input.modelId);
  if (!model || input.rounds <= 0) return null;
  const roundMicrousd = tokenCostMicrousd(model, TYPICAL_RESEARCH_ROUND_TOKENS, now);
  const synthesisMicrousd = tokenCostMicrousd(model, RESEARCH_SYNTHESIS_TOKENS, now);
  const typicalMicrousd = tokenCostMicrousd(model, TYPICAL_RESEARCH_RUN_TOKENS, now);
  if (roundMicrousd === null || synthesisMicrousd === null || typicalMicrousd === null) {
    return null;
  }
  const gatheringRounds = Math.max(1, input.rounds - 2);
  const modelCredits = chargeCreditsForMicrousd(
    roundMicrousd * gatheringRounds + synthesisMicrousd,
  );
  const perSearch = researchSearchCredits(model);
  const searches = Math.max(0, input.searches);
  const searchCredits = perSearch * searches;
  const total = modelCredits + searchCredits;
  const typical = Math.min(
    total,
    chargeCreditsForMicrousd(typicalMicrousd) +
      perSearch * Math.min(searches, TYPICAL_RESEARCH_SEARCH_CALLS),
  );
  return { modelCredits, searchCredits, total, typical };
}

function defaultVideoDurationSecs(): number {
  return ManagedMediaVideoGenerationRequestSchema.shape.duration_secs.parse(undefined);
}

export function estimateVideoCredits(input: {
  modelId: string;
  resolution: string;
  aspectRatio: string;
  durationSecs?: number;
}): number | null {
  const model = getModelMetadataById(input.modelId);
  if (!model) return null;
  const microusd = videoGenerationCostMicrousd({
    model,
    resolution: input.resolution,
    aspectRatio: input.aspectRatio,
    durationSecs: input.durationSecs ?? defaultVideoDurationSecs(),
    generateAudio: model.videoGeneration?.supportsAudio ?? false,
  });
  return microusd === null ? null : chargeCreditsForMicrousd(microusd);
}
