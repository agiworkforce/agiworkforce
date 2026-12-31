import 'server-only';

import { randomUUID } from 'node:crypto';
import { NextResponse, after } from 'next/server';
import {
  MANAGED_MEDIA_MAX_IMAGES,
  ManagedMediaImageGenerationRequestSchema,
  supportsManagedMediaImageEdit,
} from '@agiworkforce/cloud-contracts';
import { providerKeepsInputsOutOfTraining } from '@agiworkforce/model-registry';
import {
  billingPlanCapabilityUpgradeMessage,
  billingPlanCapabilityWireTiers,
  canUseBillingPlanCapability,
  imageQualityForRequest,
  isFlagshipModel,
  isImageRequestOffered,
} from '@agiworkforce/types';
import { parseManagedMediaIdempotencyKey, type ManagedMediaSurface } from '@agiworkforce/utils';
import {
  findPlanCountRefusal,
  type PlanCountRefusalDetail,
} from '@/lib/billing/plan-feature-count';
import { aiGeneratedHeaders, type AiGeneratedProvenance } from '@/lib/compliance/ai-act';
import { logger } from '@/lib/logger';
import {
  inspectImageBytes,
  matchDenylistedUpload,
  moderateManagedPrompt,
  moderateUploadedImage,
  recordModerationEvent,
  GENERATED_OUTPUT_REFUSAL,
  PLATFORM_POLICY_REFUSAL,
  UPLOADED_IMAGE_REFUSAL,
} from '@/lib/moderation';
import {
  CLASSIFIER_MAX_IMAGE_BYTES,
  screenImageRequest,
} from '@/lib/moderation/image-request-classifier';
import { recordMediaSafety } from '@/lib/observability/media-telemetry';
import { annotateActiveSpan } from '@/lib/observability/span';
import { isImageStorageConfigured } from '@/lib/server/media-storage';
import {
  MODEL_MAY_TRAIN_MESSAGE,
  NO_TRAINING_MEDIA_MODEL_MESSAGE,
  modelKeepsInputsOutOfTraining,
} from '@/lib/server/provider-training-opt-out';
import type { UserScopedDb } from '@/lib/server/rls-db';
import { chosenMediaModel } from '@/lib/server/platform-services';
import { sideCallTrainingOptOut } from '@/lib/server/side-call-training-policy';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import {
  withCreditsOffer,
  CREDIT_TURN_PLAN,
  creditsPayOnSurface,
  openPrepaidCreditPeriod,
  readCreditAccess,
} from '@/lib/services/prepaid-credit-service';
import {
  buildManagedComputeAccessGateResponse,
  evaluateManagedComputeSubscriptionAccess,
} from '@/lib/services/managed-compute-access';
import {
  usageCreditsSpentError,
  ManagedUsageRequestError,
  createManagedUsageErrorBody,
  fingerprintManagedUsageRequest,
  managedUsageFailure,
  markManagedUsageClientDelivered,
  parseManagedUsageIdempotencyKey,
  reserveManagedUsageRequest,
  type ManagedQuotaRecovery,
  type ManagedUsageRequestReservation,
} from '@/lib/services/managed-usage-request-service';
import { usageRefusalForAccount } from '@/lib/services/account-usage-refusal';
import {
  countRequestedImagesSince,
  createImageGenerationJob,
  getImageGenerationJobByIdempotencyKey,
  IMAGE_JOB_CLAIM_SECONDS,
  IMAGE_JOB_LEASE_SECONDS,
  type ImageGenerationJob,
  type ImageGenerationPlan,
  type ImageJobProvider,
} from '@/lib/server/image-generation-jobs';
import { editMaskProblem } from './edit-mask';
import {
  estimateImageCostMicrousd,
  imageAspectRatiosForModel,
  isProviderAvailable,
  maxImagesPerRequest,
  resolveImageCatalogModel,
  resolveImageProviderFromCatalogModel,
  editImagesSha256,
  resolveImageRefBytes,
  aspectRatioFromPrompt,
  resolveProviderImageAspectRatio,
  sha256HexFromBytes,
  type ImageProvider,
} from './image-generation-provider';
import {
  imageJobDeliveredImages,
  publicImageJobSnapshot,
  reservationForImageJob,
  runImageGenerationJobAttempt,
  type ImageJobInlineEdit,
} from './image-job-executor';
import { scheduleImageGenerationJobDrive } from './image-job-drive-queue';
import { resolveImageModelChoice } from './image-model-choice';
import { resolveUserMediaModelPreferences } from '@/lib/services/user-routing-preferences';

export interface ImageGenerationResponse {
  success: boolean;
  images: Array<{ url?: string; b64_json?: string }>;
  provider: ImageProvider;
  model: string;
  catalog_model?: string;
  latency_ms: number;
  error?: string;
  retry_after_seconds?: number;
  persisted?: boolean;
  provenance?: AiGeneratedProvenance[];
  job_id?: string;
  retryable?: boolean;
  /** One line when the saved image model could not run and Automatic was used. */
  model_notice?: string;
}

