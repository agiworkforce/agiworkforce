import { MessageSquare } from 'lucide-react';
import { NoticeCard, translateUi } from '@agiworkforce/ui';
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

/**
 * The notice card above the composer when a chat is full or close to it: what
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

  const newChat = {
    label: translateUi('chat', 'sidebar.newChatAction', 'New chat'),
    onChoose: onNewChat,
    disabled: pending && showSummary,
  };

  return (
    <NoticeCard
      role="status"
      data-testid="context-window-full-card"
      data-stage={state.stage ?? 'full'}
      icon={MessageSquare}
      title={message}
      actions={[
        ...(showUpgrade && onUpgrade
          ? [{ label: contextWindowUpgradeLabel(), onChoose: onUpgrade }]
          : []),
        newChat,
        ...(showSummary && onContinueWithSummary
          ? [
              {
                label: summaryLabel,
                onChoose: onContinueWithSummary,
                disabled: pending,
                busy: pending,
              },
            ]
          : []),
      ]}
      {...(showDismiss && onDismiss ? { onDismiss } : {})}
      {...(className ? { className } : {})}
    />
  );
}
