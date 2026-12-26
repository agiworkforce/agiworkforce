import 'server-only';

import { createHash } from 'node:crypto';
import {
  MANAGED_MEDIA_MAX_IMAGES,
  ManagedMediaImageAspectRatioSchema,
  supportsManagedMediaImageEdit,
  type ManagedMediaImageAspectRatio,
  type ManagedMediaImageOperation,
  type ManagedMediaImageProvider,
} from '@agiworkforce/cloud-contracts';
import { getOptionalEnv, requireEnv } from '@shared/utils/env';
import {
  chargeMicrousdForProviderCost,
  getImageAspectRatiosForModel,
  getModelMetadataById,
  getModelsForProvider,
  getProviderDefaultModelId,
  getRoutingSlotModel,
  isExecutableImageModel,
  buildOpenAIImageRequestFields,
  imageQualityForRequest,
  isImageRequestOffered,
  openAIImageProviderCostMicrousd,
  openAIImageUsageCostMicrousd,
  type OpenAIImageUsage,
  MICROUSD_PER_USD,
  type ExecutableImageModel,
  type ModelMetadata,
  resolveFeatureRate,
  type RateCardFeature,
} from '@agiworkforce/types';
import {
  parseRetryAfter,
  type ClassifiedError,
  type ErrorCategory,
} from '@agiworkforce/provider-runtime';
import { providerApiUrl } from '@/lib/server/provider-endpoints';
import { getActiveWorkspaceMediaAssetById } from '@/lib/server/media-assets';
import { holdNamedChatFile } from '@/lib/server/staged-chat-copies';
import { readStoredMedia } from '@/lib/server/media-storage';
import { IMAGE_GENERATION_PROVIDER_DEADLINE_MS } from '@/lib/deadline-policy';
import {
  hasServerProviderKey,
  resolveServerProviderCredentials,
} from '@/lib/services/provider-adapter-service';

export type ImageProvider = ManagedMediaImageProvider;

/**
 * What a provider call cost the company, for settlement. `usage` is priced
 * from the token counts the provider's response reported; `published` from
 * the model's published price for what was actually made.
 */
export interface ImageCallCost {
  providerCostMicrousd: number;
  basis: 'usage' | 'published';
  usage?: OpenAIImageUsage;
}

export interface ImageGenerationResult {
  images: GeneratedImage[];
  model: string;
  cost?: ImageCallCost;
}

export interface GeneratedImage {
  url?: string;
  b64_json?: string;
  contentType?: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface ImageEditContext {
  operation: ManagedMediaImageOperation;
  sourceBytes: Uint8Array;
  maskBytes?: Uint8Array;
  referenceBytes?: Uint8Array[];
  transparentBackground: boolean;
}

function rateCardMicrousd(feature: RateCardFeature): number {
  return resolveFeatureRate(feature).providerCogsMicrousd ?? 0;
}

const OPENAI_IMAGE_ESTIMATE_MICROUSD_BY_QUALITY = {
  medium: rateCardMicrousd('image_generation_openai_medium'),
  high: rateCardMicrousd('image_generation_openai_high'),
} as const;

const FALLBACK_IMAGE_ESTIMATE_MICROUSD_BY_PROVIDER: Record<ImageProvider, number> = {
  openai: OPENAI_IMAGE_ESTIMATE_MICROUSD_BY_QUALITY.high,
  google: rateCardMicrousd('image_generation_google'),
  stability: 0,
};

type ImageApi = NonNullable<ModelMetadata['imageApi']>;

const MAX_IMAGE_RETRY_AFTER_SECONDS = 5 * 60;

export class ImageProviderHttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ImageProviderHttpError';
  }
}

function boundedImageRetryAfterSeconds(response: Response): number | undefined {
  if (response.status !== 429) return undefined;
  const retryAfterSeconds = parseRetryAfter(response.headers);
  if (retryAfterSeconds === undefined) return undefined;
  return Math.min(retryAfterSeconds, MAX_IMAGE_RETRY_AFTER_SECONDS);
}

async function throwImageProviderHttpError(response: Response, fallback: string): Promise<never> {
  const errorData = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  const errorObj = errorData['error'] as Record<string, unknown> | undefined;
  const message = (errorObj?.['message'] as string) || fallback;
  throw new ImageProviderHttpError(
    message,
    response.status,
    boundedImageRetryAfterSeconds(response),
  );
}

const IMAGE_FAILURE_COPY_BY_CATEGORY: Partial<
  Record<ErrorCategory, (providerLabel: string) => string>
