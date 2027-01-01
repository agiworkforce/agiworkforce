import 'server-only';

import { RUNWAY_API_BASE, RUNWAY_API_VERSION } from '@/lib/server/provider-endpoints';
import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  ManagedMediaVideoGenerationRequestSchema,
  managedMediaVideoInputImageLimit,
  refineManagedMediaVideoImageInputs,
  type ManagedMediaImageRef,
  type ManagedMediaVideoAspectRatio,
  type ManagedMediaVideoProvider,
  type ManagedMediaVideoResolution,
} from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import {
  inspectImageBytes,
  matchDenylistedUpload,
  moderateManagedPrompt,
  recordModerationEvent,
  PLATFORM_POLICY_REFUSAL,
  UPLOADED_IMAGE_REFUSAL,
} from '@/lib/moderation';
import { resolveImageRefBytes } from '@/app/api/media/image/lib/image-generation-provider';
import {
  MEDIA_DIAGNOSTIC_HEADER,
  recordMediaSafety,
  withMediaJobSpan,
} from '@/lib/observability/media-telemetry';
import { annotateActiveSpan } from '@/lib/observability/span';
import { getClerkAuthUser } from '@/lib/api-auth';
import { buildAdultEligibilityGateResponse } from '@/lib/server/adult-eligibility-gate';
import {
  findRoutingSlotModel,
  getModelMetadataById,
  getModels,
  getProviderDefaultModel,
  isExecutableVideoModel,
  isModelLive,
  BILLING_PLAN_CAPABILITY_TIERS,
  canUseBillingPlanCapability,
  calculateCatalogVideoCostCents,
  getBillingPlanPricing,
  resolveVideoGenerationOutputSize,
  type ModelMetadata,
  billingPlanCapabilityWireTiers,
  wirePlanOf,
  isFlagshipModel,
} from '@agiworkforce/types';
import { parseManagedMediaIdempotencyKey } from '@agiworkforce/utils';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import { evaluateManagedComputeSubscriptionAccess } from '@/lib/services/managed-compute-access';
import { managedComputeAccessRefusalStatus } from '@/lib/services/managed-compute-refusal-status';
import { handleCorsPreflightRequest, getCorsHeaders, getSecurityHeaders } from '@/lib/cors';
import {
  buildManagedComputeGateResponse,
  buildOrganizationPolicyGateResponse,
  buildSpendLimitGateResponse,
} from '@/lib/managed-compute-gate';
import { buildManagedRouteGateResponse } from '@/lib/server/managed-cloud-routing/route-gate';
import { authenticatedRequestSurface } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import { assertCapabilityAvailable } from '@/lib/feature-flags/capability-gate';
import { buildFlagSubject } from '@/lib/feature-flags/flag-evaluation-service';
import { getUserScopedDb } from '@/lib/server/rls-db';
import {
  MODEL_MAY_TRAIN_MESSAGE,
  NO_TRAINING_MEDIA_MODEL_MESSAGE,
  modelKeepsInputsOutOfTraining,
} from '@/lib/server/provider-training-opt-out';
import { sideCallTrainingOptOut } from '@/lib/server/side-call-training-policy';
import { isVideoStorageConfigured } from '@/lib/server/media-storage';
import { providerApiUrl } from '@/lib/server/provider-endpoints';
import { isVideoProviderReleaseEnabled } from '@/lib/server/video-provider-release-policy';
import { chosenMediaModel } from '@/lib/server/platform-services';
import { resolveUserMediaModelPreferences } from '@/lib/services/user-routing-preferences';
import {
  CLASSIFIER_MAX_IMAGE_BYTES,
  screenImageRequest,
} from '@/lib/moderation/image-request-classifier';
import {
  hasServerProviderKey,
  resolveServerProviderCredentials,
} from '@/lib/services/provider-adapter-service';
import {
  acquireVideoGenerationAdmission,
  beginVideoProviderSubmission,
  createVideoGenerationJob,
  failVideoGenerationBeforeProviderStart,
  getVideoGenerationJobByIdempotencyKey,
  recordVideoProviderTask,
  releaseVideoGenerationAdmission,
  type VideoGenerationJob,
} from '@/lib/server/video-generation-jobs';
import { VIDEO_GENERATION_ADMISSION_SECONDS } from '@/lib/workflows/video-generation-timing';
import { syncVideoGenerationTranscript } from '@/lib/server/video-generation-transcript';
import {
  failClaimedVideoGenerationJob,
  markClaimedVideoGenerationOutcomeUnknown,
  publicVideoJobStatus,
} from '@/lib/services/video-job-reconciliation-service';
import { normalizeGoogleInteractionId } from '@/lib/services/video-provider-output-service';
import {
  ManagedUsageRequestError,
  createManagedUsageErrorBody,
  finalizeManagedUsageRequest,
  fingerprintManagedUsageRequest,
  parseManagedUsageIdempotencyKey,
  reserveManagedUsageRequest,
  type ManagedQuotaRecovery,
  type ManagedUsageRequestReservation,
} from '@/lib/services/managed-usage-request-service';
import { usageRefusalForAccount } from '@/lib/services/account-usage-refusal';
import { assertTierUnitAllowance } from '@/lib/services/tier-unit-quota-service';
import {
  startVideoGenerationWorkflowExecution,
  startVideoGenerationWorkflowOwner,
  startVideoProviderTaskAttachmentRecovery,
} from '@/lib/workflows/start-video-generation-workflow';
import {
  deliverPendingVideoIncidentAlert,
  deliverVideoSettlementIncidentByReservation,
} from '@/lib/services/video-incident-alert-service';
import {
  OpenRouterVideoSubmissionError,
  OpenRouterVideoSubmissionOutcomeUnknownError,
  submitOpenRouterVideo,
  type OpenRouterVideoInputImages,
} from '@/lib/services/openrouter-video-provider-service';

/**
 * Video Generation API
 * Endpoint: POST /api/media/video/generate
 *
 * Proxies video generation requests to a live catalog-backed provider.
 * Video generation is async - this endpoint creates a task and returns a task_id
 * for polling via GET /api/media/video/status?task_id=xxx.
 */

export const maxDuration = 300;
export const runtime = 'nodejs';

const VIDEO_PLAN_LABELS = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(
  BILLING_PLAN_CAPABILITY_TIERS.video_generation.map((plan) => getBillingPlanPricing(plan).label),
);

type VideoProvider = ManagedMediaVideoProvider;
type VideoResolution = ManagedMediaVideoResolution;
type VideoAspectRatio = ManagedMediaVideoAspectRatio;

interface VideoGenerationResponse {
  success: boolean;
  task_id: string;
  /**
   * Every candidate this request created, `task_id` first. A caller that asked
   * for one gets a single-entry list and can keep reading `task_id` alone.
   */
  task_ids?: string[];
  status: 'queued' | 'processing' | 'completed' | 'failed';
  provider: VideoProvider;
  model: string;
  estimated_duration_secs: number;
  video_url?: string;
  error?: string;
  /** One line when the saved video model could not run and Automatic was used. */
  model_notice?: string;
}

type VideoCatalogModel = ModelMetadata;

const VideoGenerationRouteRequestSchema = ManagedMediaVideoGenerationRequestSchema.extend({
  conversation_id: z.string().uuid().optional(),
  assistant_message_id: z.string().uuid().optional(),
}).superRefine((value, ctx) => {
  refineManagedMediaVideoImageInputs(value, ctx);
  if (value.assistant_message_id && !value.conversation_id) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['conversation_id'],
      message: 'assistant_message_id needs the conversation_id it belongs to',
    });
  }
});

class VideoProviderSubmissionOutcomeUnknownError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'VideoProviderSubmissionOutcomeUnknownError';
  }
}

class VideoProviderTaskAttachmentUnavailableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'VideoProviderTaskAttachmentUnavailableError';
  }
}

