'use client';

import { toast } from 'sonner';
import { useCallback, useLayoutEffect } from 'react';
import { createRequestAuthority, type RequestAuthority } from '@/lib/identity/request-authority';
import { useSessionSnapshot } from '@/lib/identity/useSessionSnapshot';
import { createManagedMediaIdempotencyKey } from '@agiworkforce/utils';
import {
  classifyManagedQuotaErrorCode,
  getModelMetadataById,
  isExecutableImageModel,
  isExecutableVideoModel,
} from '@agiworkforce/types';
import type {
  ManagedMediaImageAspectRatio,
  ManagedMediaImageOperation,
  ManagedMediaImageRef,
  ManagedMediaVideoAspectRatio,
  ManagedMediaVideoResolution,
} from '@agiworkforce/cloud-contracts';
import type { ImageGenerationStage } from '@/features/chat/lib/media-turn';
import type { PaywallRecoveryAction } from '@/features/chat/types/message-metadata';
import { onAppCommand } from '@shared/lib/app-commands';
import { reportRunningTurns } from '@shared/lib/running-turns';
import { useMediaStore } from '@shared/stores/media-store';
import {
  generateVideo as startVideoGeneration,
  getVideoStatus,
  MediaApiError,
  type VideoGenerationRequest,
  type VideoInputImages,
} from '@features/media/services/media-api-service';
import { IMAGE_GENERATION_FUNCTION_LIMIT_MS } from '@/lib/deadline-policy';
import type { MediaImageInput } from '@features/media/lib/media-image-refs';
import {
  resolveMediaImageRefs,
  type MediaImageUploadContext,
} from '@features/media/lib/media-image-upload';

const IMAGE_GENERATE_PATH = '/api/media/image/generate';
const IMAGE_RETRY_PATH = '/api/media/image/retry';
const IMAGE_STATUS_PATH = '/api/media/image/status';
const VIDEO_GENERATE_PATH = '/api/media/video/generate';

async function videoInputImageFields(
  inputImages: VideoInputImages | undefined,
  context: MediaImageUploadContext,
): Promise<Pick<VideoGenerationRequest, 'first_frame_image' | 'reference_images'>> {
  if (!inputImages) return {};
  if (inputImages.kind === 'first_frame') {
    const [firstFrame] = await resolveMediaImageRefs(
      [inputImages.image],
      [VIDEO_GENERATE_PATH],
      context,
    );
    return { first_frame_image: firstFrame! };
  }
  return {
    reference_images: await resolveMediaImageRefs(
      inputImages.images,
      [VIDEO_GENERATE_PATH],
      context,
    ),
  };
}

export interface GenerateVideoOptions {
  authority?: RequestAuthority;
  durationSecs?: number;
  resolution?: ManagedMediaVideoResolution;
  aspectRatio?: ManagedMediaVideoAspectRatio;
  provider?: 'runway' | 'google' | 'openrouter';
  modelId?: string;
  conversationId?: string;
  assistantMessageId?: string;
  inputImages?: VideoInputImages;
}

export interface StartedVideoGeneration {
  taskId: string;
  provider: 'runway' | 'google' | 'openrouter';
  model: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  estimatedDurationSecs: number;
  localJobId: string;
}

export interface CompletedVideoGeneration {
  status: 'completed';
  taskId: string;
  videoUrl: string;
  thumbnailUrl?: string;
}

export interface PendingVideoGeneration {
  status: 'pending';
  taskId: string;
  taskStatus: 'queued' | 'processing';
  progress?: number;
}

export interface FailedVideoGeneration {
  status: 'failed';
  taskId: string;
  error: string;
}

export type VideoWatchResult =
  CompletedVideoGeneration | PendingVideoGeneration | FailedVideoGeneration;

/**
 * Emitted on every poll that finds the task still running. Without it the
 * percentage the status route already reports stays inside this loop until the
 * five-minute observation deadline, so a watcher can only show elapsed time
 * while a job the provider is reporting progress for is in flight.
 */
export interface VideoProgressUpdate {
  taskStatus: 'queued' | 'processing';
  progress?: number;
}

const VIDEO_POLL_INTERVAL_MS = 5_000;
const VIDEO_POLL_TIMEOUT_MS = 5 * 60_000;

