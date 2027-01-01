/**
 * Shared model catalog types for the AGI Workforce platform.
 *
 * These types define the compatibility shape for model metadata, provider
 * configuration, and capability representation. The canonical source lives in
 * `packages/ai/model-registry/catalog`; its compiler emits
 * `packages/contracts/types/src/models.json`, re-exported as `modelsCatalogJson` from this
 * package and embedded in Rust via `include_str!`.
 *
 * All surfaces should use these types when referencing model metadata.
 *
 * Compatibility interface: this file (types) + generated ./models.json (data).
 * Consumed by:
 *   - apps/desktop/src/constants/llm.ts (imports modelsCatalogJson)
 *   - apps/desktop/src-tauri/src/core/llm/models_config.rs (Rust mirror)
 *   - apps/web/constants/llm.ts (imports modelsCatalogJson)
 *   - apps/web/app/api/models/route.ts (imports modelsCatalogJson)
 *   - apps/mobile/ (via API responses)
 */

import type { ImageGenerationMetadata } from './image-generation';
import modelsCatalogJson from './models.json' with { type: 'json' };

export type ProviderOfferingCategory = 'chat' | 'image' | 'video' | 'audio' | 'embedding';
export type ProviderOfferingQuotaProtocol = 'chat' | 'image-sync' | 'image-async' | 'video-async';
export type ProviderOfferingQuotaUnit = 'tokens' | 'images' | 'seconds';
export type ProviderOfferingVideoResolution = '480P' | '720P' | '1080P';
export type ProviderOfferingVideoShotType = 'single' | 'multi';

export interface ProviderOffering {
  provider: string;
  providerModelId: string | null;
  displayName: string;
  category: ProviderOfferingCategory;
  identityStatus: 'exact' | 'unresolved';
  quotaProbeProtocol?: ProviderOfferingQuotaProtocol;
  quotaChatImageInput?: boolean;
  quotaImageSize?: string;
  quotaThinkingRequired?: boolean;
  quotaPromptExtendUnsupported?: boolean;
  quotaPromptMaxChars?: number;
  quotaVideoSize?: string;
  quotaVideoResolution?: ProviderOfferingVideoResolution;
  quotaVideoRatio?: string;
  quotaVideoSeconds?: number;
  quotaVideoDurationFixed?: boolean;
  quotaVideoShotType?: ProviderOfferingVideoShotType;
  quotaVideoWatermark?: boolean;
  retiresAt?: string;
}

export interface ProviderOfferingMediaOutput {
  outputSize: string;
  durationSeconds?: number;
}

const PROVIDER_OFFERING_QUOTA_UNITS = {
  chat: 'tokens',
  'image-sync': 'images',
  'image-async': 'images',
  'video-async': 'seconds',
} as const satisfies Record<ProviderOfferingQuotaProtocol, ProviderOfferingQuotaUnit>;

export function getProviderOfferings(): Readonly<Record<string, ProviderOffering>> {
  return modelsCatalogJson.providerOfferings as Readonly<Record<string, ProviderOffering>>;
}

export function getProviderOffering(key: string): ProviderOffering | null {
  return getProviderOfferings()[key] ?? null;
}

export function getProviderOfferingQuotaUnit(
  offering: ProviderOffering,
): ProviderOfferingQuotaUnit | null {
  return offering.quotaProbeProtocol
    ? PROVIDER_OFFERING_QUOTA_UNITS[offering.quotaProbeProtocol]
    : null;
}

export function getProviderOfferingMediaRequestUnits(
  offering: ProviderOffering,
  fallbackVideoSeconds: number,
): number | null {
  const unit = getProviderOfferingQuotaUnit(offering);
  if (unit === 'images') return 1;
  if (unit === 'seconds') return offering.quotaVideoSeconds ?? fallbackVideoSeconds;
  return null;
}

export function getProviderOfferingMediaOutput(
  offering: ProviderOffering,
  fallbackVideoSeconds: number,
): ProviderOfferingMediaOutput | null {
  const unit = getProviderOfferingQuotaUnit(offering);
  if (unit === 'images') {
    return offering.quotaImageSize ? { outputSize: offering.quotaImageSize } : null;
  }
  if (unit !== 'seconds') return null;
  const outputSize =
    offering.quotaVideoSize ??
    (offering.quotaVideoResolution && offering.quotaVideoRatio
      ? `${offering.quotaVideoResolution} ${offering.quotaVideoRatio}`
      : undefined);
  if (!outputSize) return null;
  return { outputSize, durationSeconds: offering.quotaVideoSeconds ?? fallbackVideoSeconds };
}
import type { SourceSurface } from './suite-contracts';
import {
  PROVIDER_DISPLAY,
  PROVIDER_DISPLAY_ALIASES,
  type ProviderDisplay,
  type ProviderId,
} from './design-system/provider-display';
import {
  getRetiredModelRecord,
  lifecycleStageAtOrAfter,
  modelRegistry,
  type HarnessResponseFormat,
  type LifecycleStage,
  type ModelCapabilityName,
  type ModelCapabilityValue,
  type RequestParameter,
  type RouteCommercialStatus,
} from '@agiworkforce/model-registry';

export {
  getRoutePricing,
  getProviderCacheTokenBillingClass,
  getProviderReasoningTokenBillingClass,
  getProviderComputePricing,
  lifecycleStageAtOrAfter,
  LIFECYCLE_STAGES,
} from '@agiworkforce/model-registry';
export type {
  LifecycleStage,
  RoutePriceSheet,
  RouteCommercialStatus,
  CacheTokenBillingClass,
  ReasoningTokenBillingClass,
  ComputePricingUnit,
  ProviderComputePricing,
} from '@agiworkforce/model-registry';

export interface RegistryRoute {
  modelKey: string;
  provider: string;
  providerModelId: string;
  harnessId: string;
  trustModes: readonly string[];
  isDefault: boolean;
  commercialStatus: RouteCommercialStatus;
  responseFormats?: readonly HarnessResponseFormat[];
  /** Privacy, legal, security and operational standing, apart from commercial terms. */
  qualification: {
    status: 'qualified' | 'restricted' | 'unreviewed' | 'disabled';
    reasons: readonly string[];
  };
  /** Who developed the model, who operates its inference and which gateway carries it. */
  developer: string | null;
  operator: string | null;
  gateway: string | null;
  downstream: { mode: 'pinned' | 'unconstrained'; operators: readonly string[] } | null;
  processingLocations: readonly string[] | null;
  storageLocations: readonly string[] | null;
}

export function getRegistryRoute(routeId: string): RegistryRoute | null {
  const routes = modelRegistry.routes as Readonly<Record<string, RegistryRoute>>;
  return routes[routeId] ?? null;
}
import {
  parseBillingPlanTier,
  getPlanChatContext,
  largestPlanChatContextCap,
  requireBillingPlanTier,
  type BillingPlanTier,
} from './billing-catalog';
import { CENTS_PER_USD, MICROUSD_PER_USD } from './credits';
import type { Provider } from './provider';
import type { ModelInfo } from './provider-adapter';
import type { SubscriptionTier } from './user';
import { ANTHROPIC_THINKING_BUDGET, isEffort, type Effort } from './design-system/effort';
export type { Provider };

export type { ModelCapabilityName, ModelCapabilityValue };

export type NormalizedModelCapabilities = Readonly<
  Partial<Record<ModelCapabilityName, ModelCapabilityValue>>
>;

export const COMPAT_CAPABILITY_SOURCES = {
  streaming: 'streaming',
  tools: 'functionCalling',
  vision: 'imageInput',
  json: 'structuredOutput',
  thinking: 'reasoning',
  computerUse: 'computerUse',
  agentic: 'agentic',
  imageGen: 'imageOutput',
  videoGen: 'videoOutput',
  search: 'webSearch',
  research: 'deepResearch',
  codeExecution: 'codeExecution',
  caching: 'promptCaching',
} as const satisfies Readonly<Record<string, ModelCapabilityName>>;

export type ModelCapabilities = Record<keyof typeof COMPAT_CAPABILITY_SOURCES, boolean>;

export const INTRINSIC_CAPABILITY_NAMES: readonly ModelCapabilityName[] = modelRegistry
  .capabilityClasses.intrinsic as readonly ModelCapabilityName[];

export const ROUTE_DEPENDENT_CAPABILITY_NAMES: readonly ModelCapabilityName[] = modelRegistry
  .capabilityClasses.routeDependent as readonly ModelCapabilityName[];

export interface VideoGenerationOutputSize {
  resolution: string;
  aspectRatio: string;
  width: number;
  height: number;
  durationSecs?: number[];
}

export interface VideoTokenPricingFormula {
  unit: 'video_tokens';
  framesPerSecond: number;
  pixelsPerToken: number;
  usdPerToken: number;
  usdPerTokenWithoutAudio?: number;
  usdPerTokenWithVideoInput?: number;
}

export interface VideoGenerationMetadata {
  durationSecs: number[];
  outputSizes: VideoGenerationOutputSize[];
  supportsAudio: boolean;
  supportsSeed?: boolean;
  pricing?: VideoTokenPricingFormula;
}

/**
 * The runtime list is the source and the union is derived from it, so a caller
 * that needs to check a value at runtime has something to check against. Hand
 * copies of this list drift: the desktop model-type assertion carried eleven of
 * these and went red when the twelfth arrived.
 */
export const MODEL_TYPES = [
  'chat',
  'code',
  'reasoning',
  'multimodal',
  'embedding',
  'image',
  'video',
  'search',
  'tts',
  'stt',
  'audio',
  'music',
] as const;

export type ModelType = (typeof MODEL_TYPES)[number];

export type ModelSpeed = 'very-fast' | 'fast' | 'medium' | 'slow';

export type ModelQuality = 'excellent' | 'good' | 'fair';

export type ModelQualityTier = 'fast' | 'balanced' | 'best';
export type PickerModelTier = 'economy' | 'balanced' | 'premium';

export interface ModelBenchmarks {
  swebench?: number;
  humaneval?: number;
  mmlu?: number;
  gpqa?: number;
  aime?: number;
  sweBenchPro?: number;
  terminalBench2?: number;
  osWorldVerified?: number;
  gdpvalWinsOrTies?: number;
  ctfChallenges?: number;
  sweLancerIcDiamond?: number;
  aiderPolyglot?: number;
  tau2Telecom?: number;
}

export type ModelStatus = 'experimental' | 'beta' | 'active' | 'deprecated';

// How finished a capability is, on any surface. The release channel is how far
// the build carrying it has been handed out, availability is who may reach it.
export const FEATURE_MATURITIES = [
  'experimental',
  'beta',
  'general_availability',
  'deprecated',
] as const;

export type FeatureMaturity = (typeof FEATURE_MATURITIES)[number];

export const RELEASE_CHANNELS = ['stable', 'beta', 'nightly'] as const;

export type ReleaseChannel = (typeof RELEASE_CHANNELS)[number];

/** The narrowest channel, handed to the fewest people: the canary build. */
export const CANARY_CHANNEL: ReleaseChannel = 'nightly';

export const RELEASE_AVAILABILITIES = [
  'unavailable',
  'internal',
  'waitlist',
  'limited',
  'general',
] as const;

export type ReleaseAvailability = (typeof RELEASE_AVAILABILITIES)[number];

export const FEATURE_MATURITY_DEFAULT: FeatureMaturity = 'experimental';
export const RELEASE_CHANNEL_DEFAULT: ReleaseChannel = 'stable';
export const RELEASE_AVAILABILITY_DEFAULT: ReleaseAvailability = 'unavailable';

const MATURITY_WIDEST_CHANNEL: Readonly<Record<FeatureMaturity, ReleaseChannel>> = {
  experimental: 'nightly',
  beta: 'beta',
  general_availability: 'stable',
  deprecated: 'stable',
};

const CHANNEL_REACH: Readonly<Record<ReleaseChannel, number>> = { nightly: 0, beta: 1, stable: 2 };

export function channelCarriesMaturity(
  channel: ReleaseChannel,
  maturity: FeatureMaturity,
): boolean {
  return CHANNEL_REACH[channel] <= CHANNEL_REACH[MATURITY_WIDEST_CHANNEL[maturity]];
}

const MATURITY_WIDEST_AVAILABILITY: Readonly<Record<FeatureMaturity, ReleaseAvailability>> = {
  experimental: 'internal',
  beta: 'limited',
  general_availability: 'general',
  deprecated: 'general',
};

const AVAILABILITY_REACH: Readonly<Record<ReleaseAvailability, number>> = {
  unavailable: 0,
  internal: 1,
  waitlist: 2,
  limited: 3,
  general: 4,
};

export function maturityWidestAvailability(maturity: FeatureMaturity): ReleaseAvailability {
  return MATURITY_WIDEST_AVAILABILITY[maturity];
}

export function maturityAdmitsAvailability(
  maturity: FeatureMaturity,
  availability: ReleaseAvailability,
): boolean {
  return (
    AVAILABILITY_REACH[availability] <= AVAILABILITY_REACH[MATURITY_WIDEST_AVAILABILITY[maturity]]
  );
}

// A catalogue entry with no status is routable, which is general availability.
export function modelStatusMaturity(status: ModelStatus | undefined): FeatureMaturity {
  switch (status) {
    case 'experimental':
      return 'experimental';
    case 'beta':
      return 'beta';
    case 'deprecated':
      return 'deprecated';
    default:
      return 'general_availability';
  }
}

// Three separate facts: what has been published, how finished it is, and who
// may reach it. A store listing cannot stand in for the other two.
export interface SurfaceReleaseState {
  readonly surface: SourceSurface;
  readonly released: boolean;
  readonly maturity: FeatureMaturity;
  readonly channel: ReleaseChannel;
  readonly availability: ReleaseAvailability;
}

export function surfaceReleaseStateGaps(state: SurfaceReleaseState): string[] {
  const gaps: string[] = [];
  if (!channelCarriesMaturity(state.channel, state.maturity)) {
    gaps.push(
      `${state.surface} is ${state.maturity} but is handed to the ${state.channel} channel`,
    );
  }
  if (!maturityAdmitsAvailability(state.maturity, state.availability)) {
    gaps.push(
      `${state.surface} is ${state.maturity} but is available to ${state.availability} users`,
    );
  }
  if (!state.released && AVAILABILITY_REACH[state.availability] > AVAILABILITY_REACH.internal) {
    gaps.push(
      `${state.surface} has published no release but claims ${state.availability} availability`,
    );
  }
  return gaps;
}

export type ReasoningControl =
  'none' | 'always_on' | 'thinking_toggle' | 'thinking_budget' | 'effort_levels';

export interface ReasoningRequestPaths {
  api: 'chat' | 'responses' | 'messages' | 'gen';
  effortPath?: string | null;
  responsesEffortPath?: string | null;
  togglePath?: string | null;
  budgetPath?: string | null;
}

export interface ReasoningBudget {
  min: number;
  max: number;
  default: number;
}

export interface ReasoningUltraMode {
  enabled: boolean;
  param: string;
  concurrencyParam?: string;
  beta?: string;
  endpoint: 'responses';
  responseItems?: string[];
}