async function fetchProviderSubmission(
  provider: 'Google' | 'Runway',
  url: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (cause) {
    throw new VideoProviderSubmissionOutcomeUnknownError(
      `${provider} may have accepted the request before the connection failed.`,
      { cause },
    );
  }
}

function providerSubmissionWasAmbiguous(response: Response): boolean {
  return response.status === 408 || response.status >= 500;
}

async function parseAcceptedProviderJson<T>(
  provider: 'Google' | 'Runway',
  response: Response,
): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch (cause) {
    throw new VideoProviderSubmissionOutcomeUnknownError(
      `${provider} accepted the request but returned an unreadable task identity.`,
      { cause },
    );
  }
}

function replayResponse(request: NextRequest, job: VideoGenerationJob): NextResponse {
  const status = publicVideoJobStatus(job);
  const response: VideoGenerationResponse = {
    ...status,
    provider: job.provider,
    model: job.model,
    estimated_duration_secs: job.estimatedDurationSecs,
  };
  return NextResponse.json(response, {
    headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
  });
}

async function findMatchingReplay(input: {
  db: ManagedUsageRequestReservation['db'];
  userId: string;
  idempotencyKey: string;
  requestHash: string;
}): Promise<VideoGenerationJob | null> {
  const existing = await getVideoGenerationJobByIdempotencyKey(
    input.db,
    input.userId,
    input.idempotencyKey,
  );
  if (!existing) return null;
  if (existing.requestHash !== input.requestHash) {
    throw new ManagedUsageRequestError(
      'This idempotency key was already used for a different video request body.',
      409,
      'idempotency_conflict',
    );
  }
  return existing;
}

async function recoverConcurrentReplay(input: {
  db: ManagedUsageRequestReservation['db'];
  userId: string;
  idempotencyKey: string;
  requestHash: string;
}): Promise<VideoGenerationJob | null> {
  for (const delayMs of [0, 25, 50, 100, 200]) {
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    const existing = await findMatchingReplay(input);
    if (existing) return existing;
  }
  return null;
}

async function recoverKnownProviderTaskAttachment(input: {
  db: ManagedUsageRequestReservation['db'];
  job: VideoGenerationJob;
  userId: string;
  claimToken: string;
  providerTaskId: string;
}): Promise<VideoGenerationJob | null> {
  for (const delayMs of [0, 25, 100, 250]) {
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    try {
      return await recordVideoProviderTask({
        db: input.db,
        jobId: input.job.id,
        userId: input.userId,
        claimToken: input.claimToken,
        providerTaskId: input.providerTaskId,
      });
    } catch {
      const current = await getVideoGenerationJobByIdempotencyKey(
        input.db,
        input.userId,
        input.job.idempotencyKey,
      ).catch(() => null);
      if (current?.providerTaskId === input.providerTaskId) return current;
      if (current?.providerTaskId && current.providerTaskId !== input.providerTaskId) {
        throw new VideoProviderTaskAttachmentUnavailableError(
          'The durable video job is attached to a different provider task.',
        );
      }
    }
  }
  return null;
}

interface RunwayTaskResponse {
  id: string;
  status?: string;
  createdAt?: string;
  failure?: string;
  failureCode?: string;
}

interface GoogleInteractionCreateResponse {
  id?: string;
  status?: string;
}

function managedUsageErrorResponse(
  request: NextRequest,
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
      headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
    },
  );
}

function videoProviderConfigured(provider: VideoProvider): boolean {
  return provider === 'google'
    ? hasServerProviderKey('google')
    : provider === 'openrouter'
      ? Boolean(process.env['OPENROUTER_API_KEY']?.trim())
      : Boolean(process.env['RUNWAY_API_KEY']?.trim());
}

function requireVideoProviderConfigured(provider: VideoProvider): void {
  if (!videoProviderConfigured(provider)) {
    const label =
      provider === 'google' ? 'Google' : provider === 'openrouter' ? 'OpenRouter' : 'Runway';
    throw createError.serviceUnavailable(`${label} is not configured. Please contact support.`);
  }
}

function wireVideoProvider(model: ModelMetadata): VideoProvider | null {
  if (model.provider === 'open_router') return 'openrouter';
  if (model.provider === 'google' || model.provider === 'runway') return model.provider;
  return null;
}

function resolveVideoModel(
  requestedProvider?: VideoProvider,
  requestedModelId?: string,
): { provider: VideoProvider; model: ModelMetadata } {
  if (requestedModelId) {
    const requestedModel = getModelMetadataById(requestedModelId);
    if (!isExecutableVideoModel(requestedModel)) {
      throw createError.validation(`Unknown or unavailable video model: ${requestedModelId}`);
    }
    const provider = wireVideoProvider(requestedModel);
    if (!provider) {
      throw createError.validation(`Video model ${requestedModelId} has no executable provider`);
    }
    if (requestedProvider && requestedProvider !== provider) {
      throw createError.validation(
        `Video model ${requestedModel.id} belongs to ${provider}, not ${requestedProvider}`,
      );
    }

    requireVideoProviderConfigured(provider);
    return { provider, model: requestedModel };
  }

  const slotModelId = findRoutingSlotModel('video_generation');
  const slotModel = slotModelId ? getModelMetadataById(slotModelId) : null;
  let provider: VideoProvider;
  if (requestedProvider) {
    provider = requestedProvider;
  } else if (slotModel && wireVideoProvider(slotModel)) {
    provider = wireVideoProvider(slotModel)!;
  } else {
    throw createError.serviceUnavailable('No executable video model is configured');
  }
  requireVideoProviderConfigured(provider);

  const slotProvider = slotModel ? wireVideoProvider(slotModel) : null;
  const defaultModelId =
    slotProvider === provider
      ? slotModelId
      : provider === 'openrouter'
        ? getModels({ modelTypes: ['video'], requireCapabilities: { videoGen: true } }).find(
            (candidate) =>
              candidate.provider === 'open_router' && isExecutableVideoModel(candidate),
          )?.id
        : getProviderDefaultModel(provider);
  const model = defaultModelId ? getModelMetadataById(defaultModelId) : null;
  if (
    !model ||
    !isExecutableVideoModel(model) ||
    wireVideoProvider(model) !== provider ||
    !isModelLive(model)
  ) {
    throw createError.serviceUnavailable(`No live ${provider} video model is configured`);
  }
  return { provider, model };
}

/**
 * The account's saved video model when it can run here: a live executable
 * video model whose provider is configured and released, and that keeps
 * inputs out of training when the account asked for that. Null means
 * Automatic, with `notice` set when a saved choice was set aside.
 */
function savedVideoModel(
  savedModelId: string | null,
  trainingOptOut: boolean,
): { choice: { provider: VideoProvider; model: ModelMetadata } | null; notice?: string } {
  if (!savedModelId) return { choice: null };
  const model = getModelMetadataById(savedModelId);
  const provider = model && isExecutableVideoModel(model) ? wireVideoProvider(model) : null;
  if (
    model &&
    provider &&
    isModelLive(model) &&
    videoProviderConfigured(provider) &&
    isVideoProviderReleaseEnabled(provider) &&
    (!trainingOptOut || modelKeepsInputsOutOfTraining(model.id))
  ) {
    return { choice: { provider, model } };
  }
  const name = model?.name ?? 'Your saved video model';
  return { choice: null, notice: `${name} isn't available for this video, so Automatic was used.` };
}

/** The console's video model when it can run here and the workspace allows it, else null. */
async function consoleVideoModel(
  request: NextRequest,
  userId: string,
): Promise<{ provider: VideoProvider; model: ModelMetadata } | null> {
  const { choice } = savedVideoModel(await chosenMediaModel('video'), false);
  if (!choice) return null;
  const refusal = await buildManagedRouteGateResponse(userId, request, {
    provider: String(choice.provider),
    modelId: choice.model.id,
  });
  return refusal ? null : choice;
}