export interface GenerateImageOptions {
  authority?: RequestAuthority;
  /** Told when the request is sent and when its result arrives, the two moments the client can see. */
  onStage?: (stage: Exclude<ImageGenerationStage, 'sending'>) => void;
  /**
   * Told the key the server files the image under. The request waits for it, so a page that keeps
   * the key can ask for the image again after a reload.
   */
  beforeRequest?: (requestKey: string, stopped: AbortSignal) => Promise<void>;
  aspectRatio?: ManagedMediaImageAspectRatio;
  size?: '1024x1024' | '1792x1024' | '1024x1792';
  provider?: 'google' | 'openai';
  model?: string;
  conversationId?: string;
  /**
   * An edit of an image the caller already holds. The route validates the
   * combination (a mask belongs to inpaint and outpaint only, every operation
   * but `generate` needs a source), so this carries the caller's choice through
   * rather than re-deciding it here.
   */
  operation?: ManagedMediaImageOperation;
  /**
   * Images that do not fit the request body inline are uploaded to the
   * conversation first and sent as `asset_id`.
   */
  sourceImage?: MediaImageInput;
  maskImage?: MediaImageInput;
  referenceImages?: MediaImageInput[];
  transparentBackground?: boolean;
  cancelScope?: string;
  resumeJobId?: string;
}

export interface GeneratedImageResult {
  imageUrl: string;
  provider: 'google' | 'openai';
  model: string;
}

export type MediaPaywallRecoveryAction = PaywallRecoveryAction;

const PAYWALL_ERROR_RECOVERY: Readonly<Record<string, MediaPaywallRecoveryAction>> = {
  insufficient_credits: 'upgrade',
  usage_credits_spent: 'top_up',
  plan_upgrade_required: 'upgrade',
  subscription_required: 'subscribe',
  subscription_inactive: 'manage_billing',
};
const PAYWALL_ERROR_TYPES = new Set(['insufficient_quota', 'plan_upgrade_required']);
const MAX_MEDIA_RETRY_AFTER_SECONDS = 5 * 60;
export const IMAGE_GENERATION_TIMEOUT_CODE = 'image_generation_timeout';
const IMAGE_GENERATION_TIMEOUT_MESSAGE =
  'The image did not finish in time. Try again or pick another image model.';
export const IMAGE_GENERATION_CANCELLED_CODE = 'image_generation_cancelled';
/** The server's code for a request the image safety floor refused. */
export const IMAGE_CONTENT_POLICY_CODE = 'content_policy_violation';
const IMAGE_GENERATION_CANCELLED_MESSAGE = 'You stopped this image. Nothing was charged.';
/**
 * The cancel route's policy: an attempt already inside its provider call keeps
 * running, because neither image provider can recall a call it has started,
 * and it is delivered and charged rather than paid for and thrown away.
 */
const IMAGE_GENERATION_CANCEL_TOO_LATE_MESSAGE =
  'This image was already being made when you stopped it, so it will finish, be charged and appear in your Library.';
const IMAGE_GENERATION_CANCEL_UNCONFIRMED_MESSAGE =
  'You stopped this image. If it had already started, it may still finish and be charged; check your Library.';
export const IMAGE_JOB_IN_PROGRESS_CODE = 'image_job_in_progress';
const IMAGE_JOB_IN_PROGRESS_MESSAGE =
  'This image is still being made. It will appear in your Library when it is ready. Use Try again to show it here.';
const IMAGE_JOB_UNREACHABLE_MESSAGE =
  'The connection was lost, so this image may not have started. Check your Library before you try again.';
/** The server has no image under the key a page saved before it asked. */
export const IMAGE_NOT_STARTED_CODE = 'image_not_started';
const IMAGE_NOT_STARTED_MESSAGE = 'This image was not started. Try again.';
const IMAGE_JOB_STATUS_TIMEOUT_MS = 15_000;
const IMAGE_JOB_FOLLOW_POLL_MS = 3_000;
/**
 * How long a job is followed once its own request has ended: a request that died
 * holds the job for three minutes before the server may run it again.
 */
const IMAGE_JOB_FOLLOW_LIMIT_MS = 5 * 60_000;
/**
 * How long a job the server has not confirmed is looked for. The server checks a
 * request before it records the job, so the first answers can be "not found" for
 * an image it goes on to make.
 */
const IMAGE_JOB_CONFIRM_LIMIT_MS = 30_000;
const IMAGE_CANCEL_ATTEMPTS = 5;
const IMAGE_CANCEL_RETRY_MS = 1_000;

interface ActiveImageGeneration {
  authority: RequestAuthority;
  scope: string | null;
  controller: AbortController;
  idempotencyKey: string;
  cancelled: boolean;
  requestStarted: boolean;
  /** The job's state once the server answered the cancel, or null if it never did. */
  cancelOutcome?: Promise<string | null>;
}

const activeImageGenerations = new Map<string, ActiveImageGeneration>();

/** Whether this page itself waits for the image it asked for under this key. */
export function isImageRequestActive(requestKey: string): boolean {
  return [...activeImageGenerations.values()].some(
    ({ idempotencyKey }) => idempotencyKey === requestKey,
  );
}

type CancelAnswer = { settled: boolean; status: string | null };