> = {
  api_timeout: () =>
    'The image provider did not respond before the request deadline. Please try again.',
  connection: (providerLabel) =>
    `${providerLabel} could not be reached for image generation. Please try again in a moment.`,
  rate_limit: () =>
    'The image generation service is temporarily busy. Please try again in a few moments.',
  safety: () =>
    'Your prompt was flagged by our content safety filters. Please try a different prompt.',
  content_blocked: () =>
    'Your prompt was flagged by our content safety filters. Please try a different prompt.',
  billing_exhausted: () =>
    'There was a billing issue with the image generation service. Please contact support.',
  auth: (providerLabel) =>
    `${providerLabel} rejected this deployment's image generation credentials. Choose a different image model.`,
  invalid_input: (providerLabel) =>
    `${providerLabel} rejected this image request. Adjust the prompt, size or reference image and try again.`,
  media_too_large: (providerLabel) =>
    `${providerLabel} rejected the reference image as too large. Use a smaller image and try again.`,
  invalid_model: () => 'The requested image model is not available for this provider.',
  empty_response: (providerLabel) => `${providerLabel} returned no image. Please try again.`,
  server_error: (providerLabel) =>
    `${providerLabel} image generation failed on the provider side. Try again, or choose a different image model.`,
};

export function describeImageFailure(
  classified: ClassifiedError | undefined,
  providerLabel: string,
): string {
  const copy = classified ? IMAGE_FAILURE_COPY_BY_CATEGORY[classified.category] : undefined;
  return copy
    ? copy(providerLabel)
    : `${providerLabel} could not generate the image. Try again, or choose a different image model.`;
}

/**
 * Whether another attempt on the same reservation can plausibly succeed. A
 * refused prompt, a rejected credential or a model the provider will not serve
 * fails the same way every time, so those settle immediately instead of
 * spending the job's remaining attempts.
 */
const NON_RETRYABLE_IMAGE_CATEGORIES: ReadonlySet<ErrorCategory> = new Set([
  'safety',
  'content_blocked',
  'invalid_input',
  'invalid_model',
  'media_too_large',
  'auth',
  'billing_exhausted',
  'quota_exhausted',
]);

export function isRetryableImageFailure(classified: ClassifiedError | undefined): boolean {
  if (!classified) return true;
  return !NON_RETRYABLE_IMAGE_CATEGORIES.has(classified.category);
}

/**
 * What the provider said, for the failures the classifier does not categorise.
 * A 400 carrying "violates content policy" is a refusal, and both the words the
 * user reads and whether another attempt is worth taking follow from that, not
 * from the HTTP status it arrived under.
 */
export function describeImageFailureFromProviderMessage(
  errorMessage: string,
): { message: string; retryable: boolean } | null {
  if (errorMessage.includes('content policy') || errorMessage.includes('safety')) {
    return {
      message:
        'Your prompt was flagged by our content safety filters. Please try a different prompt.',
      retryable: false,
    };
  }
  if (errorMessage.includes('rate limit') || errorMessage.includes('quota')) {
    return {
      message:
        'The image generation service is temporarily busy. Please try again in a few moments.',
      retryable: true,
    };
  }
  if (errorMessage.includes('billing') || errorMessage.includes('payment')) {
    return {
      message:
        'There was a billing issue with the image generation service. Please contact support.',
      retryable: false,
    };
  }
  if (
    errorMessage.includes('timeout') ||
    errorMessage.includes('ETIMEDOUT') ||
    errorMessage.includes('TimeoutError')
  ) {
    return {
      message: 'The image provider did not respond before the request deadline. Please try again.',
      retryable: true,
    };
  }
  return null;
}

/**
 * The shapes the route takes for one image model, read from the model catalog the picker
 * also reads, so the server accepts exactly what the picker offers for that model.
 */
export function imageAspectRatiosForModel(
  model: Pick<ModelMetadata, 'imageApi' | 'imageAspectRatios'>,
): ReadonlySet<ManagedMediaImageAspectRatio> {
  return new Set(
    getImageAspectRatiosForModel(model).flatMap((ratio) => {
      const parsed = ManagedMediaImageAspectRatioSchema.safeParse(ratio);
      return parsed.success ? [parsed.data] : [];
    }),
  );
}

export function maxImagesPerRequest(imageApi: ImageApi): number {
  return imageApi === 'gemini' ? 1 : MANAGED_MEDIA_MAX_IMAGES;
}

function legacyAspectRatioForSize(size: string, imageApi: ImageApi): ManagedMediaImageAspectRatio {
  const [width = 1024, height = 1024] = size.split('x').map(Number);
  if (width === height) return '1:1';

  if (imageApi === 'openai') return width > height ? '3:2' : '2:3';
  if (imageApi === 'gemini' || imageApi === 'imagen') return width > height ? '16:9' : '9:16';

  const ratio = Math.max(width, height) / Math.min(width, height);
  if (width > height) {
    if (ratio >= 1.7) return '16:9';
    if (ratio >= 1.4) return '3:2';
    return '5:4';
  }
  if (ratio >= 1.7) return '9:16';
  if (ratio >= 1.4) return '2:3';
  return '4:5';
}

