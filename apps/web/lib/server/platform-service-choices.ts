import 'server-only';

import { modelRegistry } from '@agiworkforce/model-registry';
import {
  MICROUSD_PER_CENT,
  findRoutingSlotModel,
  getDefaultAutoRoutingProfile,
  getModelMetadataById,
  imageQualityForRequest,
  openAIImageProviderCostMicrousd,
  resolveEffectiveModelPricing,
  resolveFeatureRate,
  videoGenerationCostMicrousd,
  type ModelMetadata,
  type RateCardFeature,
} from '@agiworkforce/types';

import {
  SERVICE_AUTOMATIC,
  SERVICE_CHAT_CHOICES,
  SERVICE_CHAT_JOBS,
  SERVICE_MEDIA_KEYS,
  SERVICE_SEARCH_PROVIDER_OWN,
  isServiceSettingKey,
  type ServiceChatKey,
  type ServiceMedia,
} from '@/features/admin/lib/platform-service-options';
import { resolveWebCloudModelRoute } from '@/lib/server/managed-cloud-routing/routing-request';
import { hasServerProviderKey } from '@/lib/services/provider-adapter-service';
import { NATIVE_SERVER_TOOL_FEATURES } from '@/lib/web-search/native-search-features';
import { WEB_SEARCH_MODES } from '@/lib/web-search/web-search-modes';

/** One choice of a service as the console shows it: its name, what it costs us, and whether it can run here. */
export interface ServiceChoice {
  value: string;
  name: string;
  /** What one use costs us, in words. Null when no single figure is true for it. */
  cost: string | null;
  /** Null when it can be chosen; otherwise the reason it cannot. */
  unavailable: string | null;
}

const NO_KEY = 'needs a key on this server';
const VIDEO_SAMPLE_SECONDS = 5;
const TOKENS_PER_MILLION = 1_000_000;
const MICROUSD_PER_USD = MICROUSD_PER_CENT * 100;

const { referenceInputTokens, referenceOutputTokens, cachedShareOfInput } =
  modelRegistry.policies.auto.managedRouteCostGuard;

function cents(microusd: number): string {
  const value = microusd / MICROUSD_PER_CENT;
  return `${value.toLocaleString('en-US', { maximumFractionDigits: value < 1 ? 2 : 1 })}¢`;
}

/** What the catalog's reference turn costs at list price: the turn its own cost guard compares routes on. */
function answerCostMicrousd(model: ModelMetadata): number {
  const price = resolveEffectiveModelPricing(model, new Date());
  const cached = referenceInputTokens * cachedShareOfInput;
  const usd =
    ((referenceInputTokens - cached) * price.inputCost +
      cached * (price.cached_input ?? price.inputCost) +
      referenceOutputTokens * price.outputCost) /
    TOKENS_PER_MILLION;
  return usd * MICROUSD_PER_USD;
}

const VIDEO_SAMPLE_RESOLUTION = '720p';

/** What one use of a media model costs us. Null when no figure is published. */
function mediaMicrousd(media: ServiceMedia, model: ModelMetadata): number | null {
  switch (media) {
    case 'image':
      if (model.imagePerImageCost !== undefined) return model.imagePerImageCost * MICROUSD_PER_USD;
      return model.imageGeneration
        ? openAIImageProviderCostMicrousd(model, {
            quality: imageQualityForRequest(model, undefined),
          })
        : null;
    case 'video': {
      const sizes = model.videoGeneration?.outputSizes ?? [];
      const size =
        sizes.find((candidate) => candidate.resolution === VIDEO_SAMPLE_RESOLUTION) ?? sizes[0];
      if (!size) return null;
      const microusd = videoGenerationCostMicrousd({
        model,
        resolution: size.resolution,
        aspectRatio: size.aspectRatio,
        durationSecs: VIDEO_SAMPLE_SECONDS,
        generateAudio: model.videoGeneration?.supportsAudio === true,
      });
      return microusd === null ? null : microusd / VIDEO_SAMPLE_SECONDS;
    }
    case 'transcription':
      return model.audioPerMinuteCost === undefined
        ? rate('transcription_minute')
        : model.audioPerMinuteCost * MICROUSD_PER_USD;
  }
}

const MEDIA_USE = {
  image: 'a picture',
  video: 'a second',
  transcription: 'a minute',
} as const satisfies Record<ServiceMedia, string>;

const KEY_OWNER: Readonly<Record<string, string>> = { open_router: 'openrouter' };

function hasKeyFor(provider: string): boolean {
  return hasServerProviderKey(KEY_OWNER[provider] ?? provider);
}