async function sendImageJobCancellation(
  idempotencyKey: string,
  authority: RequestAuthority,
): Promise<CancelAnswer> {
  if (!authority.isCurrent()) return { settled: true, status: null };
  const response = await authority
    .fetch('/api/media/image/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idempotency_key: idempotencyKey }),
    })
    .catch(() => null);
  if (!response || response.status === 404) return { settled: false, status: null };
  if (!response.ok) return { settled: true, status: null };
  const body = (await response.json().catch(() => null)) as { status?: unknown } | null;
  return { settled: true, status: typeof body?.status === 'string' ? body.status : null };
}

/**
 * Asks the server to cancel, retrying while the job is not yet visible. The
 * returned promise is the first answer only, so the transcript can say what
 * the cancel did without waiting out the retries.
 */
function requestImageJobCancellation(
  idempotencyKey: string,
  authority: RequestAuthority,
): Promise<string | null> {
  const first = sendImageJobCancellation(idempotencyKey, authority);
  void first.then(async (answer) => {
    if (answer.settled) return;
    for (let attempt = 1; attempt < IMAGE_CANCEL_ATTEMPTS; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, IMAGE_CANCEL_RETRY_MS));
      if ((await sendImageJobCancellation(idempotencyKey, authority)).settled) return;
    }
  });
  return first.then((answer) => answer.status);
}

/** Waits for `work`, and no longer once the person stopped the image. */
async function untilStopped(work: Promise<void> | undefined, stopped: AbortSignal): Promise<void> {
  if (!work) return;
  let stop: () => void = () => undefined;
  const ended = new Promise<never>((_resolve, reject) => {
    stop = () => reject(stopped.reason);
  });
  stopped.addEventListener('abort', stop, { once: true });
  try {
    if (stopped.aborted) stop();
    await Promise.race([work, ended]);
  } finally {
    stopped.removeEventListener('abort', stop);
  }
}

function cancelledImageMessage(outcome: string | null, requestStarted: boolean): string {
  if (!requestStarted || outcome === 'canceled') return IMAGE_GENERATION_CANCELLED_MESSAGE;
  if (outcome === 'processing' || outcome === 'queued' || outcome === 'completed') {
    return IMAGE_GENERATION_CANCEL_TOO_LATE_MESSAGE;
  }
  return IMAGE_GENERATION_CANCEL_UNCONFIRMED_MESSAGE;
}

let releaseStopCommand: (() => void) | null = null;

function publishImageTurns(): void {
  const scopes = new Set<string>();
  for (const { scope } of activeImageGenerations.values()) if (scope !== null) scopes.add(scope);
  reportRunningTurns('images', [...scopes]);
  if (scopes.size === 0) {
    releaseStopCommand?.();
    releaseStopCommand = null;
    return;
  }
  releaseStopCommand ??= onAppCommand('stop-running-turns', () => {
    for (const { scope } of [...activeImageGenerations.values()]) {
      if (scope !== null) cancelImageGenerations(scope);
    }
  });
}

export function cancelImageGenerations(scope: string): boolean {
  let cancelled = false;
  for (const generation of activeImageGenerations.values()) {
    if (generation.scope !== scope || generation.cancelled) continue;
    generation.cancelled = true;
    generation.controller.abort();
    if (generation.requestStarted) {
      generation.cancelOutcome = requestImageJobCancellation(
        generation.idempotencyKey,
        generation.authority,
      );
    }
    cancelled = true;
  }
  return cancelled;
}

function retryAtFromStructuredSeconds(value: unknown): string | undefined {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > MAX_MEDIA_RETRY_AFTER_SECONDS
  ) {
    return undefined;
  }
  return new Date(Date.now() + value * 1_000).toISOString();
}

function mediaPaywallRecoveryAction(input: {
  status?: number;
  code?: string;
  type?: string;
}): MediaPaywallRecoveryAction | null {
  const codeRecovery = input.code ? PAYWALL_ERROR_RECOVERY[input.code] : undefined;
  if (codeRecovery) return codeRecovery;
  if (classifyManagedQuotaErrorCode(input.code)) return 'view_usage';
  if (input.type && PAYWALL_ERROR_TYPES.has(input.type)) return 'upgrade';
  if (input.status === 402) return 'upgrade';
  return null;
}

export class MediaGenerationApiError extends Error {
  status: number | undefined;
  code: string | undefined;
  type: string | undefined;
  currentPlan: string | undefined;
  requiredPlans: readonly string[] | undefined;
  resetAt: string | undefined;
  jobId: string | undefined;
  recoveryAction: MediaPaywallRecoveryAction | null;
  isPaywall: boolean;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      type?: string;
      currentPlan?: string;
      requiredPlans?: readonly string[];
      resetAt?: string;
      jobId?: string;
    } = {},
  ) {
    super(message);
    this.name = 'MediaGenerationApiError';
    this.status = options.status;
    this.code = options.code;
    this.type = options.type;
    this.currentPlan = options.currentPlan;
    this.requiredPlans = options.requiredPlans;
    this.resetAt = options.resetAt;
    this.jobId = options.jobId;
    this.recoveryAction = mediaPaywallRecoveryAction(options);
    this.isPaywall = this.recoveryAction !== null;
  }
}