const ORIENTATION_NOUN =
  '(?:orientation|oriented|format|mode|layout|aspect|ratio|composition|frame)';
const LANDSCAPE_ORIENTATION = new RegExp(
  `\\b(?:landscape[\\s-]+${ORIENTATION_NOUN}|in\\s+landscape\\b|horizontal[\\s-]+${ORIENTATION_NOUN}|wide\\s*screen|panoramic)`,
  'i',
);
const PORTRAIT_ORIENTATION = new RegExp(
  `\\b(?:portrait[\\s-]+${ORIENTATION_NOUN}|in\\s+portrait\\b|vertical[\\s-]+${ORIENTATION_NOUN}|phone\\s+wallpaper)`,
  'i',
);
const TALL_SUBJECT =
  /\b(?:tall|vertical)\s+(?:[a-z]+\s+)?(?:poster|flyer|banner|wallpaper|story|image|picture|photo|print)\b/i;
const WIDE_SUBJECT =
  /\b(?:wide|horizontal)\s+(?:[a-z]+\s+)?(?:banner|header|poster|image|picture|photo|shot|print)\b|\b(?:web|website|twitter|linkedin|youtube)\s+(?:banner|header|cover|thumbnail)\b/i;
const SQUARE_ORIENTATION = new RegExp(`\\bsquare[\\s-]+${ORIENTATION_NOUN}`, 'i');
const EXPLICIT_RATIO = /\b(\d{1,2})\s*:\s*(\d{1,2})\b/;

const LANDSCAPE_PREFERENCE: readonly ManagedMediaImageAspectRatio[] = ['3:2', '4:3', '16:9'];
const PORTRAIT_PREFERENCE: readonly ManagedMediaImageAspectRatio[] = ['2:3', '3:4', '9:16'];

/**
 * The shape the words of a prompt ask for when the request sets none. Only an
 * orientation phrase counts ("landscape orientation", "in portrait"), never the
 * noun alone, so "a mountain landscape" stays the model's default.
 */
export function aspectRatioFromPrompt(
  model: ExecutableImageModel,
  prompt: string,
): ManagedMediaImageAspectRatio | undefined {
  const supported = imageAspectRatiosForModel(model);
  const ratio = EXPLICIT_RATIO.exec(prompt);
  if (ratio) {
    const named = `${ratio[1]}:${ratio[2]}` as ManagedMediaImageAspectRatio;
    if (supported.has(named)) return named;
  }
  const preference =
    LANDSCAPE_ORIENTATION.test(prompt) || WIDE_SUBJECT.test(prompt)
      ? LANDSCAPE_PREFERENCE
      : PORTRAIT_ORIENTATION.test(prompt) || TALL_SUBJECT.test(prompt)
        ? PORTRAIT_PREFERENCE
        : SQUARE_ORIENTATION.test(prompt)
          ? (['1:1'] as const)
          : null;
  return preference?.find((candidate) => supported.has(candidate));
}

/**
 * A shape the request names, or the model's own choice of shape from the prompt. Only a model
 * whose catalog offers the `auto` size can be given it.
 */
export type ImageAspectChoice = ManagedMediaImageAspectRatio | 'auto';

function modelOffersAutoSize(model: ExecutableImageModel): boolean {
  return Boolean(model.imageGeneration) && isImageRequestOffered(model, { size: 'auto' });
}

export function resolveProviderImageAspectRatio(
  model: ExecutableImageModel,
  explicitAspectRatio: ManagedMediaImageAspectRatio | undefined,
  legacySize: string,
  sizeWasSent = true,
): ImageAspectChoice | null {
  if (!explicitAspectRatio) {
    if (!sizeWasSent && modelOffersAutoSize(model)) return 'auto';
    return legacyAspectRatioForSize(legacySize, model.imageApi);
  }
  return imageAspectRatiosForModel(model).has(explicitAspectRatio) ? explicitAspectRatio : null;
}

function openAIImageSizeForAspectRatio(aspectRatio: ImageAspectChoice): string {
  if (aspectRatio === 'auto') return 'auto';
  if (aspectRatio === '2:3') return '1024x1536';
  if (aspectRatio === '3:2') return '1536x1024';
  return '1024x1024';
}

function resolveRequestedCatalogModel<T extends ModelMetadata>(
  models: readonly T[],
  requestedModelId?: string,
): T | undefined {
  if (!requestedModelId) return undefined;
  const canonicalModelId = getModelMetadataById(requestedModelId)?.id;
  return canonicalModelId ? models.find((model) => model.id === canonicalModelId) : undefined;
}