export interface ModelReasoning {
  capable: boolean;
  control: ReasoningControl;
  supportedEfforts?: Effort[];
  /**
   * The effort the provider's API runs at when a request sends none. Anthropic
   * per-message effort counts from it, and it caps a plan without manual model
   * selection, so it must stay the provider's own value.
   */
  defaultEffort?: Effort;
  /**
   * The stop the chat composer starts on when the person has not picked one,
   * matching the leaders' default for the model; absent, `defaultEffort`.
   */
  chatDefaultEffort?: Effort;
  canDisableThinking?: boolean;
  /**
   * Where the chat thinking switch starts when the person has not touched it. `on` marks a model
   * whose provider thinks unless told not to, so an untouched switch says what happens.
   */
  chatThinkingDefault?: 'on';
  thinkingDefault?: 'disabled' | 'adaptive' | 'enabled';
  supportsManualThinking?: boolean;
  maxEffortWhenThinkingDisabled?: Effort;
  /**
   * The wire value that turns up-front thinking off when the provider rejects
   * `disabled` for this model. Sending `disabled` to such a model is a 400.
   */
  disabledThinkingType?: 'between_tools';
  /**
   * The `thinking.display` the provider needs before thinking blocks carry
   * readable text; at its default the model streams them empty.
   */
  thinkingDisplay?: 'summarized';
  rejectsSamplingParameters?: boolean;
  unsupportedRequestParameters?: readonly RequestParameter[];
  thinkingBudget?: ReasoningBudget;
  request?: ReasoningRequestPaths;
  /**
   * Authored provider capability with no transport behind it: every field below is
   * `endpoint: 'responses'`, and no surface in this repo speaks the Responses API.
   * chat goes out over `/chat/completions`. Nothing may read these into an outgoing
   * request until a Responses transport exists, or the provider rejects the call.
   */
  ultraMode?: ReasoningUltraMode | boolean;
  proMode?: { param: string; value: string; endpoint: 'responses' };
  persistentReasoning?: {
    param: string;
    values: string[];
    continuationParam?: string;
    zdrInclude?: string[];
    endpoint: 'responses';
  };
}

export type ModelAvailability = 'live' | 'coming_soon' | 'unavailable';

export interface ModelTierPolicy {
  minTier?: 'free' | 'premium' | 'max' | 'enterprise';
  budgetFloorFor?: string[];
  retainOnNextGenGA?: boolean;
  retireFromSelectableOn?: string;
  keepForBudgetTier?: boolean;
  /**
   * An everyday model Auto uses on every plan: it keeps the plan's whole
   * allowance although its weights are closed (see `isFlagshipModel`).
   */
  everyday?: boolean;
}

export interface ModelPricingWindow {
  effectiveFrom?: string;
  effectiveUntil?: string;
  note?: string;
  inputCost?: number;
  outputCost?: number;
  cached_input?: number;
  cached_write?: number;
  cached_write_1h?: number;
  cached_write_12h?: number;
}

export interface EffectiveModelPricing {
  inputCost: number;
  outputCost: number;
  cached_input?: number | undefined;
  cached_write?: number | undefined;
  cached_write_1h?: number | undefined;
  cached_write_12h?: number | undefined;
}

export type PricingTierThresholdBoundary = 'inclusive' | 'exclusive';

export interface InputTokenPricingTier {
  thresholdTokens: number;
  thresholdBoundary?: PricingTierThresholdBoundary;
  inputCost: number;
  outputCost: number;
  cached_input?: number;
  cached_write?: number;
  cached_write_1h?: number;
  cached_write_12h?: number;
}

/** Pricing-carrying subset of {@link ModelMetadata} that the resolver needs. */
export type PricedModel = Pick<
  ModelMetadata,
  | 'inputCost'
  | 'outputCost'
  | 'cached_input'
  | 'cached_write'
  | 'cached_write_1h'
  | 'cached_write_12h'
  | 'pricingSchedule'
  | 'promo_expires_at'
  | 'post_promo_prices'
  | 'inputTokenPricingTiers'
  | 'longContext'
>;

function toIsoDay(asOf: Date): string | null {
  const time = asOf?.getTime?.();
  if (typeof time !== 'number' || Number.isNaN(time)) return null;
  return asOf.toISOString().slice(0, 10);
}

function resolveScheduledModelPricing(model: PricedModel, asOf: Date): EffectiveModelPricing {
  const base: EffectiveModelPricing = {
    inputCost: model.inputCost,
    outputCost: model.outputCost,
    cached_input: model.cached_input,
    cached_write: model.cached_write,
    cached_write_1h: model.cached_write_1h,
    cached_write_12h: model.cached_write_12h,
  };

  const schedule = model.pricingSchedule;
  if (!Array.isArray(schedule) || schedule.length === 0) return base;

  const day = toIsoDay(asOf);
  if (day === null) return base;

  const window = schedule.find(
    (entry) =>
      (entry.effectiveFrom === undefined || entry.effectiveFrom <= day) &&
      (entry.effectiveUntil === undefined || day <= entry.effectiveUntil),
  );
  if (!window) return base;

  return {
    inputCost: window.inputCost ?? base.inputCost,
    outputCost: window.outputCost ?? base.outputCost,
    cached_input: window.cached_input ?? base.cached_input,
    cached_write: window.cached_write ?? base.cached_write,
    cached_write_1h: window.cached_write_1h ?? base.cached_write_1h,
    cached_write_12h: window.cached_write_12h ?? base.cached_write_12h,
  };
}

/**
 * The rates in force on `asOf`: the dated schedule window that covers it, then
 * the post-promotion rates once the model's promotion has expired. Every
 * consumer that prices or ranks a model by cost reads this, never the top-level
 * fields, which hold the rates of the day the catalog was generated.
 */
export function resolveEffectiveModelPricing(
  model: PricedModel,
  asOf: Date,
): EffectiveModelPricing {
  const dated = resolveScheduledModelPricing(model, asOf);
  const postPromo =
    model.post_promo_prices && isModelPromoExpired(model, asOf)
      ? model.post_promo_prices
      : undefined;
  if (!postPromo) return dated;
  return {
    inputCost: postPromo.input ?? dated.inputCost,
    outputCost: postPromo.output ?? dated.outputCost,
    cached_input: postPromo.cached_input ?? dated.cached_input,
    cached_write: postPromo.cached_write ?? dated.cached_write,
    cached_write_1h: postPromo.cached_write_1h ?? dated.cached_write_1h,
    cached_write_12h: postPromo.cached_write_12h ?? dated.cached_write_12h,
  };
}

export function resolveEffectiveModelPricingForInputTokens(
  model: PricedModel,
  asOf: Date,
  inputTokens: number,
): EffectiveModelPricing {
  return applyInputTokenPricingTiers(model, resolveEffectiveModelPricing(model, asOf), inputTokens);
}

export function isModelPromoExpired(
  model: Pick<ModelMetadata, 'promo_expires_at'>,
  asOf: Date,
): boolean {
  if (!model.promo_expires_at) return false;
  const cutoff = Date.parse(model.promo_expires_at);
  const asOfTime = asOf?.getTime?.();
  return (
    !Number.isNaN(cutoff) &&
    typeof asOfTime === 'number' &&
    !Number.isNaN(asOfTime) &&
    asOfTime >= cutoff
  );
}

const DEFAULT_PRICING_TIER_THRESHOLD_BOUNDARY: PricingTierThresholdBoundary = 'exclusive';

function admitsPricingTier(candidate: InputTokenPricingTier, inputTokens: number): boolean {
  const boundary = candidate.thresholdBoundary ?? DEFAULT_PRICING_TIER_THRESHOLD_BOUNDARY;
  return boundary === 'inclusive'
    ? inputTokens >= candidate.thresholdTokens
    : inputTokens > candidate.thresholdTokens;
}

export function applyInputTokenPricingTiers(
  model: Pick<ModelMetadata, 'inputTokenPricingTiers' | 'longContext'>,
  base: EffectiveModelPricing,
  inputTokens: number,
): EffectiveModelPricing {
  if (!Number.isFinite(inputTokens)) {
    return base;
  }

  const tiers = Array.isArray(model.inputTokenPricingTiers)
    ? model.inputTokenPricingTiers
    : model.longContext
      ? [model.longContext]
      : [];
  let tier: InputTokenPricingTier | undefined;
  for (const candidate of tiers) {
    if (
      Number.isFinite(candidate.thresholdTokens) &&
      admitsPricingTier(candidate, inputTokens) &&
      (tier === undefined || candidate.thresholdTokens > tier.thresholdTokens)
    ) {
      tier = candidate;
    }
  }
  if (!tier) return base;

  return {
    inputCost: tier.inputCost,
    outputCost: tier.outputCost,
    cached_input: tier.cached_input ?? base.cached_input,
    cached_write: tier.cached_write ?? base.cached_write,
    cached_write_1h: tier.cached_write_1h ?? base.cached_write_1h,
    cached_write_12h: tier.cached_write_12h ?? base.cached_write_12h,
  };
}

/**
 * @deprecated Compatibility alias for callers compiled against the former
 * singleton name. New code must call {@link applyInputTokenPricingTiers}.
 */
export function applyLongContextPricing(
  model: Pick<ModelMetadata, 'inputTokenPricingTiers' | 'longContext'>,
  base: EffectiveModelPricing,
  inputTokens: number,
): EffectiveModelPricing {
  return applyInputTokenPricingTiers(model, base, inputTokens);
}

/** A flat price per image, or one per square patch of the image after the provider scaled it. */
export type ImageTokenRule =
  | { tokensPerImage: number }
  | {
      patchPixels: number;
      tokensPerPatch?: number;
      maxTokens?: number;
      /** The longest edge the provider keeps, in pixels. */
      maxEdge?: number;
      lowDetailMaxEdge?: number;
      highDetailMaxTokens?: number;
    };

export interface ModelMetadata {
  id: string;
  apiModelId?: string;
  openRouterSlug?: string;
  name: string;
  provider: Provider;
  developer: string;
  modelType: ModelType;
  inputModalities?: Array<'text' | 'image' | 'audio' | 'video' | 'pdf'>;
  contextWindow?: number;
  maxOutputTokens?: number;
  responseBudgetFloorTokens?: number;
  transientSameRouteRetries?: number;
  webSearchToolOfferPolicy?: 'required_only';
  inputCost: number;
  outputCost: number;
  capabilities: ModelCapabilities;
  benchmarks?: ModelBenchmarks;
  speed: ModelSpeed;
  quality: ModelQuality;
  qualityTier: ModelQualityTier;
  bestFor: string[];
  description?: string;
  pickerRecommended?: boolean;
  newUntil?: string;
  variantPartner?: string;
  released?: string;
  deprecated?: boolean;
  status?: ModelStatus;
  cached_input?: number;
  cached_write?: number;
  cached_write_1h?: number;
  /**
   * Price per million tokens of a cache write with a 12-hour lifetime (OpenAI
   * Responses `ttl: "12h"`), a multiple of the input rate above the 30-minute
   * `cached_write`. Absent on a model with no 12-hour retention.
   */
  cached_write_12h?: number;
  imagePerImageCost?: number;
  /** Published price for one minute of a live session, for models the provider bills by session duration rather than by token. */
  sessionPerMinuteCost?: number;
  /** Published price for one minute of transcribed audio, for models the provider bills by recording length rather than by token. */
  audioPerMinuteCost?: number;
  /**
   * The form field a speech-to-text model takes a language hint in: `languages`
   * where it replaced the singular `language`. The two may not be sent together.
   */
  transcriptionLanguageField?: 'language' | 'languages';
  /**
   * The form field a speech-to-text model takes expected words in: `keywords`
   * as a list, or `prompt` as text that names them. Absent, it takes neither
   * and nothing is sent.
   */
  transcriptionKeywordsField?: 'prompt' | 'keywords';
  imageApi?: 'gemini' | 'imagen' | 'openai' | 'stability';
  imageOutputMimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  /**
   * The aspect ratios this image model's provider documents for it. Absent, the
   * model takes its image API's common list; see `getImageAspectRatiosForModel`.
   */
  imageAspectRatios?: readonly string[];
  /** Per execution path, what the image model documents and what AGI offers. See `image-generation.ts`. */
  imageGeneration?: ImageGenerationMetadata;
  videoPerSecondCost?: number;
  videoPerSecondCostByResolution?: Partial<Record<'480p' | '720p' | '1080p' | '4k', number>>;
  videoGeneration?: VideoGenerationMetadata;
  pricingNote?: string;
  /**
   * Dated pricing windows. Each entry is a dated cost override that applies
   * while `effectiveFrom <= date <= effectiveUntil` (both bounds inclusive and
   * both optional; an absent bound is open-ended on that side). The top-level
   * cost fields stay the enduring/standard price so a consumer that is NOT
   * date-aware still reads a published rate. Resolve with
   * {@link resolveEffectiveModelPricing}, never by reading the array directly.
   */
  pricingSchedule?: ModelPricingWindow[];
  openWeight?: boolean;
  /** SPDX-style license id, or `proprietary` for closed API-only models. Absent = unverified. */
  license?: string;
  commercialRestrictions?: string;
  deprecation_date?: string | null;
  promo_expires_at?: string | null;
  post_promo_prices?: {
    input: number;
    output: number;
    cached_input?: number;
    cached_write?: number;
    cached_write_1h?: number;
    cached_write_12h?: number;
  };
  /** Tokenizer drift multiplier vs the catalog baseline (cost/latency estimation safety). */
  tokenizer_drift_factor?: number;
  tokenizer_drift_range?: { min: number; max: number; unit: string };
  tokenizer_drift_warning?: string;
  supersedes?: string[];
  supersedes_effective_date?: string;
  supersedes_note?: string;
  requiresEnvironment?: 'e2b' | 'local-runtime';
  reasoning?: ModelReasoning;
  promptCacheMinimumTokens?: number;
  /**
   * Anthropic documents prompt caching as eligible for zero data retention on
   * its own API for every model except its Covered Models, which require 30-day
   * retention and are not available under zero retention at all. Declared on
   * every Anthropic row, so a model added without it fails the registry test
   * rather than inheriting a default.
   */
  zeroRetentionPromptCache?: boolean;
  providerCompatibility?: {
    nativeWebFetch?: boolean;
    /**
     * Whether the provider accepts a FORCED `tool_choice` (`'required'` or a
     * named function) for this model. Some reasoning models reason on every turn
     * and answer a forced choice with HTTP 400 "Thinking mode does not support
     * this tool_choice", which surfaces to the user as an empty turn. `'auto'`
     * and an omitted choice are unaffected.
     */
    forcedToolChoice?: boolean;
    /**
     * False when the provider serves the model with implicit caching only and
     * does not support an explicitly created cache. A gateway that turns
     * `cache_control` breakpoints into an explicit cache must then send none.
     */
    explicitPromptCache?: boolean;
  };
  availability?: ModelAvailability;
  unavailableReason?: string;
  expectedLiveDate?: string;
  tierPolicy?: ModelTierPolicy;
  reasoningDots?: number;
  toolCalling?: {
    programmatic?: {
      toolType: string;
      optInParam: string;
      optInValues: string[];
      runtime: string;
      responseItems: string[];
      endpoint: 'responses';
    };
  };
  imageInput?: {
    detailValues?: string[];
    maxImagesPerRequest?: number;
    /** The most input tokens the provider bills for one image at any accepted detail. */
    maxInputTokensPerImage?: number;
    /** What an image is expected to bill, by the provider's published rule. */
    tokenRule?: ImageTokenRule;
  };
  documentInput?: {
    maxPagesPerRequest?: number;
    /** The most input tokens the provider bills for the image it makes of one PDF page. */
    maxInputTokensPerPageImage?: number;
    /** The input tokens a page's image is expected to bill, where the provider gives one figure. */
    tokensPerPageImage?: number;
  };
  endpoints?: string[];
  knowledgeCutoff?: string;
  inputTokenPricingTiers?: InputTokenPricingTier[];
  /**
   * The provider's fast output tier (Anthropic `speed: "fast"`): the same model
   * served faster, every token priced at this multiple of the standard rate.
   */
  fastTier?: { priceMultiplier: number };
  /** @deprecated Read compatibility for catalogs generated before ordered tiers. */
  longContext?: InputTokenPricingTier;
  cachePolicy?: {
    writeMultiplier: number;
    readDiscount: number;
    minCacheLifeMin: number;
    explicitBreakpoints: boolean;
    /**
     * The provider changes reasoning effort mid-conversation with an input item
     * (OpenAI `configuration_update`) that leaves the cached prefix intact.
     */
    effortUpdates?: boolean;
    /**
     * The provider takes tools declared with deferred loading and loads one where
     * a tool result names it, so loading a tool leaves the cached prefix intact.
     */
    deferredTools?: boolean;
  };
}