function noTrainingVideoModel(): { provider: VideoProvider; model: ModelMetadata } | null {
  for (const model of getModels({
    modelTypes: ['video'],
    requireCapabilities: { videoGen: true },
  })) {
    const provider = wireVideoProvider(model);
    if (
      provider &&
      isExecutableVideoModel(model) &&
      isModelLive(model) &&
      modelKeepsInputsOutOfTraining(model.id) &&
      videoProviderConfigured(provider) &&
      isVideoProviderReleaseEnabled(provider)
    ) {
      return { provider, model };
    }
  }
  return null;
}

function trainingRefusal(request: NextRequest, code: string, message: string): NextResponse {
  return NextResponse.json(
    { error: { message, type: 'invalid_request_error', code } },
    { status: 403, headers: { ...getCorsHeaders(request), ...getSecurityHeaders() } },
  );
}

function estimateVideoDuration(provider: VideoProvider, durationSecs: number): number {
  return provider === 'google' ? 90 + durationSecs * 15 : 60 + durationSecs * 10;
}

function validateProviderVideoRequest(
  provider: VideoProvider,
  model: ModelMetadata,
  resolution: VideoResolution,
  aspectRatio: VideoAspectRatio,
  durationSecs: number,
  generateAudio: boolean,
): void {
  if (model.videoGeneration) {
    if (!model.videoGeneration.durationSecs.includes(durationSecs)) {
      throw createError.validation(`${model.name} does not support ${durationSecs}-second output.`);
    }
    const outputSize = resolveVideoGenerationOutputSize(model, resolution, aspectRatio);
    if (!outputSize) {
      throw createError.validation(
        `${model.name} does not support ${resolution} output at ${aspectRatio}.`,
      );
    }
    if (outputSize.durationSecs && !outputSize.durationSecs.includes(durationSecs)) {
      throw createError.validation(
        `${model.name} ${resolution} output requires duration_secs to be ${outputSize.durationSecs.join(' or ')}.`,
      );
    }
    if (generateAudio && !model.videoGeneration.supportsAudio) {
      throw createError.validation(`${model.name} does not support generated audio.`);
    }
    if (!generateAudio && provider === 'google') {
      throw createError.validation(`${model.name} generates audio with every video.`);
    }
    return;
  }

  if (provider === 'google') {
    throw createError.serviceUnavailable(`${model.name} has no video generation contract.`);
  }
}

const VIDEO_RESOLUTION_UNPRICED_CODE = 'video_resolution_unpriced';

function getVideoCostCents(
  model: ModelMetadata,
  resolution: VideoResolution,
  aspectRatio: VideoAspectRatio,
  durationSecs: number,
  generateAudio: boolean,
): number {
  if (model.videoGeneration?.pricing) {
    const calculated = calculateCatalogVideoCostCents({
      model,
      resolution,
      aspectRatio,
      durationSecs,
      generateAudio,
    });
    if (calculated == null) {
      throw createError.serviceUnavailable(`Pricing is not configured for ${model.name}`);
    }
    return calculated;
  }
  const resolutionPrices = model.videoPerSecondCostByResolution;
  // A by-resolution sheet that omits the requested resolution has no price for
  // what was asked for. The flat rate is the cheapest resolution's rate, so
  // falling back to it would settle 4K output at the 720p price.
  if (resolutionPrices && resolutionPrices[resolution] === undefined) {
    throw new ManagedUsageRequestError(
      `${model.name} publishes no price for ${resolution} output.`,
      400,
      VIDEO_RESOLUTION_UNPRICED_CODE,
    );
  }
  const pricePerSecond = resolutionPrices?.[resolution] ?? model.videoPerSecondCost;
  if (pricePerSecond === undefined) {
    throw createError.serviceUnavailable(`Pricing is not configured for ${model.name}`);
  }
  return Math.ceil(Number((pricePerSecond * durationSecs * 100).toFixed(8)));
}

async function generateWithRunway(
  prompt: string,
  durationSecs: number,
  model: ModelMetadata,
): Promise<{ taskId: string }> {
  const apiKey = process.env['RUNWAY_API_KEY']?.trim();
  if (!apiKey) {
    throw createError.serviceUnavailable('Runway API not configured');
  }

  if (prompt.length > 1_000) {
    throw createError.validation('Runway video prompts must be 1,000 characters or fewer.');
  }

  const response = await fetchProviderSubmission('Runway', `${RUNWAY_API_BASE}/text_to_video`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'X-Runway-Version': RUNWAY_API_VERSION,
    },
    body: JSON.stringify({
      model: model.apiModelId ?? model.id,
      promptText: prompt,
      duration: durationSecs,
      ratio: '1280:720',
    }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    if (providerSubmissionWasAmbiguous(response)) {
      throw new VideoProviderSubmissionOutcomeUnknownError(
        `Runway returned ${response.status} after the generation request was sent.`,
      );
    }
    const errorText = await response.text().catch(() => '');
    logger.error({ status: response.status, error: errorText }, 'Runway API error');

    if (response.status === 401) {
      throw createError.serviceUnavailable('Video generation service authentication failed');
    }
    if (response.status === 429) {
      throw createError.rateLimit('Video generation rate limit reached. Please try again later.');
    }
    if (response.status === 402) {
      throw createError.serviceUnavailable('Video generation quota exceeded');
    }

    throw createError.internal('Failed to start video generation');
  }

  const result = await parseAcceptedProviderJson<RunwayTaskResponse>('Runway', response);

  if (!result.id || !/^[A-Za-z0-9_-]{1,512}$/.test(result.id)) {
    logger.error({ result }, 'Runway API returned no task ID');
    throw new VideoProviderSubmissionOutcomeUnknownError(
      'Runway accepted the generation but returned no usable task identity.',
    );
  }

  return {
    taskId: result.id,
  };
}

const DATA_URL_PATTERN = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

function googleImagePart(dataUrl: string): { type: 'image'; data: string; mime_type: string } {
  const match = DATA_URL_PATTERN.exec(dataUrl);
  if (!match) throw createError.validation('An input image could not be read.');
  return { type: 'image', data: match[2]!, mime_type: match[1]! };
}

function googleVideoInput(
  prompt: string,
  inputImages: OpenRouterVideoInputImages | undefined,
): {
  input: string | Array<Record<string, string>>;
  task?: 'image_to_video' | 'reference_to_video';
} {
  if (!inputImages) return { input: prompt };
  const images =
    inputImages.kind === 'first_frame'
      ? [googleImagePart(inputImages.dataUrl)]
      : inputImages.dataUrls.map(googleImagePart);
  return {
    input: [...images, { type: 'text', text: prompt }],
    task: inputImages.kind === 'first_frame' ? 'image_to_video' : 'reference_to_video',
  };
}

