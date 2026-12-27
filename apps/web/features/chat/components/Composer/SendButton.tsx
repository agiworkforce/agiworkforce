'use client';

import { ArrowUp, Square } from '@agiworkforce/icons';
import { Spinner } from '@agiworkforce/ui';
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
  /** Messages waiting for the running response to finish. */
  queuedCount?: number;
  onClick: () => void;
  className?: string;
}

export const SEND_EMPTY_REASON = 'Send is off until you type a message or attach a file.';

const QUEUED_CHIP_LABEL = 'Queued';
const QUEUED_CHIP_CLASS =
  'shrink-0 rounded-compact bg-muted px-1.5 py-0.5 text-xs font-medium leading-none text-muted-foreground';

function SendControl({
  mode,
  isSending = false,
  hasContent = false,
  disabled = false,
  disabledReason,
  onClick,
  className,
}: Omit<SendButtonProps, 'queuedCount'>) {
  const reasonId = useId();

  if (mode === 'stop') {
    return (
      <button
        type="button"
        onClick={onClick}
        className={cn(
          'flex h-8 min-h-0 w-8 shrink-0 items-center justify-center rounded-md bg-foreground text-background transition-colors duration-quick hover:bg-foreground/90 sm:h-9 sm:w-9 pointer-coarse:h-11 pointer-coarse:w-11',
          className,
        )}
        title="Stop generation"
        aria-label="Stop the current response"
      >
        <Square className="h-4 w-4" fill="currentColor" aria-hidden="true" />
      </button>
    );
  }

  if (mode === 'queue') {
    // Design revision 3, R3-2: while a turn runs, a typed update is sent with
    // this button; it is delivered when the current reply finishes.
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={cn(
          'flex h-8 min-h-0 shrink-0 items-center justify-center gap-1.5 rounded-md ps-2.5 pe-3.5 text-sm font-medium transition-[background-color,color,filter] duration-quick sm:h-9 pointer-coarse:h-11',
          disabled
            ? 'bg-muted text-muted-foreground cursor-not-allowed'
            : 'bg-[var(--chat-accent-primary)] text-[var(--chat-accent-on-primary)] hover:brightness-110',
          className,
        )}
        title="Delivered when the current reply finishes"
      >
        <ArrowUp className="h-4 w-4" aria-hidden="true" />
        Send update
      </button>
    );
  }

  const canSend = hasContent && !disabled && !isSending;
  const reason = canSend ? null : (disabledReason ?? (hasContent ? null : SEND_EMPTY_REASON));

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        disabled={!canSend}
        aria-describedby={reason ? reasonId : undefined}
        className={cn(
          'flex h-8 min-h-0 w-8 shrink-0 items-center justify-center rounded-md transition-[background-color,color,filter] duration-quick sm:h-9 sm:w-9 pointer-coarse:h-11 pointer-coarse:w-11',
          canSend
            ? 'bg-[var(--chat-accent-primary)] text-[var(--chat-accent-on-primary)] hover:brightness-110'
            : 'bg-muted text-muted-foreground cursor-not-allowed',
          className,
        )}
        title={isSending ? 'Sending…' : 'Send message'}
        aria-label={isSending ? 'Sending message…' : 'Send message'}
      >
        {isSending ? <Spinner size="sm" /> : <ArrowUp className="h-5 w-5" aria-hidden="true" />}
      </button>
      {reason ? (
        <span id={reasonId} className="sr-only" data-testid="composer-send-disabled-reason">
          {reason}
        </span>
      ) : null}
    </>
  );
}

export function SendButton({ queuedCount = 0, ...control }: SendButtonProps) {
  if (queuedCount <= 0) return <SendControl {...control} />;
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <span className={QUEUED_CHIP_CLASS} data-testid="composer-queued-chip">
        {queuedCount > 1 ? `${QUEUED_CHIP_LABEL} ${queuedCount}` : QUEUED_CHIP_LABEL}
      </span>
      <SendControl {...control} />
    </span>
  );
}