export const MODEL_ENVIRONMENTS = ['e2b', 'local-runtime'] as const;
export type ModelEnvironment = (typeof MODEL_ENVIRONMENTS)[number];

/**
 * Runtime availability of a model's required execution environment. Mirrors
 * {@link ProviderHealthStatus}, env-availability is RUNTIME state ("is E2B
 * configured + reachable?"), NOT a static tier, so it must be threaded into the
 * pickers separately from the pure tier/access logic.
 */
export interface EnvironmentAvailability {
  configured: boolean;
  available?: boolean;
}

export function evaluateModelEnvironment(
  requiresEnvironment: ModelEnvironment | undefined,
  availability: EnvironmentAvailability | undefined,
): { selectable: boolean; reason?: string } {
  if (!requiresEnvironment) return { selectable: true };
  const configured = availability?.configured === true;
  const available = availability?.available ?? configured;
  if (configured && available) return { selectable: true };
  const reason =
    requiresEnvironment === 'e2b'
      ? 'Requires managed compute (currently in private beta)'
      : 'Requires a local model runtime to be installed';
  return { selectable: false, reason };
}

/**
 * Provider health status used by provider management UIs and health checks.
 *
 * @example
 * ```typescript
 * const status: ProviderHealthStatus = {
 *   provider: 'anthropic',
 *   available: true,
 *   configured: true,
 *   healthCheckedAt: Date.now(),
 * };
 * ```
 */
export interface ProviderHealthStatus {
  provider: Provider | string;
  available: boolean;
  configured: boolean;
  error?: string;
  rateLimitRemaining?: number;
  rateLimitReset?: string;
  healthCheckedAt?: number;
}

export interface ProviderPricing {
  inputPerMillion: number;
  outputPerMillion: number;
}

export interface TokenMultiplier {
  prompt: number;
  completion: number;
}

export interface TaskRouting {
  fast_completion?: string;
  code_generation?: string;
  complex_reasoning?: string;
  chat?: string;
  vision?: string;
  long_context?: string;
}

export interface ProviderConfig {
  label: string;
  sseDelimiter?: string;
  tokenMultiplier?: TokenMultiplier;
  defaultPricing?: ProviderPricing;
  modelPrefixes?: string[];
  aliases?: string[];
  defaultModel?: string;
  taskRouting?: TaskRouting;
  canonicalization?: Record<string, string>;
  outputLimitIncludesReasoning?: boolean;
  /** False when the provider refuses a forced tool choice on a request with manual thinking on. */
  forcedToolChoiceWithManualThinking?: boolean;
}

export interface TierAllowedModels {
  economy: string[];
  premium_additions: string[];
  flagship_additions: string[];
}

export type ProviderCapabilityDefaults = Record<
  string,
  Partial<Record<ModelCapabilityName, string>>
>;

export interface ModelsCatalog {
  version: number | string;
  lastUpdated: string;
  providers: Record<string, ProviderConfig>;
  developers: Record<string, { label: string }>;
  models: Record<string, ModelMetadata>;
  tierAllowedModels: TierAllowedModels;
  providerDefaults: ProviderCapabilityDefaults;
  providersInOrder: string[];
}

export function getProviderDefaultModelId(
  provider: string,
  capability: ModelCapabilityName,
): string | null {
  return modelsCatalog.providerDefaults?.[provider]?.[capability] ?? null;
}

type TierKey = keyof TierAllowedModels;

export interface PickerModelView {
  id: string;
  name: string;
  provider: Provider | string;
  contextWindow?: number;
  maxOutput: number;
  supportsVision: boolean;
  supportsThinking: boolean;
  tier: PickerModelTier;
  released: string | null;
}

export interface PickerModelOptions {
  includeDeprecated?: boolean;
  includeSearchModels?: boolean;
  allowedProviders?: Array<Provider | string>;
  modelTypes?: ModelType[];
}

export interface ModelCostRate {
  input: number;
  output: number;
  provider: Provider | string;
}

export interface RuntimeFallbackModel {
  model: string;
  provider: Provider | string;
  inputCost: number;
  outputCost: number;
}

export interface CoreModelOption {
  id: string;
  label: string;
  provider: Provider | string;
  providerLabel: string;
  description: string;
  detail: string;
}

export interface ModelQueryOptions {
  includeDeprecated?: boolean;
  modelTypes?: ModelType[];
  requireCapabilities?: Partial<Record<keyof ModelCapabilities, boolean>>;
}

export type AutoModeModelId = 'auto' | 'auto-economy' | 'auto-balanced' | 'auto-premium';

export interface AutoRoutingProfileView {
  id: AutoModeModelId;
  profile: 'economy' | 'balanced' | 'premium';
  label: string;
  description: string;
}

/**
 * An Auto alias carries the same `tierPolicy.minTier` a model carries, and for
 * the same reason: Auto is an offering, not a neutral wrapper, and the plan that
 * may take it is a catalog fact rather than something each client decides. A
 * caller that knows the account's tier passes it; one that is describing the
 * catalog rather than one account's picker leaves it out.
 */
export function canAccessAutoRoutingProfileForTier(
  profileId: string,
  subscriptionTier: string,
): boolean {
  const alias = (
    modelRegistry.policies.auto.aliases as Record<string, { tierPolicy?: { minTier?: string } }>
  )[profileId];
  if (!alias) return false;
  const minTier = alias.tierPolicy?.minTier;
  if (!minTier) return true;
  const plan = requireBillingPlanTier(subscriptionTier);
  // BYOK and local-only bring their own capacity instead of drawing on a
  // managed plan's model allowance, so a managed-plan floor says nothing about
  // them. Everything else is measured on the subscription ladder.
  if (plan === 'byok' || plan === 'local-only') return true;
  return (
    SUBSCRIPTION_ACCESS_TIER_ORDER.indexOf(normalizeSubscriptionAccessTier(plan)) >=
    SUBSCRIPTION_ACCESS_TIER_ORDER.indexOf(minTier as SubscriptionAccessTier)
  );
}

export function getAutoRoutingProfiles(subscriptionTier?: string | null): AutoRoutingProfileView[] {
  const policy = modelRegistry.policies.auto as unknown as {
    profileOrder: Array<AutoRoutingProfileView['profile']>;
    aliases: Record<
      string,
      {
        profile: AutoRoutingProfileView['profile'];
        label: string;
        description: string;
        selectable: boolean;
      }
    >;
  };

  return policy.profileOrder.flatMap((profile) => {
    const entry = Object.entries(policy.aliases).find(
      ([id, alias]) =>
        alias.profile === profile &&
        alias.selectable &&
        (subscriptionTier == null || canAccessAutoRoutingProfileForTier(id, subscriptionTier)),
    );
    if (!entry) return [];
    const [id, alias] = entry;
    return [
      {
        id: id as AutoModeModelId,
        profile,
        label: alias.label,
        description: alias.description,
      },
    ];
  });
}

/**
 * Every routing profile as its own tier, which is not the same list as
 * `getAutoRoutingProfiles`. That one answers "what may the model picker offer",
 * and the registry marks only the umbrella default selectable there. Resolving
 * a routing-profile choice or describing a tier by name needs all three, so
 * this reads the per-profile aliases instead.
 */
export function getAutoRoutingProfileTiers(): AutoRoutingProfileView[] {
  const policy = modelRegistry.policies.auto as unknown as {
    profileOrder: Array<AutoRoutingProfileView['profile']>;
    defaultAlias: string;
    aliases: Record<
      string,
      { profile: AutoRoutingProfileView['profile']; label: string; description: string }
    >;
  };

  return policy.profileOrder.map((profile) => {
    const entry = Object.entries(policy.aliases).find(
      ([id, alias]) => alias.profile === profile && id !== policy.defaultAlias,
    );
    if (!entry) {
      throw new Error(`Auto routing profile "${profile}" has no tier alias in the registry`);
    }
    const [id, alias] = entry;
    return {
      id: id as AutoModeModelId,
      profile,
      label: alias.label,
      description: alias.description,
    };
  });
}

export function getDefaultAutoRoutingProfile(): AutoRoutingProfileView {
  const policy = modelRegistry.policies.auto as unknown as { defaultAlias: string };
  const profile = getAutoRoutingProfiles().find(
    (candidate) => candidate.id === policy.defaultAlias,
  );
  if (!profile) {
    throw new Error(
      `Auto routing default "${policy.defaultAlias}" is not a selectable registry profile`,
    );
  }
  return profile;
}

export function isAutoModeModelId(modelId: string | null | undefined): modelId is AutoModeModelId {
  return (
    typeof modelId === 'string' &&
    Object.prototype.hasOwnProperty.call(modelRegistry.policies.auto.aliases, modelId)
  );
}

export type ProductTier = 'free' | 'premium' | 'max' | 'enterprise';
export type ProviderSurface = 'managed_cloud' | 'byok' | 'local' | 'hidden';
export type TierSurfaceMode = 'auto_only' | 'auto_plus_manual';
export type RoutingSlot = keyof typeof modelRegistry.policies.auto.slots;
/** A slot nothing serves today: its model left before a successor was certified. */
export type UnavailableRoutingSlot = keyof typeof modelRegistry.policies.auto.unavailableSlots;
export type DeclaredRoutingSlot = RoutingSlot | UnavailableRoutingSlot;

export interface RoutingSlotDefinition {
  slot: RoutingSlot;
  label: string;
  description: string;
  modelId: string;
  provider: Provider | string;
}

export interface TierCapBehavior {
  warnAt: number;
  downgradeAt: number;
  hardCapAt: number;
}

export interface TierPolicy {
  tier: ProductTier;
  surfacedUx: TierSurfaceMode;
  allowedSlots: readonly RoutingSlot[];
  allowedProviderSurfaces: readonly ProviderSurface[];
  manualModelSelection: boolean;
  allowBrowserDom: boolean;
  allowComputerUse: boolean;
  allowSearch: boolean;
  allowMediaGeneration: boolean;

  allowManualSelection?: boolean;

  tokenCapPerMonth?: number | null;
  messagesPerDayCap?: number | null;
  capBehavior?: TierCapBehavior;

  allowImageGeneration?: boolean;
  allowVideoGeneration?: boolean;
  imageQuotaPerMonth?: number | null;
  imageSyntheticTokenCost?: number;

  allowToolUse?: boolean | string;

  flagshipDailyTokenCap?: number;

  videoSecondsPerMonth?: number;

  usOnlyRoutingAvailable?: boolean;

  computerUseSoftCap?: number;
  computerUseHardCap?: number;

  allowVoice?: boolean;
  voiceMinutesPerMonth?: number | null;
}

export const modelsCatalog = modelsCatalogJson as ModelsCatalog;
export const DEFAULT_MAX_OUTPUT_TOKENS = 8192;
const REGISTRY_HARNESSES = modelRegistry.harnesses as Record<
  string,
  { provider: string; apiFamily: string; trustModes: readonly string[] }
>;
const WEB_CLOUD_RUNTIME_PROFILE = modelRegistry.runtimeProfiles['web/cloud-chat'];
const MANAGED_CLOUD_PROVIDER_IDS = [
  ...new Set(
    WEB_CLOUD_RUNTIME_PROFILE.allowedHarnessIds
      .map((harnessId) => {
        const harness = REGISTRY_HARNESSES[harnessId];
        if (!harness) {
          throw new Error(`Runtime profile references unknown harness: ${harnessId}`);
        }
        return harness;
      })
      .filter((harness) => harness.apiFamily !== 'media' && harness.provider !== 'managed_cloud')
      .map((harness) => harness.provider),
  ),
] as Provider[];
const SEARCH_ONLY_MANAGED_CLOUD_PROVIDER_IDS = MANAGED_CLOUD_PROVIDER_IDS.filter((provider) => {
  const providerModelKeys = modelRegistry.providerModelKeys as Record<string, readonly string[]>;
  const modelKeys = providerModelKeys[provider] ?? [];
  return (
    modelKeys.length > 0 &&
    modelKeys.every(
      (modelKey) =>
        modelRegistry.models[modelKey as keyof typeof modelRegistry.models].identity.kind ===
        'search',
    )
  );
});
const MANAGED_CLOUD_PROVIDER_SET = new Set<string>(
  Object.values(REGISTRY_HARNESSES)
    .filter((harness) => harness.trustModes.includes('managed_cloud'))
    .map((harness) => harness.provider),
);
const BYOK_PROVIDER_IDS = [
  ...new Set(
    Object.values(REGISTRY_HARNESSES)
      .filter(
        (harness) =>
          harness.trustModes.includes('byok') && !harness.trustModes.includes('managed_cloud'),
      )
      .map((harness) => harness.provider),
  ),
];
const LOCAL_PROVIDER_IDS = [
  ...new Set(
    Object.values(REGISTRY_HARNESSES)
      .filter((harness) => harness.trustModes.includes('local'))
      .map((harness) => harness.provider),
  ),
];
const SEARCH_ONLY_MANAGED_CLOUD_PROVIDER_SET = new Set<string>(
  SEARCH_ONLY_MANAGED_CLOUD_PROVIDER_IDS,
);
const BYOK_PROVIDER_SET = new Set<string>(BYOK_PROVIDER_IDS);
const LOCAL_PROVIDER_SET = new Set<string>(LOCAL_PROVIDER_IDS);
export function isPastDeprecationDate(model: ModelMetadata, now: number = Date.now()): boolean {
  if (!model.deprecation_date) return false;
  const retiresAt = Date.parse(model.deprecation_date);
  return !Number.isNaN(retiresAt) && retiresAt <= now;
}

const MANUAL_OVERRIDE_MODEL_TYPES = new Set<ModelType>([
  'chat',
  'code',
  'reasoning',
  'multimodal',
  'search',
]);
const MANUAL_OVERRIDE_MODEL_IDS: readonly string[] = Object.entries(
  modelsCatalogJson.models as Record<string, ModelMetadata>,
)
  .filter(([, model]) => {
    if (model.deprecated) return false;
    if (model.status === 'deprecated') return false;
    if (isPastDeprecationDate(model)) return false;
    if (model.status === 'experimental') return false;
    return MANUAL_OVERRIDE_MODEL_TYPES.has(model.modelType);
  })
  .map(([id]) => id);

type RegistryRoutingSlot = (typeof modelRegistry.policies.auto.slots)[RoutingSlot];

export const SLOT_REGISTRY: Readonly<Record<RoutingSlot, RoutingSlotDefinition>> = Object.freeze(
  Object.fromEntries(
    (
      Object.entries(modelRegistry.policies.auto.slots) as Array<[RoutingSlot, RegistryRoutingSlot]>
    ).map(([slot, registrySlot]) => {
      const modelId = registrySlot.modelKey as keyof typeof modelRegistry.models;
      return [
        slot,
        {
          slot,
          label: registrySlot.label,
          description: registrySlot.description,
          modelId,
          provider: modelRegistry.models[modelId].identity.provider,
        },
      ];
    }),
  ) as Record<RoutingSlot, RoutingSlotDefinition>,
);
const STANDARD_CAP_BEHAVIOR: TierCapBehavior = Object.freeze({
  warnAt: 0.8,
  downgradeAt: 1.0,
  hardCapAt: 1.0,
});