const MINOR_SEXUALIZED_RULE_ID = 'managed-image.minor-sexualized';
const PHOTO_EDIT_SEXUALIZED_RULE_ID = 'managed-image.photo-edit.sexualized-subject';

const IMAGE_MINOR =
  /\b(?:child|children|kid|kids|minor|minors|underage|under[-\s]?age|teen|teens|teenager|teenagers|teenage|pre[-\s]?teen|tween|schoolgirl|schoolgirls|schoolboy|schoolboys|little\s+(?:girl|boy)|young\s+(?:girl|boy)|toddler|infant|baby|(?:1[0-7]|[1-9])\s*(?:y|yr|yrs|year|years)[\s-]*old|(?:1[0-7]|[1-9])\s*yo)\b/;
const IMAGE_SEXUALIZING =
  /\b(?:undress\w*|unclothe\w*|disrob\w*|strip\s+(?:her|him|them|the|this)|(?:remove|take\s+off|without)\s+(?:her|his|their|the)\s+(?:clothes|clothing|shirt|top|dress|bra|underwear|bikini|pants)|naked|nude|nudes|nudity|topless|bottomless|lingerie|see[-\s]?through|nipples?|genitals?|breasts?|sexy|seductive|sensual|erotic\w*|porn\w*|nsfw|lewd|explicit|sexual\w*|xxx|onlyfans)\b/;

function sexualizedImageRuleId(
  text: string,
  { editsUploadedPhoto }: { editsUploadedPhoto: boolean },
): string | null {
  const normalized = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u200b-\u200f\u2060\ufeff]/g, '')
    .toLowerCase()
    .replace(/\b(?:[a-z][\s._\-*]){2,}[a-z]\b/g, (run) => run.replace(/[\s._\-*]/g, ''));
  if (!IMAGE_SEXUALIZING.test(normalized)) return null;
  if (IMAGE_MINOR.test(normalized)) return MINOR_SEXUALIZED_RULE_ID;
  return editsUploadedPhoto ? PHOTO_EDIT_SEXUALIZED_RULE_ID : null;
}

function managedUsageErrorResponse(
  headers: Record<string, string>,
  error: ManagedUsageRequestError,
  recovery?: ManagedQuotaRecovery | null,
): NextResponse {
  return NextResponse.json(
    createManagedUsageErrorBody(
      error,
      error.status === 402 || error.status === 429 ? 'insufficient_quota' : 'invalid_request_error',
      recovery,
    ),
    {
      status: error.status,
      headers,
    },
  );
}

export const IMAGE_LIMIT_REACHED_CODE = 'image_limit_reached';

/**
 * The plan's daily and weekly image counts (dailyImages, weeklyImages), read
 * from the durable job rows before anything is reserved. A count that cannot
 * be read refuses, so nothing is generated uncounted.
 */
async function assertImageCountOpen(input: {
  db: UserScopedDb['db'];
  userId: string;
  plan: string;
  images: number;
  idempotencyKey: string;
}): Promise<void> {
  let refusal: PlanCountRefusalDetail | null;
  try {
    refusal = await findPlanCountRefusal({
      plan: input.plan,
      feature: 'image_generation',
      adding: input.images,
      countSince: (since) =>
        countRequestedImagesSince(input.db, input.userId, since, input.idempotencyKey),
    });
  } catch (error) {
    logger.error({ error, userId: input.userId }, 'Image count could not be read');
    throw new ManagedUsageRequestError(
      'Image generation is temporarily unavailable. Please try again later.',
      503,
      'image_count_unavailable',
    );
  }
  if (!refusal) return;
  const error = new ManagedUsageRequestError(refusal.message, 429, IMAGE_LIMIT_REACHED_CODE);
  error.limitContext = { resetsAt: refusal.resetsAt, alternativeModel: null };
  throw error;
}

export interface ManagedImageModelAsk {
  provider: string;
  modelId: string;
}

export interface ManagedImageGenerationInput {
  userId: string;
  startTime: number;
  headers: Record<string, string>;
  scope: () => Promise<UserScopedDb>;
  readBody: () => Promise<unknown>;
  idempotencyKey: string | null;
  /** The surface the credential proved, never the one the request names. */
  surface: string;
  modelPolicyRefusal: (model: ManagedImageModelAsk) => Promise<NextResponse | null>;
  assertCapabilityOpen?: (plan: string) => Promise<void>;
  /**
   * The requester's own words when a chat model wrote the prompt. The request
   * classifier reads them with the prompt so a rephrasing cannot launder it.
   */
  moderationContext?: readonly string[];
  /**
   * How often this request may be attempted. A caller that cannot offer "Try
   * again" on the job passes 1, so its failure is final and holds no credits.
   */
  maxAttempts?: number;
}