function objectUrlFromBase64(b64: string | undefined): string | undefined {
  if (!b64) return undefined;
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return undefined;
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    console.warn(
      '[media] Object storage is not configured on this deployment, so the generated image was returned inline. It is shown from an in-memory blob: URL and will not survive a reload. Configure CLOUDFLARE_R2_* to persist generated media.',
    );
    return URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
  } catch {
    return undefined;
  }
}

function toMediaGenerationError(err: unknown): unknown {
  if (!(err instanceof MediaApiError)) return err;
  return new MediaGenerationApiError(err.message, {
    ...(err.status !== undefined ? { status: err.status } : {}),
    ...(err.code !== undefined ? { code: err.code } : {}),
    ...(err.type !== undefined ? { type: err.type } : {}),
    ...(err.currentPlan !== undefined ? { currentPlan: err.currentPlan } : {}),
    ...(err.requiredPlans !== undefined ? { requiredPlans: err.requiredPlans } : {}),
    ...(err.resetAt !== undefined ? { resetAt: err.resetAt } : {}),
  });
}

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' && err !== null && (err as { name?: unknown }).name === 'AbortError'
  );
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function sleepUnlessAborted(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
}

interface ImageApiErrorDetail {
  message?: string;
  code?: string;
  type?: string;
  current_plan?: unknown;
  required_plans?: unknown;
  reset_at?: unknown;
  resets_at?: unknown;
}

interface ImageApiBody {
  error?: ImageApiErrorDetail | string;
  retry_after_seconds?: unknown;
  job_id?: unknown;
  retryable?: unknown;
  status?: unknown;
  provider?: unknown;
  model?: unknown;
  images?: Array<{ url?: string }>;
}

function imageGenerationApiError(status: number, body: ImageApiBody): MediaGenerationApiError {
  const errorField = body.error;
  const detail = typeof errorField === 'object' && errorField !== null ? errorField : undefined;
  const message =
    detail?.message ||
    (typeof errorField === 'string' ? errorField : undefined) ||
    `Request failed: ${status}`;
  const currentPlan = typeof detail?.current_plan === 'string' ? detail.current_plan : undefined;
  const requiredPlansField = detail?.required_plans;
  const requiredPlans = Array.isArray(requiredPlansField)
    ? requiredPlansField.filter((plan: unknown): plan is string => typeof plan === 'string')
    : undefined;
  const resetAt =
    typeof detail?.resets_at === 'string'
      ? detail.resets_at
      : typeof detail?.reset_at === 'string'
        ? detail.reset_at
        : status === 429
          ? retryAtFromStructuredSeconds(body.retry_after_seconds)
          : undefined;
  const jobId =
    typeof body.job_id === 'string' && body.retryable === true ? body.job_id : undefined;
  return new MediaGenerationApiError(message, {
    status,
    code: detail?.code,
    type: detail?.type,
    currentPlan,
    requiredPlans,
    resetAt,
    jobId,
  });
}

function deliveredImageResult(
  resultUrl: string | undefined,
  provider: unknown,
  catalogModelId: unknown,
): GeneratedImageResult {
  if (!resultUrl) throw new Error('No image URL in response');
  const catalogModel =
    typeof catalogModelId === 'string' ? getModelMetadataById(catalogModelId) : null;
  if (
    !isExecutableImageModel(catalogModel) ||
    (provider !== 'google' && provider !== 'openai') ||
    catalogModel.provider !== provider
  ) {
    throw new Error('Image response did not include valid canonical model provenance');
  }
  return { imageUrl: resultUrl, provider, model: catalogModel.id };
}

interface ImageEditFields {
  source_image?: ManagedMediaImageRef;
  mask_image?: ManagedMediaImageRef;
  reference_images?: ManagedMediaImageRef[];
}

/**
 * The edit's images as one request carries them. Generate and retry send the
 * same fields, so they are sized for the smaller of the two bodies.
 */
async function imageEditFields(
  options: GenerateImageOptions,
  context: MediaImageUploadContext,
): Promise<ImageEditFields> {
  const references = options.referenceImages ?? [];
  const inputs = [
    ...(options.sourceImage ? [options.sourceImage] : []),
    ...(options.maskImage ? [options.maskImage] : []),
    ...references,
  ];
  const refs = await resolveMediaImageRefs(
    inputs,
    [IMAGE_GENERATE_PATH, IMAGE_RETRY_PATH],
    context,
  );
  let next = 0;
  const source = options.sourceImage ? refs[next++] : undefined;
  const mask = options.maskImage ? refs[next++] : undefined;
  const referenceRefs = refs.slice(next);
  return {
    ...(source ? { source_image: source } : {}),
    ...(mask ? { mask_image: mask } : {}),
    ...(referenceRefs.length > 0 ? { reference_images: referenceRefs } : {}),
  };
}