type TierPolicyDeclaration = Omit<TierPolicy, 'allowedSlots'> & {
  allowedSlots: readonly DeclaredRoutingSlot[];
};

const TIER_POLICY_DECLARATIONS: Record<ProductTier, TierPolicyDeclaration> = {
  free: {
    tier: 'free',
    surfacedUx: 'auto_only',
    allowedSlots: [
      'workhorse_general',
      'voice_transcription',
      'voice_live',
      'voice_live_backend_free',
      'voice_rewrite',
      'voice_speech',
    ],
    allowedProviderSurfaces: ['managed_cloud'],
    manualModelSelection: false,
    allowManualSelection: false,
    allowBrowserDom: false,
    allowComputerUse: false,
    allowSearch: true,
    allowMediaGeneration: false,
    allowImageGeneration: false,
    allowVideoGeneration: false,
    allowToolUse: true,
    allowVoice: true,
    voiceMinutesPerMonth: 10,
    tokenCapPerMonth: null,
    messagesPerDayCap: null,
  },
  premium: {
    tier: 'premium',
    surfacedUx: 'auto_plus_manual',
    allowedSlots: [
      'workhorse_general',
      'general_balanced_pro',
      'coding_premium_pro',
      'reasoning_premium_pro',
      'multimodal_pro',
      'long_context_pro',
      'image_generation',
      'browser_dom',
      'computer_use',
      'search_fast',
      'search_premium',
      'voice_transcription',
      'voice_live',
      'voice_live_backend',
      'voice_rewrite',
      'voice_speech',
    ],
    allowedProviderSurfaces: ['managed_cloud', 'byok'],
    manualModelSelection: true,
    allowManualSelection: true,
    allowBrowserDom: true,
    allowComputerUse: true,
    allowSearch: true,
    allowMediaGeneration: true,
    allowImageGeneration: true,
    allowVoice: true,
    voiceMinutesPerMonth: null,
    allowVideoGeneration: false,
    imageQuotaPerMonth: null,
    imageSyntheticTokenCost: 50_000,
    allowToolUse: 'unlimited',
    tokenCapPerMonth: 40_000_000,
    flagshipDailyTokenCap: 50_000,
    capBehavior: STANDARD_CAP_BEHAVIOR,
  },
  max: {
    tier: 'max',
    surfacedUx: 'auto_plus_manual',
    allowedSlots: [
      'workhorse_general',
      'general_balanced_pro',
      'coding_premium_pro',
      'reasoning_premium_pro',
      'multimodal_pro',
      'long_context_pro',
      'flagship_coding_pro_plus',
      'flagship_general_pro_plus',
      'video_generation_pro_plus',
      'general_premium',
      'creative_writing',
      'creative_writing_premium',
      'search_fast',
      'search_premium',
      'vision_premium',
      'browser_dom',
      'computer_use',
      'computer_use_premium',
      'image_generation',
      'video_generation',
      'voice_transcription',
      'voice_live',
      'voice_live_backend',
      'voice_rewrite',
      'voice_speech',
    ],
    allowedProviderSurfaces: ['managed_cloud', 'byok', 'local'],
    manualModelSelection: true,
    allowManualSelection: true,
    allowBrowserDom: true,
    allowComputerUse: true,
    allowSearch: true,
    allowMediaGeneration: true,
    allowImageGeneration: true,
    allowVideoGeneration: true,
    imageQuotaPerMonth: null,
    imageSyntheticTokenCost: 50_000,
    allowVoice: true,
    voiceMinutesPerMonth: null,
    usOnlyRoutingAvailable: true,
    videoSecondsPerMonth: 300,
    computerUseSoftCap: 1_000,
    computerUseHardCap: 2_500,
    allowToolUse: 'unlimited',
    tokenCapPerMonth: 100_000_000,
    capBehavior: STANDARD_CAP_BEHAVIOR,
  },
  enterprise: {
    tier: 'enterprise',
    surfacedUx: 'auto_plus_manual',
    allowedSlots: [
      'workhorse_general',
      'general_balanced_pro',
      'coding_premium_pro',
      'reasoning_premium_pro',
      'multimodal_pro',
      'long_context_pro',
      'flagship_coding_pro_plus',
      'flagship_general_pro_plus',
      'video_generation_pro_plus',
      'general_premium',
      'creative_writing',
      'creative_writing_premium',
      'search_fast',
      'search_premium',
      'vision_premium',
      'browser_dom',
      'computer_use',
      'computer_use_premium',
      'image_generation',
      'video_generation',
      'voice_transcription',
      'voice_live',
      'voice_live_backend',
      'voice_rewrite',
      'voice_speech',
    ],
    allowedProviderSurfaces: ['managed_cloud', 'byok', 'local'],
    manualModelSelection: true,
    allowManualSelection: true,
    allowBrowserDom: true,
    allowComputerUse: true,
    allowSearch: true,
    allowMediaGeneration: true,
    allowImageGeneration: true,
    allowVideoGeneration: true,
    imageQuotaPerMonth: null,
    imageSyntheticTokenCost: 50_000,
    allowVoice: true,
    voiceMinutesPerMonth: null,
    allowToolUse: 'unlimited',
    tokenCapPerMonth: null,
    capBehavior: STANDARD_CAP_BEHAVIOR,
  },
};

function isServedRoutingSlot(slot: DeclaredRoutingSlot): slot is RoutingSlot {
  return Object.prototype.hasOwnProperty.call(SLOT_REGISTRY, slot);
}

function withServedSlots(policy: TierPolicyDeclaration): TierPolicy {
  return { ...policy, allowedSlots: policy.allowedSlots.filter(isServedRoutingSlot) };
}

const TIER_POLICIES_DEFINITION: Record<ProductTier, TierPolicy> = {
  free: withServedSlots(TIER_POLICY_DECLARATIONS.free),
  premium: withServedSlots(TIER_POLICY_DECLARATIONS.premium),
  max: withServedSlots(TIER_POLICY_DECLARATIONS.max),
  enterprise: withServedSlots(TIER_POLICY_DECLARATIONS.enterprise),
};

function deepFreezeTierPolicy(policy: TierPolicy): TierPolicy {
  Object.freeze(policy.allowedSlots);
  Object.freeze(policy.allowedProviderSurfaces);
  if (policy.capBehavior) {
    Object.freeze(policy.capBehavior);
  }
  return Object.freeze(policy);
}

for (const tier of Object.keys(TIER_POLICIES_DEFINITION) as ProductTier[]) {
  deepFreezeTierPolicy(TIER_POLICIES_DEFINITION[tier]);
}
Object.freeze(TIER_POLICIES_DEFINITION);

export const TIER_POLICIES = TIER_POLICIES_DEFINITION;

function resolveCanonicalTarget(target: string): string {
  if (modelsCatalog.models[target]) {
    return target;
  }

  const byApiModelId = Object.entries(modelsCatalog.models).find(
    ([, metadata]) => metadata.apiModelId === target,
  );

  return byApiModelId?.[0] ?? target;
}

export const modelIdAliases: Record<string, string> = (() => {
  const aliases: Record<string, string> = {};

  for (const [modelId, metadata] of Object.entries(modelsCatalog.models)) {
    aliases[modelId] = modelId;
    if (metadata.apiModelId) {
      aliases[metadata.apiModelId] = modelId;
    }
  }

  for (const providerConfig of Object.values(modelsCatalog.providers)) {
    for (const [alias, target] of Object.entries(providerConfig.canonicalization ?? {})) {
      aliases[alias] = resolveCanonicalTarget(target);
    }
  }

  return aliases;
})();

export function normalizeModelId(modelId: string | null | undefined): string | null {
  if (!modelId) {
    return null;
  }

  return modelIdAliases[modelId] ?? resolveCanonicalTarget(modelId);
}

export function getModelMetadataById(modelId: string | null | undefined): ModelMetadata | null {
  const canonicalModelId = normalizeModelId(modelId);
  if (!canonicalModelId) {
    return null;
  }

  return modelsCatalog.models[canonicalModelId] ?? null;
}

/**
 * What a model that is no longer offered was, for a message written while it
 * still was. This is deliberately narrower than `ModelMetadata`: a retirement
 * record keeps identity and capability, never price or routing, so a reader can
 * be told the name without anything inventing a number.
 */
export interface RetiredModelMetadata {
  id: string;
  name: string;
  provider?: string;
  developer?: string;
  contextWindow?: number | null;
  retiredOn?: string;
  replacedBy?: string | null;
  /** False for an id retired before retirements carried a snapshot. */
  metadataPreserved: boolean;
}

export function getRetiredModelMetadataById(
  modelId: string | null | undefined,
): RetiredModelMetadata | null {
  const raw = typeof modelId === 'string' ? modelId.trim() : '';
  if (!raw) return null;
  const record = getRetiredModelRecord(raw) ?? getRetiredModelRecord(normalizeModelId(raw) ?? raw);
  if (!record) return null;
  return {
    id: record.id,
    name: record.displayName ?? record.id,
    metadataPreserved: record.metadataPreserved,
    ...(record.provider === undefined ? {} : { provider: record.provider }),
    ...(record.developer === undefined ? {} : { developer: record.developer }),
    ...(record.contextWindow === undefined ? {} : { contextWindow: record.contextWindow }),
    ...(record.retiredOn === undefined ? {} : { retiredOn: record.retiredOn }),
    ...(record.replacedBy === undefined ? {} : { replacedBy: record.replacedBy }),
  };
}

/**
 * The live model a retired one hands over to. A successor may itself have
 * been retired since, so this follows `replacedBy` through retirement records
 * until it reaches a model the live catalogue still has; null when the chain
 * ends, loops or names nothing.
 */
export function resolveRetiredModelSuccessor(modelId: string | null | undefined): string | null {
  const seen = new Set<string>();
  let current = getRetiredModelMetadataById(modelId)?.replacedBy ?? null;
  while (current && !seen.has(current)) {
    if (getModelMetadataById(current)) return current;
    seen.add(current);
    current = getRetiredModelMetadataById(current)?.replacedBy ?? null;
  }
  return null;
}

export interface RetiredModelNotice {
  retiredName: string;
  /** The live successor, only when the caller can offer it to this person. */
  successorId: string | null;
  successorName: string | null;
  /** One line for the chat that used the retired model. */
  text: string;
}

/**
 * What every surface tells a chat whose saved model was retired: one sentence
 * naming the model and, when the person can use it, its successor. `canOffer`
 * is the surface's own test of whether this person may pick a model (their
 * plan, the surface's model list); without it no successor is named.
 */
export function describeRetiredModel(
  modelId: string | null | undefined,
  canOffer?: (modelId: string) => boolean,
): RetiredModelNotice | null {
  const retired = getRetiredModelMetadataById(modelId);
  if (!retired) return null;
  const candidate = resolveRetiredModelSuccessor(modelId);
  const successorId = candidate && canOffer?.(candidate) ? candidate : null;
  const successorName = successorId ? (getModelMetadataById(successorId)?.name ?? null) : null;
  const lead = `${retired.name}, which this chat used, has been retired.`;
  return {
    retiredName: retired.name,
    successorId: successorName ? successorId : null,
    successorName,
    text: successorName ? `${lead} Its successor is ${successorName}.` : lead,
  };
}

/**
 * The name to show for a model id on a stored row: the live catalogue first,
 * the retirement record next, and the raw id only when neither knows it.
 */
export function modelDisplayNameById(modelId: string | null | undefined): string | null {
  const raw = typeof modelId === 'string' ? modelId.trim() : '';
  if (!raw) return null;
  return getModelMetadataById(raw)?.name ?? getRetiredModelMetadataById(raw)?.name ?? raw;
}

const TEXT_PRODUCING_MODEL_TYPES: ReadonlySet<ModelType> = new Set([
  'chat',
  'code',
  'reasoning',
  'multimodal',
  'search',
]);

/**
 * How long a single answer is allowed to get. This is a product decision, not a
 * model limit: every text model in the catalogue declares 64k or more, and
 * asking for all of it would size the pre-flight cost reservation against an
 * answer nobody writes. 8k covers the longest response the product composes -
 * a multi-thousand-word structured report - with room to spare.
 */
const ANSWER_TOKEN_CEILING = 8_192;

/** Used when the catalogue entry does not state the model's own limit. */
const UNDECLARED_OUTPUT_TOKENS = 4_096;

/** Non-text models keep a small budget; their output is not measured in tokens. */
const NON_TEXT_OUTPUT_TOKENS = 1_024;

/**
 * The output ceiling to send to the provider when the caller did not ask for
 * one. A fixed default truncates every long answer at the same point and makes
 * the reader chase it with Continue, which is where continuation seams come
 * from - so the number has to follow the model.
 */
export function resolveMaxOutputTokens(modelId: string | null | undefined): number {
  return Math.max(1, Math.min(ANSWER_TOKEN_CEILING, resolveModelOutputTokenLimit(modelId)));
}

/** The most output the model itself accepts in one request, within its context window. */
export function resolveModelOutputTokenLimit(modelId: string | null | undefined): number {
  const metadata = getModelMetadataById(modelId);
  if (!metadata) return UNDECLARED_OUTPUT_TOKENS;
  if (!TEXT_PRODUCING_MODEL_TYPES.has(metadata.modelType)) return NON_TEXT_OUTPUT_TOKENS;

  const declared = metadata.maxOutputTokens ?? UNDECLARED_OUTPUT_TOKENS;
  const contextWindow = metadata.contextWindow;
  const withinContext =
    typeof contextWindow === 'number' && contextWindow > 0
      ? Math.min(declared, contextWindow)
      : declared;
  return Math.max(1, withinContext);
}

/**
 * Room for reasoning on top of the answer ceiling, per effort. The figures are
 * the thinking budgets the product already grants at each effort, so a turn
 * reasons in the same room whichever provider serves it.
 */
const REASONING_OUTPUT_ALLOWANCE: Readonly<Record<Effort, number>> = Object.freeze({
  none: 0,
  minimal: ANTHROPIC_THINKING_BUDGET.low,
  ...ANTHROPIC_THINKING_BUDGET,
});

export interface ReasoningOutputInput {
  /** The effort the request carries; absent means the provider's default for the model. */
  effort?: Effort | undefined;
  /** The `thinking.type` the request carries, when it carries one. */
  thinkingType?: string | undefined;
  /** An explicit thinking budget the request carries, which replaces the effort's room. */
  thinkingBudgetTokens?: number | undefined;
}

function reasonsByDefault(reasoning: ModelReasoning): boolean {
  return (
    reasoning.canDisableThinking === false ||
    reasoning.control === 'always_on' ||
    reasoning.thinkingDefault === 'adaptive' ||
    reasoning.thinkingDefault === 'enabled'
  );
}

/**
 * Output tokens to add to the answer ceiling because the provider counts the
 * model's reasoning against the same cap. Zero when the model will not reason
 * on this request, or when its provider is not known to count reasoning there:
 * adding room a provider spends on the answer would let a plain answer run on.
 */
