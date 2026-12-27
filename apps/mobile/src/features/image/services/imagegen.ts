import * as Crypto from 'expo-crypto';

import { api } from '@/services/api';
import { ApiHttpError } from '@/services/apiErrors';
import { ensureCloudSendConsent } from '@/services/llmGate';
import { FEATURES } from '@/lib/v1FeatureFlags';
import { API_URL } from '@/lib/constants';
import { isImageGenerationStopped, rememberStoppedImageGeneration } from './imageGenerationStops';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
} from '@/src/features/auth/services/cloudAccountSession';
import { watchMediaJob } from '@/src/features/media/watchMediaJob';
import { createManagedMediaIdempotencyKey } from '@agiworkforce/utils/managed-media-idempotency';
import type { ManagedMediaImageGenerationRequest } from '@agiworkforce/cloud-contracts';
import { IN_FLIGHT_IMAGE_JOB_STATUSES, type ImageJobStatus } from '@agiworkforce/types';

export type ImageGenRequest = ManagedMediaImageGenerationRequest;

export interface ImageGenResponse {
  success?: boolean;
  id?: string;
  job_id?: string;
  status?: ImageJobStatus;
  images?: GeneratedImage[];
  provider?: string;
  model?: string;
  cost_estimate?: number;
  latency_ms?: number;
  persisted?: boolean;
  error?: string;
  retryable?: boolean;
}

export interface GeneratedImage {
  url?: string;
  b64_json?: string;
  revisedPrompt?: string;
}

const IMAGE_JOB_POLL_MS = 2_000;
const IMAGE_JOB_MAX_CHECKS = 85;
const PENDING_JOB_STATUSES: ReadonlySet<ImageJobStatus> = new Set(IN_FLIGHT_IMAGE_JOB_STATUSES);

export class ImageGenerationStoppedError extends Error {
  constructor() {
    super('Image generation was stopped.');
    this.name = 'ImageGenerationStoppedError';
  }
}

/**
 * Submit an image generation request as a durable job and follow it to the
 * end. A slow provider then outlives the submitting request instead of failing
 * it, and a retry of the same turn reuses the job its key already names.
 * @throws {MediaJobStillRunningError} When the job outlasts the wait
 * @throws {Error} When the submission fails or the server refuses it
 */
export async function generateImage(
  request: ImageGenRequest,
  options: { operationId?: string } = {},
): Promise<ImageGenResponse> {
  if (!FEATURES.imageGen) throw new Error('imagegen: image generation not available in v1');
  if (!request.prompt.trim()) {
    throw new Error('Image generation requires a non-empty prompt');
  }

  await ensureCloudSendConsent();
  const operationId = options.operationId ?? Crypto.randomUUID();
  if (isImageGenerationStopped(operationId)) throw new ImageGenerationStoppedError();
  const submitted = await api.post<ImageGenResponse>(
    '/api/media/image/generate',
    { ...request, async: true },
    { headers: { 'Idempotency-Key': imageIdempotencyKey(operationId) } },
  );
  if (isImageGenerationStopped(operationId)) {
    await cancelImageGeneration(operationId).catch(() => undefined);
    throw new ImageGenerationStoppedError();
  }
  const { job_id: jobId } = submitted;
  if (!jobId) return submitted;
  return watchMediaJob({
    first: submitted,
    read: () =>
      api.get<ImageGenResponse>(`/api/media/image/status?job_id=${encodeURIComponent(jobId)}`),
    ...imageJobWatch(operationId),
  });
}

export function isImageJobRunning(job: ImageGenResponse | null): boolean {
  return Boolean(job?.status && PENDING_JOB_STATUSES.has(job.status));
}

function imageJobWatch(operationId: string) {
  const account = captureCloudAccountEpoch();
  return {
    isRunning: isImageJobRunning,
    assertWanted: () => {
      const accountLeft = account !== null && !isCloudAccountEpochCurrent(account);
      if (accountLeft || isImageGenerationStopped(operationId)) {
        throw new ImageGenerationStoppedError();
      }
    },
    intervalMs: IMAGE_JOB_POLL_MS,
    maxChecks: IMAGE_JOB_MAX_CHECKS,
  };
}

/** The job this turn started, or null when the server never took one on for it. */
export async function readImageJob(operationId: string): Promise<ImageGenResponse | null> {
  try {
    return await api.get<ImageGenResponse>(
      `/api/media/image/status?idempotency_key=${encodeURIComponent(imageIdempotencyKey(operationId))}`,
    );
  } catch (error) {
    if (error instanceof ApiHttpError && error.status === 404) return null;
    throw error;
  }
}

/** Follows a job an earlier wait left, found by the turn that started it. */
export function followImageJob(
  operationId: string,
  maxChecks = IMAGE_JOB_MAX_CHECKS,
): Promise<ImageGenResponse | null> {
  return watchMediaJob<ImageGenResponse | null>({
    read: () => readImageJob(operationId),
    ...imageJobWatch(operationId),
    maxChecks,
  });
}

function imageIdempotencyKey(operationId: string): string {
  return createManagedMediaIdempotencyKey({ surface: 'mobile', operation: 'image', operationId });
}

export async function cancelImageGeneration(operationId: string): Promise<ImageGenResponse | null> {
  rememberStoppedImageGeneration(operationId);
  try {
    return await api.post<ImageGenResponse>('/api/media/image/cancel', {
      idempotency_key: imageIdempotencyKey(operationId),
    });
  } catch (error) {
    if (error instanceof ApiHttpError && error.status === 404) return null;
    throw error;
  }
}

export function getGeneratedImageUri(image: GeneratedImage | undefined): string | null {
  if (!image) return null;
  if (image.url) return image.url;
  if (image.b64_json) return `data:image/png;base64,${image.b64_json}`;
  return null;
}

const DURABLE_GENERATED_IMAGE_PATH =
  /^\/api\/files\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function getDurableGeneratedImagePath(image: GeneratedImage | undefined): string | null {
  const candidate = image?.url?.trim();
  return candidate && DURABLE_GENERATED_IMAGE_PATH.test(candidate) ? candidate : null;
}

export function getDurableGeneratedImageAssetId(path: string): string | null {
  const candidate = path.trim();
  if (!DURABLE_GENERATED_IMAGE_PATH.test(candidate)) return null;
  return candidate.slice(candidate.lastIndexOf('/') + 1).toLowerCase();
}

const DURABLE_IMAGE_THUMBNAIL_PATH =
  /^\/api\/files\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/thumbnail$/i;

/** A picture kept as a project's source, served by its project. */
const PROJECT_SOURCE_PATH =
  /^\/api\/projects\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/knowledge-files\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function resolveGeneratedImageUri(path: string): string | null {
  const candidate = path.trim();
  if (
    !DURABLE_GENERATED_IMAGE_PATH.test(candidate) &&
    !DURABLE_IMAGE_THUMBNAIL_PATH.test(candidate) &&
    !PROJECT_SOURCE_PATH.test(candidate)
  )
    return null;
  return `${API_URL.replace(/\/+$/, '')}${candidate}`;
}