const GOOGLE_PROVIDER_ID = 'google';
const OPENAI_PROVIDER_ID = 'openai';
const IMAGE_OUTPUT_CAPABILITY = 'imageOutput';

function resolveDeclaredProviderDefault(
  models: ExecutableImageModel[],
  provider: string,
): ExecutableImageModel | null {
  const declared = getProviderDefaultModelId(provider, IMAGE_OUTPUT_CAPABILITY);
  const declaredModel = declared ? models.find((model) => model.id === declared) : undefined;
  if (declaredModel) return declaredModel;
  return models.length === 1 ? (models[0] ?? null) : null;
}

export function resolveGoogleImageModel(requestedModelId?: string): ExecutableImageModel | null {
  const googleImageModels = getModelsForProvider('google', {
    includeDeprecated: false,
    modelTypes: ['image'],
  }).filter(isExecutableImageModel);

  const requested = resolveRequestedCatalogModel(googleImageModels, requestedModelId);
  if (requested) return requested;

  return resolveDeclaredProviderDefault(googleImageModels, GOOGLE_PROVIDER_ID);
}

function resolveOpenAIImageModel(requestedModelId?: string): ExecutableImageModel | null {
  const openaiImageModels = getModelsForProvider('openai', {
    includeDeprecated: false,
    modelTypes: ['image'],
  }).filter(isExecutableImageModel);

  const requested = resolveRequestedCatalogModel(openaiImageModels, requestedModelId);
  if (requested) return requested;

  return resolveDeclaredProviderDefault(openaiImageModels, OPENAI_PROVIDER_ID);
}

export function resolveImageCatalogModel(
  provider: ImageProvider,
  requestedModelId?: string,
): ExecutableImageModel | null {
  const selected =
    provider === 'openai'
      ? resolveOpenAIImageModel(requestedModelId)
      : provider === 'google'
        ? resolveGoogleImageModel(requestedModelId)
        : null;
  if (!selected) return null;
  if (!requestedModelId) return selected;
  return getModelMetadataById(requestedModelId)?.id === selected.id ? selected : null;
}

export function resolveImageProviderFromCatalogModel(modelId: string): ImageProvider | null {
  const model = getModelMetadataById(modelId);
  if (!isExecutableImageModel(model)) return null;

  switch (model.imageApi) {
    case 'gemini':
    case 'imagen':
      return 'google';
    case 'openai':
      return 'openai';
    default:
      return null;
  }
}

export function imageProviderCostMicrousd(
  provider: ImageProvider,
  imageCount: number,
  quality: string | undefined,
  requestedModelId?: string,
  inputImages = 0,
): number {
  if (provider === 'openai') {
    const model = resolveOpenAIImageModel(requestedModelId);
    if (model?.imageGeneration) {
      // Published per-token pricing and output-token counts: the cost of the offered quality,
      // priced at the dearest offered size, with the input side bounded by the declared allowance.
      const cost = openAIImageProviderCostMicrousd(model, {
        quality: imageQualityForRequest(model, quality),
        n: imageCount,
        inputImages,
      });
      if (cost !== null) return cost;
      throw new Error(`${model.id} has no published cost for the requested quality`);
    }
    const qualityKey = quality === 'hd' ? 'high' : 'medium';
    return OPENAI_IMAGE_ESTIMATE_MICROUSD_BY_QUALITY[qualityKey] * imageCount;
  }

  if (provider === 'google') {
    const perImageUsd = resolveGoogleImageModel(requestedModelId)?.imagePerImageCost;
    if (typeof perImageUsd === 'number' && perImageUsd > 0) {
      return Math.ceil(perImageUsd * MICROUSD_PER_USD) * imageCount;
    }
  }

  return FALLBACK_IMAGE_ESTIMATE_MICROUSD_BY_PROVIDER[provider] * imageCount;
}

export function estimateImageCostMicrousd(
  provider: ImageProvider,
  imageCount: number,
  quality: string | undefined,
  requestedModelId?: string,
  inputImages = 0,
): number {
  return chargeMicrousdForProviderCost(
    imageProviderCostMicrousd(provider, imageCount, quality, requestedModelId, inputImages),
  );
}

/** The catalog name of the image model a chat turn will call when the user did not pick one. */
export function chatImageModelLabel(): string | null {
  return automaticImageModel()?.name ?? null;
}

const IMAGE_PROVIDERS: readonly ImageProvider[] = ['google', 'openai'];

/**
 * The "Automatic" image model: the registry's `image_generation` routing slot
 * when its provider is configured here, otherwise the declared default of the
 * first configured image provider. Routing owns the slot, so this names no
 * vendor preference of its own.
 */
