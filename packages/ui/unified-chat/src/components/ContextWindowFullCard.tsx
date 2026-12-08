import { useId } from 'react';
import { X } from 'lucide-react';
import { translateUi } from '@agiworkforce/ui';
import { cn } from '../lib/utils';
import {
  contextWindowFullMessage,
  contextWindowFullSummaryFailedMessage,
  contextWindowNewChatWithSummaryLabel,
  contextWindowUpgradeLabel,
  type ContextWindowFullState,
} from '../lib/context-window-full';

export interface ContextWindowFullCardProps {
  state: ContextWindowFullState;
  /**
   * The summarized new chat is being prepared. Its button is busy and cannot be
   * pressed twice, and the blank new chat waits too: opening one now would be
   * overridden when the summarized chat arrives and opens.
   */
  pending?: boolean;
  /** The summary could not be written; the same button reads Try again. */
  failed?: boolean;
  /** Opens a blank new chat, carrying nothing from this one. */
  onNewChat: () => void;
  /**
   * Opens a new chat that carries a summary of this one. Omitted, or
   * `state.continueWithSummary` false, or a chat holding Local or own-key
   * messages, and it is not offered.
   */
  onContinueWithSummary?: () => void;
  /** Omitted, or `state.showUpgrade` false, and Upgrade is not offered. */
  onUpgrade?: () => void;
  /** Hides the offer while the chat still takes messages; never shown on a full chat. */
  onDismiss?: () => void;
  className?: string;
}

const ACTION_CLASS =
  'inline-flex min-h-8 shrink-0 items-center justify-center rounded-full px-3 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] disabled:cursor-default disabled:opacity-60 pointer-coarse:min-h-11';
const PRIMARY_CLASS =
  'bg-[var(--chat-accent-primary)] text-[var(--chat-accent-on-primary)] hover:opacity-90';
const SECONDARY_CLASS =
  'border border-[var(--chat-border-strong)] text-[var(--chat-text-primary)] hover:bg-[var(--chat-surface-hover)]';

/**
 * One quiet line above the composer when a chat is full or close to it: what
 * happened, then a new chat with a summary of this one, a blank new chat and,
 * when a larger plan exists, Upgrade to continue here. A chat that cannot be summarized (a
 * temporary chat, or one holding Local or own-key messages) offers the blank
 * new chat first. No count, meter or reset time, because nothing resets (spec
 * plan-context-window R2). The composer stays usable: a refused resend costs
 * nothing, and a chat that is only close to full still takes messages.
 */
export function ContextWindowFullCard({
  state,
  pending = false,
  failed = false,
  onNewChat,
  onContinueWithSummary,
  onUpgrade,
  onDismiss,
  className,
}: ContextWindowFullCardProps) {
  const messageId = useId();
  const showUpgrade = state.showUpgrade && Boolean(onUpgrade);
  const showSummary =
    state.continueWithSummary && !state.holdsLocalOrOwnKey && Boolean(onContinueWithSummary);
  const showDismiss = state.stage === 'almost_full' && Boolean(onDismiss);
  const message = failed
    ? contextWindowFullSummaryFailedMessage()
    : contextWindowFullMessage(state);
  const summaryLabel = failed
    ? translateUi('chat', 'interface.tryAgain', 'Try again')
    : contextWindowNewChatWithSummaryLabel();

  return (
    <section
      aria-labelledby={messageId}
      data-testid="context-window-full-card"
      data-stage={state.stage ?? 'full'}
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--chat-radius-lg)] border border-[var(--chat-border)] bg-[var(--chat-surface-base)] px-3 py-2 text-sm text-[var(--chat-text-secondary)]',
        className,
      )}
    >
      <p id={messageId} role="status" className="order-1 min-w-0 grow">
        {message}
      </p>
      {/* Below the sm breakpoint the actions take the full width under the sentence and the
          dismiss control sits beside it, so three labels never leave a ragged right edge. */}
      <div className="order-3 flex w-full flex-wrap items-center gap-2 sm:order-2 sm:ms-auto sm:w-auto sm:justify-end">
        {showSummary ? (
          <button
            type="button"
            onClick={onContinueWithSummary}
            disabled={pending}
            aria-busy={pending || undefined}
            className={cn(ACTION_CLASS, PRIMARY_CLASS, 'basis-full sm:basis-auto')}
          >
            {summaryLabel}
          </button>
        ) : null}
        <button
          type="button"
          onClick={onNewChat}
          disabled={pending && showSummary}
          className={cn(
            ACTION_CLASS,
            showSummary ? SECONDARY_CLASS : PRIMARY_CLASS,
            'grow sm:grow-0',
          )}
        >
          {translateUi('chat', 'sidebar.newChatAction', 'New chat')}
        </button>
        {showUpgrade ? (
          <button
            type="button"
            onClick={onUpgrade}
            className={cn(ACTION_CLASS, SECONDARY_CLASS, 'grow sm:grow-0')}
          >
            {contextWindowUpgradeLabel()}
          </button>
        ) : null}
      </div>
      {showDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={translateUi('errors', 'toast.dismiss', 'Dismiss')}
          className="order-2 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-[var(--chat-text-secondary)] transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] sm:order-3 pointer-coarse:size-11"
        >
          <X size={14} aria-hidden="true" />
        </button>
      ) : null}
    </section>
  );
}