async function generateWithGoogle(
  prompt: string,
  durationSecs: number,
  resolution: VideoResolution,
  aspectRatio: VideoAspectRatio,
  model: ModelMetadata,
  inputImages: OpenRouterVideoInputImages | undefined,
): Promise<{ taskId: string }> {
  const apiKey = resolveServerProviderCredentials('google')?.apiKey;
  if (!apiKey) {
    throw createError.serviceUnavailable('Google video generation is not configured');
  }

  const { input, task } = googleVideoInput(prompt, inputImages);
  const response = await fetchProviderSubmission(
    'Google',
    providerApiUrl('google', 'interactions'),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        model: model.apiModelId ?? model.id,
        input,
        response_format: {
          type: 'video',
          aspect_ratio: aspectRatio,
          resolution,
          duration: `${durationSecs}s`,
        },
        ...(task ? { generation_config: { video_config: { task } } } : {}),
        background: true,
      }),
      signal: AbortSignal.timeout(30_000),
    },
  );

  if (!response.ok) {
    if (providerSubmissionWasAmbiguous(response)) {
      throw new VideoProviderSubmissionOutcomeUnknownError(
        `Google returned ${response.status} after the generation request was sent.`,
      );
    }
    const errorText = await response.text().catch(() => '');
    logger.error({ status: response.status, error: errorText }, 'Google video API error');

    if (response.status === 401 || response.status === 403) {
      throw createError.serviceUnavailable('Video generation service authentication failed');
    }
    if (response.status === 429) {
      throw createError.rateLimit('Video generation rate limit reached. Please try again later.');
    }
    if (response.status === 400) {
      try {
        const errorJson = JSON.parse(errorText) as { error?: { message?: string } };
        const providerMessage = errorJson.error?.message?.replace(/\s+/g, ' ').trim();
        if (providerMessage?.toLowerCase().includes('safety')) {
          throw createError.validation(
            'Your prompt was flagged by content safety filters. Please revise and try again.',
          );
        }
        if (providerMessage) {
          const safeProviderMessage = providerMessage
            .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted credential]')
            .slice(0, 360);
          throw createError.validation(`Google rejected the video request: ${safeProviderMessage}`);
        }
      } catch (parseErr) {
        if (parseErr && typeof parseErr === 'object' && 'statusCode' in parseErr) {
          throw parseErr;
        }
      }
      throw createError.validation('Invalid video generation request');
    }

    throw createError.internal('Failed to start video generation');
  }

  const result = await parseAcceptedProviderJson<GoogleInteractionCreateResponse>(
    'Google',
    response,
  );

  const interactionId = result.id ? normalizeGoogleInteractionId(result.id) : null;
  if (!interactionId) {
    logger.error({ status: result.status }, 'Google video API returned no interaction id');
    throw new VideoProviderSubmissionOutcomeUnknownError(
      'Google accepted the generation but returned no usable task identity.',
    );
  }

  return { taskId: interactionId };
}

async function generateWithOpenRouter(
  prompt: string,
  durationSecs: number,
  resolution: VideoResolution,
  aspectRatio: VideoAspectRatio,
  generateAudio: boolean,
  model: ModelMetadata,
  inputImages: OpenRouterVideoInputImages | undefined,
): Promise<{ taskId: string }> {
  const output = resolveVideoGenerationOutputSize(model, resolution, aspectRatio);
  const providerModelId = model.apiModelId;
  if (!output || !model.videoGeneration?.durationSecs.includes(durationSecs)) {
    throw createError.validation('The selected catalog video tuple is unavailable.');
  }
  if (!providerModelId) {
    throw createError.serviceUnavailable('The selected video model has no provider mapping.');
  }
  try {
    return await submitOpenRouterVideo({
      providerModelId,
      prompt,
      durationSecs,
      width: output.width,
      height: output.height,
      generateAudio,
      ...(inputImages ? { inputImages } : {}),
    });
  } catch (error) {
    if (error instanceof OpenRouterVideoSubmissionOutcomeUnknownError) throw error;
    if (!(error instanceof OpenRouterVideoSubmissionError)) throw error;
    switch (error.kind) {
      case 'rate_limit':
        throw createError.rateLimit('Video generation rate limit reached. Please try again later.');
      case 'invalid_request':
        throw createError.validation('Invalid video generation request');
      case 'authentication':
      case 'quota':
      case 'unavailable':
        throw createError.serviceUnavailable('Video generation service is temporarily unavailable');
    }
  }
}

const VIDEO_INPUT_IMAGE_FORMATS: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

interface ScreenableInputImage {
  bytes: Uint8Array;
  mimeType: string;
}

type VideoInputImagesOutcome =
  | {
      kind: 'images';
      images: OpenRouterVideoInputImages | undefined;
      /** The same bytes, for the request classifier: identity rides in the photo. */
      screenable: ScreenableInputImage[];
    }
  | { kind: 'response'; response: NextResponse };

function inputImageRefusal(
  request: NextRequest,
  message: string,
  code: string,
  param: string,
): VideoInputImagesOutcome {
  return {
    kind: 'response',
    response: NextResponse.json(
      { error: { message, type: 'invalid_request_error', code, param } },
      { status: 422, headers: { ...getCorsHeaders(request), ...getSecurityHeaders() } },
    ),
  };
}

async function resolveVideoInputImages(input: {
  request: NextRequest;
  db: ManagedUsageRequestReservation['db'];
  userId: string;
  organizationId: string | null;
  provider: VideoProvider;
  model: ModelMetadata;
  firstFrameImage: ManagedMediaImageRef | undefined;
  referenceImages: ManagedMediaImageRef[] | undefined;
}): Promise<VideoInputImagesOutcome> {
  const refs = input.firstFrameImage ? [input.firstFrameImage] : (input.referenceImages ?? []);
  if (refs.length === 0) return { kind: 'images', images: undefined, screenable: [] };
  const param = input.firstFrameImage ? 'first_frame_image' : 'reference_images';

  const limit = managedMediaVideoInputImageLimit(input.provider, input.model);
  if (limit === 0) {
    throw createError.validation(
      `${input.model.name} cannot take input images. Choose a video model that can, or send the prompt alone.`,
    );
  }
  if (refs.length > limit) {
    throw createError.validation(`${input.model.name} takes at most ${limit} input images.`);
  }

  let images: Uint8Array[];
  try {
    images = await Promise.all(
      refs.map((ref) => resolveImageRefBytes(ref, input.userId, input.db, input.organizationId)),
    );
  } catch (error) {
    logger.warn(
      { error: error instanceof Error ? error.message : String(error), userId: input.userId },
      'Video input image could not be resolved',
    );
    return inputImageRefusal(
      input.request,
      'An input image could not be read. Attach it again and retry.',
      'invalid_input_image',
      param,
    );
  }

  const dataUrls: string[] = [];
  const screenable: ScreenableInputImage[] = [];
  for (const [index, bytes] of images.entries()) {
    const imageParam = input.firstFrameImage ? param : `${param}.${index}`;
    const hashMatch = matchDenylistedUpload(bytes);
    if (hashMatch.matched) {
      recordMediaSafety({ media: 'video', decision: 'blocked', reason: 'upload_hash_denylist' });
      recordModerationEvent({
        surface: 'upload',
        action: 'block',
        categories: ['known_illegal_media'],
        ruleIds: [`managed-video.${imageParam}.hash-denylist`],
        userId: input.userId,
        contentSha256: hashMatch.sha256,
        ...(hashMatch.listLabel ? { listLabel: hashMatch.listLabel } : {}),
      });
      return inputImageRefusal(
        input.request,
        PLATFORM_POLICY_REFUSAL,
        'content_policy_violation',
        imageParam,
      );
    }
    const structure = inspectImageBytes(bytes);
    if (!structure.valid || !VIDEO_INPUT_IMAGE_FORMATS.has(structure.format)) {
      const reason = structure.valid ? 'unsupported_format' : structure.reason;
      recordMediaSafety({ media: 'video', decision: 'blocked', reason: 'upload_structure' });
      recordModerationEvent({
        surface: 'upload',
        action: 'block',
        categories: ['malformed_media'],
        ruleIds: [`managed-video.${imageParam}.${reason}`],
        userId: input.userId,
        contentSha256: hashMatch.sha256,
      });
      return inputImageRefusal(
        input.request,
        structure.valid ? 'Input images must be PNG, JPEG or WebP.' : UPLOADED_IMAGE_REFUSAL,
        'invalid_input_image',
        imageParam,
      );
    }
    if (bytes.length > CLASSIFIER_MAX_IMAGE_BYTES) {
      recordMediaSafety({ media: 'video', decision: 'blocked', reason: 'upload_too_large' });
      return inputImageRefusal(
        input.request,
        `Images can be up to ${Math.floor(CLASSIFIER_MAX_IMAGE_BYTES / (1024 * 1024))} MB. Attach a smaller one.`,
        'input_image_too_large',
        imageParam,
      );
    }
    dataUrls.push(`data:${structure.format};base64,${Buffer.from(bytes).toString('base64')}`);
    screenable.push({ bytes, mimeType: structure.format });
  }

  return {
    kind: 'images',
    images: input.firstFrameImage
      ? { kind: 'first_frame', dataUrl: dataUrls[0]! }
      : { kind: 'reference', dataUrls },
    screenable,
  };
}