export function automaticImageModel(
  options: { needsEdit?: boolean } = {},
): ExecutableImageModel | null {
  const fits = (model: ExecutableImageModel | null): model is ExecutableImageModel =>
    model !== null && (!options.needsEdit || supportsManagedMediaImageEdit(model.imageApi));
  let slotModelId: string | undefined;
  try {
    slotModelId = getRoutingSlotModel('image_generation');
  } catch {
    slotModelId = undefined;
  }
  const slotProvider = slotModelId ? resolveImageProviderFromCatalogModel(slotModelId) : null;
  if (slotModelId && slotProvider && isProviderAvailable(slotProvider)) {
    const slotModel = resolveImageCatalogModel(slotProvider, slotModelId);
    if (fits(slotModel)) return slotModel;
  }
  for (const provider of IMAGE_PROVIDERS) {
    if (!isProviderAvailable(provider)) continue;
    const model = resolveImageCatalogModel(provider);
    if (fits(model)) return model;
  }
  return null;
}

export function getDefaultProvider(): ImageProvider {
  const model = automaticImageModel();
  const provider = model ? resolveImageProviderFromCatalogModel(model.id) : null;
  if (!provider) throw new Error('No image generation API keys configured');
  return provider;
}

function getApiKey(provider: ImageProvider): string {
  switch (provider) {
    case 'openai':
      return requireEnv('OPENAI_API_KEY');
    case 'google': {
      const key = resolveServerProviderCredentials('google')?.apiKey;
      if (!key) {
        throw new Error('Missing Google credential');
      }
      return key;
    }
    case 'stability':
      throw new Error('The Stability image adapter is not supported');
  }
}

export function isProviderAvailable(provider: ImageProvider): boolean {
  switch (provider) {
    case 'openai':
      return !!getOptionalEnv('OPENAI_API_KEY');
    case 'google':
      return hasServerProviderKey('google');
    case 'stability':
      return false;
  }
}

export async function resolveImageRefBytes(
  ref: { asset_id: string } | { b64_json: string },
  userId: string,
  db?: Parameters<typeof getActiveWorkspaceMediaAssetById>[2],
  organizationId?: string | null,
): Promise<Uint8Array> {
  if ('b64_json' in ref) {
    const base64 = ref.b64_json.includes(',') ? ref.b64_json.split(',').pop()! : ref.b64_json;
    return Uint8Array.from(Buffer.from(base64, 'base64'));
  }

  // Only an asset_id ref reaches the database, so the caller opens a scoped
  // connection only for that branch and inline bytes cost none.
  if (!db || organizationId === undefined) {
    throw new Error('Source image workspace could not be verified. Start a new generation.');
  }
  const asset = await getActiveWorkspaceMediaAssetById(userId, ref.asset_id, db, {
    organizationId,
  });
  if (
    !asset ||
    asset.deletedAt ||
    asset.kind !== 'image' ||
    !asset.mimeType.toLowerCase().startsWith('image/')
  ) {
    throw new Error('Source image not found');
  }

  if (!asset.storagePathname) {
    throw new Error('Source image could not be read');
  }
  if (!(await holdNamedChatFile(db, asset))) throw new Error('Source image not found');
  const object = await readStoredMedia(asset.storagePathname);
  if (!object) throw new Error('Source image could not be read');
  return new Uint8Array(object.data);
}

