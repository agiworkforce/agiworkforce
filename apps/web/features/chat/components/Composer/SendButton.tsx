'use client';

import { ArrowUp, Square } from '@agiworkforce/icons';
import { Spinner, useUiTranslation } from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';
import { useId } from 'react';

export type SendButtonMode = 'send' | 'stop' | 'queue';

export interface SendButtonProps {
  mode: SendButtonMode;
  isSending?: boolean;
  hasContent?: boolean;
  disabled?: boolean;
  /** Why the control is shut, announced to assistive technology. */
  disabledReason?: string;
  /** Stop beside Send, in the weaker colour of the two. */
  quiet?: boolean;
  /** What the button is called where the sending is not of a chat message. */
  label?: string;
  keyShortcuts?: string;
  onClick: () => void;
  className?: string;
}

export const SEND_EMPTY_REASON = 'Send is off until you type a message or attach a file.';

const MAIN_BUTTON_CLASS =
  "relative flex h-7 min-h-0 w-7 shrink-0 items-center justify-center rounded-md transition-[background-color,color,filter] duration-quick focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--chat-input-bg)] pointer-coarse:after:absolute pointer-coarse:after:-inset-2 pointer-coarse:after:content-['']";
const SEND_COLOUR_CLASS =
  'bg-[var(--chat-accent-primary)] text-[var(--chat-accent-on-primary)] hover:brightness-110';
const SHUT_COLOUR_CLASS = 'cursor-not-allowed bg-muted text-muted-foreground';

export function SendButton({
  mode,
  isSending = false,
  hasContent = false,
  disabled = false,
  disabledReason,
  quiet = false,
  label,
  keyShortcuts,
  onClick,
  className,
}: SendButtonProps) {
  const { t } = useUiTranslation('chat');
  const reasonId = useId();

  if (mode === 'stop') {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-keyshortcuts={keyShortcuts}
        className={cn(
          MAIN_BUTTON_CLASS,
          'disabled:cursor-progress disabled:opacity-70',
          quiet
            ? 'bg-muted text-foreground hover:bg-surface-active'
            : 'bg-foreground text-background hover:bg-foreground/90',
          className,
        )}
        title={label ?? t('composer.stopGeneration', 'Stop generation')}
        aria-label={label ?? t('composer.stopCurrentResponse', 'Stop the current response')}
      >
        {isSending ? (
          <Spinner size="sm" />
        ) : (
          <Square className="h-4 w-4" fill="currentColor" aria-hidden="true" />
        )}
      </button>
    );
  }

  if (mode === 'queue') {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={cn(
          MAIN_BUTTON_CLASS,
          disabled ? SHUT_COLOUR_CLASS : SEND_COLOUR_CLASS,
          className,
        )}
        title={t('composer.sendUpdateHint', 'Delivered when the current reply finishes')}
        aria-label={t('composer.sendUpdate', 'Send update')}
      >
        <ArrowUp className="h-4 w-4" aria-hidden="true" />
      </button>
    );
  }

  const canSend = hasContent && !disabled && !isSending;
  const reason = canSend
    ? null
    : (disabledReason ?? (hasContent ? null : t('composer.sendEmptyReason', SEND_EMPTY_REASON)));

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        disabled={!canSend}
        aria-keyshortcuts={keyShortcuts}
        aria-describedby={reason ? reasonId : undefined}
        className={cn(
          MAIN_BUTTON_CLASS,
          canSend ? SEND_COLOUR_CLASS : SHUT_COLOUR_CLASS,
          className,
        )}
        title={
          label ??
          (isSending
            ? t('composer.sending', 'Sending…')
            : t('composer.sendMessage', 'Send message'))
        }
        aria-label={
          label ??
          (isSending
            ? t('composer.sendingMessage', 'Sending message…')
            : t('composer.sendMessage', 'Send message'))
        }
      >
        {isSending ? <Spinner size="sm" /> : <ArrowUp className="h-4 w-4" aria-hidden="true" />}
      </button>
      {reason ? (
        <span id={reasonId} className="sr-only" data-testid="composer-send-disabled-reason">
          {reason}
        </span>
      ) : null}
    </>
  );
}