export function resolveReasoningOutputAllowance(
  modelId: string | null | undefined,
  input: ReasoningOutputInput,
): number {
  const metadata = getModelMetadataById(modelId);
  if (!metadata || !TEXT_PRODUCING_MODEL_TYPES.has(metadata.modelType)) return 0;
  if (getProviderConfig(metadata.provider)?.outputLimitIncludesReasoning !== true) return 0;
  const reasoning = metadata.reasoning;
  if (!reasoning?.capable || reasoning.control === 'none') return 0;
  if (input.effort === 'none') return 0;
  const mayDisable = reasoning.canDisableThinking !== false;
  if (input.thinkingType === 'disabled' && mayDisable) return 0;
  const effortSwitchesItOn = input.effort !== undefined && !reasoning.request?.togglePath;
  const explicitlyOn =
    input.thinkingType === 'enabled' || input.thinkingType === 'adaptive' || effortSwitchesItOn;
  if (!explicitlyOn && !reasonsByDefault(reasoning)) return 0;

  const budget = input.thinkingBudgetTokens;
  if (typeof budget === 'number' && Number.isSafeInteger(budget) && budget > 0) return budget;
  const effort = input.effort ?? reasoning.defaultEffort;
  return effort && isEffort(effort) ? REASONING_OUTPUT_ALLOWANCE[effort] : 0;
}

/**
 * The output cap to send for a turn whose answer may be `answerTokens` long:
 * the answer plus the reasoning the request asks for, within the model's own
 * limit. The answer ceiling itself never grows.
 */
export function resolveTurnOutputTokens(
  modelId: string | null | undefined,
  answerTokens: number,
  input: ReasoningOutputInput,
): number {
  const allowance = resolveReasoningOutputAllowance(modelId, input);
  if (allowance === 0) return answerTokens;
  return Math.max(
    answerTokens,
    Math.min(resolveModelOutputTokenLimit(modelId), answerTokens + allowance),
  );
}

/**
 * How far a retry after an output-limit stop with nothing written may raise the
 * cap. When reasoning shares the cap the whole model limit is available, since
 * the stop means the reasoning, not the answer, ran out of room.
 */
export function resolveOutputLimitRetryCeiling(
  modelId: string | null | undefined,
  input: ReasoningOutputInput,
): number {
  return resolveReasoningOutputAllowance(modelId, input) > 0
    ? resolveModelOutputTokenLimit(modelId)
    : resolveMaxOutputTokens(modelId);
}

export const modelsById: Record<string, ModelMetadata> = (() => {
  const entries: Record<string, ModelMetadata> = {};

  for (const [modelId, metadata] of Object.entries(modelsCatalog.models)) {
    entries[modelId] = metadata;
  }

  for (const [alias, canonicalModelId] of Object.entries(modelIdAliases)) {
    const target = modelsCatalog.models[canonicalModelId];
    if (!target) continue;
    const existing = entries[alias];
    if (existing && !existing.deprecated) {
      continue;
    }
    entries[alias] = target;
  }

  return entries;
})();

(() => {
  for (const slot of Object.values(SLOT_REGISTRY)) {
    const meta = modelsById[slot.modelId];
    if (!meta) {
      throw new Error(
        `SLOT_REGISTRY references unknown model: ${slot.modelId} (slot: ${slot.slot}). ` +
          `Update model-registry curation or routing policy, then regenerate.`,
      );
    }
    if (slot.provider && meta.provider && slot.provider !== meta.provider) {
      throw new Error(
        `SLOT_REGISTRY slot "${slot.slot}" declares provider "${slot.provider}" but model ` +
          `"${slot.modelId}" belongs to provider "${meta.provider}" in models.json. ` +
          `Fix the slot's provider or modelId.`,
      );
    }
  }
  const knownEnvironments = new Set<string>(MODEL_ENVIRONMENTS);
  for (const model of Object.values(modelsById)) {
    const env = model.requiresEnvironment as string | undefined;
    if (env !== undefined && !knownEnvironments.has(env)) {
      throw new Error(
        `Model "${model.id}" declares unknown requiresEnvironment: "${env}". ` +
          `Allowed: ${MODEL_ENVIRONMENTS.join(', ')}. Fix packages/contracts/types/src/models.json.`,
      );
    }
  }
})();

const GATEWAY_PROVIDER_LABELS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.values(
    modelRegistry.gateways as Readonly<Record<string, { id: string; displayName: string }>>,
  ).map((gateway) => [gateway.id, gateway.displayName]),
);

export const providerLabels: Record<string, string> = {
  ...GATEWAY_PROVIDER_LABELS,
  ...Object.fromEntries(
    Object.entries(modelsCatalog.providers).map(([providerId, providerConfig]) => [
      providerId,
      providerConfig.label,
    ]),
  ),
};

export const PROVIDERS_IN_ORDER = [...modelsCatalog.providersInOrder];

/**
 * Every spelling of a provider that a surface can meet, mapped to the one
 * display identity. A picker that looks a wire key up in the display map
 * directly misses whenever the two spellings differ and then renders the raw
 * id as a heading, so the mapping is derived here from the aliases the registry
 * already declares rather than copied into each surface.
 */
const PROVIDER_DISPLAY_ID_BY_KEY: ReadonlyMap<string, ProviderId> = (() => {
  const displayIds = new Set<string>(Object.keys(PROVIDER_DISPLAY));
  const byKey = new Map<string, ProviderId>();
  for (const displayId of displayIds) byKey.set(displayId, displayId as ProviderId);
  for (const [providerId, providerConfig] of Object.entries(modelsCatalog.providers)) {
    const spellings = [providerId, ...(providerConfig.aliases ?? [])];
    const displayId =
      spellings.find((spelling) => displayIds.has(spelling)) ??
      spellings.map((spelling) => PROVIDER_DISPLAY_ALIASES[spelling]).find(Boolean);
    if (!displayId) continue;
    for (const spelling of spellings) byKey.set(spelling, displayId as ProviderId);
  }
  for (const [spelling, displayId] of Object.entries(PROVIDER_DISPLAY_ALIASES)) {
    byKey.set(spelling, displayId);
  }
  return byKey;
})();

export function resolveProviderDisplayId(
  provider: Provider | string | null | undefined,
): ProviderId | null {
  if (typeof provider !== 'string' || !provider) return null;
  return PROVIDER_DISPLAY_ID_BY_KEY.get(provider) ?? null;
}

export function getProviderDisplay(
  provider: Provider | string | null | undefined,
): ProviderDisplay | null {
  const displayId = resolveProviderDisplayId(provider);
  return displayId ? PROVIDER_DISPLAY[displayId] : null;
}

export function getProviderDisplayLabel(provider: Provider | string): string {
  return getProviderDisplay(provider)?.label ?? providerLabels[provider] ?? provider;
}

export const DEVELOPER_LABELS: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(
    Object.entries(modelsCatalog.developers).map(([developerId, developer]) => [
      developerId,
      developer.label,
    ]),
  ),
);

export function getDeveloperLabel(developerId: string): string {
  return DEVELOPER_LABELS[developerId] ?? developerId;
}

export function getProviderConfig(provider: Provider | string): ProviderConfig | null {
  return modelsCatalog.providers[provider] ?? null;
}

export function getProviderDefaultModel(provider: Provider | string): string | null {
  return normalizeModelId(getProviderConfig(provider)?.defaultModel);
}

export function requireProviderDefaultModel(provider: Provider | string): string {
  const modelId = getProviderDefaultModel(provider);
  if (!modelId) {
    throw new Error(`No default model configured for provider: ${provider}`);
  }
  return modelId;
}

/** The product tier each plan's model policy follows; every plan is listed, so a new plan is a compile error. */
const PRODUCT_TIER_BY_PLAN: Readonly<Record<BillingPlanTier, ProductTier>> = Object.freeze({
  'local-only': 'free',
  byok: 'free',
  free: 'free',
  premium: 'premium',
  team: 'premium',
  max: 'max',
  ultra: 'max',
  team_premium: 'max',
  enterprise: 'enterprise',
});

function normalizeProductTier(tier: string | null | undefined): ProductTier {
  return PRODUCT_TIER_BY_PLAN[requireBillingPlanTier(tier)];
}

export function getProviderSurface(provider: Provider | string): ProviderSurface {
  const normalizedProvider = provider.toLowerCase();
  if (MANAGED_CLOUD_PROVIDER_SET.has(normalizedProvider)) {
    return 'managed_cloud';
  }
  if (BYOK_PROVIDER_SET.has(normalizedProvider)) {
    return 'byok';
  }
  if (LOCAL_PROVIDER_SET.has(normalizedProvider)) {
    return 'local';
  }
  return 'hidden';
}

export function getManagedCloudProviderIds(
  options: {
    includeSearchProviders?: boolean;
  } = {},
): Provider[] {
  const { includeSearchProviders = true } = options;
  return MANAGED_CLOUD_PROVIDER_IDS.filter(
    (provider) => includeSearchProviders || !SEARCH_ONLY_MANAGED_CLOUD_PROVIDER_SET.has(provider),
  ) as unknown as Provider[];
}

export function getTierPolicy(tier: string | null | undefined): TierPolicy {
  return TIER_POLICIES[normalizeProductTier(tier)];
}

export function canAccessManualModelSelection(tier: string | null | undefined): boolean {
  return getTierPolicy(tier).manualModelSelection;
}

export function getRoutingSlotDefinition(slot: RoutingSlot): RoutingSlotDefinition {
  return SLOT_REGISTRY[slot];
}

export function getRoutingSlotModel(slot: RoutingSlot): string {
  return getRoutingSlotDefinition(slot).modelId;
}

/**
 * The model of a slot that may be empty, or null while nothing serves it. A
 * caller that reads this shows the capability as unavailable instead of failing.
 */
export function findRoutingSlotModel(slot: DeclaredRoutingSlot): string | null {
  return isServedRoutingSlot(slot) ? getRoutingSlotModel(slot) : null;
}

const VOICE_LIVE_BACKEND_SLOTS: readonly RoutingSlot[] = Object.freeze([
  'voice_live_backend',
  'voice_live_backend_free',
]);

/**
 * The Responses model a live voice session delegates to, chosen by plan: the
 * free tier's policy carries the cheaper backend slot and paid tiers the
 * balanced one, so a plan never reaches a backend its policy does not list.
 */
export function getVoiceLiveBackendModel(tier: string | null | undefined): string {
  const allowed = getTierPolicy(tier).allowedSlots;
  const slot = VOICE_LIVE_BACKEND_SLOTS.find((candidate) => allowed.includes(candidate));
  if (!slot) {
    throw new Error(`No live voice backend slot is allowed for tier ${String(tier)}`);
  }
  return getRoutingSlotModel(slot);
}

export type ModelFamilySlot = keyof typeof modelRegistry.families;

export interface ModelFamilySlotDefinition {
  slot: ModelFamilySlot;
  provider: string;
  canonicalFamily: string;
  tier: string;
  lifecyclePolicy: string;
  activeModelId: string;
  activeGeneration: string;
  activeLifecycle: string | null;
  previousModelId: string | null;
  fallbackChain: readonly string[];
  promotedAt: string | null;
  promotionReason: string | null;
}

type RegistryModelFamily = (typeof modelRegistry.families)[ModelFamilySlot];

export const MODEL_FAMILY_REGISTRY: Readonly<Record<ModelFamilySlot, ModelFamilySlotDefinition>> =
  Object.freeze(
    Object.fromEntries(
      (Object.entries(modelRegistry.families) as Array<[ModelFamilySlot, RegistryModelFamily]>).map(
        ([slot, family]): [ModelFamilySlot, ModelFamilySlotDefinition] => [
          slot,
          {
            slot,
            provider: family.provider,
            canonicalFamily: family.canonicalFamily,
            tier: family.tier,
            lifecyclePolicy: family.lifecyclePolicy,
            activeModelId: family.activeModelKey,
            activeGeneration: family.activeGeneration,
            activeLifecycle: family.activeLifecycle,
            previousModelId: family.previousModelKey,
            fallbackChain: Object.freeze([...family.fallbackChain]),
            promotedAt: family.promotedAt,
            promotionReason: family.promotionReason,
          },
        ],
      ),
    ) as Record<ModelFamilySlot, ModelFamilySlotDefinition>,
  );

export function getModelFamilySlot(slot: ModelFamilySlot): ModelFamilySlotDefinition {
  return MODEL_FAMILY_REGISTRY[slot];
}

export function resolveModelFamilySlot(slot: ModelFamilySlot): string {
  return getModelFamilySlot(slot).activeModelId;
}

export function getModelFamilyFallbackChain(slot: ModelFamilySlot): readonly string[] {
  const family = getModelFamilySlot(slot);
  return Object.freeze([family.activeModelId, ...family.fallbackChain]);
}

const MODEL_TO_FAMILY_SLOT: ReadonlyMap<string, ModelFamilySlot> = new Map(
  Object.values(MODEL_FAMILY_REGISTRY).map((family) => [
    family.activeModelId,
    family.slot as ModelFamilySlot,
  ]),
);

export function getModelFamilySlotForModel(modelId: string): ModelFamilySlot | null {
  return MODEL_TO_FAMILY_SLOT.get(modelId) ?? null;
}

export interface ModelRegistryFacts {
  family: string | null;
  version: string | null;
  developer: string;
  isRouter: boolean;
  aliases: readonly string[];
  releasedOn: string | null;
  stage: string | null;
  replacedBy: string | null;
  capabilities: NormalizedModelCapabilities;
}

interface RegistryModelRecord {
  identity: {
    family?: string | null;
    version?: string | null;
    developer: string;
    role?: string;
    aliases?: string[];
  };
  lifecycle: { releasedOn?: string | null; stage?: string | null; replacedBy?: string | null };
}

export function getModelRegistryFacts(modelId: string): ModelRegistryFacts | null {
  const canonicalModelId = normalizeModelId(modelId);
  if (!canonicalModelId) return null;
  const models = modelRegistry.models as Readonly<Record<string, RegistryModelRecord>>;
  const entry = models[canonicalModelId];
  if (!entry) return null;
  const capabilities = (
    modelRegistry.capabilities as Readonly<Record<string, NormalizedModelCapabilities>>
  )[canonicalModelId];
  return {
    family: entry.identity.family ?? null,
    version: entry.identity.version ?? null,
    developer: entry.identity.developer,
    isRouter: entry.identity.role === 'router',
    aliases: Object.freeze([...(entry.identity.aliases ?? [])]),
    releasedOn: entry.lifecycle.releasedOn ?? null,
    stage: entry.lifecycle.stage ?? null,
    replacedBy: entry.lifecycle.replacedBy ?? null,
    capabilities: capabilities ?? {},
  };
}

const MODEL_TO_FIRST_SLOT: ReadonlyMap<string, RoutingSlot> = (() => {
  const m = new Map<string, RoutingSlot>();
  for (const [slotKey, def] of Object.entries(SLOT_REGISTRY)) {
    if (!m.has(def.modelId)) {
      m.set(def.modelId, slotKey as RoutingSlot);
    }
  }
  return m;
})();

export function getSlotForModel(modelId: string | null | undefined): RoutingSlot | null {
  if (!modelId) return null;
  const canonical = normalizeModelId(modelId) ?? modelId;
  return MODEL_TO_FIRST_SLOT.get(canonical) ?? null;
}

export function getManualOverrideModelIds(): string[] {
  return [...MANUAL_OVERRIDE_MODEL_IDS];
}

export function getManualOverrideModels(
  options: { includeSearch?: boolean } = {},
): ModelMetadata[] {
  const { includeSearch = false } = options;
  return MANUAL_OVERRIDE_MODEL_IDS.map((modelId) => getModelMetadataById(modelId))
    .filter((model): model is ModelMetadata => Boolean(model))
    .filter((model) => includeSearch || model.modelType !== 'search');
}

