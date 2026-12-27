'use client';

import { AudioLines } from '@agiworkforce/icons';

import { useUiTranslation } from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';

import { PHONE_TOUCH_HIT_AREA_CLASS } from './touchHitArea';

export interface VoiceEntryButtonProps {
  onStart: () => void;
  disabled?: boolean;
  className?: string;
}

export function VoiceEntryButton({ onStart, disabled = false, className }: VoiceEntryButtonProps) {
  const { t } = useUiTranslation('chat');
  const label = t('composer.voiceMode', 'Start voice mode');
  return (
    <button
      type="button"
      onClick={onStart}
      disabled={disabled}
      data-testid="voice-entry-button"
      title={label}
      aria-label={label}
      className={cn(
        'relative flex h-8 min-h-0 w-8 shrink-0 touch-manipulation items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
        PHONE_TOUCH_HIT_AREA_CLASS,
        disabled && 'cursor-not-allowed opacity-50',
        className,
      )}
    >
      <AudioLines className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
