'use client';

import { CircleAlert } from '@agiworkforce/icons';
import { NoticeCard } from '@agiworkforce/ui';

export type ImageTranscriptRecoveryPhase = 'prompt' | 'result';

interface ImageTranscriptRecoveryNoticeProps {
  phase: ImageTranscriptRecoveryPhase;
  resultKind?: 'asset' | 'generation-failure';
  retrying: boolean;
  onRetry: () => void | Promise<void>;
  onDismiss: () => void;
}

export function ImageTranscriptRecoveryNotice({
  phase,
  resultKind,
  retrying,
  onRetry,
  onDismiss,
}: ImageTranscriptRecoveryNoticeProps) {
  const isPromptFailure = phase === 'prompt';
  const isGenerationFailure = phase === 'result' && resultKind === 'generation-failure';

  return (
    <NoticeCard
      role="alert"
      icon={CircleAlert}
      failed
      title={
        isPromptFailure
          ? 'Image request was not sent'
          : isGenerationFailure
            ? 'Image failure state not saved'
            : 'Image saved, chat card not saved'
      }
      detail={
        isPromptFailure
          ? "AGI couldn't save your prompt, so no credits were used and no image provider was called."
          : isGenerationFailure
            ? 'Retry saves the failure state and its wait time to this chat without calling an image provider.'
            : 'The image is safe in Library. Retry saves this same image to the chat without generating or charging again.'
      }
      actions={[
        {
          label: retrying
            ? 'Saving…'
            : isPromptFailure
              ? 'Retry save and create image'
              : isGenerationFailure
                ? 'Retry saving failure state'
                : 'Retry saving chat card',
          disabled: retrying,
          busy: retrying,
          onChoose: () => void onRetry(),
        },
      ]}
      onDismiss={retrying ? undefined : onDismiss}
      className="mb-2"
    />
  );
}