export function getTaskModelForProvider(
  provider: Provider | string,
  task: keyof TaskRouting,
): string | null {
  const providerConfig = getProviderConfig(provider);
  if (!providerConfig) {
    return null;
  }

  return normalizeModelId(providerConfig.taskRouting?.[task] ?? providerConfig.defaultModel);
}

function normalizeModelList(modelIds: string[]): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const modelId of modelIds) {
    const canonicalModelId = normalizeModelId(modelId);
    if (!canonicalModelId || seen.has(canonicalModelId)) {
      continue;
    }
    seen.add(canonicalModelId);
    normalized.push(canonicalModelId);
  }

  return normalized;
}

export function getAllowedModelsForTier(tier: TierKey): string[] {
  return normalizeModelList(modelsCatalog.tierAllowedModels[tier] ?? []);
}

export function isModelAllowedForTier(modelId: string, tier: TierKey): boolean {
  const canonicalModelId = normalizeModelId(modelId);
  if (!canonicalModelId) {
    return false;
  }

  return getAllowedModelsForTier(tier).includes(canonicalModelId);
}

export type SubscriptionAccessTier = 'free' | 'premium' | 'max' | 'enterprise';

const SUBSCRIPTION_ACCESS_TIER_ORDER: readonly SubscriptionAccessTier[] = Object.freeze([
  'free',
  'premium',
  'max',
  'enterprise',
]);

/** The model-access tier each plan buys; every plan is listed, so a new plan is a compile error. */
export const SUBSCRIPTION_ACCESS_TIER_BY_PLAN: Readonly<
  Record<BillingPlanTier, SubscriptionAccessTier>
> = Object.freeze({
  'local-only': 'free',
  byok: 'free',
  free: 'free',
  premium: 'premium',
  team: 'premium',
  max: 'max',
  ultra: 'max',
  team_premium: 'max',
  enterprise: 'enterprise',
});

/**
 * The model-access tier of a plan key, read through the one plan parser. No
 * plan is Free; a key the catalog does not name throws
 * (`UnrecognizedBillingPlanError`) rather than being served as Free.
 */
export function normalizeSubscriptionAccessTier(
  tier: string | null | undefined,
): SubscriptionAccessTier {
  return SUBSCRIPTION_ACCESS_TIER_BY_PLAN[requireBillingPlanTier(tier)];
}

export const CHAT_MODEL_TYPES = [
  'chat',
  'code',
  'reasoning',
  'multimodal',
  'search',
] as const satisfies readonly ModelType[];

export function listChatModels(): ModelMetadata[] {
  const types = new Set<string>(CHAT_MODEL_TYPES);
  return listCanonicalModels().filter((model) => types.has(model.modelType));
}

export function isCurrentModel(model: ModelMetadata, nowMs: number = Date.now()): boolean {
  if (model.deprecated === true || model.status === 'deprecated') return false;
  const retirement = model.deprecation_date ? Date.parse(model.deprecation_date) : NaN;
  return !Number.isFinite(retirement) || retirement > nowMs;
}

export const MODEL_PRICE_BAND_SCALE = 4;

export interface ModelPriceBand {
  filled: number;
  scale: number;
}

function blendedModelPrice(model: ModelMetadata, asOf: Date): number | null {
  const { inputCost, outputCost } = resolveEffectiveModelPricing(model, asOf);
  if (!Number.isFinite(inputCost) || !Number.isFinite(outputCost)) return null;
  return inputCost + outputCost;
}

/**
 * Plan ceilings and price bands are derived from prices that change on a date
 * (a promotion ending, a scheduled window), so their cache is valid for one UTC
 * day and for one count of expired promotions, whichever moves first. A process
 * that runs across a price change recomputes instead of serving yesterday's.
 */
let promotionPricedModels: readonly ModelMetadata[] | null = null;

function pricingEpoch(now: Date): string {
  promotionPricedModels ??= Object.values(modelsCatalog.models).filter(
    (model) => model.post_promo_prices,
  );
  let expired = 0;
  for (const model of promotionPricedModels) {
    if (isModelPromoExpired(model, now)) expired += 1;
  }
  return `${toIsoDay(now)}:${expired}`;
}

/**
 * D-2026-09-05-13. Bands rank a model against the population some plan admits,
 * which is plan independent, so a band never moves when a plan changes. Lazy
 * because the servable population is itself an admission answer.
 */
let servablePriceBands: { epoch: string; bands: ReadonlyMap<string, ModelPriceBand> } | null = null;

function computeServablePriceBands(now: Date): ReadonlyMap<string, ModelPriceBand> {
  const prices = new Map<string, number>();
  for (const model of listChatModels()) {
    if (getMinimumRequiredTier(model.id) === null) continue;
    const price = blendedModelPrice(model, now);
    if (price !== null) prices.set(model.id, price);
  }
  const ladder = [...new Set(prices.values())].sort((left, right) => left - right);
  const bands = new Map<string, ModelPriceBand>();
  for (const [modelId, price] of prices) {
    const rank = ladder.indexOf(price);
    bands.set(modelId, {
      filled: Math.min(
        MODEL_PRICE_BAND_SCALE,
        1 + Math.floor((rank / ladder.length) * MODEL_PRICE_BAND_SCALE),
      ),
      scale: MODEL_PRICE_BAND_SCALE,
    });
  }
  return bands;
}

export function getModelPriceBand(modelId: string): ModelPriceBand | null {
  const canonicalModelId = normalizeModelId(modelId);
  if (!canonicalModelId) return null;
  const now = new Date();
  const epoch = pricingEpoch(now);
  if (servablePriceBands?.epoch !== epoch) {
    servablePriceBands = { epoch, bands: computeServablePriceBands(now) };
  }
  return servablePriceBands.bands.get(canonicalModelId) ?? null;
}

const MANAGED_TRAFFIC_COMMERCIAL_STATUSES: ReadonlySet<string> = Object.freeze(
  new Set<string>(['agi_direct', 'authorized_marketplace', 'free_commercial']),
);

interface RegistryRouteRecord {
  modelKey: string;
  provider: string;
  providerModelId: string;
  trustModes: readonly string[];
  selectable: boolean;
  isDefault: boolean;
  commercialStatus: string;
  dataRetention: string;
  qualification?: { status: string };
}

export interface ManagedModelRoute {
  routeId: string;
  provider: string;
  providerModelId: string;
  isDefault: boolean;
  commercialStatus: RouteCommercialStatus;
  dataRetention: string;
}

const MANAGED_CLOUD_TRUST_MODE = 'managed_cloud';
const QUALIFIED_ROUTE_STATUS = 'qualified';

function routePermitsManagedTraffic(route: RegistryRouteRecord): boolean {
  return (
    route.selectable &&
    route.trustModes.includes(MANAGED_CLOUD_TRUST_MODE) &&
    MANAGED_TRAFFIC_COMMERCIAL_STATUSES.has(route.commercialStatus) &&
    // Commercial terms and qualification are separate records; a route held
    // on privacy, legal or operational grounds carries no managed traffic.
    (route.qualification?.status ?? QUALIFIED_ROUTE_STATUS) === QUALIFIED_ROUTE_STATUS
  );
}

export function listManagedRoutesForModel(modelId: string): ManagedModelRoute[] {
  const canonicalModelId = normalizeModelId(modelId);
  if (!canonicalModelId) return [];
  const metadata = modelsCatalog.models[canonicalModelId];
  if (metadata && isPastDeprecationDate(metadata)) return [];
  const routes = modelRegistry.routes as Readonly<Record<string, RegistryRouteRecord>>;
  return Object.entries(routes)
    .filter(([, route]) => route.modelKey === canonicalModelId && routePermitsManagedTraffic(route))
    .sort(([leftId, left], [rightId, right]) => {
      if (left.isDefault !== right.isDefault) return left.isDefault ? -1 : 1;
      return leftId.localeCompare(rightId);
    })
    .map(([routeId, route]) => ({
      routeId,
      provider: route.provider,
      providerModelId: route.providerModelId,
      isDefault: route.isDefault,
      commercialStatus: route.commercialStatus as RouteCommercialStatus,
      dataRetention: route.dataRetention,
    }));
}

const MANAGED_TRAFFIC_MINIMUM_STAGE = 'registered' satisfies LifecycleStage;

const MANAGED_TRAFFIC_MODEL_IDS: ReadonlySet<string> = (() => {
  const permitted = new Set<string>();
  const routes = modelRegistry.routes as Readonly<Record<string, RegistryRouteRecord>>;
  const models = modelRegistry.models as Readonly<Record<string, RegistryModelRecord>>;
  for (const route of Object.values(routes)) {
    if (!routePermitsManagedTraffic(route)) continue;
    if (
      !lifecycleStageAtOrAfter(
        models[route.modelKey]?.lifecycle.stage,
        MANAGED_TRAFFIC_MINIMUM_STAGE,
      )
    ) {
      continue;
    }
    permitted.add(route.modelKey);
  }
  return permitted;
})();

export function isManagedTrafficPermitted(modelId: string): boolean {
  const canonicalModelId = normalizeModelId(modelId);
  return canonicalModelId ? MANAGED_TRAFFIC_MODEL_IDS.has(canonicalModelId) : false;
}

function isNamedInAnyTier(canonicalModelId: string): boolean {
  return (
    getAllowedModelsForTier('flagship_additions').includes(canonicalModelId) ||
    getAllowedModelsForTier('premium_additions').includes(canonicalModelId) ||
    getAllowedModelsForTier('economy').includes(canonicalModelId)
  );
}

const NAMED_TIER_PLAN_FLOOR = [
  { tier: 'economy', plan: 'premium' },
  { tier: 'premium_additions', plan: 'premium' },
  { tier: 'flagship_additions', plan: 'max' },
] as const satisfies readonly { tier: TierKey; plan: 'premium' | 'max' }[];

/**
 * The blended price ceiling each plan already covers, read from the models the
 * allow list names at that plan. Cumulative so the ladder cannot invert when a
 * dearer model is named at a lower plan than a cheaper one.
 */
let namedPlanCeilings: {
  epoch: string;
  ceilings: readonly { plan: 'premium' | 'max'; ceiling: number }[];
} | null = null;

function computeNamedPlanCeilings(
  now: Date,
): readonly { plan: 'premium' | 'max'; ceiling: number }[] {
  let running = 0;
  return NAMED_TIER_PLAN_FLOOR.map(({ tier, plan }) => {
    for (const modelId of getAllowedModelsForTier(tier)) {
      const metadata = getModelMetadataById(modelId);
      const price = metadata ? blendedModelPrice(metadata, now) : null;
      if (price !== null && price > running) running = price;
    }
    return { plan, ceiling: running };
  });
}

/**
 * D-2026-09-05-13. `tierAllowedModels` stays authoritative for every model it
 * names; a chat model it names nowhere derives its floor here so the picker,
 * the request processor and managed failover all read one answer.
 */
function deriveMinimumRequiredTier(canonicalModelId: string): 'premium' | 'max' | null {
  if (!isManagedTrafficPermitted(canonicalModelId)) return null;
  const metadata = getModelMetadataById(canonicalModelId);
  if (!metadata) return null;
  const types = new Set<string>(CHAT_MODEL_TYPES);
  if (!types.has(metadata.modelType)) return null;
  const now = new Date();
  const price = blendedModelPrice(metadata, now);
  if (price === null) return null;
  const epoch = pricingEpoch(now);
  if (namedPlanCeilings?.epoch !== epoch) {
    namedPlanCeilings = { epoch, ceilings: computeNamedPlanCeilings(now) };
  }
  const { ceilings } = namedPlanCeilings;
  const covering = ceilings.find((entry) => price <= entry.ceiling);
  return covering?.plan ?? ceilings[ceilings.length - 1]!.plan;
}

export function getMinimumRequiredTier(modelId: string): 'free' | 'premium' | 'max' | null {
  const canonicalModelId = normalizeModelId(modelId.toLowerCase());
  if (!canonicalModelId) return null;
  if (getAllowedModelsForTier('flagship_additions').includes(canonicalModelId)) return 'max';
  if (getAllowedModelsForTier('premium_additions').includes(canonicalModelId)) return 'premium';
  if (getAllowedModelsForTier('economy').includes(canonicalModelId)) {
    // This is the published floor, so it has to be the floor that
    // `canAccessModelForSubscriptionTier` actually enforces. That function
    // admits an economy model to Free only when it is named `minTier: 'free'`.
    // Every other economy model starts at Premium, the lowest paid plan. The
    // picker lock label, the 403 body and `/api/llm/v1/models` read this.
    return getModelMetadataById(canonicalModelId)?.tierPolicy?.minTier === 'free'
      ? 'free'
      : 'premium';
  }
  return deriveMinimumRequiredTier(canonicalModelId);
}

/**
 * The one definition of a model that draws on the proprietary share: a model
 * some plan can reach whose weights are not published, other than the everyday
 * models Auto uses on every plan (`tierPolicy.everyday`). Owner rule of
 * 2026-12-01: such a model may use at most `FLAGSHIP_OF_WEEKLY_BUDGET_RATIO` of
 * each paid plan's week, and past that it runs only on usage credits; an
 * open-weight model keeps the whole allowance. The name and the stored
 * `is_flagship` ledger flag predate the rule and are kept so no data moves.
 *
 * Every surface that meters the share asks this and nothing else, so a model
 * cannot be shown as open in the picker and metered as proprietary on the turn.
 * A model with no plan floor (an image, video or voice model the plans do not
 * name) is not counted, as before.
 *
 * Deliberately not a routing-slot test: a model sits in several slots and a
 * slot lookup returns only the first, which silently missed the very models
 * the share exists for.
 */
export function isFlagshipModel(modelId: string | null | undefined): boolean {
  if (!modelId) return false;
  if (getMinimumRequiredTier(modelId) === null) return false;
  const metadata = getModelMetadataById(modelId);
  if (!metadata) return false;
  return metadata.openWeight !== true && metadata.tierPolicy?.everyday !== true;
}

export function canAccessModelForSubscriptionTier(
  modelId: string,
  subscriptionTier: string,
): boolean {
  const tier = normalizeSubscriptionAccessTier(subscriptionTier);

  const canonicalModelId = normalizeModelId(modelId.toLowerCase());
  if (!canonicalModelId) return false;

  if (!isNamedInAnyTier(canonicalModelId)) {
    const derived = deriveMinimumRequiredTier(canonicalModelId);
    if (!derived) return false;
    // Free is never reached through the derived floor. A model NAMED in a tier
    // table must clear both economy membership and minTier 'free' to be free,
    // so letting an UNNAMED model through on price alone made absence from the
    // tables broader than presence in them. That is how five models nobody had
    // named free, including two served only by a provider this deployment holds
    // no credential for, became selectable on Free in production. A model is
    // free only by being named so.
    if (derived === 'premium') return tier === 'premium' || tier === 'max' || tier === 'enterprise';
    return tier === 'max' || tier === 'enterprise';
  }

  if (tier === 'free') {
    // BYOK, Local Mode and an absent plan share Free's access tier but hold no
    // managed plan, so they reach none of its models.
    const parsed = parseBillingPlanTier(subscriptionTier);
    if (parsed.status !== 'plan' || parsed.plan !== 'free') return false;

    return (
      getAllowedModelsForTier('economy').includes(canonicalModelId) &&
      getModelMetadataById(canonicalModelId)?.tierPolicy?.minTier === 'free'
    );
  }

  if (getAllowedModelsForTier('flagship_additions').includes(canonicalModelId)) {
    return tier === 'max' || tier === 'enterprise';
  }
  if (getAllowedModelsForTier('premium_additions').includes(canonicalModelId)) {
    return tier === 'premium' || tier === 'max' || tier === 'enterprise';
  }
  return getAllowedModelsForTier('economy').includes(canonicalModelId);
}