async function generateWithOpenAIImage(
  prompt: string,
  aspectRatio: ImageAspectChoice,
  quality: string,
  n: number,
  requestedModelId?: string,
  edit?: ImageEditContext,
  transparentBackground = false,
  complexity?: string,
): Promise<ImageGenerationResult> {
  const apiKey = getApiKey('openai');
  const catalogModel = resolveOpenAIImageModel(requestedModelId);
  if (!catalogModel) {
    throw new Error('No active OpenAI image model is configured in the catalog');
  }
  const model = catalogModel.apiModelId ?? catalogModel.id;
  const imageSize = openAIImageSizeForAspectRatio(aspectRatio);
  const imageQuality = imageQualityForRequest(catalogModel, quality);
  const imageCount = Math.min(n, catalogModel.imageGeneration?.agiOffers.maxN ?? 4);

  if (edit) {
    // The fields come from the model's declaration for the edits path, so a field that path does
    // not document is refused before the call instead of sent and billed.
    const fields = buildOpenAIImageRequestFields(catalogModel, 'imageApiEdits', {
      prompt,
      size: imageSize,
      quality: imageQuality,
      n: imageCount,
      ...(complexity ? { complexity } : {}),
      ...(edit.transparentBackground ? { background: 'transparent', outputFormat: 'png' } : {}),
      mask: Boolean(edit.maskBytes),
    });
    const form = new FormData();
    for (const [field, value] of Object.entries(fields)) form.append(field, String(value));
    const references = edit.referenceBytes ?? [];
    const imageField = references.length > 0 ? 'image[]' : 'image';
    form.append(
      imageField,
      new Blob([edit.sourceBytes as BlobPart], { type: 'image/png' }),
      'source.png',
    );
    references.forEach((bytes, index) => {
      form.append(
        imageField,
        new Blob([bytes as BlobPart], { type: 'image/png' }),
        `reference-${index + 1}.png`,
      );
    });
    if (edit.maskBytes) {
      form.append(
        'mask',
        new Blob([edit.maskBytes as BlobPart], { type: 'image/png' }),
        'mask.png',
      );
    }

    const editResponse = await fetch(providerApiUrl('openai', 'images/edits'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(IMAGE_GENERATION_PROVIDER_DEADLINE_MS),
    });

    if (!editResponse.ok) {
      await throwImageProviderHttpError(
        editResponse,
        `OpenAI image edit API error: ${editResponse.status} ${editResponse.statusText}`,
      );
    }

    const editData = (await editResponse.json()) as OpenAIImageResponse;
    const editImages = (editData.data ?? [])
      .map((item) => ({ b64_json: item.b64_json, url: item.url }))
      .filter((item) => item.b64_json || item.url);
    return {
      images: editImages,
      model: `${model}-${edit.operation}`,
      cost: openAIImageCallCost(catalogModel, editData.usage, {
        quality: imageQuality,
        size: imageSize,
        n: editImages.length,
        inputImages: 1 + (edit.referenceBytes?.length ?? 0),
      }),
    };
  }

  const response = await fetch(providerApiUrl('openai', 'images/generations'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(
      buildOpenAIImageRequestFields(catalogModel, 'imageApiGenerations', {
        prompt,
        size: imageSize,
        quality: imageQuality,
        n: imageCount,
        ...(complexity ? { complexity } : {}),
        ...(transparentBackground ? { background: 'transparent', outputFormat: 'png' } : {}),
      }),
    ),
    signal: AbortSignal.timeout(IMAGE_GENERATION_PROVIDER_DEADLINE_MS),
  });

  if (!response.ok) {
    await throwImageProviderHttpError(
      response,
      `OpenAI image API error: ${response.status} ${response.statusText}`,
    );
  }

  const data = (await response.json()) as OpenAIImageResponse;
  const images = (data.data ?? [])
    .map((item) => ({ b64_json: item.b64_json, url: item.url }))
    .filter((item) => item.b64_json || item.url);

  return {
    images,
    model: `${model}-${imageQuality}`,
    cost: openAIImageCallCost(catalogModel, data.usage, {
      quality: imageQuality,
      size: imageSize,
      n: images.length,
      inputImages: 0,
    }),
  };
}

interface OpenAIImageResponse {
  data?: Array<{ b64_json?: string; url?: string }>;
  usage?: {
    input_tokens?: unknown;
    output_tokens?: unknown;
    input_tokens_details?: { text_tokens?: unknown; image_tokens?: unknown };
  };
}

function tokenCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * The call's cost from the usage the response reported, priced at the model's
 * published per-token rates; without usage, the published price of the size
 * actually requested rather than the dearest one the hold assumed.
 */
function openAIImageCallCost(
  model: ExecutableImageModel,
  usage: OpenAIImageResponse['usage'],
  made: { quality: string; size: string; n: number; inputImages: number },
): ImageCallCost | undefined {
  if (!model.imageGeneration || made.n === 0) return undefined;
  const output = tokenCount(usage?.output_tokens);
  const input = tokenCount(usage?.input_tokens);
  if (output !== null && input !== null) {
    const inputImageTokens = tokenCount(usage?.input_tokens_details?.image_tokens) ?? 0;
    const inputTextTokens =
      tokenCount(usage?.input_tokens_details?.text_tokens) ?? Math.max(0, input - inputImageTokens);
    const reported: OpenAIImageUsage = {
      inputTextTokens,
      inputImageTokens,
      outputTokens: output,
    };
    return {
      providerCostMicrousd: openAIImageUsageCostMicrousd(model, reported),
      basis: 'usage',
      usage: reported,
    };
  }
  const published = openAIImageProviderCostMicrousd(model, made);
  return published === null ? undefined : { providerCostMicrousd: published, basis: 'published' };
}

