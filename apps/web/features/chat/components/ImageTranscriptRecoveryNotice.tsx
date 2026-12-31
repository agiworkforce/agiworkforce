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
          ? "Your prompt couldn't be saved. No credits were used."
          : isGenerationFailure
            ? 'Retry saves this to the chat without making an image.'
            : 'The image is safe in your Library. Retry adds it to the chat at no charge.'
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
