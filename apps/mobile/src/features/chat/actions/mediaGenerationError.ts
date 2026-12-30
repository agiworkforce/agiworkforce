export class MediaGenerationAdmissionError extends Error {
  constructor(readonly userMessage: string) {
    super(userMessage);
  }
}

export const MEDIA_USAGE_LIMIT_MESSAGE =
  "You've reached your usage limit. See Usage in Settings for when it resets.";

export const IMAGE_REFERENCE_UNAVAILABLE_MESSAGE =
  'The original image is no longer available. Attach it again and resend.';

export function isUsageLimitRefusal(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { status?: unknown }).status === 402
  );
}

export function mediaGenerationFailureMessage(kind: 'image' | 'video'): string {
  return kind === 'image'
    ? 'Image generation failed. Try again.'
    : 'Video generation failed. Try again.';
}
