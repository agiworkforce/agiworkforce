import { useId } from 'react';
import { translateUi } from '@agiworkforce/ui';
import { cn } from '../lib/utils';
import {
  contextWindowFullMessage,
  contextWindowFullSummaryFailedMessage,
  type ContextWindowFullState,
} from '../lib/context-window-full';

export interface ContextWindowFullCardProps {
  state: ContextWindowFullState;
  /** The new chat is being prepared; New chat is busy and cannot be pressed twice. */
  pending?: boolean;
  /** The summary could not be written; the same button reads Try again. */
  failed?: boolean;
  onNewChat: () => void;
  /** Omitted, or `state.showUpgrade` false, and Upgrade is not offered. */
  onUpgrade?: () => void;
  className?: string;
}

const ACTION_CLASS =
  'inline-flex min-h-8 shrink-0 items-center justify-center rounded-full px-3 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] disabled:cursor-default disabled:opacity-60 pointer-coarse:min-h-11';

/**
 * One quiet line above the composer when a chat is full: what happened, New
 * chat and, when a larger plan exists, Upgrade. A chat holding Local or
 * own-key messages cannot be summarized, so it gets the reason in place of New
 * chat. No count, meter or reset time,
 * because nothing resets (spec plan-context-window R2). The composer stays
 * usable: a refused resend costs nothing.
 */
export function ContextWindowFullCard({
  state,
  pending = false,
  failed = false,
  onNewChat,
  onUpgrade,
  className,
}: ContextWindowFullCardProps) {
  const messageId = useId();
  const showUpgrade = state.showUpgrade && Boolean(onUpgrade);
  const message = failed
    ? contextWindowFullSummaryFailedMessage()
    : contextWindowFullMessage(state);
  const newChatLabel = failed
    ? translateUi('chat', 'interface.tryAgain', 'Try again')
    : translateUi('chat', 'sidebar.newChatAction', 'New chat');

  return (
    <section
      aria-labelledby={messageId}
      data-testid="context-window-full-card"
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--chat-radius-lg)] border border-[var(--chat-border)] bg-[var(--chat-surface-base)] px-3 py-2 text-sm text-[var(--chat-text-secondary)]',
        className,
      )}
    >
      <p id={messageId} role="status" className="min-w-0 grow">
        {message}
      </p>
      <div className="ms-auto flex shrink-0 items-center gap-2">
        {state.holdsLocalOrOwnKey ? null : (
          <button
            type="button"
            onClick={onNewChat}
            disabled={pending}
            aria-busy={pending || undefined}
            className={cn(
              ACTION_CLASS,
              'bg-[var(--chat-accent-primary)] text-[var(--chat-accent-on-primary)] hover:opacity-90',
            )}
          >
            {newChatLabel}
          </button>
        )}
        {showUpgrade ? (
          <button
            type="button"
            onClick={onUpgrade}
            className={cn(
              ACTION_CLASS,
              'border border-[var(--chat-border-strong)] text-[var(--chat-text-primary)] hover:bg-[var(--chat-surface-hover)]',
            )}
          >
            {translateUi('common', 'navUpgrade', 'Upgrade')}
          </button>
        ) : null}
      </div>
    </section>
  );
}
