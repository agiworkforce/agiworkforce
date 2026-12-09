'use client';

import { useCallback, useRef } from 'react';
import type { ChangeEvent, KeyboardEvent, ReactNode, RefObject } from 'react';
import { Mic, MicOff, Plus, X } from '@agiworkforce/icons';
import { VOICE_MICROPHONE, type VoiceMicrophone } from '@agiworkforce/unified-chat';

import { cn } from '@shared/lib/utils';
import { SendButton } from '../Composer/SendButton';

const LABEL = {
  group: 'Voice mode composer',
  add: 'Add photos and files',
  placeholder: 'Type',
  field: 'Type a message to send as a normal turn',
  mute: 'Turn off microphone',
  unmute: 'Turn on microphone',
  unavailable: 'Microphone not available',
  end: 'End',
  exit: 'End voice session',
} as const;

const KEY = {
  escape: 'Escape',
  enter: 'Enter',
  space: ' ',
} as const;

const MODEL_SELECTOR_SELECTOR = '[data-testid="voice-model-selector"]';

const ROUND_CONTROL_CLASS =
  'flex h-9 w-9 shrink-0 touch-manipulation items-center justify-center rounded-full transition-colors pointer-coarse:h-11 pointer-coarse:w-11';

export interface VoiceComposerProps {
  value: string;
  muted: boolean;
  microphone?: VoiceMicrophone;
  deviceName: string;
  dockOpen: boolean;
  dockTriggerRef: RefObject<HTMLButtonElement | null>;
  /** The chat's model picker; it chooses the model that answers typed turns. */
  modelSelector?: ReactNode;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onToggleMute: () => void;
  onToggleDock: () => void;
  onExit: () => void;
}

export function VoiceComposer({
  value,
  muted,
  microphone = VOICE_MICROPHONE.pending,
  deviceName,
  dockOpen,
  dockTriggerRef,
  modelSelector,
  onChange,
  onSubmit,
  onToggleMute,
  onToggleDock,
  onExit,
}: VoiceComposerProps) {
  const fieldRef = useRef<HTMLInputElement | null>(null);
  const micUnavailable = microphone === VOICE_MICROPHONE.unavailable;
  const micOff = muted || micUnavailable;
  const micLabel = micUnavailable ? LABEL.unavailable : muted ? LABEL.unmute : LABEL.mute;
  const micTitle = deviceName && !micUnavailable ? `${micLabel}, ${deviceName}` : micLabel;
  const hasText = value.trim().length > 0;

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      // The model picker's own keys, and its portaled menu, stay with it.
      if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
      if (event.target instanceof HTMLElement && event.target.closest(MODEL_SELECTOR_SELECTOR))
        return;
      if (event.key === KEY.escape) {
        event.preventDefault();
        onExit();
        return;
      }
      if (event.key === KEY.enter) {
        if (event.target !== fieldRef.current) return;
        event.preventDefault();
        onSubmit();
        return;
      }
      if (event.key !== KEY.space) return;
      if (event.target !== fieldRef.current) return;
      if (value.trim() || micUnavailable) return;
      event.preventDefault();
      onToggleMute();
    },
    [micUnavailable, onExit, onSubmit, onToggleMute, value],
  );

  return (
    <div
      role="group"
      aria-label={LABEL.group}
      data-testid="voice-composer"
      onKeyDown={handleKeyDown}
      className="mx-auto flex w-full max-w-3xl flex-row items-center gap-1.5 rounded-full border border-[var(--chat-border-strong)] bg-[var(--chat-input-bg)] px-2 py-1.5 focus-within:ring-2 focus-within:ring-[var(--chat-focus-ring)]"
    >
      <button
        ref={dockTriggerRef}
        type="button"
        onClick={onToggleDock}
        aria-label={LABEL.add}
        aria-expanded={dockOpen}
        title={LABEL.add}
        className={cn(
          ROUND_CONTROL_CLASS,
          'text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)]',
        )}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>

      <input
        ref={fieldRef}
        type="text"
        value={value}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
        placeholder={LABEL.placeholder}
        aria-label={LABEL.field}
        data-testid="voice-composer-field"
        className="min-w-0 flex-1 bg-transparent px-1 text-base text-[var(--chat-text-primary)] outline-none placeholder:text-[var(--chat-text-placeholder)]"
      />

      {hasText ? (
        <SendButton mode="send" hasContent onClick={onSubmit} className="shrink-0" />
      ) : null}

      {modelSelector ? (
        <div data-testid="voice-model-selector" className="flex min-w-0 shrink items-center">
          {modelSelector}
        </div>
      ) : null}

      <button
        type="button"
        onClick={micUnavailable ? undefined : onToggleMute}
        aria-label={micLabel}
        aria-pressed={micUnavailable ? undefined : muted}
        aria-disabled={micUnavailable || undefined}
        title={micTitle}
        data-testid="voice-mute-toggle"
        data-microphone={micUnavailable ? 'unavailable' : muted ? 'off' : 'on'}
        className={cn(
          ROUND_CONTROL_CLASS,
          micUnavailable
            ? 'cursor-not-allowed text-[var(--chat-text-muted)]'
            : micOff
              ? 'bg-[var(--chat-destructive)] text-[var(--chat-destructive-on-fill)] hover:opacity-90'
              : 'border border-[var(--chat-border-strong)] text-[var(--chat-text-primary)] hover:bg-[var(--chat-surface-hover)]',
        )}
      >
        {micOff ? (
          <MicOff className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Mic className="h-4 w-4" aria-hidden="true" />
        )}
      </button>

      <button
        type="button"
        onClick={onExit}
        aria-label={LABEL.exit}
        title={LABEL.exit}
        data-testid="voice-exit-button"
        className="flex h-9 shrink-0 touch-manipulation items-center gap-1 rounded-full bg-[var(--chat-text-primary)] ps-2.5 pe-3 text-sm font-medium text-[var(--chat-bg)] transition-opacity hover:opacity-90 pointer-coarse:h-11"
      >
        <X className="h-4 w-4" aria-hidden="true" />
        <span>{LABEL.end}</span>
      </button>
    </div>
  );
}