/** The request ended with nothing from the route, which may still be making the image. */
class ImageRequestUnansweredError extends Error {}

/** The route always answers in JSON, so a server error without it came from in front of it. */
async function imageRouteBody(response: Response): Promise<ImageApiBody> {
  const body = (await response.json().catch(() => null)) as ImageApiBody | null;
  if (body) return body;
  if (response.status >= 500) throw new ImageRequestUnansweredError('Generation failed');
  return { error: 'Generation failed' };
}

function endedUnanswered(err: unknown): boolean {
  // A request the network dropped rejects with a TypeError.
  return (
    isAbortError(err) || err instanceof TypeError || err instanceof ImageRequestUnansweredError
  );
}

function isImageJobRunning(body: ImageApiBody): boolean {
  return body.status === 'queued' || body.status === 'processing';
}

function imageJobInProgress(jobId: string): MediaGenerationApiError {
  return new MediaGenerationApiError(IMAGE_JOB_IN_PROGRESS_MESSAGE, {
    code: IMAGE_JOB_IN_PROGRESS_CODE,
    jobId,
  });
}

type ImageJobLookup = { job_id: string } | { idempotency_key: string };

function imageStatusUrl(lookup: ImageJobLookup): string {
  return `${IMAGE_STATUS_PATH}?${new URLSearchParams(lookup)}`;
}

/**
 * Follows a job whose request ended without an answer. The server keeps working
 * on it and charges for what it makes, so it is not a failure until the job says
 * so. Null when the server had time to record a job under that key and has none.
 */
async function followImageJob(input: {
  authority: RequestAuthority;
  lookup: ImageJobLookup;
  /** When the request that makes the job was sent. */
  sentAt: number;
  signal: AbortSignal;
}): Promise<GeneratedImageResult | null> {
  const startedAt = Date.now();
  const knownJobId = 'job_id' in input.lookup ? input.lookup.job_id : undefined;
  let confirmedJobId: string | undefined;
  for (;;) {
    input.signal.throwIfAborted();
    const response = await input.authority
      .fetch(imageStatusUrl(input.lookup), {
        method: 'GET',
        signal: AbortSignal.any([input.signal, AbortSignal.timeout(IMAGE_JOB_STATUS_TIMEOUT_MS)]),
      })
      .catch(() => null);
    input.authority.assertCurrent();
    const notFound = response?.status === 403 || response?.status === 404;
    if (notFound && (knownJobId || Date.now() - input.sentAt >= IMAGE_JOB_CONFIRM_LIMIT_MS)) {
      return null;
    }
    if (response?.ok) {
      const snapshot = (await response.json().catch(() => ({}))) as ImageApiBody;
      input.authority.assertCurrent();
      if (typeof snapshot.job_id === 'string') confirmedJobId = snapshot.job_id;
      if (snapshot.status === 'completed') {
        return deliveredImageResult(snapshot.images?.[0]?.url, snapshot.provider, snapshot.model);
      }
      if (snapshot.status === 'failed') throw imageGenerationApiError(422, snapshot);
      if (snapshot.status === 'canceled') {
        throw new MediaGenerationApiError(IMAGE_GENERATION_CANCELLED_MESSAGE, {
          code: IMAGE_GENERATION_CANCELLED_CODE,
        });
      }
    }
    const waited = Date.now() - startedAt;
    if (confirmedJobId) {
      if (waited >= IMAGE_JOB_FOLLOW_LIMIT_MS) throw imageJobInProgress(confirmedJobId);
    } else if (!notFound && waited >= IMAGE_JOB_CONFIRM_LIMIT_MS) {
      throw new MediaGenerationApiError(IMAGE_JOB_UNREACHABLE_MESSAGE, {
        code: IMAGE_GENERATION_TIMEOUT_CODE,
        jobId: knownJobId,
      });
    }
    await sleepUnlessAborted(IMAGE_JOB_FOLLOW_POLL_MS, input.signal);
  }
}

/** A refusal that never reached the job says nothing about it, so the job can still be resumed. */
function keepingJob(status: number, body: ImageApiBody, jobId: string): MediaGenerationApiError {
  return imageGenerationApiError(
    status,
    body.job_id === undefined ? { ...body, job_id: jobId, retryable: true } : body,
  );
}