interface Priced {
  value: string;
  model: ModelMetadata;
  microusd: number | null;
}

/** The usual choice first, then the models from the cheapest to the dearest. */
function modelChoices(
  models: readonly Priced[],
  usual: Omit<Priced, 'value'> | null,
  use: string,
): ServiceChoice[] {
  const cost = (microusd: number | null) =>
    microusd === null ? null : `${cents(microusd)} ${use}`;
  const dearness = ({ microusd }: Priced) => microusd ?? Number.POSITIVE_INFINITY;
  return [
    {
      value: SERVICE_AUTOMATIC,
      name: usual ? `Usual choice, now ${usual.model.name}` : 'Usual choice, no model today',
      cost: usual ? cost(usual.microusd) : null,
      unavailable: null,
    },
    ...[...models]
      .sort((a, b) => dearness(a) - dearness(b))
      .map(({ value, model, microusd }) => ({
        value,
        name: model.name,
        cost: cost(microusd),
        unavailable: hasKeyFor(model.provider) ? null : NO_KEY,
      })),
  ];
}

const PAID_REFERENCE_PLAN = 'premium';

/** What Auto answers with on the first paid plan while nothing is chosen, asked of the resolver itself. */
function usualChatModel(key: ServiceChatKey): ModelMetadata | null {
  const decision = resolveWebCloudModelRoute(
    getDefaultAutoRoutingProfile().id,
    PAID_REFERENCE_PLAN,
    SERVICE_CHAT_JOBS[key][0],
  );
  return decision.status === 'selected' ? (getModelMetadataById(decision.modelKey) ?? null) : null;
}

const MEDIA_SLOT = {
  image: 'image_generation',
  video: 'video_generation',
  transcription: 'voice_transcription',
} as const satisfies Record<ServiceMedia, Parameters<typeof findRoutingSlotModel>[0]>;

function mediaOf(key: string): ServiceMedia | null {
  return (
    (Object.keys(SERVICE_MEDIA_KEYS) as ServiceMedia[]).find(
      (media) => SERVICE_MEDIA_KEYS[media] === key,
    ) ?? null
  );
}

function rate(feature: RateCardFeature): number {
  return resolveFeatureRate(feature).providerCogsMicrousd ?? 0;
}

function providerOwnSearch(): ServiceChoice {
  const rates = Object.values(NATIVE_SERVER_TOOL_FEATURES).flatMap(({ web_search }) =>
    web_search ? [rate(web_search)] : [],
  );
  return {
    value: SERVICE_SEARCH_PROVIDER_OWN,
    name: 'The model company’s own search',
    cost: `${cents(Math.min(...rates))} to ${cents(Math.max(...rates))} a search`,
    unavailable: null,
  };
}

/** Every choice of one service, or null for a setting that is not one. */
export function serviceChoices(key: string, options: readonly string[]): ServiceChoice[] | null {
  if (!isServiceSettingKey(key)) return null;

  const models = (idOf: (value: string) => string | undefined) =>
    options.flatMap((value) => {
      const model = getModelMetadataById(idOf(value));
      return value === SERVICE_AUTOMATIC || !model ? [] : [{ value, model }];
    });

  if (key in SERVICE_CHAT_JOBS) {
    const priced = (model: ModelMetadata) => ({ model, microusd: answerCostMicrousd(model) });
    const usual = usualChatModel(key as ServiceChatKey);
    const chosen = models(
      (value) => SERVICE_CHAT_CHOICES.find((choice) => choice.family === value)?.modelKey,
    );
    return modelChoices(
      chosen.map(({ value, model }) => ({ value, ...priced(model) })),
      usual ? priced(usual) : null,
      'an answer',
    );
  }

  const media = mediaOf(key);
  if (media) {
    const priced = (model: ModelMetadata) => ({ model, microusd: mediaMicrousd(media, model) });
    const usual = getModelMetadataById(findRoutingSlotModel(MEDIA_SLOT[media]));
    return modelChoices(
      models((value) => value).map(({ value, model }) => ({ value, ...priced(model) })),
      usual ? priced(usual) : null,
      MEDIA_USE[media],
    );
  }

  const modes = WEB_SEARCH_MODES.filter((mode) => options.includes(mode.id)).map((mode) => ({
    value: mode.id,
    name: mode.label,
    cost: `${cents(rate(mode.rateCardFeature))} a search`,
    unavailable: process.env[mode.apiKeyEnv]?.trim() ? null : NO_KEY,
  }));
  return options.includes(SERVICE_SEARCH_PROVIDER_OWN) ? [...modes, providerOwnSearch()] : modes;
}
