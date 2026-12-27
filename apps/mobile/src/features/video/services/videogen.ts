import * as Crypto from 'expo-crypto';
import {
  getVideoDurationOptionsForModel,
  getVideoQualityOptionsForModel,
} from '@agiworkforce/types';

import { api } from '@/services/api';
import { ensureCloudSendConsent } from '@/services/llmGate';
import { watchMediaJob } from '@/src/features/media/watchMediaJob';
import { resolveGeneratedVideoUri } from './videoUri';
import { createManagedMediaIdempotencyKey } from '@agiworkforce/utils/managed-media-idempotency';
import type { ManagedMediaVideoGenerationRequest } from '@agiworkforce/cloud-contracts';

export type VideoGenRequest = ManagedMediaVideoGenerationRequest & { conversation_id?: string };

export interface VideoGenStartResponse {
  success?: boolean;
  task_id: string;
  status: 'queued' | 'processing';
  provider?: string;
  model?: string;
  estimated_duration_secs?: number;
}

export interface VideoGenStatusResponse {
  success?: boolean;
  task_id: string;
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'timeout';
  video_url?: string;
  thumbnail_url?: string;
  progress?: number;
  error?: string;
}

export interface GeneratedVideo {
  videoUrl: string;
  thumbnailUrl?: string;
}

export class VideoGenerationFailedError extends Error {
  constructor(
    message: string,
    readonly publicMessage: string | null,
  ) {
    super(message);
    this.name = 'VideoGenerationFailedError';
  }
}

export const VIDEO_POLL_INTERVAL_MS = 5_000;
const VIDEO_POLL_MAX_CHECKS = 60;

export function supportedVideoDurationSecs(
  model: string,
  aspectRatio: string | undefined,
  resolution: string | undefined,
): number | undefined {
  const quality = getVideoQualityOptionsForModel(model, aspectRatio).find(
    (option) => option.id === resolution,
  );
  return getVideoDurationOptionsForModel(model, quality)[0];
}

export function withSupportedVideoDuration(request: VideoGenRequest): VideoGenRequest {
  if (request.duration_secs !== undefined || !request.model) return request;
  const durationSecs = supportedVideoDurationSecs(
    request.model,
    request.aspect_ratio,
    request.resolution,
  );
  return durationSecs === undefined ? request : { ...request, duration_secs: durationSecs };
}

/**
 * Create a video generation task.
 *
 * `Idempotency-Key` is REQUIRED by `/api/media/video/generate`, the route calls
 * `parseManagedUsageIdempotencyKey` before doing any work. The key is derived
 * ONCE per user action so a transport retry settles the same task rather than
 * billing a second generation.
 *
 * @throws {Error} On network or server errors.
 */
export async function startVideoGeneration(
  request: VideoGenRequest,
  options: { operationId?: string } = {},
): Promise<VideoGenStartResponse> {
  if (!request.prompt.trim()) {
    throw new Error('Video generation requires a non-empty prompt');
  }
  await ensureCloudSendConsent();

  const idempotencyKey = createManagedMediaIdempotencyKey({
    surface: 'mobile',
    operation: 'video',
    operationId: options.operationId ?? Crypto.randomUUID(),
  });

  return api.post<VideoGenStartResponse>(
    '/api/media/video/generate',
    withSupportedVideoDuration(request),
    { headers: { 'Idempotency-Key': idempotencyKey } },
  );
}

export async function getVideoStatus(taskId: string): Promise<VideoGenStatusResponse> {
  return api.get<VideoGenStatusResponse>(
    `/api/media/video/status?task_id=${encodeURIComponent(taskId)}`,
  );
}

export function isVideoJobRunning(job: VideoGenStatusResponse): boolean {
  return job.status === 'queued' || job.status === 'processing';
}

export interface VideoGenCancelResponse {
  success?: boolean;
  task_id: string;
  status: VideoGenStatusResponse['status'];
  cancel_requested?: boolean;
  provider_cancellation?: string;
  message?: string;
}

export async function cancelVideoGeneration(taskId: string): Promise<VideoGenCancelResponse> {
  return api.post<VideoGenCancelResponse>('/api/media/video/cancel', { task_id: taskId });
}

export function generatedVideoFromStatus(status: VideoGenStatusResponse): GeneratedVideo {
  if (!status.video_url) throw new Error('Video finished with no URL');
  const videoUrl = resolveGeneratedVideoUri(status.video_url);
  if (!videoUrl) throw new Error('Video finished with an address this app cannot open');
  return {
    videoUrl,
    ...(status.thumbnail_url ? { thumbnailUrl: status.thumbnail_url } : {}),
  };
}

export interface GenerateVideoOptions {
  operationId?: string;
  onTaskCreated?: (taskId: string) => void;
  onProgress?: (progress: number | undefined, status: VideoGenStatusResponse['status']) => void;
  shouldCancel?: () => boolean;
}

export async function generateVideo(
  request: VideoGenRequest,
  options: GenerateVideoOptions = {},
): Promise<GeneratedVideo> {
  const started = await startVideoGeneration(
    request,
    options.operationId ? { operationId: options.operationId } : {},
  );
  options.onTaskCreated?.(started.task_id);

  return followVideoJob(started.task_id, options);
}

export async function followVideoJob(
  taskId: string,
  options: Pick<GenerateVideoOptions, 'onProgress' | 'shouldCancel'> = {},
  maxChecks = VIDEO_POLL_MAX_CHECKS,
): Promise<GeneratedVideo> {
  const status = await watchMediaJob<VideoGenStatusResponse>({
    first: { task_id: taskId, status: 'queued' },
    read: async () => {
      const next = await getVideoStatus(taskId);
      options.onProgress?.(next.progress, next.status);
      return next;
    },
    isRunning: isVideoJobRunning,
    assertWanted: () => {
      if (options.shouldCancel?.()) throw new Error('Video generation was cancelled');
    },
    intervalMs: VIDEO_POLL_INTERVAL_MS,
    maxChecks,
  });
  if (status.status === 'completed') return generatedVideoFromStatus(status);
  const publicMessage = status.error?.trim() || null;
  throw new VideoGenerationFailedError(
    publicMessage ?? `Video generation ${status.status}`,
    publicMessage,
  );
}