async function generateWithImagen(
  prompt: string,
  aspectRatio: ManagedMediaImageAspectRatio,
  _style: string | undefined,
  n: number,
  catalogModel: ExecutableImageModel,
  negativePrompt?: string,
): Promise<{ images: GeneratedImage[]; model: string }> {
  const apiKey = getApiKey('google');
  const model = catalogModel.apiModelId ?? catalogModel.id;

  if (catalogModel.imageApi === 'gemini') {
    const outputMimeType = catalogModel.imageOutputMimeType;
    if (!outputMimeType) {
      throw new Error('The selected Gemini image model has no catalog output MIME contract');
    }
    return generateWithGeminiImage(apiKey, model, prompt, aspectRatio, n, outputMimeType);
  }

  const response = await fetch(providerApiUrl('google', `models/${model}:predict`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      instances: [
        {
          prompt,
          ...(negativePrompt && { negativePrompt }),
        },
      ],
      parameters: {
        sampleCount: Math.min(n, 4),
        aspectRatio,
      },
    }),
    signal: AbortSignal.timeout(IMAGE_GENERATION_PROVIDER_DEADLINE_MS),
  });

  if (!response.ok) {
    await throwImageProviderHttpError(
      response,
      `Imagen API error: ${response.status} ${response.statusText}`,
    );
  }

  const data = (await response.json()) as { predictions?: Array<{ bytesBase64Encoded?: string }> };

  const images: GeneratedImage[] = [];
  if (data.predictions) {
    for (const prediction of data.predictions) {
      if (prediction.bytesBase64Encoded) {
        images.push({ b64_json: prediction.bytesBase64Encoded });
      }
    }
  }

  return {
    images,
    model,
  };
}

async function generateWithGeminiImage(
  apiKey: string,
  model: string,
  prompt: string,
  aspectRatio: string,
  _n: number,
  outputMimeType: NonNullable<ModelMetadata['imageOutputMimeType']>,
): Promise<{ images: GeneratedImage[]; model: string }> {
  const response = await fetch(providerApiUrl('google', 'interactions'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      model,
      input: prompt,
      response_format: {
        type: 'image',
        mime_type: outputMimeType,
        aspect_ratio: aspectRatio,
        image_size: '1K',
      },
    }),
    signal: AbortSignal.timeout(IMAGE_GENERATION_PROVIDER_DEADLINE_MS),
  });

  if (!response.ok) {
    await throwImageProviderHttpError(
      response,
      `Gemini image API error: ${response.status} ${response.statusText}`,
    );
  }

  const data = (await response.json()) as {
    output_image?: unknown;
    steps?: unknown;
  };

  const candidates: unknown[] = [data.output_image];
  if (Array.isArray(data.steps)) {
    for (const step of data.steps) {
      if (
        step &&
        typeof step === 'object' &&
        (step as { type?: unknown }).type === 'model_output' &&
        Array.isArray((step as { content?: unknown }).content)
      ) {
        candidates.push(...((step as { content: unknown[] }).content ?? []));
      }
    }
  }

  const imagesByDigest = new Map<string, GeneratedImage>();
  let sawUriImage = false;
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') continue;
    const image = candidate as {
      type?: unknown;
      mime_type?: unknown;
      data?: unknown;
      uri?: unknown;
    };
    const isImageBlock = image.type === undefined || image.type === 'image';
    if (!isImageBlock) continue;
    if (image.mime_type !== outputMimeType) {
      throw new Error('Gemini image API returned an image outside the catalog MIME contract');
    }
    if (typeof image.uri === 'string' && image.uri.length > 0) sawUriImage = true;
    if (typeof image.data !== 'string' || image.data.length === 0) continue;

    if (
      image.data.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(image.data)
    ) {
      throw new Error('Gemini image API returned malformed base64 image data');
    }
    const bytes = Buffer.from(image.data, 'base64');
    const canonicalBase64 = bytes.toString('base64');
    if (canonicalBase64 !== image.data || !hasValidGeneratedImageStructure(bytes, outputMimeType)) {
      throw new Error(
        'Gemini image API returned bytes that do not match the catalog MIME contract',
      );
    }

    const digest = createHash('sha256').update(bytes).digest('hex');
    imagesByDigest.set(digest, { b64_json: image.data, contentType: outputMimeType });
  }

  if (imagesByDigest.size === 0) {
    if (sawUriImage) {
      throw new Error(
        'Gemini image API returned a URI without inline image bytes; URI delivery is not supported',
      );
    }
    throw new Error('Gemini image API returned no image data (response may have been text-only)');
  }
  if (imagesByDigest.size !== 1) {
    throw new Error('Gemini image API returned more than the single requested image');
  }

  return { images: [...imagesByDigest.values()], model };
}

const MAX_INLINE_GENERATED_IMAGE_BYTES = 25 * 1024 * 1024;