async function resumeImageJob(input: {
  authority: RequestAuthority;
  jobId: string;
  signal: AbortSignal;
  editFields: ImageEditFields;
}): Promise<GeneratedImageResult | null> {
  const { authority, jobId, signal } = input;
  const statusResponse = await authority.fetch(imageStatusUrl({ job_id: jobId }), {
    method: 'GET',
    signal,
  });
  if (statusResponse.status === 403 || statusResponse.status === 404) return null;
  const snapshot = (await statusResponse.json().catch(() => ({}))) as ImageApiBody;
  authority.assertCurrent();
  if (!statusResponse.ok) throw keepingJob(statusResponse.status, snapshot, jobId);
  if (snapshot.status === 'completed') {
    return deliveredImageResult(snapshot.images?.[0]?.url, snapshot.provider, snapshot.model);
  }
  if (isImageJobRunning(snapshot)) throw imageJobInProgress(jobId);
  if (snapshot.status !== 'failed' || snapshot.retryable !== true) return null;

  const retryResponse = await authority.fetch(IMAGE_RETRY_PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ job_id: jobId, ...input.editFields }),
    signal,
  });
  const retried = await imageRouteBody(retryResponse);
  authority.assertCurrent();
  if (retryResponse.status === 409) {
    const code =
      typeof retried.error === 'object' && retried.error !== null ? retried.error.code : undefined;
    if (code === 'image_job_not_retryable') return null;
    throw imageJobInProgress(jobId);
  }
  if (retried.status === 'completed' && retryResponse.ok) {
    return deliveredImageResult(retried.images?.[0]?.url, retried.provider, retried.model);
  }
  if (isImageJobRunning(retried)) throw imageJobInProgress(jobId);
  if (retried.status === 'canceled') return null;
  throw keepingJob(retryResponse.status, retried, jobId);
}

