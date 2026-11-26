'use client';

import { AudioLines } from '@agiworkforce/icons';

import { cn } from '@shared/lib/utils';

import { PHONE_TOUCH_HIT_AREA_CLASS } from './touchHitArea';

const LABEL = 'Start voice mode';

export interface VoiceEntryButtonProps {
  onStart: () => void;
  disabled?: boolean;
  className?: string;
}

export function VoiceEntryButton({ onStart, disabled = false, className }: VoiceEntryButtonProps) {
  return (
    <button
      type="button"
      onClick={onStart}
      disabled={disabled}
      data-testid="voice-entry-button"
      title={LABEL}
      aria-label={LABEL}
      className={cn(
        // D-1: a plain glyph at rest in the footer row; only Send is filled.
        'relative flex h-9 min-h-0 w-9 shrink-0 touch-manipulation items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground',
        PHONE_TOUCH_HIT_AREA_CLASS,
        disabled && 'cursor-not-allowed opacity-50',
        className,
      )}
    >
      <AudioLines className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}
