'use client';

import { AudioLines } from '@agiworkforce/icons';

import { cn } from '@shared/lib/utils';

import { PHONE_TOUCH_HIT_AREA_CLASS } from './touchHitArea';

const LABEL = 'Start voice mode';

export interface VoiceEntryButtonProps {
  onStart: () => void;
  disabled?: boolean;
  className?: string;
  /** Design revision 3, R3-2: shown filled in the primary slot when there is nothing to send. */
  primary?: boolean;
}

export function VoiceEntryButton({
  onStart,
  disabled = false,
  className,
  primary = false,
}: VoiceEntryButtonProps) {
  return (
    <button
      type="button"
      onClick={onStart}
      disabled={disabled}
      data-testid="voice-entry-button"
      title={LABEL}
      aria-label={LABEL}
      className={cn(
        'relative flex h-9 min-h-0 w-9 shrink-0 touch-manipulation items-center justify-center rounded-full transition-colors',
        primary
          ? 'bg-[var(--chat-text-primary)] text-[var(--chat-bg)] hover:opacity-80'
          : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
        PHONE_TOUCH_HIT_AREA_CLASS,
        disabled && 'cursor-not-allowed opacity-50',
        className,
      )}
    >
      <AudioLines className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}
