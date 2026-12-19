import type { LifecycleStatus } from '@agiworkforce/types';
import type { RequestAuthority } from '@/lib/identity/request-authority';
import { createManagedMediaIdempotencyKey, type ManagedMediaOperation } from '@agiworkforce/utils';
import type {
  ManagedMediaImageAspectRatio,
  ManagedMediaImageProvider,
  ManagedMediaImageRef,
  ManagedMediaVideoAspectRatio,
  ManagedMediaVideoProvider,
  ManagedMediaVideoResolution,
} from '@agiworkforce/cloud-contracts';
import type { MediaImageInput } from '@features/media/lib/media-image-refs';

export interface GeneratedImage {
  url?: string;
  b64_json?: string;
}

export interface ImageGenerationRequest {
  prompt: string;
  provider?: ManagedMediaImageProvider;
  aspect_ratio?: ManagedMediaImageAspectRatio;
  size?: string;
  style?: string;
  quality?: 'standard' | 'hd' | 'xhigh' | 'max';
  complexity?: 'low' | 'medium' | 'high';
  n?: number;
  negative_prompt?: string;
}

export interface ImageGenerationResponse {
  success: boolean;
  images: GeneratedImage[];
  provider: string;
  model: string;
  latency_ms: number;
  error?: string;
}

export type VideoInputImages =
  | { kind: 'first_frame'; image: MediaImageInput }
  | { kind: 'reference'; images: MediaImageInput[] };

export interface VideoGenerationRequest {
  prompt: string;
  duration_secs?: number;
  resolution?: ManagedMediaVideoResolution;
  aspect_ratio?: ManagedMediaVideoAspectRatio;
  provider?: ManagedMediaVideoProvider;
  model?: string;
  conversation_id?: string;
  assistant_message_id?: string;
  first_frame_image?: ManagedMediaImageRef;
  reference_images?: ManagedMediaImageRef[];
}

export interface VideoGenerationResponse {
  success: boolean;
  task_id: string;
  status: Extract<LifecycleStatus, 'queued' | 'completed' | 'failed'> | 'processing';
  provider: string;
  model: string;
  estimated_duration_secs: number;
  video_url?: string;
  error?: string;
  /** One line when the saved video model could not run and Automatic was used. */
  model_notice?: string;
}

export interface VideoStatusResponse {
  success: boolean;
  task_id: string;
  status: Extract<LifecycleStatus, 'queued' | 'completed' | 'failed'> | 'processing' | 'timeout';
  video_url?: string;
  thumbnail_url?: string;
  progress?: number;
  error?: string;
}

function createWebMediaIdempotencyKey(
  operation: ManagedMediaOperation,
  operationId: string = crypto.randomUUID(),
): string {
  return createManagedMediaIdempotencyKey({
    surface: 'web',
    operation,
    operationId,
  });
}

export async function generateImages(
  request: ImageGenerationRequest,
  authority: RequestAuthority,
): Promise<ImageGenerationResponse> {
  const idempotencyKey = createWebMediaIdempotencyKey('image');
  authority.assertCurrent();

  const response = await authority.fetch('/api/media/image/generate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(request),
  });

  const data = (await response.json()) as ImageGenerationResponse & {
    error?: string | { message?: string };
  };

  authority.assertCurrent();
  if (!response.ok) {
    const errMsg =
      typeof data.error === 'string'
        ? data.error
        : (data.error as { message?: string } | undefined)?.message ||
          `Image generation failed (${response.status})`;
    throw new Error(errMsg);
  }

  if (!data.success && data.error) {
    throw new Error(typeof data.error === 'string' ? data.error : 'Image generation failed');
  }

  return data;
}

export class MediaApiError extends Error {
  readonly status: number | undefined;
  readonly code: string | undefined;
  readonly type: string | undefined;
  readonly currentPlan: string | undefined;
  readonly requiredPlans: readonly string[] | undefined;
  readonly resetAt: string | undefined;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      type?: string;
      currentPlan?: string;
      requiredPlans?: readonly string[];
      resetAt?: string;
    } = {},
  ) {
    super(message);
    this.name = 'MediaApiError';
    this.status = options.status;
    this.code = options.code;
    this.type = options.type;
    this.currentPlan = options.currentPlan;
    this.requiredPlans = options.requiredPlans;
    this.resetAt = options.resetAt;
  }
}

async function readApiError(response: Response, fallback: string): Promise<MediaApiError> {
  const body = (await response.json().catch(() => ({}))) as {
    error?:
      | string
      | {
          message?: string;
          code?: string;
          type?: string;
          current_plan?: string;
          required_plans?: unknown;
          reset_at?: string;
        };
    message?: string;
  };
  const errorField = body.error;
  const nested = typeof errorField === 'object' && errorField !== null ? errorField : undefined;
  const message =
    nested?.message ||
    (typeof errorField === 'string' ? errorField : undefined) ||
    body.message ||
    fallback;
  return new MediaApiError(message, {
    status: response.status,
    ...(nested?.code !== undefined ? { code: nested.code } : {}),
    ...(nested?.type !== undefined ? { type: nested.type } : {}),
    ...(nested?.current_plan !== undefined ? { currentPlan: nested.current_plan } : {}),
    ...(Array.isArray(nested?.required_plans)
      ? {
          requiredPlans: nested.required_plans.filter(
            (plan: unknown): plan is string => typeof plan === 'string',
          ),
        }
      : {}),
    ...(nested?.reset_at !== undefined ? { resetAt: nested.reset_at } : {}),
  });
}

export async function generateVideo(
  request: VideoGenerationRequest,
  authority: RequestAuthority,
): Promise<VideoGenerationResponse> {
  const idempotencyKey = createWebMediaIdempotencyKey('video', request.assistant_message_id);
  authority.assertCurrent();

  const response = await authority.fetch('/api/media/video/generate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    const error = await readApiError(response, `Video generation failed (${response.status})`);
    authority.assertCurrent();
    throw error;
  }

  const data = (await response.json()) as VideoGenerationResponse;
  authority.assertCurrent();
  return data;
}

export async function getVideoStatus(
  taskId: string,
  authority: RequestAuthority,
): Promise<VideoStatusResponse> {
  authority.assertCurrent();

  const response = await authority.fetch(
    `/api/media/video/status?task_id=${encodeURIComponent(taskId)}`,
    {
      method: 'GET',
    },
  );

  if (!response.ok) {
    const error = await readApiError(response, `Failed to get video status (${response.status})`);
    authority.assertCurrent();
    throw error;
  }

  const data = (await response.json()) as VideoStatusResponse;
  authority.assertCurrent();
  return data;
}