async function handleVideoGeneration(request: NextRequest): Promise<NextResponse> {
  const preflightResponse = handleCorsPreflightRequest(request);
  if (preflightResponse) {
    return preflightResponse;
  }

  const csrfError = await requireCsrfToken(request);
  if (csrfError) {
    return csrfError as NextResponse;
  }

  const rateLimitResponse = await withRateLimit(request, 'video-generation');
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  const { userId } = await getClerkAuthUser(request);
  const ageGateResponse = await buildAdultEligibilityGateResponse({
    userId,
    request,
    gate: 'media-video',
    headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
  });
  if (ageGateResponse) return ageGateResponse;

  // Resolved exactly once: the workspace admitted at the start of the turn is
  // the workspace the row is written to, so a switch mid-request cannot move it.
  let scopedDbPromise: ReturnType<typeof getUserScopedDb> | undefined;
  const callerScope = () => (scopedDbPromise ??= getUserScopedDb(request));

  const managedGateResponse = buildManagedComputeGateResponse(
    request,
    {
      provider: 'managed-media',
      model: 'video-generation',
      feature: 'media_video_generation',
    },
    {
      ...getCorsHeaders(request),
      ...getSecurityHeaders(),
    },
  );
  if (managedGateResponse) return managedGateResponse;

  const policyGateResponse = await buildOrganizationPolicyGateResponse(
    userId,
    request,
    {
      provider: 'managed-media',
      model: 'video-generation',
      feature: 'media_video_generation',
      surface: authenticatedRequestSurface(request),
    },
    {
      ...getCorsHeaders(request),
      ...getSecurityHeaders(),
    },
  );
  if (policyGateResponse) return policyGateResponse;

  // The workspace budget, checked before any credit is reserved so a turn
  // that a spend cap will refuse never spends anything first.
  const spendGateResponse = await buildSpendLimitGateResponse(userId);
  if (spendGateResponse) return spendGateResponse;

  const entitlement = await resolveEntitlementBundle((await callerScope()).db, userId);
  const subscription = entitlement.subscription;

  const subscriptionAccess = subscription
    ? await evaluateManagedComputeSubscriptionAccess((await callerScope()).db, userId, subscription)
    : null;
  if (subscription && subscriptionAccess && !subscriptionAccess.allowed) {
    const refusalStatus = managedComputeAccessRefusalStatus(subscriptionAccess);
    return NextResponse.json(
      {
        error: {
          message: subscriptionAccess.reason,
          type: 'invalid_request_error',
          code: subscriptionAccess.code,
          current_plan: wirePlanOf(subscription.plan_tier).tier,
          ...(refusalStatus === 403
            ? { required_plans: billingPlanCapabilityWireTiers('video_generation') }
            : {}),
        },
      },
      {
        status: refusalStatus,
        headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
      },
    );
  }

  const userTier = entitlement.plan;
  if (!canUseBillingPlanCapability(userTier, 'video_generation')) {
    return NextResponse.json(
      {
        error: {
          message: `Video generation is available on ${VIDEO_PLAN_LABELS} plans. Upgrade to create this video.`,
          type: 'invalid_request_error',
          code: 'plan_upgrade_required',
          current_plan: userTier,
          required_plans: billingPlanCapabilityWireTiers('video_generation'),
        },
      },
      {
        status: 403,
        headers: {
          ...getCorsHeaders(request),
          ...getSecurityHeaders(),
        },
      },
    );
  }

  await assertCapabilityAvailable(
    buildFlagSubject(request, {
      userId,
      workspaceId: (await callerScope()).organizationId ?? null,
      role: null,
      plan: userTier,
      surface: authenticatedRequestSurface(request),
    }),
    'canUseVideoGeneration',
    'Video generation',
  );

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw createError.validation('Invalid JSON in request body');
  }

  const validationResult = VideoGenerationRouteRequestSchema.safeParse(body);
  if (!validationResult.success) {
    const errorMessage = validationResult.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw createError.validation(`Invalid request: ${errorMessage}`);
  }

  const {
    prompt,
    duration_secs,
    resolution,
    aspect_ratio: requestedAspectRatio,
    generate_audio: requestedGenerateAudio,
    provider: requestedProvider,
    model: requestedModelId,
    conversation_id: conversationId,
    assistant_message_id: assistantMessageId,
    n: requestedCandidateCount,
    first_frame_image: firstFrameImage,
    reference_images: referenceImages,
  } = validationResult.data;
  const candidateCount = requestedCandidateCount ?? 1;

  const requestHash = fingerprintManagedUsageRequest(validationResult.data);
  let idempotencyKey: string;
  let candidateIdempotencyKeys: string[];
  let sourceSurface: 'web' | 'mobile' | 'desktop' | 'chrome';
  let organizationId: string | null;
  let scopedDb: ManagedUsageRequestReservation['db'];
  try {
    idempotencyKey = parseManagedUsageIdempotencyKey(request.headers.get('Idempotency-Key'));
    const mediaIdentity = parseManagedMediaIdempotencyKey(idempotencyKey);
    if (!mediaIdentity || mediaIdentity.operation !== 'video' || mediaIdentity.surface === 'cli') {
      throw new ManagedUsageRequestError(
        'Idempotency-Key must identify one Managed Cloud video operation.',
        400,
        'invalid_media_idempotency_key',
      );
    }
    // Each candidate settles under its own reservation, so each needs its own
    // key. Deriving them from the caller's key keeps a retried request idempotent
    // per candidate rather than producing a second set of videos.
    candidateIdempotencyKeys = Array.from({ length: candidateCount }, (_, index) =>
      index === 0 ? idempotencyKey : `${idempotencyKey}-c${index + 1}`,
    );
    for (const candidateKey of candidateIdempotencyKeys) {
      if (!parseManagedMediaIdempotencyKey(candidateKey)) {
        throw new ManagedUsageRequestError(
          'Idempotency-Key is too long to carry more than one video candidate.',
          400,
          'invalid_media_idempotency_key',
        );
      }
    }
    sourceSurface = mediaIdentity.surface;
    const scoped = await callerScope();
    if (scoped.userId !== userId) {
      throw new ManagedUsageRequestError('Managed usage tenant mismatch.', 403, 'tenant_mismatch');
    }
    scopedDb = scoped.db;
    organizationId = scoped.organizationId;

    if (conversationId && assistantMessageId) {
      if (sourceSurface !== 'web') {
        throw new ManagedUsageRequestError(
          'Video chat transcript binding is only valid for the Web surface.',
          400,
          'invalid_video_transcript_surface',
        );
      }
      const transcriptRows = await scopedDb.query<{ id: string }>(
        `select message.id
           from public.web_messages message
           join public.web_conversations conversation
             on conversation.id = message.conversation_id
          where conversation.id = $1
            and conversation.user_id = $2
            and conversation.deleted_at is null
            and message.id = $3
            and message.deleted_at is null
            and message.role = 'assistant'
          limit 1`,
        [conversationId, userId, assistantMessageId],
      );
      if (!transcriptRows[0]) {
        throw new ManagedUsageRequestError(
          'The video chat placeholder is unavailable.',
          403,
          'video_transcript_owner_mismatch',
        );
      }
    }

    const existing = await findMatchingReplay({
      db: scopedDb,
      userId,
      idempotencyKey,
      requestHash,
    });
    if (existing) return replayResponse(request, existing);
  } catch (error) {
    const managedError =
      error instanceof ManagedUsageRequestError
        ? error
        : new ManagedUsageRequestError(
            'Managed usage billing is temporarily unavailable.',
            503,
            'billing_unavailable',
          );
    return managedUsageErrorResponse(request, managedError);
  }

  // The platform safety floor runs before admission and billing reservation
  // because Runway charges for generations its own moderation refuses.
  const moderation = moderateManagedPrompt({
    userId,
    segments: [prompt],
    surface: 'managed-video',
  });
  if (!moderation.allowed) {
    recordMediaSafety({ media: 'video', decision: 'blocked', reason: 'prompt_moderation' });
    return NextResponse.json(
      {
        error: {
          message: moderation.refusal,
          type: 'invalid_request_error',
          code: 'content_policy_violation',
        },
      },
      {
        status: 422,
        headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
      },
    );
  }

  // Explicit pick, then the account's saved video model, then Automatic: the model of the
  // founder's console, else the slot.
  let modelNotice: string | undefined;
  let saved: { provider: VideoProvider; model: ModelMetadata } | null = null;
  if (!requestedModelId && !requestedProvider) {
    const savedModelId = (await resolveUserMediaModelPreferences(scopedDb, userId)).videoModel;
    const resolved = savedVideoModel(
      savedModelId,
      savedModelId ? await sideCallTrainingOptOut(scopedDb, userId) : false,
    );
    saved = resolved.choice ?? (await consoleVideoModel(request, userId));
    modelNotice = resolved.notice;
  }
  let { provider, model } = saved ?? resolveVideoModel(requestedProvider, requestedModelId);
  if (
    !modelKeepsInputsOutOfTraining(model.id) &&
    (await sideCallTrainingOptOut(scopedDb, userId))
  ) {
    if (requestedModelId || requestedProvider) {
      return trainingRefusal(request, 'model_may_train', MODEL_MAY_TRAIN_MESSAGE);
    }
    const keepsOut = noTrainingVideoModel();
    if (!keepsOut) {
      return trainingRefusal(
        request,
        'no_training_model_available',
        NO_TRAINING_MEDIA_MODEL_MESSAGE,
      );
    }
    ({ provider, model } = keepsOut);
  }
  annotateActiveSpan({ 'media.provider': provider, 'media.model': model });

  // Checked on the RESOLVED model: a provider default must not be a way past a
  // rule the workspace administrator wrote.
  const modelPolicyResponse = await buildManagedRouteGateResponse(
    userId,
    request,
    { provider: String(provider), modelId: model.id },
    { ...getCorsHeaders(request), ...getSecurityHeaders() },
  );
  if (modelPolicyResponse) return modelPolicyResponse;

  if (!isVideoProviderReleaseEnabled(provider)) {
    throw createError.serviceUnavailable(
      'This video provider is not available while its managed billing controls are being finalized.',
    );
  }
  const inputImagesOutcome = await resolveVideoInputImages({
    request,
    db: scopedDb,
    userId,
    organizationId,
    provider,
    model,
    firstFrameImage,
    referenceImages,
  });
  if (inputImagesOutcome.kind === 'response') return inputImagesOutcome.response;
  const inputImages = inputImagesOutcome.images;
  const aspectRatio = requestedAspectRatio ?? '16:9';
  const generateAudio =
    requestedGenerateAudio ?? model.videoGeneration?.supportsAudio ?? provider === 'google';
  if (provider === 'runway' && prompt.length > 1_000) {
    throw createError.validation('Runway video prompts must be 1,000 characters or fewer.');
  }
  validateProviderVideoRequest(
    provider,
    model,
    resolution,
    aspectRatio,
    duration_secs,
    generateAudio,
  );
  const billableDurationSecs = duration_secs;
  const estimatedDuration = estimateVideoDuration(provider, billableDurationSecs);

  let estimatedCostCents: number;
  try {
    estimatedCostCents = getVideoCostCents(
      model,
      resolution,
      aspectRatio,
      billableDurationSecs,
      generateAudio,
    );
  } catch (error) {
    if (error instanceof ManagedUsageRequestError) {
      return managedUsageErrorResponse(request, error);
    }
    throw error;
  }

  // The semantic half of the floor, after the input images are read and before
  // any reservation: a bare name of a real person, or a real person in a
  // first-frame or reference photo, is not something the rules above can
  // recognise. Fails closed.
  const screened = await screenImageRequest({
    userId,
    organizationId,
    db: scopedDb,
    prompt,
    ...(inputImagesOutcome.screenable.length > 0 ? { images: inputImagesOutcome.screenable } : {}),
    operation: 'video',
    media: 'video',
    conversationId,
  });
  if (!screened.allowed) {
    recordMediaSafety({
      media: 'video',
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
      {
        status: screened.reason === 'policy' ? 422 : 503,
        headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
      },
    );
  }

  try {
    await assertTierUnitAllowance({
      db: scopedDb,
      userId,
      planTier: entitlement.plan,
      unit: 'video_seconds',
      requestedUnits: billableDurationSecs * candidateCount,
    });
  } catch (error) {
    const managedError =
      error instanceof ManagedUsageRequestError
        ? error
        : new ManagedUsageRequestError(
            'Managed usage billing is temporarily unavailable.',
            503,
            'billing_unavailable',
          );
    const refusal = await usageRefusalForAccount(managedError, {
      db: scopedDb,
      userId,
      surface: authenticatedRequestSurface(request),
    });
    return managedUsageErrorResponse(request, refusal.error, refusal.recovery);
  }
  if (!isVideoStorageConfigured()) {
    throw createError.serviceUnavailable(
      'Video storage is temporarily unavailable. Please try again later.',
    );
  }
  const submission = await submitVideoCandidates({
    request,
    db: scopedDb,
    userId,
    organizationId,
    conversationId,
    assistantMessageId,
    idempotencyKeys: candidateIdempotencyKeys,
    requestHash,
    planTier: entitlement.plan,
    provider,
    model,
    prompt,
    durationSecs: billableDurationSecs,
    resolution,
    aspectRatio,
    generateAudio,
    inputImages,
    sourceSurface,
    estimatedCostCents,
    estimatedDurationSecs: estimatedDuration,
  });
  if (submission.kind === 'response') return submission.response;
  const job = submission.jobs[0]!;

  const response: VideoGenerationResponse = {
    success: true,
    task_id: job.id,
    task_ids: submission.jobs.map((candidate) => candidate.id),
    status: 'queued',
    provider,
    model: model.id,
    estimated_duration_secs: estimatedDuration,
    ...(modelNotice ? { model_notice: modelNotice } : {}),
  };

  logger.info(
    {
      userId: userId,
      taskId: job.id,
      taskIds: response.task_ids,
      provider,
      estimatedDuration,
    },
    'Video generation task created',
  );

  return NextResponse.json(response, {
    headers: {
      ...getCorsHeaders(request),
      ...getSecurityHeaders(),
    },
  });
}