export function listCanonicalModels(): ModelMetadata[] {
  return Object.values(modelsCatalog.models);
}

export function isModelNew(modelId: string, asOf: Date): boolean {
  const newUntil = getModelMetadataById(modelId)?.newUntil;
  if (!newUntil) return false;
  const day = toIsoDay(asOf);
  return day !== null && day <= newUntil;
}

export function listPickerRecommendedModelIds(): string[] {
  return Object.values(modelsCatalog.models)
    .filter((model) => model.pickerRecommended === true)
    .map((model) => model.id);
}

export function getModels(options: ModelQueryOptions = {}): ModelMetadata[] {
  return listCanonicalModels().filter((model) => matchesModelQueryOptions(model, options));
}

export function getModelAvailability(model: ModelMetadata): ModelAvailability {
  if (isPastDeprecationDate(model)) return 'unavailable';
  return model.availability ?? 'live';
}

export function isModelLive(model: ModelMetadata): boolean {
  return getModelAvailability(model) === 'live';
}

export type ExecutableImageModel = ModelMetadata & {
  modelType: 'image';
  imageApi: NonNullable<ModelMetadata['imageApi']>;
};

const GENERATED_IMAGE_MIME_TYPES = new Set<NonNullable<ModelMetadata['imageOutputMimeType']>>([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export function isExecutableImageModel(
  model: ModelMetadata | null | undefined,
): model is ExecutableImageModel {
  return Boolean(
    model &&
    model.modelType === 'image' &&
    model.capabilities?.imageGen === true &&
    model.deprecated !== true &&
    model.status !== 'deprecated' &&
    isModelLive(model) &&
    model.imageApi &&
    (model.imageApi !== 'gemini' ||
      (model.imageOutputMimeType && GENERATED_IMAGE_MIME_TYPES.has(model.imageOutputMimeType))),
  );
}

export type ExecutableVideoModel = ModelMetadata & {
  modelType: 'video';
};

export function isExecutableVideoModel(
  model: ModelMetadata | null | undefined,
): model is ExecutableVideoModel {
  return Boolean(
    model &&
    model.modelType === 'video' &&
    model.capabilities?.videoGen === true &&
    model.deprecated !== true &&
    model.status !== 'deprecated' &&
    isModelLive(model) &&
    ((model.videoGeneration?.durationSecs.length ?? 0) > 0 ||
      model.videoPerSecondCost !== undefined ||
      Object.keys(model.videoPerSecondCostByResolution ?? {}).length > 0),
  );
}

export interface VideoAspectOption {
  id: string;
  label: string;
}

export interface VideoQualityOption {
  id: string;
  label: string;
  durationSecs?: number[];
}

const VIDEO_ASPECT_ORDER = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'];
const VIDEO_QUALITY_ORDER = ['480p', '720p', '1080p', '4k'];

const VIDEO_ASPECT_LABELS: Record<string, string> = {
  '16:9': 'Landscape 16:9',
  '9:16': 'Portrait 9:16',
  '1:1': 'Square 1:1',
  '4:3': 'Classic 4:3',
  '3:4': 'Tall 3:4',
  '21:9': 'Cinematic 21:9',
};

const VIDEO_QUALITY_LABELS: Record<string, string> = {
  '480p': '480p',
  '720p': '720p',
  '1080p': '1080p',
  '4k': '4K',
};

function sortByKnownOrder(order: string[], values: string[]): string[] {
  return [...values].sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    return (ia === -1 ? order.length : ia) - (ib === -1 ? order.length : ib);
  });
}

function videoOutputSizesFor(modelId?: string): VideoGenerationOutputSize[] {
  if (!modelId) return [];
  return getModelMetadataById(modelId)?.videoGeneration?.outputSizes ?? [];
}

export function getVideoAspectOptionsForModel(modelId?: string): VideoAspectOption[] {
  const unique = [...new Set(videoOutputSizesFor(modelId).map((size) => size.aspectRatio))];
  return sortByKnownOrder(VIDEO_ASPECT_ORDER, unique).map((id) => ({
    id,
    label: VIDEO_ASPECT_LABELS[id] ?? id,
  }));
}

export function getVideoQualityOptionsForModel(
  modelId?: string,
  aspectRatio?: string,
): VideoQualityOption[] {
  const sizes = videoOutputSizesFor(modelId);
  const matching = aspectRatio ? sizes.filter((size) => size.aspectRatio === aspectRatio) : sizes;
  const seen = new Map<string, VideoQualityOption>();
  for (const size of matching) {
    if (seen.has(size.resolution)) continue;
    seen.set(size.resolution, {
      id: size.resolution,
      label: VIDEO_QUALITY_LABELS[size.resolution] ?? size.resolution,
      ...(size.durationSecs ? { durationSecs: size.durationSecs } : {}),
    });
  }
  return sortByKnownOrder(VIDEO_QUALITY_ORDER, [...seen.keys()]).map((id) => seen.get(id)!);
}

export function getVideoDurationOptionsForModel(
  modelId?: string,
  quality?: VideoQualityOption,
): number[] {
  const durations =
    quality?.durationSecs ??
    (modelId ? getModelMetadataById(modelId)?.videoGeneration?.durationSecs : undefined) ??
    [];
  return [...new Set(durations)].sort((a, b) => a - b);
}

export function isVideoOutputSupported(
  modelId: string | undefined,
  aspectRatio: string,
  resolution: string,
): boolean {
  return videoOutputSizesFor(modelId).some(
    (size) => size.aspectRatio === aspectRatio && size.resolution === resolution,
  );
}

export interface ImageAspectOption {
  id: string;
  label: string;
}

const IMAGE_ASPECT_RATIOS_BY_IMAGE_API: Record<
  NonNullable<ModelMetadata['imageApi']>,
  readonly string[]
> = {
  // Only the ratios every Gemini image model's table lists; a model with more records them itself.
  gemini: ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'],
  imagen: ['1:1', '3:4', '4:3', '9:16', '16:9'],
  openai: ['1:1', '2:3', '3:2'],
  stability: ['1:1', '2:3', '3:2', '4:5', '5:4', '9:16', '16:9', '21:9', '9:21'],
};

const IMAGE_ASPECT_ORDER = [
  '1:1',
  '16:9',
  '9:16',
  '4:3',
  '3:4',
  '3:2',
  '2:3',
  '5:4',
  '4:5',
  '21:9',
  '9:21',
  '4:1',
  '1:4',
  '8:1',
  '1:8',
];

const IMAGE_ASPECT_LABELS: Record<string, string> = {
  '1:1': 'Square 1:1',
  '16:9': 'Landscape 16:9',
  '9:16': 'Portrait 9:16',
  '4:3': 'Classic 4:3',
  '3:4': 'Tall 3:4',
  '3:2': 'Photo 3:2',
  '2:3': 'Portrait 2:3',
  '5:4': 'Wide 5:4',
  '4:5': 'Social 4:5',
  '21:9': 'Cinematic 21:9',
  '9:21': 'Tall 9:21',
  '4:1': 'Banner 4:1',
  '1:4': 'Column 1:4',
  '8:1': 'Ultra-wide 8:1',
  '1:8': 'Ultra-tall 1:8',
};

/**
 * The output shapes one image model takes: the ratios its catalog entry records,
 * else its image API's common list. The picker and the image route both read this.
 */
export function getImageAspectRatiosForModel(
  model: Pick<ModelMetadata, 'imageApi' | 'imageAspectRatios'> | null | undefined,
): readonly string[] {
  if (!model?.imageApi) return [];
  return model.imageAspectRatios ?? IMAGE_ASPECT_RATIOS_BY_IMAGE_API[model.imageApi] ?? [];
}

export function getImageAspectOptionsForModel(modelId?: string): ImageAspectOption[] {
  if (!modelId) return [];
  const supported = getImageAspectRatiosForModel(getModelMetadataById(modelId));
  return sortByKnownOrder(IMAGE_ASPECT_ORDER, [...supported]).map((id) => ({
    id,
    label: IMAGE_ASPECT_LABELS[id] ?? id,
  }));
}

export function isImageAspectSupported(modelId: string | undefined, aspectRatio: string): boolean {
  return getImageAspectOptionsForModel(modelId).some((option) => option.id === aspectRatio);
}

export function resolveVideoGenerationOutputSize(
  model: Pick<ModelMetadata, 'videoGeneration'>,
  resolution: string,
  aspectRatio: string,
): VideoGenerationOutputSize | null {
  return (
    model.videoGeneration?.outputSizes.find(
      (candidate) => candidate.resolution === resolution && candidate.aspectRatio === aspectRatio,
    ) ?? null
  );
}

export function calculateCatalogVideoCostCents(input: {
  model: Pick<ModelMetadata, 'videoGeneration'>;
  resolution: string;
  aspectRatio: string;
  durationSecs: number;
  generateAudio: boolean;
}): number | null {
  const video = input.model.videoGeneration;
  const formula = video?.pricing;
  const output = resolveVideoGenerationOutputSize(input.model, input.resolution, input.aspectRatio);
  if (
    !video ||
    !formula ||
    !output ||
    !video.durationSecs.includes(input.durationSecs) ||
    (input.generateAudio && !video.supportsAudio)
  ) {
    return null;
  }
  const usdPerToken = input.generateAudio
    ? formula.usdPerToken
    : (formula.usdPerTokenWithoutAudio ?? formula.usdPerToken);
  const values = [
    output.width,
    output.height,
    input.durationSecs,
    formula.framesPerSecond,
    formula.pixelsPerToken,
    usdPerToken,
  ];
  if (
    !values.every((value) => Number.isFinite(value) && value > 0) ||
    !Number.isInteger(output.width) ||
    !Number.isInteger(output.height) ||
    !Number.isInteger(formula.framesPerSecond) ||
    !Number.isInteger(formula.pixelsPerToken)
  ) {
    return null;
  }
  const videoTokens =
    (output.width * output.height * input.durationSecs * formula.framesPerSecond) /
    formula.pixelsPerToken;
  return Math.ceil(Number((videoTokens * usdPerToken * 100).toFixed(8)));
}

const MICROUSD_PER_CATALOG_CENT = MICROUSD_PER_USD / CENTS_PER_USD;

export function videoGenerationCostMicrousd(input: {
  model: ModelMetadata;
  resolution: string;
  aspectRatio: string;
  durationSecs: number;
  generateAudio: boolean;
}): number | null {
  const { model, resolution, durationSecs } = input;
  if (model.videoGeneration?.pricing) {
    const cents = calculateCatalogVideoCostCents(input);
    return cents === null ? null : cents * MICROUSD_PER_CATALOG_CENT;
  }
  const byResolution = model.videoPerSecondCostByResolution;
  const perSecond = byResolution
    ? byResolution[resolution as keyof typeof byResolution]
    : model.videoPerSecondCost;
  if (perSecond === undefined || !Number.isFinite(perSecond)) return null;
  return Math.ceil(Number((perSecond * durationSecs * 100).toFixed(8))) * MICROUSD_PER_CATALOG_CENT;
}

export function getModelReasoning(modelId: string | null | undefined): ModelReasoning {
  const meta = getModelMetadataById(modelId);
  return meta?.reasoning ?? { capable: false, control: 'none' };
}

/**
 * Where an effort sits among the efforts above a model's default, for a model
 * that always reasons: `step` of `steps`, the top effort being the last step.
 * Null for a model that can stop reasoning, and for an effort at or below the
 * default, so a caller that waits longer for deeper thinking asks the model's
 * own effort ladder instead of keeping a table of effort names.
 */
export function getLongReasoningEffortStep(
  modelId: string | null | undefined,
  effort: string | null | undefined,
): { step: number; steps: number } | null {
  const reasoning = getModelReasoning(modelId);
  if (!reasoning.capable || reasoning.canDisableThinking !== false) return null;
  const supported = reasoning.supportedEfforts ?? [];
  const engaged = effort ?? reasoning.defaultEffort;
  const defaultIndex = reasoning.defaultEffort ? supported.indexOf(reasoning.defaultEffort) : -1;
  if (!engaged || !isEffort(engaged) || defaultIndex < 0) return null;
  const above = supported.slice(defaultIndex + 1);
  const index = above.indexOf(engaged);
  return index < 0 ? null : { step: index + 1, steps: above.length };
}

export function getModelEffortOptions(modelId: string | null | undefined): readonly Effort[] {
  const reasoning = getModelReasoning(modelId);
  const request = reasoning.request;
  if (!request?.effortPath && !request?.responsesEffortPath) return [];
  return reasoning.supportedEfforts ?? [];
}

const EFFORT_LADDER: readonly Effort[] = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
];

export interface EffortEntitlement {
  allowed: Effort[];
  gated: Effort[];
  cap?: Effort;
}

/**
 * Reasoning effort above a model's default is the same compute escalation that
 * `manualModelSelection` already gates, so tiers without it stay at the default.
 */
export function splitEffortsByEntitlement(
  reasoning: ModelReasoning,
  tier: string | null | undefined,
): EffortEntitlement {
  const supported = reasoning.supportedEfforts ?? [];
  const ungated: EffortEntitlement = { allowed: [...supported], gated: [] };
  if (supported.length === 0 || canAccessManualModelSelection(tier)) return ungated;

  const cap = reasoning.defaultEffort;
  if (!cap) return ungated;
  const capRank = EFFORT_LADDER.indexOf(cap);
  if (capRank < 0) return ungated;

  const allowed = supported.filter((effort) => EFFORT_LADDER.indexOf(effort) <= capRank);
  const gated = supported.filter((effort) => EFFORT_LADDER.indexOf(effort) > capRank);
  if (allowed.length === 0) return ungated;
  return { allowed, gated, cap };
}

/** The picked level, or the next one down the plan and the model allow, or the lowest there is. */
export function clampEffortToEntitlement(
  modelId: string | null | undefined,
  requested: Effort | undefined,
  tier: string | null | undefined,
): Effort | undefined {
  if (!requested) return requested;
  const { allowed } = splitEffortsByEntitlement(getModelReasoning(modelId), tier);
  if (allowed.length === 0 || allowed.includes(requested)) return requested;
  const levels = EFFORT_LADDER.filter((effort) => allowed.includes(effort));
  const ceiling = EFFORT_LADDER.indexOf(requested);
  const within = levels.filter((effort) => EFFORT_LADDER.indexOf(effort) <= ceiling);
  return within[within.length - 1] ?? levels[0];
}

export interface ReasoningDepthIndicator {
  filled: number;
  scale: number;
}

const reasoningDotsScale = (() => {
  let max = 0;
  for (const metadata of Object.values(modelsCatalog.models)) {
    const dots = metadata.reasoningDots;
    if (typeof dots === 'number' && Number.isFinite(dots) && dots > max) max = Math.floor(dots);
  }
  return max;
})();

export function getReasoningDepthIndicator(
  modelId: string | null | undefined,
): ReasoningDepthIndicator | null {
  if (reasoningDotsScale <= 0) return null;
  const dots = getModelMetadataById(modelId)?.reasoningDots;
  if (typeof dots !== 'number' || !Number.isFinite(dots) || dots <= 0) return null;
  return { filled: Math.min(Math.floor(dots), reasoningDotsScale), scale: reasoningDotsScale };
}