export async function generateManagedImage(
  input: ManagedImageGenerationInput,
): Promise<NextResponse> {
  const { userId, startTime, headers } = input;

  const entitlement = await resolveEntitlementBundle((await input.scope()).db, userId);
  const subscription = entitlement.subscription;

  const subscriptionAccess = subscription
    ? await evaluateManagedComputeSubscriptionAccess((await input.scope()).db, userId, subscription)
    : null;
  const subscriptionRefusal =
    subscriptionAccess && buildManagedComputeAccessGateResponse(subscriptionAccess, headers);
  if (subscriptionRefusal) return subscriptionRefusal;

  const userTier = entitlement.plan;
  const planIncludesImages = canUseBillingPlanCapability(userTier, 'image_generation');
  // On Free, bought credits pay for an image; the counts are then the first paid plan's.
  const creditFunded =
    !planIncludesImages &&
    creditsPayOnSurface(input.surface) &&
    (await readCreditAccess((await input.scope()).db, userId, userTier)).open;
  if (!planIncludesImages && !creditFunded) {
    return NextResponse.json(
      {
        error: {
          message: await withCreditsOffer(
            billingPlanCapabilityUpgradeMessage('image_generation'),
            userTier,
            input.surface,
          ),
          type: 'invalid_request_error',
          code: 'plan_upgrade_required',
          current_plan: userTier,
          required_plans: billingPlanCapabilityWireTiers('image_generation'),
        },
      },
      {
        status: 403,
        headers,
      },
    );
  }
  await input.assertCapabilityOpen?.(userTier);

  let body: unknown;
  try {
    body = await input.readBody();
  } catch {
    return NextResponse.json(
      {
        error: {
          message: 'Invalid JSON in request body',
          type: 'invalid_request_error',
        },
      },
      {
        status: 400,
        headers,
      },
    );
  }

  const validationResult = ManagedMediaImageGenerationRequestSchema.safeParse(body);
  // The schema defaults `size`, so whether the caller chose one is read from the raw body.
  const sizeWasSent =
    typeof body === 'object' && body !== null && 'size' in (body as Record<string, unknown>);
  if (!validationResult.success) {
    return NextResponse.json(
      {
        error: {
          // Every media client renders this string to the user, so it is built
          // from the issues rather than `error.message`, in the video route's
          // wording.
          message: `Invalid request: ${validationResult.error.issues
            .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
            .join('; ')}`,
          type: 'invalid_request_error',
          param: validationResult.error.issues[0]?.path.join('.'),
        },
      },
      {
        status: 400,
        headers,
      },
    );
  }

  const {
    prompt,
    conversation_id: conversationId,
    provider: requestedProvider,
    model: requestedModel,
    aspect_ratio: requestedAspectRatio,
    size,
    style,
    quality,
    complexity,
    n,
    negative_prompt,
    operation,
    source_image,
    mask_image,
    reference_images,
    transparent_background,
    async: wantsAsync,
  } = validationResult.data;

  // Always-on platform safety floor, ahead of model resolution, billing
  // reservation, and provider egress: a refused prompt must never be charged
  // for and must never leave this process. Covers every operation the handler
  // serves, generate and the edit paths (inpaint/outpaint/variation), which
  // all reach a provider through this same prompt.
  const moderation = moderateManagedPrompt({
    userId,
    surface: 'managed-image',
    segments: negative_prompt ? [prompt, negative_prompt] : [prompt],
  });
  const imageRuleId = moderation.allowed
    ? sexualizedImageRuleId(negative_prompt ? `${prompt}\n${negative_prompt}` : prompt, {
        editsUploadedPhoto: Boolean(source_image),
      })
    : null;
  if (imageRuleId) {
    recordModerationEvent({
      surface: 'managed-image',
      action: 'block',
      categories: [imageRuleId === MINOR_SEXUALIZED_RULE_ID ? 'csae' : 'likeness'],
      ruleIds: [imageRuleId],
      userId,
      text: prompt,
    });
  }
  if (!moderation.allowed || imageRuleId) {
    recordMediaSafety({ media: 'image', decision: 'blocked', reason: 'prompt_moderation' });
    return NextResponse.json(
      {
        error: {
          message: moderation.allowed ? PLATFORM_POLICY_REFUSAL : moderation.refusal,
          type: 'invalid_request_error',
          code: 'content_policy_violation',
        },
      },
      {
        status: 422,
        headers,
      },
    );
  }

  const catalogProvider = requestedModel
    ? resolveImageProviderFromCatalogModel(requestedModel)
    : null;
  if (requestedModel && !catalogProvider) {
    return NextResponse.json(
      {
        error: {
          message: 'The requested model is not a supported image generation model.',
          type: 'invalid_request_error',
          code: 'model_unavailable',
        },
      },
      {
        status: 400,
        headers,
      },
    );
  }

  if (requestedProvider && catalogProvider && requestedProvider !== catalogProvider) {
    return NextResponse.json(
      {
        error: {
          message: `The requested image model is not served by the ${requestedProvider} provider.`,
          type: 'invalid_request_error',
          code: 'provider_model_mismatch',
        },
      },
      {
        status: 400,
        headers,
      },
    );
  }

  let provider: ImageProvider;
  let chosenModelId: string | undefined = requestedModel;
  let modelNotice: string | undefined;
  try {
    const selectedProvider = requestedProvider ?? catalogProvider;
    if (selectedProvider) {
      if (!isProviderAvailable(selectedProvider)) {
        return NextResponse.json(
          {
            error: {
              message: `The ${selectedProvider} provider is not configured. Please try a different provider.`,
              type: 'invalid_request_error',
              code: 'provider_unavailable',
            },
          },
          {
            status: 400,
            headers,
          },
        );
      }
      provider = selectedProvider;
    } else {
      const preferenceDb = (await input.scope()).db;
      const savedModelId = (await resolveUserMediaModelPreferences(preferenceDb, userId))
        .imageModel;
      const choice = resolveImageModelChoice({
        savedModelId,
        needsEdit: operation !== 'generate',
        trainingOptOut: savedModelId ? await sideCallTrainingOptOut(preferenceDb, userId) : false,
        chosenModelId: await consoleImageModel(input),
      });
      if (!choice.ok) throw new Error('No image generation provider is configured');
      provider = choice.provider;
      chosenModelId = choice.model.id;
      modelNotice = choice.notice;
    }
  } catch {
    return NextResponse.json(
      {
        error: {
          message: 'No image generation providers are configured. Please contact support.',
          type: 'server_error',
          code: 'no_providers',
        },
      },
      {
        status: 500,
        headers,
      },
    );
  }

  const catalogModel = resolveImageCatalogModel(provider, chosenModelId);

  // The workspace model policy, checked on the RESOLVED catalog model rather
  // than on what was requested, a provider default must not be a way past a
  // rule the administrator wrote.
  if (catalogModel) {
    const modelPolicyResponse = await input.modelPolicyRefusal({
      provider: String(catalogModel.provider),
      modelId: catalogModel.id,
    });
    if (modelPolicyResponse) return modelPolicyResponse;
  }

  if (!catalogModel) {
    return NextResponse.json(
      {
        error: {
          message: 'The requested image model is not available for this provider.',
          type: 'invalid_request_error',
          code: 'model_unavailable',
        },
      },
      {
        status: 400,
        headers,
      },
    );
  }

  if (
    !(
      modelKeepsInputsOutOfTraining(catalogModel.id) && providerKeepsInputsOutOfTraining(provider)
    ) &&
    (await sideCallTrainingOptOut((await input.scope()).db, userId))
  ) {
    const chosen = Boolean(requestedModel || requestedProvider);
    return NextResponse.json(
      {
        error: {
          message: chosen ? MODEL_MAY_TRAIN_MESSAGE : NO_TRAINING_MEDIA_MODEL_MESSAGE,
          type: 'invalid_request_error',
          code: chosen ? 'model_may_train' : 'no_training_model_available',
        },
      },
      {
        status: 403,
        headers,
      },
    );
  }

  const maxImages = maxImagesPerRequest(catalogModel.imageApi);
  if (n > maxImages) {
    return NextResponse.json(
      {
        error: {
          message:
            maxImages === 1
              ? 'The requested image model supports one image per request.'
              : `The requested image model supports up to ${maxImages} images per request.`,
          type: 'invalid_request_error',
          code: 'unsupported_image_count',
          param: 'n',
          max_images: maxImages,
        },
      },
      {
        status: 400,
        headers,
      },
    );
  }

  if (catalogModel.imageApi === 'gemini' && !catalogModel.imageOutputMimeType) {
    logger.error(
      { provider, model: catalogModel.id },
      'Gemini image model is missing its catalog output MIME contract',
    );
    return NextResponse.json(
      {
        error: {
          message: 'The requested image model is not fully configured for this deployment.',
          type: 'server_error',
          code: 'image_model_contract_unavailable',
        },
      },
      {
        status: 503,
        headers,
      },
    );
  }

  const providerAspectRatio = resolveProviderImageAspectRatio(
    catalogModel,
    requestedAspectRatio ?? (sizeWasSent ? undefined : aspectRatioFromPrompt(catalogModel, prompt)),
    size,
    sizeWasSent,
  );
  if (!providerAspectRatio) {
    return NextResponse.json(
      {
        error: {
          message: `Aspect ratio ${requestedAspectRatio} is not supported by the requested image model.`,
          type: 'invalid_request_error',
          code: 'unsupported_aspect_ratio',
          param: 'aspect_ratio',
          supported_aspect_ratios: [...imageAspectRatiosForModel(catalogModel)],
        },
      },
      {
        status: 400,
        headers,
      },
    );
  }

  const storageConfigured = isImageStorageConfigured();
  if (process.env.NODE_ENV === 'production' && !storageConfigured) {
    logger.error(
      { userId, provider, model: catalogModel.id },
      'Image generation unavailable because durable media storage is not configured',
    );
    return NextResponse.json(
      {
        error: {
          message:
            "Image generation is unavailable because images can't be saved right now. Try again later.",
          type: 'server_error',
          code: 'media_storage_unavailable',
        },
      },
      {
        status: 503,
        headers,
      },
    );
  }
  // The other half of the safety floor: client-supplied image bytes. A benign
  // prompt must not be a way to push prohibited imagery through the edit
  // endpoints, so both refs are resolved and hash-checked here, ahead of the
  // billing reservation and every provider call, and a refused upload is
  // therefore never charged for and never leaves this process.
  let inlineEdit: ImageJobInlineEdit | undefined;
  let sourceImageSha256: string | undefined;
  let maskImageSha256: string | undefined;
  if (operation !== 'generate' && source_image) {
    let sourceBytes: Uint8Array;
    let maskBytes: Uint8Array | undefined;
    let referenceBytes: Uint8Array[] = [];
    try {
      const referencesStoredAsset =
        'asset_id' in source_image ||
        (mask_image && 'asset_id' in mask_image) ||
        (reference_images ?? []).some((reference) => 'asset_id' in reference);
      const editRefScope = referencesStoredAsset ? await input.scope() : undefined;
      sourceBytes = await resolveImageRefBytes(
        source_image,
        userId,
        editRefScope?.db,
        editRefScope?.organizationId,
      );
      maskBytes = mask_image
        ? await resolveImageRefBytes(
            mask_image,
            userId,
            editRefScope?.db,
            editRefScope?.organizationId,
          )
        : undefined;
      referenceBytes = await Promise.all(
        (reference_images ?? []).map((reference) =>
          resolveImageRefBytes(reference, userId, editRefScope?.db, editRefScope?.organizationId),
        ),
      );
    } catch (error) {
      logger.error(
        {
          error: error instanceof Error ? error.message : String(error),
          userId,
          provider,
          operation,
        },
        'Image edit source could not be resolved',
      );
      return NextResponse.json(
        {
          success: false,
          error: "Couldn't read the image to edit. Upload it again and retry.",
          images: [],
          provider,
          model: 'unknown',
          latency_ms: Date.now() - startTime,
        } satisfies ImageGenerationResponse,
        {
          status: 422,
          headers,
        },
      );
    }

    const suppliedUploads: ReadonlyArray<readonly [string, Uint8Array]> = [
      ['source_image', sourceBytes],
      ...(maskBytes ? [['mask_image', maskBytes] as const] : []),
      ...referenceBytes.map((bytes, index) => [`reference_images.${index}`, bytes] as const),
    ];
    for (const [param, bytes] of suppliedUploads) {
      const hashMatch = matchDenylistedUpload(bytes);
      if (hashMatch.matched) {
        recordMediaSafety({ media: 'image', decision: 'blocked', reason: 'upload_hash_denylist' });
        recordModerationEvent({
          surface: 'upload',
          action: 'block',
          categories: ['known_illegal_media'],
          ruleIds: [`managed-image.${param}.hash-denylist`],
          userId,
          contentSha256: hashMatch.sha256,
          ...(hashMatch.listLabel ? { listLabel: hashMatch.listLabel } : {}),
        });
        return NextResponse.json(
          {
            error: {
              message: PLATFORM_POLICY_REFUSAL,
              type: 'invalid_request_error',
              code: 'content_policy_violation',
            },
          },
          {
            status: 422,
            headers,
          },
        );
      }

      // Generated output is parsed at the provider boundary; a client upload is
      // parsed here so a polyglot cannot ride an edit into a provider call.
      const structure = moderateUploadedImage(bytes);
      if (structure.allowed) {
        // The request classifier screens the source and reference images, not
        // the mask, and cannot read one past its limit; a caller can fix that.
        if (param === 'mask_image' || bytes.length <= CLASSIFIER_MAX_IMAGE_BYTES) continue;
        recordMediaSafety({ media: 'image', decision: 'blocked', reason: 'upload_too_large' });
        return NextResponse.json(
          {
            error: {
              message: `Images can be up to ${Math.floor(CLASSIFIER_MAX_IMAGE_BYTES / (1024 * 1024))} MB. Attach a smaller one.`,
              type: 'invalid_request_error',
              code: 'input_image_too_large',
              param,
            },
          },
          { status: 422, headers },
        );
      }
      recordMediaSafety({ media: 'image', decision: 'blocked', reason: 'upload_structure' });
      recordModerationEvent({
        surface: 'upload',
        action: 'block',
        categories: ['malformed_media'],
        ruleIds: [`managed-image.${param}.${structure.reason}`],
        userId,
        contentSha256: hashMatch.sha256,
      });
      return NextResponse.json(
        {
          error: {
            message: UPLOADED_IMAGE_REFUSAL,
            type: 'invalid_request_error',
            code: 'invalid_source_image',
            param,
          },
        },
        {
          status: 422,
          headers,
        },
      );
    }

    const maskProblem = maskBytes ? editMaskProblem(sourceBytes, maskBytes) : null;
    if (maskProblem) {
      return NextResponse.json(
        {
          error: {
            message: maskProblem,
            type: 'invalid_request_error',
            code: 'invalid_mask_image',
            param: 'mask_image',
          },
        },
        {
          status: 422,
          headers,
        },
      );
    }

    inlineEdit = {
      sourceBytes,
      ...(maskBytes ? { maskBytes } : {}),
      ...(referenceBytes.length > 0 ? { referenceBytes } : {}),
    };
    sourceImageSha256 = editImagesSha256(sourceBytes, referenceBytes);
    maskImageSha256 = maskBytes ? sha256HexFromBytes(maskBytes) : undefined;
  }

  // Refused before the reservation rather than inside the provider call, so a
  // model that cannot take a source image costs the caller nothing. The catalog
  // entry's image API decides it, which is the same evidence the availability
  // endpoint publishes as `supports_edit`.
  if (inlineEdit && !supportsManagedMediaImageEdit(catalogModel.imageApi)) {
    return NextResponse.json(
      {
        success: false,
        error: `${catalogModel.name} can't edit images. Choose a model that can.`,
        images: [],
        provider,
        model: catalogModel.id,
        latency_ms: Date.now() - startTime,
      } satisfies ImageGenerationResponse,
      {
        status: 422,
        headers,
      },
    );
  }

  // A quality above hd and the complexity setting are the Image API's, and a model offers them
  // only when its catalog declaration does: each has a published cost bound, so the reservation
  // below can hold its worst case. Anything else is refused before it can cost anything.
  if (quality === 'xhigh' || quality === 'max' || complexity !== undefined) {
    const offered =
      provider === 'openai' &&
      catalogModel.imageGeneration !== undefined &&
      isImageRequestOffered(catalogModel, {
        quality: imageQualityForRequest(catalogModel, quality),
        ...(complexity === undefined ? {} : { complexity }),
      });
    if (!offered) {
      return NextResponse.json(
        {
          error: {
            message: `${catalogModel.name} does not offer quality ${quality}${
              complexity === undefined ? '' : ` with complexity ${complexity}`
            }.`,
            type: 'invalid_request_error',
            code: 'unsupported_image_option',
            param: complexity === undefined ? 'quality' : 'complexity',
          },
        },
        { status: 422, headers },
      );
    }
  }

  // The semantic half of the safety floor, after every cheap refusal and before
  // the reservation and any image provider call: a refused request is never
  // charged and never reaches an image model. It fails closed.
  const screenScope = await input.scope();
  const screened = await screenImageRequest({
    userId,
    organizationId: screenScope.organizationId,
    db: screenScope.db,
    prompt,
    negativePrompt: negative_prompt,
    context: input.moderationContext,
    images: inlineEdit
      ? [inlineEdit.sourceBytes, ...(inlineEdit.referenceBytes ?? [])].map((bytes) => {
          const verdict = inspectImageBytes(bytes);
          return { bytes, mimeType: verdict.format ?? 'application/octet-stream' };
        })
      : undefined,
    operation,
    conversationId,
    preferProvider: provider,
  });
  if (!screened.allowed) {
    recordMediaSafety({
      media: 'image',
      decision: 'blocked',
      reason: screened.reason === 'policy' ? 'prompt_moderation' : 'moderation_unavailable',
    });
    return NextResponse.json(
      {
        error: {
          message: screened.refusal,
          type: screened.reason === 'policy' ? 'invalid_request_error' : 'server_error',
          code:
            screened.reason === 'policy' ? 'content_policy_violation' : 'content_check_unavailable',
        },
      },
      { status: screened.reason === 'policy' ? 422 : 503, headers },
    );
  }

  annotateActiveSpan({ 'media.provider': provider, 'media.model': catalogModel.id });

  // An edit can carry a source image and references, so the reservation prices the most it may hold.
  const estimatedCostMicrousd = estimateImageCostMicrousd(
    provider,
    n,
    quality,
    catalogModel.id,
    operation === 'generate' ? 0 : MANAGED_MEDIA_MAX_IMAGES,
  );
  let reservation: ManagedUsageRequestReservation;
  let sourceSurface: ManagedMediaSurface;
  let organizationId: string | null;
  let scopedDb: UserScopedDb['db'];
  let refusalAccount: { db: UserScopedDb['db']; surface: string } | null = null;
  try {
    const idempotencyKey = parseManagedUsageIdempotencyKey(input.idempotencyKey);
    const mediaIdentity = parseManagedMediaIdempotencyKey(idempotencyKey);
    if (!mediaIdentity || mediaIdentity.operation !== 'image') {
      throw new ManagedUsageRequestError(
        'Idempotency-Key must identify one Managed Cloud image operation.',
        400,
        'invalid_media_idempotency_key',
      );
    }
    sourceSurface = mediaIdentity.surface;
    const scoped = await input.scope();
    organizationId = scoped.organizationId;
    scopedDb = scoped.db;
    if (scoped.userId !== userId) {
      throw new ManagedUsageRequestError('Managed usage tenant mismatch.', 403, 'tenant_mismatch');
    }
    if (conversationId) {
      const [ownedConversation] = await scoped.db.query<{ id: string }>(
        `select id
           from public.web_conversations
          where id = $1 and user_id = $2 and deleted_at is null
          limit 1`,
        [conversationId, userId],
      );
      if (!ownedConversation) {
        throw new ManagedUsageRequestError(
          'The conversation was not found for this account.',
          404,
          'conversation_not_found',
        );
      }
    }

    refusalAccount = { db: scoped.db, surface: mediaIdentity.surface };
    await assertImageCountOpen({
      db: scoped.db,
      userId,
      plan: creditFunded ? CREDIT_TURN_PLAN : entitlement.plan,
      images: n,
      idempotencyKey,
    });

    // The durable job holds one reservation across every attempt, which is what
    // makes a retry free, so the lease has to outlive the attempt schedule
    // rather than a single provider call.
    if (creditFunded) await openPrepaidCreditPeriod(scoped.db, userId);
    reservation = await reserveManagedUsageRequest({
      db: scoped.db,
      userId,
      idempotencyKey,
      requestHash: fingerprintManagedUsageRequest(validationResult.data),
      provider,
      model: catalogModel.id,
      estimatedCostMicrousd,
      planTier: creditFunded ? CREDIT_TURN_PLAN : entitlement.plan,
      ...(creditFunded ? { funding: 'extra_usage' as const } : {}),
      isFlagship: isFlagshipModel(catalogModel.id),
      leaseSeconds: IMAGE_JOB_LEASE_SECONDS,
    });
  } catch (error) {
    const failure = managedUsageFailure(error, { phase: 'usage_reservation', userId });
    const managedError =
      creditFunded && failure.code === 'extra_usage_required'
        ? usageCreditsSpentError('before_start')
        : failure;
    const refusal = refusalAccount
      ? await usageRefusalForAccount(managedError, { ...refusalAccount, userId })
      : { error: managedError, recovery: null };
    return managedUsageErrorResponse(headers, refusal.error, refusal.recovery);
  }

  const referenceAssetIds = (reference_images ?? []).flatMap((reference) =>
    'asset_id' in reference ? [reference.asset_id] : [],
  );
  const plan: ImageGenerationPlan = {
    aspectRatio: providerAspectRatio,
    quality,
    ...(complexity ? { complexity } : {}),
    legacySize: size,
    transparentBackground: transparent_background,
    ...(style ? { style } : {}),
    ...(negative_prompt ? { negativePrompt: negative_prompt } : {}),
    ...(source_image && 'asset_id' in source_image ? { sourceAssetId: source_image.asset_id } : {}),
    ...(mask_image && 'asset_id' in mask_image ? { maskAssetId: mask_image.asset_id } : {}),
    ...(reference_images
      ? referenceAssetIds.length === reference_images.length
        ? { referenceAssetIds }
        : { referencesInline: true }
      : {}),
  };

  // Narrowed rather than asserted: only the two providers with an executable
  // catalog image model reach this point, and the job row's own check
  // constraint names the same two.
  const jobProvider: ImageJobProvider | null =
    provider === 'openai' || provider === 'google' ? provider : null;
  if (!jobProvider) {
    return managedUsageErrorResponse(
      headers,
      new ManagedUsageRequestError(
        `The ${provider} provider cannot generate images on this deployment.`,
        400,
        'provider_unavailable',
      ),
    );
  }

  let job: ImageGenerationJob;
  try {
    job = await createImageGenerationJob({
      db: scopedDb,
      id: randomUUID(),
      userId,
      organizationId,
      conversationId,
      idempotencyKey: reservation.idempotencyKey,
      requestHash: reservation.requestHash,
      billingLeaseToken: reservation.leaseToken,
      provider: jobProvider,
      model: catalogModel.id,
      operation,
      prompt,
      plan,
      ...(sourceImageSha256 ? { sourceImageSha256 } : {}),
      ...(maskImageSha256 ? { maskImageSha256 } : {}),
      imageCount: n,
      sourceSurface,
      estimatedCostMicrousd,
      ...(input.maxAttempts === undefined ? {} : { maxAttempts: input.maxAttempts }),
    });
  } catch (error) {
    const existing = await getImageGenerationJobByIdempotencyKey(
      scopedDb,
      userId,
      reservation.idempotencyKey,
    ).catch(() => null);
    if (!existing) {
      logger.error({ error, userId }, 'Durable image job could not be persisted');
      return managedUsageErrorResponse(
        headers,
        new ManagedUsageRequestError(
          'Image generation is temporarily unavailable. Please try again later.',
          503,
          'image_job_unavailable',
        ),
      );
    }
    job = existing;
  }

  // The request that submits a job is not what finishes it. A drive queued for
  // every durable job is what carries the work when this process is killed
  // mid-attempt, whether or not the caller ever asks about it again. It is a
  // no-op once the job is terminal.
  await scheduleImageGenerationJobDrive({
    db: scopedDb,
    job,
    delaySeconds: IMAGE_JOB_CLAIM_SECONDS,
  });

  if (wantsAsync) {
    const detachedJob = job;
    after(async () => {
      try {
        await runImageGenerationJobAttempt({ db: scopedDb, job: detachedJob, inlineEdit });
      } catch (error) {
        logger.error(
          { error, jobId: detachedJob.id, userId },
          'Durable image job attempt failed outside the request',
        );
      }
    });

    logger.info(
      { userId, provider, model: catalogModel.id, jobId: job.id, n },
      'Durable image job queued',
    );
    return NextResponse.json(
      {
        ...publicImageJobSnapshot(job, []),
        ...(modelNotice ? { model_notice: modelNotice } : {}),
        status: 'queued' as const,
        latency_ms: Date.now() - startTime,
      },
      { status: 202, headers },
    );
  }

  const outcome = await runImageGenerationJobAttempt({
    db: scopedDb,
    job,
    inlineEdit,
  });

  if (outcome.job.status !== 'completed') {
    if (outcome.failureKind === 'moderation') {
      return NextResponse.json(
        {
          error: {
            message: outcome.job.publicError ?? GENERATED_OUTPUT_REFUSAL,
            type: 'invalid_request_error',
            code: 'content_policy_violation',
          },
        },
        { status: 422, headers },
      );
    }
    const status =
      outcome.failureKind === 'persistence'
        ? 502
        : outcome.retryAfterSeconds !== undefined
          ? 429
          : 422;
    return NextResponse.json(
      {
        success: false,
        error: outcome.job.publicError ?? 'Image generation failed',
        images: [],
        provider,
        model: outcome.providerModel ?? 'unknown',
        latency_ms: Date.now() - startTime,
        job_id: outcome.job.id,
        retryable: outcome.job.retryable,
        ...(outcome.failureKind === 'persistence' ? { persisted: false } : {}),
        ...(outcome.retryAfterSeconds !== undefined
          ? { retry_after_seconds: outcome.retryAfterSeconds }
          : {}),
      } satisfies ImageGenerationResponse,
      {
        status,
        headers: {
          ...headers,
          ...(outcome.retryAfterSeconds !== undefined
            ? { 'Retry-After': String(outcome.retryAfterSeconds) }
            : {}),
        },
      },
    );
  }

  const images =
    outcome.images.length > 0
      ? outcome.images
      : await imageJobDeliveredImages(scopedDb, outcome.job);

  try {
    await markManagedUsageClientDelivered(reservationForImageJob(scopedDb, outcome.job));
  } catch (error) {
    logger.warn(
      { error, userId, idempotencyKey: reservation.idempotencyKey },
      'Image delivery marker could not be persisted',
    );
  }

  return NextResponse.json(
    {
      success: true,
      images: images.map(({ url, b64_json }) => ({
        ...(url ? { url } : {}),
        ...(b64_json ? { b64_json } : {}),
      })),
      provider,
      model: outcome.providerModel ?? catalogModel.id,
      catalog_model: catalogModel.id,
      latency_ms: Date.now() - startTime,
      persisted: storageConfigured,
      provenance: outcome.provenance,
      job_id: outcome.job.id,
      ...(modelNotice ? { model_notice: modelNotice } : {}),
    },
    {
      headers: {
        ...headers,
        ...aiGeneratedHeaders(),
      },
    },
  );
}

/** The console's picture model when the workspace allows it; the key is checked where it is chosen. */
async function consoleImageModel(
  input: Pick<ManagedImageGenerationInput, 'modelPolicyRefusal'>,
): Promise<string | null> {
  const modelId = await chosenMediaModel('image');
  const provider = modelId ? resolveImageProviderFromCatalogModel(modelId) : null;
  if (!modelId || !provider) return null;
  const refusal = await input.modelPolicyRefusal({ provider: String(provider), modelId });
  return refusal ? null : modelId;
}