interface VideoCandidateSubmissionInput {
  request: NextRequest;
  db: ManagedUsageRequestReservation['db'];
  userId: string;
  organizationId: string | null;
  conversationId: string | undefined;
  assistantMessageId: string | undefined;
  idempotencyKey: string;
  requestHash: string;
  planTier: string;
  provider: VideoProvider;
  model: VideoCatalogModel;
  prompt: string;
  durationSecs: number;
  resolution: VideoResolution;
  aspectRatio: VideoAspectRatio;
  generateAudio: boolean;
  inputImages: OpenRouterVideoInputImages | undefined;
  sourceSurface: 'web' | 'mobile' | 'desktop' | 'chrome';
  estimatedCostCents: number;
  estimatedDurationSecs: number;
}

type VideoCandidateOutcome =
  { kind: 'job'; job: VideoGenerationJob } | { kind: 'response'; response: NextResponse };

/**
 * Submit every requested candidate.
 *
 * Each candidate is a separate durable job with its own reservation, because
 * one job owns one provider task, one asset and one settlement. The first
 * candidate behaves exactly as a single-candidate request always has, including
 * its replays and refusals. A later candidate that fails does not throw away the
 * ones already accepted and paid for: submission stops there and the response
 * carries the ids that exist.
 */
async function submitVideoCandidates(
  input: Omit<VideoCandidateSubmissionInput, 'idempotencyKey'> & { idempotencyKeys: string[] },
): Promise<
  { kind: 'jobs'; jobs: VideoGenerationJob[] } | { kind: 'response'; response: NextResponse }