export function resolveModelEffort(
  modelId: string | null | undefined,
  requested: string | null | undefined,
): Effort | undefined {
  const options = getModelEffortOptions(modelId);
  if (requested && options.includes(requested as Effort)) return requested as Effort;
  const reasoning = getModelReasoning(modelId);
  return (
    [reasoning.chatDefaultEffort, reasoning.defaultEffort].find(
      (effort): effort is Effort => effort !== undefined && options.includes(effort),
    ) ?? options[0]
  );
}

export function getDisplayModels(): ModelMetadata[] {
  return getManualOverrideModels();
}

export function getSelectableModels(): ModelMetadata[] {
  return getDisplayModels().filter(isModelLive);
}

export function isModelSelectable(modelId: string | null | undefined): boolean {
  const meta = getModelMetadataById(modelId);
  return meta ? isModelLive(meta) : false;
}

function matchesModelQueryOptions(model: ModelMetadata, options: ModelQueryOptions = {}): boolean {
  const { includeDeprecated = false, modelTypes, requireCapabilities } = options;

  if (!includeDeprecated && (model.status === 'deprecated' || isPastDeprecationDate(model))) {
    return false;
  }

  if (modelTypes?.length && !modelTypes.includes(model.modelType)) {
    return false;
  }

  if (requireCapabilities) {
    for (const [capability, required] of Object.entries(requireCapabilities)) {
      if (
        required !== undefined &&
        model.capabilities[capability as keyof ModelCapabilities] !== required
      ) {
        return false;
      }
    }
  }

  return true;
}

function getIndexedModelsForProvider(provider: Provider | string): ModelMetadata[] {
  const providerModelKeys = modelRegistry.providerModelKeys as Record<string, readonly string[]>;
  const modelKeys = providerModelKeys[provider];
  if (!modelKeys) return [];

  return modelKeys.map((modelKey) => {
    const meta = modelsCatalog.models[modelKey];
    if (!meta) {
      throw new Error(`Generated provider index references unknown model: ${modelKey}`);
    }
    return meta;
  });
}

export function getModelsForProvider(
  provider: Provider | string,
  options: ModelQueryOptions = {},
): ModelMetadata[] {
  return getIndexedModelsForProvider(provider).filter((model) =>
    matchesModelQueryOptions(model, options),
  );
}

export function getProviderModelCatalog(provider: Provider | string): readonly ModelInfo[] {
  return getIndexedModelsForProvider(provider).map((meta) => {
    return {
      id: meta.id,
      ...(meta.name !== undefined ? { name: meta.name } : {}),
      provider: meta.provider,
      ...(meta.modelType !== undefined ? { modelType: meta.modelType } : {}),
      ...(meta.contextWindow !== undefined ? { contextWindow: meta.contextWindow } : {}),
      ...(meta.maxOutputTokens !== undefined ? { maxOutputTokens: meta.maxOutputTokens } : {}),
      ...(meta.capabilities ? { capabilities: meta.capabilities } : {}),
      ...(meta.inputCost !== undefined ? { inputCostPerMillion: meta.inputCost } : {}),
      ...(meta.outputCost !== undefined ? { outputCostPerMillion: meta.outputCost } : {}),
    } satisfies ModelInfo;
  });
}

export function getProvidersWithImplementedHarnessFeature(feature: string): string[] {
  const providers = new Set<string>();

  for (const harness of Object.values(modelRegistry.harnesses)) {
    const features = harness.features as Record<
      string,
      { providerSupport: string; implementation: string } | undefined
    >;
    if (features[feature]?.implementation === 'implemented') {
      providers.add(harness.provider);
    }
  }

  return [...providers];
}

export function getModelIdsForProvider(
  provider: Provider | string,
  options: ModelQueryOptions = {},
): string[] {
  return getModelsForProvider(provider, options).map((model) => model.id);
}

export function detectProviderFromModelId(
  modelId: string | null | undefined,
): Provider | string | null {
  const metadata = getModelMetadataById(modelId);
  return metadata?.provider ?? null;
}

export function getModelVariantPartner(modelId: string | null | undefined): string | null {
  const metadata = getModelMetadataById(modelId);
  return normalizeModelId(metadata?.variantPartner);
}

export function getProviderProbeModel(provider: Provider | string): string | null {
  return getTaskModelForProvider(provider, 'fast_completion') ?? getProviderDefaultModel(provider);
}

export function getEconomyFallbackModels(): RuntimeFallbackModel[] {
  return getAllowedModelsForTier('economy')
    .map((modelId) => getModelMetadataById(modelId))
    .filter((model): model is ModelMetadata => {
      if (!model) {
        return false;
      }

      return (
        model.status !== 'deprecated' &&
        ['chat', 'code', 'reasoning', 'multimodal'].includes(model.modelType) &&
        model.capabilities.tools
      );
    })
    .sort(
      (left, right) =>
        left.inputCost + left.outputCost - (right.inputCost + right.outputCost) ||
        (right.contextWindow ?? 0) - (left.contextWindow ?? 0) ||
        left.name.localeCompare(right.name),
    )
    .map((model) => ({
      model: model.id,
      provider: model.provider,
      inputCost: model.inputCost,
      outputCost: model.outputCost,
    }));
}

function describeQualityBand(model: ModelMetadata): string {
  switch (model.qualityTier) {
    case 'best':
      return 'flagship reasoning';
    case 'balanced':
      return 'balanced all-rounder';
    case 'fast':
    default:
      return 'fast, efficient';
  }
}

function formatCoreModelDetail(model: ModelMetadata): string {
  const tierLabel: Record<PickerModelTier, string> = {
    economy: 'Economy',
    balanced: 'Balanced',
    premium: 'Flagship',
  };
  const tier = tierLabel[getPickerModelTier(model.id)];
  const bestFor = model.bestFor.slice(0, 2).join(', ');
  return bestFor ? `${tier}: ${bestFor}` : tier;
}

function toCoreModelOption(model: ModelMetadata): CoreModelOption {
  const providerLabel = providerLabels[model.provider] ?? model.provider;
  return {
    id: model.id,
    label: model.name,
    provider: model.provider,
    providerLabel,
    description: `${providerLabel}, ${describeQualityBand(model)}`,
    detail: formatCoreModelDetail(model),
  };
}

export function getCoreManualModelOptions(): CoreModelOption[] {
  return getManualOverrideModels().map(toCoreModelOption);
}

export const US_ONLY_ROUTING_TIERS: readonly string[] = Object.freeze([
  ...modelRegistry.policies.auto.providerPolicies.usOnly.allowedTiers,
]);

/**
 * Kinds of "default model" requests `getDefaultModelFor` understands.
 *
 * Each kind maps to a tier-aware `RoutingSlot` lookup using the same
 * `TIER_POLICIES` registry the auto-router consults. Use this helper instead
 * of hardcoding concrete model IDs at call sites.
 *
 */
export type DefaultModelKind = 'chat' | 'fast-status' | 'voice' | 'computer-use' | 'reasoning';

const DEFAULT_KIND_SLOT_PREFERENCE: Record<DefaultModelKind, readonly RoutingSlot[]> =
  Object.freeze({
    chat: Object.freeze(['general_balanced_pro', 'general_balanced', 'workhorse_general'] as const),
    'fast-status': Object.freeze(['general_fast', 'workhorse_general'] as const),
    voice: Object.freeze(['voice_transcription'] as const),
    'computer-use': Object.freeze([
      'computer_use_premium',
      'computer_use',
      'workhorse_general',
    ] as const),
    reasoning: Object.freeze([
      'reasoning_premium_pro',
      'reasoning_premium',
      'workhorse_general',
    ] as const),
  });

export function getDefaultModelFor(
  tier: SubscriptionTier | ProductTier | string | null | undefined,
  kind: DefaultModelKind,
): string {
  const accessTier = normalizeSubscriptionAccessTier(tier ?? 'free');
  if (accessTier === 'free' && kind === 'chat') {
    return getRoutingSlotModel('free_workhorse');
  }
  const normalizedTier = normalizeProductTier(tier);
  const policy = getTierPolicy(normalizedTier);
  const preference = DEFAULT_KIND_SLOT_PREFERENCE[kind];
  const allowed = policy.allowedSlots;

  for (const candidate of preference) {
    if (allowed.includes(candidate)) {
      return getRoutingSlotModel(candidate);
    }
  }

  // Final safety net, every tier in TIER_POLICIES allows workhorse_general,
  return getRoutingSlotModel('workhorse_general');
}

export function getPickerModelTier(modelId: string | null | undefined): PickerModelTier {
  const canonicalModelId = normalizeModelId(modelId);
  if (!canonicalModelId) {
    return 'economy';
  }

  if (isModelAllowedForTier(canonicalModelId, 'flagship_additions')) {
    return 'premium';
  }

  if (isModelAllowedForTier(canonicalModelId, 'premium_additions')) {
    return 'balanced';
  }

  if (isModelAllowedForTier(canonicalModelId, 'economy')) {
    return 'economy';
  }

  const qualityTier = getModelMetadataById(canonicalModelId)?.qualityTier;
  if (qualityTier === 'best') {
    return 'premium';
  }
  if (qualityTier === 'balanced') {
    return 'balanced';
  }
  return 'economy';
}

/** A picker's top model tier; its use counts fastest against plan usage. */
export function isFlagshipPickerModel(modelId: string | null | undefined): boolean {
  return getPickerModelTier(modelId) === 'premium';
}

/**
 * The one answer to which models a surface may offer, and the reason a surface
 * must not keep its own. A narrower list silently refuses a model the send
 * path would serve; the tier tables name a subset, so they cannot be it.
 * Surface and plan narrow this downstream, never the other way round.
 */
export function getExecutableModelIds(): string[] {
  return normalizeModelList(
    listChatModels()
      .filter((model) => isModelLive(model) && isManagedTrafficPermitted(model.id))
      .map((model) => model.id),
  );
}

export function getPickerModels(options: PickerModelOptions = {}): PickerModelView[] {
  const {
    includeDeprecated = false,
    includeSearchModels = true,
    allowedProviders,
    modelTypes = ['chat', 'reasoning', 'multimodal', 'search'],
  } = options;

  const allowedProviderSet = allowedProviders ? new Set(allowedProviders) : null;
  const allowedTypes = new Set(
    includeSearchModels ? modelTypes : modelTypes.filter((type) => type !== 'search'),
  );
  const providerOrder = new Map(
    modelsCatalog.providersInOrder.map((providerId, index) => [providerId, index]),
  );
  const tierOrder: Record<PickerModelTier, number> = {
    economy: 0,
    balanced: 1,
    premium: 2,
  };

  return getExecutableModelIds()
    .map((modelId) => getModelMetadataById(modelId))
    .filter((model): model is ModelMetadata => Boolean(model))
    .filter((model) => includeDeprecated || isCurrentModel(model))
    .filter((model) => allowedTypes.has(model.modelType))
    .filter((model) => (allowedProviderSet ? allowedProviderSet.has(model.provider) : true))
    .sort((left, right) => {
      const providerDiff =
        (providerOrder.get(left.provider) ?? Number.MAX_SAFE_INTEGER) -
        (providerOrder.get(right.provider) ?? Number.MAX_SAFE_INTEGER);
      if (providerDiff !== 0) {
        return providerDiff;
      }

      const tierDiff =
        tierOrder[getPickerModelTier(left.id)] - tierOrder[getPickerModelTier(right.id)];
      if (tierDiff !== 0) {
        return tierDiff;
      }

      return left.name.localeCompare(right.name);
    })
    .map((model) => ({
      id: model.id,
      name: model.name,
      provider: model.provider,
      ...(model.contextWindow !== undefined ? { contextWindow: model.contextWindow } : {}),
      maxOutput: model.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
      supportsVision: model.capabilities.vision,
      supportsThinking: model.capabilities.thinking,
      tier: getPickerModelTier(model.id),
      released: model.released ?? null,
    }));
}

interface RegistryRuntimeProfileView {
  trustMode: string;
  status: string;
  allowedHarnessIds: readonly string[];
}

interface RegistryRouteView {
  modelKey: string;
  harnessId: string;
  trustModes: readonly string[];
  availability: string;
  selectable: boolean;
}

export function getPickerModelsForRuntimeProfile(
  runtimeProfileId: string,
  options: PickerModelOptions = {},
): PickerModelView[] {
  const runtimeProfiles = modelRegistry.runtimeProfiles as Record<
    string,
    RegistryRuntimeProfileView
  >;
  const profile = runtimeProfiles[runtimeProfileId];
  if (!profile || profile.status !== 'implemented') return [];

  const allowedHarnessIds = new Set(profile.allowedHarnessIds);
  const admittedModelKeys = new Set(
    (Object.values(modelRegistry.routes) as RegistryRouteView[])
      .filter(
        (route) =>
          route.selectable &&
          route.availability === 'live' &&
          route.trustModes.includes(profile.trustMode) &&
          allowedHarnessIds.has(route.harnessId),
      )
      .map((route) => route.modelKey),
  );

  return getPickerModels(options).filter((model) => admittedModelKeys.has(model.id));
}

export function getModelsForTierAndSurface(
  subscriptionTier: string,
  runtimeProfileId: string,
  options: PickerModelOptions = {},
): PickerModelView[] {
  return getPickerModelsForRuntimeProfile(runtimeProfileId, options).filter((model) =>
    canAccessModelForSubscriptionTier(model.id, subscriptionTier),
  );
}

export function getSurfaceManualModelOptions(runtimeProfileId: string): CoreModelOption[] {
  return getPickerModelsForRuntimeProfile(runtimeProfileId, {
    modelTypes: [...CHAT_MODEL_TYPES],
  })
    .map((model) => getModelMetadataById(model.id))
    .filter((model): model is ModelMetadata => model !== null)
    .map(toCoreModelOption);
}

export function getPlanContextWindowTokens(plan: string | null | undefined): number | null {
  if (!plan) return null;
  const roster = new Set([
    ...getAllowedModelsForTier('economy'),
    ...getAllowedModelsForTier('premium_additions'),
    ...getAllowedModelsForTier('flagship_additions'),
  ]);
  let largest = 0;
  for (const modelId of roster) {
    if (!canAccessModelForSubscriptionTier(modelId, plan)) continue;
    largest = Math.max(largest, getModelMetadataById(modelId)?.contextWindow ?? 0);
  }
  if (largest <= 0) return null;
  // A chat on this plan never grows past its cap, whatever the model's window.
  const cap = largestPlanChatContextCap(getPlanChatContext(plan));
  return typeof cap === 'number' ? Math.min(largest, cap) : largest;
}

export function getModelContextLimits(modelIds?: string[]): Record<string, number> {
  const ids = modelIds?.length ? normalizeModelList(modelIds) : Object.keys(modelsCatalog.models);
  const entries: Array<[string, number]> = [];

  for (const modelId of ids) {
    const metadata = getModelMetadataById(modelId);
    if (!metadata || metadata.contextWindow === undefined) {
      continue;
    }
    entries.push([metadata.id, metadata.contextWindow]);
  }

  return Object.fromEntries(entries);
}

export function getModelCostRates(modelIds?: string[]): Record<string, ModelCostRate> {
  const ids = modelIds?.length ? normalizeModelList(modelIds) : Object.keys(modelsCatalog.models);
  const entries: Array<[string, ModelCostRate]> = [];

  for (const modelId of ids) {
    const metadata = getModelMetadataById(modelId);
    if (!metadata) {
      continue;
    }
    entries.push([
      metadata.id,
      {
        input: metadata.inputCost,
        output: metadata.outputCost,
        provider: metadata.provider,
      },
    ]);
  }

  return Object.fromEntries(entries);
}