export function useMediaGeneration() {
  const { addJob, updateJob, retireStaleJobs } = useMediaStore();
  const captureSessionSnapshot = useSessionSnapshot();
  useLayoutEffect(() => {
    retireStaleJobs();
  });
  const bindAuthority = useCallback(
    (existing?: RequestAuthority): RequestAuthority => {
      retireStaleJobs();
      if (existing) {
        existing.assertCurrent();
        return existing;
      }
      const session = captureSessionSnapshot();
      if (!session) throw new Error('Not authenticated');
      return createRequestAuthority(session);
    },
    [captureSessionSnapshot, retireStaleJobs],
  );

  const generateImage = useCallback(
    async (prompt: string, options: GenerateImageOptions = {}) => {
      const authority = bindAuthority(options.authority);
      const jobId = crypto.randomUUID();
      const idempotencyKey = createManagedMediaIdempotencyKey({
        surface: 'web',
        operation: 'image',
        operationId: jobId,
      });
      addJob(
        {
          id: jobId,
          type: 'image',
          prompt,
          status: 'generating',
          size: options.aspectRatio ?? options.size ?? '1024x1024',
          provider: options.provider,
          createdAt: new Date().toISOString(),
        },
        authority.session,
      );

      const deadline = new AbortController();
      let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
      const active: ActiveImageGeneration = {
        authority,
        scope: options.cancelScope ?? null,
        controller: deadline,
        idempotencyKey,
        cancelled: false,
        requestStarted: false,
      };
      activeImageGenerations.set(jobId, active);
      publishImageTurns();

      const dispatchAuthority = createRequestAuthority(
        authority.session,
        () => authority.isCurrent() && (!active.cancelled || active.requestStarted),
        () => {
          active.requestStarted = true;
          deadlineTimer = setTimeout(() => deadline.abort(), IMAGE_GENERATION_FUNCTION_LIMIT_MS);
          options.onStage?.('generating');
        },
      );
      let lookup: ImageJobLookup = options.resumeJobId
        ? { job_id: options.resumeJobId }
        : { idempotency_key: idempotencyKey };
      let sentAt = Date.now();
      const finish = (result: GeneratedImageResult): GeneratedImageResult => {
        updateJob(jobId, {
          status: 'completed',
          resultUrl: result.imageUrl,
          completedAt: new Date().toISOString(),
        });
        return result;
      };
      try {
        // Uploaded under the caller's authority, not the dispatch one: the
        // dispatch's first request is what starts the generation deadline and
        // makes a stop a cancel of a paid job, and an upload is neither.
        const editFields = await imageEditFields(options, {
          authority,
          signal: deadline.signal,
          ...(options.conversationId ? { conversationId: options.conversationId } : {}),
        });
        if (options.resumeJobId) {
          const resumed = await resumeImageJob({
            authority: dispatchAuthority,
            jobId: options.resumeJobId,
            signal: deadline.signal,
            editFields,
          });
          if (resumed) return finish(resumed);
          lookup = { idempotency_key: idempotencyKey };
        }

        await untilStopped(
          options.beforeRequest?.(idempotencyKey, deadline.signal),
          deadline.signal,
        );
        sentAt = Date.now();
        const response = await dispatchAuthority.fetch(IMAGE_GENERATE_PATH, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify({
            prompt,
            ...(options.conversationId ? { conversation_id: options.conversationId } : {}),
            ...(options.aspectRatio ? { aspect_ratio: options.aspectRatio } : {}),
            ...(options.size ? { size: options.size } : {}),
            ...(options.provider ? { provider: options.provider } : {}),
            ...(options.model ? { model: options.model } : {}),
            ...(options.operation ? { operation: options.operation } : {}),
            ...editFields,
            ...(options.transparentBackground ? { transparent_background: true } : {}),
          }),
          signal: deadline.signal,
        });

        if (!response.ok) {
          const err = await imageRouteBody(response);
          dispatchAuthority.assertCurrent();
          throw imageGenerationApiError(response.status, err);
        }

        const data = (await response.json()) as {
          images?: Array<{ url?: string; b64_json?: string }>;
          persisted?: boolean;
          provider?: unknown;
          catalog_model?: unknown;
          model_notice?: unknown;
        };
        dispatchAuthority.assertCurrent();
        if (typeof data.model_notice === 'string') toast.info(data.model_notice);
        options.onStage?.('saving');
        const first = data.images?.[0];
        const resultUrl = first?.url ?? objectUrlFromBase64(first?.b64_json);

        return finish(deliveredImageResult(resultUrl, data.provider, data.catalog_model));
      } catch (caught) {
        authority.assertCurrent();
        let err: unknown = caught;
        if (endedUnanswered(caught) && active.requestStarted && !active.cancelled) {
          active.controller = new AbortController();
          const { signal } = active.controller;
          try {
            let followed = await followImageJob({ authority, lookup, sentAt, signal });
            if (!followed) {
              // A job recorded after the last look is cancelled, unless it is
              // already being made: then it is charged, so it has to be shown.
              const late = await requestImageJobCancellation(idempotencyKey, authority);
              if (late !== null && late !== 'canceled') {
                lookup = { idempotency_key: idempotencyKey };
                followed = await followImageJob({ authority, lookup, sentAt, signal });
              }
            }
            if (followed) return finish(followed);
          } catch (followError) {
            err = followError;
          }
          authority.assertCurrent();
        }
        const cancelOutcome = active.cancelled ? await (active.cancelOutcome ?? null) : null;
        authority.assertCurrent();
        const error = active.cancelled
          ? new MediaGenerationApiError(
              cancelledImageMessage(cancelOutcome, active.requestStarted),
              { code: IMAGE_GENERATION_CANCELLED_CODE },
            )
          : isAbortError(err)
            ? new MediaGenerationApiError(IMAGE_GENERATION_TIMEOUT_MESSAGE, {
                code: IMAGE_GENERATION_TIMEOUT_CODE,
              })
            : err;
        const message = error instanceof Error ? error.message : 'Unknown error';
        updateJob(jobId, { status: 'failed', errorMessage: message });
        throw error;
      } finally {
        if (deadlineTimer !== undefined) clearTimeout(deadlineTimer);
        activeImageGenerations.delete(jobId);
        publishImageTurns();
        retireStaleJobs();
      }
    },
    [addJob, updateJob, bindAuthority, retireStaleJobs],
  );

  /** Waits for an image asked for before the page was reloaded, without asking for it again. */
  const followImage = useCallback(
    async (
      requestKey: string,
      options: { authority?: RequestAuthority; cancelScope: string; requestedAt: number },
    ): Promise<GeneratedImageResult> => {
      const authority = bindAuthority(options.authority);
      const active: ActiveImageGeneration = {
        authority,
        scope: options.cancelScope,
        controller: new AbortController(),
        idempotencyKey: requestKey,
        cancelled: false,
        requestStarted: true,
      };
      activeImageGenerations.set(requestKey, active);
      publishImageTurns();
      try {
        const followed = await followImageJob({
          authority,
          lookup: { idempotency_key: requestKey },
          sentAt: options.requestedAt,
          signal: active.controller.signal,
        });
        if (!followed) {
          throw new MediaGenerationApiError(IMAGE_NOT_STARTED_MESSAGE, {
            code: IMAGE_NOT_STARTED_CODE,
          });
        }
        return followed;
      } catch (error) {
        authority.assertCurrent();
        if (!active.cancelled) throw error;
        const outcome = await (active.cancelOutcome ?? null);
        authority.assertCurrent();
        throw new MediaGenerationApiError(cancelledImageMessage(outcome, true), {
          code: IMAGE_GENERATION_CANCELLED_CODE,
        });
      } finally {
        activeImageGenerations.delete(requestKey);
        publishImageTurns();
      }
    },
    [bindAuthority],
  );

  const startVideo = useCallback(
    async (prompt: string, options: GenerateVideoOptions = {}): Promise<StartedVideoGeneration> => {
      const authority = bindAuthority(options.authority);
      const jobId = crypto.randomUUID();
      addJob(
        {
          id: jobId,
          type: 'video',
          prompt,
          status: 'generating',
          ...(options.provider ? { provider: options.provider } : {}),
          createdAt: new Date().toISOString(),
        },
        authority.session,
      );

      try {
        const inputImageFields = await videoInputImageFields(options.inputImages, {
          authority,
          ...(options.conversationId ? { conversationId: options.conversationId } : {}),
        });
        const started = await startVideoGeneration(
          {
            prompt,
            ...(options.durationSecs !== undefined ? { duration_secs: options.durationSecs } : {}),
            ...(options.resolution ? { resolution: options.resolution } : {}),
            ...(options.aspectRatio ? { aspect_ratio: options.aspectRatio } : {}),
            ...(options.provider ? { provider: options.provider } : {}),
            ...(options.modelId ? { model: options.modelId } : {}),
            ...(options.conversationId ? { conversation_id: options.conversationId } : {}),
            ...(options.assistantMessageId
              ? { assistant_message_id: options.assistantMessageId }
              : {}),
            ...inputImageFields,
          },
          authority,
        ).catch((err: unknown) => {
          throw toMediaGenerationError(err);
        });

        authority.assertCurrent();
        const catalogModel = getModelMetadataById(started.model);
        const expectedProvider =
          catalogModel?.provider === 'open_router' ? 'openrouter' : catalogModel?.provider;
        if (
          !isExecutableVideoModel(catalogModel) ||
          (started.provider !== 'google' &&
            started.provider !== 'runway' &&
            started.provider !== 'openrouter') ||
          expectedProvider !== started.provider
        ) {
          throw new Error('Video response did not include valid canonical model provenance');
        }
        if (typeof started.model_notice === 'string') toast.info(started.model_notice);
        return {
          taskId: started.task_id,
          provider: started.provider,
          model: catalogModel.id,
          status: started.status,
          estimatedDurationSecs: started.estimated_duration_secs,
          localJobId: jobId,
        };
      } catch (err) {
        authority.assertCurrent();
        const message = err instanceof Error ? err.message : 'Unknown error';
        updateJob(jobId, { status: 'failed', errorMessage: message });
        throw err;
      } finally {
        retireStaleJobs();
      }
    },
    [addJob, updateJob, bindAuthority, retireStaleJobs],
  );

  const watchVideo = useCallback(
    async (
      taskId: string,
      options: {
        authority?: RequestAuthority;
        localJobId?: string;
        timeoutMs?: number;
        onProgress?: (update: VideoProgressUpdate) => void;
      } = {},
    ): Promise<VideoWatchResult> => {
      const authority = bindAuthority(options.authority);
      const localJobId = options.localJobId ?? taskId;
      const deadline = Date.now() + (options.timeoutMs ?? VIDEO_POLL_TIMEOUT_MS);
      let lastStatus: 'queued' | 'processing' = 'queued';
      let lastProgress: number | undefined;

      try {
        for (;;) {
          await sleep(VIDEO_POLL_INTERVAL_MS);
          authority.assertCurrent();
          const status = await getVideoStatus(taskId, authority).catch((err: unknown) => {
            throw toMediaGenerationError(err);
          });

          authority.assertCurrent();
          if (status.status === 'completed') {
            if (!status.video_url) throw new Error('Video finished with no URL');
            const result: CompletedVideoGeneration = {
              status: 'completed',
              taskId,
              videoUrl: status.video_url,
              ...(status.thumbnail_url ? { thumbnailUrl: status.thumbnail_url } : {}),
            };
            updateJob(localJobId, {
              status: 'completed',
              resultUrl: result.videoUrl,
              ...(result.thumbnailUrl ? { thumbnailUrl: result.thumbnailUrl } : {}),
              completedAt: new Date().toISOString(),
            });
            return result;
          }
          if (status.status === 'failed' || status.status === 'timeout') {
            const message = status.error || `Video generation ${status.status}`;
            updateJob(localJobId, { status: 'failed', errorMessage: message });
            return { status: 'failed', taskId, error: message };
          }
          lastStatus = status.status;
          lastProgress = status.progress;
          options.onProgress?.({
            taskStatus: lastStatus,
            ...(lastProgress === undefined ? {} : { progress: lastProgress }),
          });
          if (Date.now() >= deadline) {
            return {
              status: 'pending',
              taskId,
              taskStatus: lastStatus,
              ...(lastProgress === undefined ? {} : { progress: lastProgress }),
            };
          }
        }
      } finally {
        retireStaleJobs();
      }
    },
    [updateJob, bindAuthority, retireStaleJobs],
  );

  const generateVideo = useCallback(
    async (prompt: string, options: GenerateVideoOptions = {}): Promise<VideoWatchResult> => {
      const authority = bindAuthority(options.authority);
      const started = await startVideo(prompt, { ...options, authority });
      return watchVideo(started.taskId, { localJobId: started.localJobId, authority });
    },
    [startVideo, watchVideo, bindAuthority],
  );

  return {
    generateImage,
    followImage,
    generateVideo,
    startVideoGeneration: startVideo,
    watchVideoGeneration: watchVideo,
  };
}