function hasValidJpegStructure(bytes: Buffer): boolean {
  if (
    bytes.length < 12 ||
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes[bytes.length - 2] !== 0xff ||
    bytes[bytes.length - 1] !== 0xd9
  ) {
    return false;
  }

  let offset = 2;
  let sawFrame = false;
  while (offset < bytes.length - 2) {
    if (bytes[offset] !== 0xff) return false;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset++];
    if (marker === undefined || marker === 0x00 || marker === 0xd8 || marker === 0xd9) return false;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) return false;
    const segmentLength = bytes.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) return false;

    const isStartOfFrame =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isStartOfFrame) {
      if (segmentLength < 8) return false;
      const height = bytes.readUInt16BE(offset + 3);
      const width = bytes.readUInt16BE(offset + 5);
      if (width === 0 || height === 0) return false;
      sawFrame = true;
    }

    if (marker === 0xda) {
      return sawFrame && offset + segmentLength < bytes.length - 2;
    }
    offset += segmentLength;
  }
  return false;
}

function hasValidPngStructure(bytes: Buffer): boolean {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (bytes.length < 45 || !bytes.subarray(0, 8).equals(signature)) return false;

  let offset = 8;
  let sawHeader = false;
  let sawImageData = false;
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.subarray(offset + 4, offset + 8).toString('ascii');
    const end = offset + 12 + length;
    if (end > bytes.length) return false;
    if (!sawHeader) {
      if (type !== 'IHDR' || length !== 13) return false;
      if (bytes.readUInt32BE(offset + 8) === 0 || bytes.readUInt32BE(offset + 12) === 0)
        return false;
      sawHeader = true;
    }
    if (type === 'IDAT' && length > 0) sawImageData = true;
    if (type === 'IEND') return length === 0 && end === bytes.length && sawHeader && sawImageData;
    offset = end;
  }
  return false;
}

function hasValidWebpStructure(bytes: Buffer): boolean {
  if (
    bytes.length < 20 ||
    bytes.subarray(0, 4).toString('ascii') !== 'RIFF' ||
    bytes.subarray(8, 12).toString('ascii') !== 'WEBP' ||
    bytes.readUInt32LE(4) !== bytes.length - 8
  ) {
    return false;
  }
  const chunkType = bytes.subarray(12, 16).toString('ascii');
  const chunkLength = bytes.readUInt32LE(16);
  const paddedLength = chunkLength + (chunkLength % 2);
  return (
    ['VP8 ', 'VP8L', 'VP8X'].includes(chunkType) &&
    chunkLength > 0 &&
    20 + paddedLength <= bytes.length
  );
}

function hasValidGeneratedImageStructure(
  bytes: Buffer,
  mimeType: NonNullable<ModelMetadata['imageOutputMimeType']>,
): boolean {
  if (bytes.length === 0 || bytes.length > MAX_INLINE_GENERATED_IMAGE_BYTES) return false;
  if (mimeType === 'image/jpeg') return hasValidJpegStructure(bytes);
  if (mimeType === 'image/png') return hasValidPngStructure(bytes);
  return hasValidWebpStructure(bytes);
}

export function sha256HexFromBytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function editImagesSha256(
  sourceBytes: Uint8Array,
  referenceBytes: readonly Uint8Array[] = [],
): string {
  if (referenceBytes.length === 0) return sha256HexFromBytes(sourceBytes);
  return createHash('sha256')
    .update([sourceBytes, ...referenceBytes].map(sha256HexFromBytes).join(':'))
    .digest('hex');
}

export async function generateImages(input: {
  provider: ImageProvider;
  prompt: string;
  aspectRatio: ImageAspectChoice;
  quality: string;
  style?: string | undefined;
  negativePrompt?: string | undefined;
  n: number;
  catalogModel: ExecutableImageModel;
  edit?: ImageEditContext | undefined;
  transparentBackground?: boolean;
  complexity?: string | undefined;
}): Promise<ImageGenerationResult> {
  switch (input.provider) {
    case 'openai':
      return generateWithOpenAIImage(
        input.prompt,
        input.aspectRatio,
        input.quality,
        input.n,
        input.catalogModel.id,
        input.edit,
        input.transparentBackground,
        input.complexity,
      );
    case 'google': {
      if (input.aspectRatio === 'auto') {
        throw new Error('The selected image model has no automatic size');
      }
      const result = await generateWithImagen(
        input.prompt,
        input.aspectRatio,
        input.style,
        input.n,
        input.catalogModel,
        input.negativePrompt,
      );
      // Google prices each image it returns at the model's published rate.
      const perImageUsd = input.catalogModel.imagePerImageCost;
      return typeof perImageUsd === 'number' && perImageUsd > 0 && result.images.length > 0
        ? {
            ...result,
            cost: {
              providerCostMicrousd:
                Math.ceil(perImageUsd * MICROUSD_PER_USD) * result.images.length,
              basis: 'published',
            },
          }
        : result;
    }
    case 'stability':
      throw new Error('The Stability image adapter is not supported');
  }
}