> {
  const jobs: VideoGenerationJob[] = [];
  for (const [index, idempotencyKey] of input.idempotencyKeys.entries()) {
    const isFirst = index === 0;
    let outcome: VideoCandidateOutcome;
    try {
      outcome = await submitVideoCandidate({
        ...input,
        idempotencyKey,
        // The transcript placeholder is one row and one job owns it, so the
        // extra candidates keep the conversation but never rebind the placeholder.
        conversationId: input.conversationId,
        assistantMessageId: isFirst ? input.assistantMessageId : undefined,
      });
    } catch (error) {
      if (isFirst) throw error;
      logger.error(
        { error, userId: input.userId, candidate: index + 1 },
        'Additional video candidate was not submitted',
      );
      break;
    }
    if (outcome.kind === 'response') {
      if (isFirst) return { kind: 'response', response: outcome.response };
      break;
    }
    jobs.push(outcome.job);
  }
  return { kind: 'jobs', jobs };
}

async function submitVideoCandidate(
  input: VideoCandidateSubmissionInput,
): Promise<VideoCandidateOutcome> {
  const {
    request,
    db: scopedDb,
    userId,
    organizationId,
    conversationId,
    assistantMessageId,
    idempotencyKey,
    requestHash,
    provider,
    model,
    prompt,
    sourceSurface,
    resolution,
    aspectRatio,
    generateAudio,
    inputImages,
    estimatedCostCents,
  } = input;
  const billableDurationSecs = input.durationSecs;
  const estimatedDuration = input.estimatedDurationSecs;

  const admissionToken = randomUUID();
  try {
    const admitted = await acquireVideoGenerationAdmission({
      db: scopedDb,
      userId,
      admissionToken,
      admissionSeconds: VIDEO_GENERATION_ADMISSION_SECONDS,
    });
    if (!admitted) {
      return {
        kind: 'response',
        response: managedUsageErrorResponse(
          request,
          new ManagedUsageRequestError(
            'A previous video request is still being set up, or account data is being erased. Try again in about a minute.',
            409,
            'video_generation_admission_busy',
          ),
        ),
      };
    }
  } catch (error) {
    logger.error({ error, userId }, 'Video generation admission could not be acquired');
    throw createError.serviceUnavailable(
      'Durable video processing is temporarily unavailable. Please try again later.',
    );
  }

  let reservation: ManagedUsageRequestReservation;
  try {
    reservation = await reserveManagedUsageRequest({
      db: scopedDb,
      userId,
      idempotencyKey,
      requestHash,
      provider,
      model: model.id,
      estimatedCostCents,
      planTier: input.planTier,
      isFlagship: isFlagshipModel(model.id),
      // The same unit a chat turn on a video model counts against (turnQuotaFeature).
      quotaFeature: 'video',
      leaseSeconds: 3600,
    });
  } catch (error) {
    await releaseVideoGenerationAdmission({
      db: scopedDb,
      userId,
      admissionToken,
    }).catch((releaseError) => {
      logger.error({ error: releaseError, userId }, 'Video generation admission release failed');
    });
    if (
      error instanceof ManagedUsageRequestError &&
      (error.code === 'idempotency_in_progress' || error.code === 'idempotency_replay')
    ) {
      try {
        const existing = await recoverConcurrentReplay({
          db: scopedDb,
          userId,
          idempotencyKey,
          requestHash,
        });
        if (existing) return { kind: 'response', response: replayResponse(request, existing) };
      } catch (replayError) {
        const managedError =
          replayError instanceof ManagedUsageRequestError
            ? replayError
            : new ManagedUsageRequestError(
                'Managed usage billing is temporarily unavailable.',
                503,
                'billing_unavailable',
              );
        return { kind: 'response', response: managedUsageErrorResponse(request, managedError) };
      }
    }
    const managedError =
      error instanceof ManagedUsageRequestError
        ? error
        : new ManagedUsageRequestError(
            'Managed usage billing is temporarily unavailable.',
            503,
            'billing_unavailable',
          );
    const refusal = await usageRefusalForAccount(managedError, {
      db: scopedDb,
      userId,
      surface: authenticatedRequestSurface(request),
    });
    return {
      kind: 'response',
      response: managedUsageErrorResponse(request, refusal.error, refusal.recovery),
    };
  }

  const settlePreJobFailure = async (reason: string): Promise<void> => {
    try {
      const settlement = await finalizeManagedUsageRequest({
        ...reservation,
        outcome: 'failed',
        actualCostCents: 0,
        usage: {
          operation: 'video',
          sourceSurface,
          provider,
          model: model.id,
          reason,
        },
      });
      if (settlement.settlementStatus === 'terminal') {
        await deliverVideoSettlementIncidentByReservation({
          db: scopedDb,
          userId,
          idempotencyKey: reservation.idempotencyKey,
        }).catch((alertError) => {
          logger.error(
            { error: alertError, userId, idempotencyKey: reservation.idempotencyKey },
            'Pre-job video settlement alert remains pending in the durable settlement row',
          );
        });
      }
    } catch (settlementError) {
      logger.error(
        { error: settlementError, userId, idempotencyKey: reservation.idempotencyKey },
        'Pre-job video settlement could not be recorded',
      );
    }
  };

  const jobId = randomUUID();
  let workflowOwner: Awaited<ReturnType<typeof startVideoGenerationWorkflowOwner>>;
  try {
    workflowOwner = await startVideoGenerationWorkflowOwner({ jobId });
  } catch (error) {
    await releaseVideoGenerationAdmission({ db: scopedDb, userId, admissionToken }).catch(
      (releaseError) => {
        logger.error({ error: releaseError, userId }, 'Video generation admission release failed');
      },
    );
    await settlePreJobFailure('durable_workflow_owner_start_failed');
    logger.error({ error, userId, jobId }, 'Durable video workflow owner could not start');
    throw createError.serviceUnavailable(
      'Durable video processing is temporarily unavailable. The provider was not contacted.',
    );
  }

  let job: VideoGenerationJob;
  try {
    job = await createVideoGenerationJob({
      db: scopedDb,
      id: jobId,
      userId,
      organizationId,
      conversationId,
      assistantMessageId,
      idempotencyKey: reservation.idempotencyKey,
      requestHash,
      billingLeaseToken: reservation.leaseToken,
      provider,
      model: model.id,
      prompt,
      durationSecs: billableDurationSecs,
      resolution,
      aspectRatio,
      generateAudio,
      sourceSurface,
      estimatedCostCents,
      estimatedDurationSecs: estimatedDuration,
      admissionToken,
      workflowRunId: workflowOwner.workflowRunId,
    });
  } catch (error) {
    await releaseVideoGenerationAdmission({
      db: scopedDb,
      userId,
      admissionToken,
    }).catch((releaseError) => {
      logger.error({ error: releaseError, userId }, 'Video generation admission release failed');
    });
    let recovered: VideoGenerationJob | null = null;
    let recoveryError: unknown;
    try {
      recovered = await findMatchingReplay({
        db: scopedDb,
        userId,
        idempotencyKey,
        requestHash,
      });
    } catch (readError) {
      recoveryError = readError;
    }
    if (recovered) {
      if (recovered.status !== 'submitting')
        return { kind: 'response', response: replayResponse(request, recovered) };
      job = recovered;
    } else if (recoveryError) {
      logger.error(
        { error, recoveryError, userId, jobId },
        'Video job INSERT outcome is ambiguous; durable Workflow retained',
      );
      throw createError.serviceUnavailable(
        'Video job persistence is being recovered. Retry this exact request with the same Idempotency-Key.',
      );
    } else {
      await workflowOwner.cancel().catch(() => undefined);
      await settlePreJobFailure('durable_job_persistence_failed');
      logger.error({ error, userId }, 'Durable video job could not be persisted');
      throw createError.serviceUnavailable(
        'Video generation is temporarily unavailable. Please try again later.',
      );
    }
  }

  if (!job.workflowRunId) {
    try {
      const workflow = await startVideoGenerationWorkflowExecution({
        db: scopedDb,
        jobId: job.id,
        userId,
      });
      job = { ...job, workflowRunId: workflow.workflowRunId };
    } catch (error) {
      let billingOutcome: 'released' | 'outcome_unknown' | null = null;
      let billingSettlementStatus: 'succeeded' | 'pending' | 'terminal' | null = null;
      try {
        const settlement = await finalizeManagedUsageRequest({
          ...reservation,
          outcome: 'failed',
          actualCostCents: 0,
          usage: {
            operation: 'video',
            sourceSurface,
            provider,
            model: model.id,
            jobId: job.id,
            reason: 'durable_workflow_start_failed',
          },
        });
        billingOutcome = settlement.requestStatus === 'released' ? 'released' : 'outcome_unknown';
        billingSettlementStatus = settlement.settlementStatus;
      } catch (settlementError) {
        logger.error(
          { error: settlementError, userId, jobId: job.id },
          'Video workflow-start billing settlement is pending recovery',
        );
      }
      const failedJob = await failVideoGenerationBeforeProviderStart({
        db: scopedDb,
        jobId: job.id,
        userId,
        publicError:
          'Durable video processing could not start. The provider was not contacted; contact support if the reservation remains visible.',
        billingOutcome,
        billingSettlementStatus,
      }).catch((persistenceError) => {
        logger.error(
          { error: persistenceError, userId, jobId: job.id },
          'Video workflow-start failure could not be recorded',
        );
        return null;
      });
      if (failedJob) {
        await syncVideoGenerationTranscript(scopedDb, failedJob).catch((projectionError) => {
          logger.warn(
            { error: projectionError, jobId: failedJob.id },
            'Video workflow-start transcript projection remains pending',
          );
        });
      }
      if (failedJob?.incidentAlertStatus === 'pending') {
        await deliverPendingVideoIncidentAlert(scopedDb, failedJob).catch((alertError) => {
          logger.error(
            { error: alertError, userId, jobId: job.id },
            'Video workflow-start settlement alert remains pending',
          );
        });
      }
      logger.error({ error, userId, jobId: job.id }, 'Durable video workflow could not start');
      throw createError.serviceUnavailable(
        'Durable video processing is temporarily unavailable. The provider was not contacted.',
      );
    }
  }

  logger.info(
    {
      userId: userId,
      provider,
      model: model.id,
      durationSecs: billableDurationSecs,
      resolution,
      aspectRatio,
      generateAudio,
      promptLength: prompt.length,
      inputImageCount:
        inputImages?.kind === 'first_frame' ? 1 : (inputImages?.dataUrls.length ?? 0),
    },
    'Starting video generation task',
  );

  let providerTaskId: string | undefined;
  const submissionClaimToken = randomUUID();

  try {
    const begun = await beginVideoProviderSubmission({
      db: scopedDb,
      jobId: job.id,
      userId,
      claimToken: submissionClaimToken,
      claimSeconds: 120,
    });
    if (!begun) return { kind: 'response', response: replayResponse(request, job) };
    job = begun;
  } catch (error) {
    logger.warn({ error, jobId: job.id }, 'Video provider submission claim was not acquired');
    const current = await findMatchingReplay({
      db: scopedDb,
      userId,
      idempotencyKey,
      requestHash,
    }).catch(() => null);
    return { kind: 'response', response: replayResponse(request, current ?? job) };
  }

  try {
    if (provider === 'runway') {
      const result = await generateWithRunway(prompt, billableDurationSecs, model);
      providerTaskId = result.taskId;
    } else if (provider === 'google') {
      const result = await generateWithGoogle(
        prompt,
        billableDurationSecs,
        resolution,
        aspectRatio,
        model,
        inputImages,
      );
      providerTaskId = result.taskId;
    } else {
      const result = await generateWithOpenRouter(
        prompt,
        billableDurationSecs,
        resolution,
        aspectRatio,
        generateAudio,
        model,
        inputImages,
      );
      providerTaskId = result.taskId;
    }
    try {
      job = await recordVideoProviderTask({
        db: scopedDb,
        jobId: job.id,
        userId,
        claimToken: submissionClaimToken,
        providerTaskId,
      });
    } catch (cause) {
      const recovered = await recoverKnownProviderTaskAttachment({
        db: scopedDb,
        job,
        userId,
        claimToken: submissionClaimToken,
        providerTaskId,
      });
      if (!recovered) {
        try {
          await startVideoProviderTaskAttachmentRecovery({
            jobId: job.id,
            providerTaskId,
          });
          logger.error(
            { cause, jobId: job.id, providerTaskId },
            'Accepted video provider task moved to durable attachment recovery',
          );
          return { kind: 'response', response: replayResponse(request, job) };
        } catch (workflowError) {
          throw new VideoProviderTaskAttachmentUnavailableError(
            'The accepted provider task could not be copied into durable recovery.',
            { cause: workflowError },
          );
        }
      }
      job = recovered;
    }
  } catch (error) {
    if (error instanceof VideoProviderTaskAttachmentUnavailableError) {
      logger.error(
        { error, jobId: job.id, providerTaskId },
        'Accepted video provider task could not enter durable recovery',
      );
      try {
        await markClaimedVideoGenerationOutcomeUnknown(
          scopedDb,
          job,
          submissionClaimToken,
          providerTaskId,
        );
      } catch (settlementError) {
        logger.error(
          { error: settlementError, jobId: job.id, providerTaskId },
          'Known provider task outcome_unknown state could not be persisted',
        );
      }
      throw createError.serviceUnavailable(
        'The provider accepted this video, but AGI could not establish durable recovery. The incident was recorded; reuse the same request key to inspect it.',
      );
    }
    const isAppError = Boolean(error && typeof error === 'object' && 'statusCode' in error);
    const definitePublicError =
      isAppError && error instanceof Error && error.message.trim()
        ? error.message.trim().slice(0, 500)
        : 'The video provider rejected this generation request.';
    const ambiguous =
      error instanceof VideoProviderSubmissionOutcomeUnknownError ||
      error instanceof OpenRouterVideoSubmissionOutcomeUnknownError ||
      !isAppError;
    try {
      if (ambiguous) {
        await markClaimedVideoGenerationOutcomeUnknown(
          scopedDb,
          job,
          submissionClaimToken,
          providerTaskId,
        );
      } else {
        await failClaimedVideoGenerationJob(
          scopedDb,
          job,
          submissionClaimToken,
          definitePublicError,
        );
      }
    } catch (settlementError) {
      logger.error(
        {
          event: ambiguous
            ? 'video_outcome_unknown_unrecorded'
            : 'video_refund_settlement_unrecorded',
          error: settlementError,
          userId,
          provider,
          idempotencyKey: reservation.idempotencyKey,
        },
        'Video generation failure settlement could not be persisted',
      );
    }
    logger.warn({ userId: userId, provider }, 'Video task creation failed');

    if (!ambiguous && error && typeof error === 'object' && 'statusCode' in error) {
      throw error;
    }
    logger.error({ error, provider }, 'Video generation task creation failed');
    throw createError.serviceUnavailable(
      'The provider may have accepted this video, but AGI could not verify its task identity. Reuse the same request key to inspect the durable result.',
    );
  }

  logger.info(
    { userId: userId, provider, jobId: job.id, estimatedCostCents },
    'Video generation task durably queued',
  );

  return { kind: 'job', job };
}

export const POST = withErrorHandler((request: NextRequest) =>
  withMediaJobSpan({ media: 'video' }, async (span) => {
    const response = await handleVideoGeneration(request);
    response.headers.set(MEDIA_DIAGNOSTIC_HEADER, span.traceId);
    return response;
  }),
);

export function OPTIONS(request: NextRequest) {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, { status: 204, headers: getSecurityHeaders() })
  );
}
