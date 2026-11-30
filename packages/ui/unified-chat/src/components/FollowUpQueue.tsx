import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, Pencil, X } from 'lucide-react';
import { toUserMessageWithStatus, useUiTranslation } from '@agiworkforce/ui';
import { cn } from '../lib/utils';
import { SteerRefusedError } from '../lib/runtime';
import { useFollowUpStore, type FollowUp } from '../queue/followUps';

/**
 * Redirect: in an agent thread a message written while the agent's run is
 * active steers that run instead of waiting for a new turn. `active` is the
 * host's word that the run can take a steer now (`isCloudAgentRunSteerable`);
 * `onSteer` hands the text to that run through the steer client.
 */
export interface FollowUpRedirect {
  active: boolean;
  onSteer: (message: string) => Promise<void>;
}

export interface FollowUpQueueProps {
  conversationId: string | null;
  isStreaming: boolean;
  onEdit: (id: string, content: string) => void;
  onRemove: (id: string) => void;
  onSendNow: (id: string) => void;
  redirect?: FollowUpRedirect;
  className?: string;
}

const EMPTY: FollowUp[] = [];

const ICON_BUTTON = cn(
  'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md',
  'text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)]',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]',
);

export function FollowUpQueue({
  conversationId,
  isStreaming,
  onEdit,
  onRemove,
  onSendNow,
  redirect,
  className,
}: FollowUpQueueProps) {
  const { t } = useUiTranslation('chat');
  const followUps = useFollowUpStore((state) =>
    conversationId ? (state.byConversation[conversationId] ?? EMPTY) : EMPTY,
  );
  const [editing, setEditing] = useState<{ id: string; draft: string } | null>(null);
  const redirecting = redirect?.active === true;
  const onSteer = redirect?.onSteer;
  const steerInFlight = useRef(false);
  const [settled, setSettled] = useState(0);

  const steer = useCallback(
    (followUp: FollowUp) => {
      if (!conversationId || !onSteer || steerInFlight.current) return;
      steerInFlight.current = true;
      useFollowUpStore
        .getState()
        .update(conversationId, followUp.id, { state: 'steering', heldReason: undefined });
      Promise.resolve()
        .then(() => onSteer(followUp.content))
        .then(
          () => {
            steerInFlight.current = false;
            useFollowUpStore.getState().remove(conversationId, followUp.id);
            setSettled((count) => count + 1);
          },
          (err: unknown) => {
            steerInFlight.current = false;
            useFollowUpStore.getState().update(conversationId, followUp.id, {
              state: 'queued',
              heldReason:
                err instanceof SteerRefusedError
                  ? err.reason
                  : toUserMessageWithStatus(
                      err,
                      t(
                        'followUps.steerFailed',
                        'Your message was not sent. The agent keeps working without it.',
                      ),
                    ),
            });
            setSettled((count) => count + 1);
          },
        );
    },
    [conversationId, onSteer, t],
  );

  const waiting = redirecting
    ? followUps.find((followUp) => followUp.state === 'queued' && followUp.heldReason === undefined)
    : undefined;
  useEffect(() => {
    if (waiting) steer(waiting);
  }, [waiting, steer, settled]);

  if (followUps.length === 0) return null;

  return (
    <section
      aria-label={t('followUps.label', 'Follow-up messages')}
      className={cn('mb-2 space-y-1', className)}
    >
      {followUps.map((followUp) => {
        const isEditing = editing?.id === followUp.id;
        const steering = followUp.state === 'steering';
        return (
          <div
            key={followUp.id}
            className="flex items-center gap-2 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface-elevated)] px-3 py-1.5"
          >
            <span className="shrink-0 text-xs font-medium text-[var(--chat-text-secondary)]">
              {steering
                ? t('followUps.steering', 'Steering')
                : followUp.heldReason
                  ? t('followUps.notSent', 'Not sent')
                  : t('followUps.queued', 'Queued')}
            </span>
            {isEditing ? (
              <form
                className="flex min-w-0 flex-1 items-center gap-1"
                onSubmit={(event) => {
                  event.preventDefault();
                  const draft = editing.draft.trim();
                  if (draft) onEdit(followUp.id, draft);
                  setEditing(null);
                }}
              >
                <input
                  autoFocus
                  aria-label={t('followUps.editLabel', 'Edit follow-up')}
                  value={editing.draft}
                  onChange={(event) => setEditing({ id: followUp.id, draft: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      setEditing(null);
                    }
                  }}
                  className="min-w-0 flex-1 rounded-md border border-[var(--chat-border)] bg-transparent px-2 py-1 text-sm text-[var(--chat-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
                />
              </form>
            ) : (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-[var(--chat-text-primary)]">
                  {followUp.content}
                </p>
                {followUp.heldReason ? (
                  <p role="status" className="text-xs text-[var(--chat-text-secondary)]">
                    {followUp.heldReason}
                  </p>
                ) : null}
              </div>
            )}
            {!steering && !isEditing && (
              <button
                type="button"
                className={ICON_BUTTON}
                aria-label={t('followUps.edit', 'Edit')}
                onClick={() => setEditing({ id: followUp.id, draft: followUp.content })}
              >
                <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            )}
            {!steering && (redirecting || !isStreaming) && (
              <button
                type="button"
                className={ICON_BUTTON}
                aria-label={t('followUps.sendNow', 'Send now')}
                onClick={() => (redirecting ? steer(followUp) : onSendNow(followUp.id))}
              >
                <ArrowUp aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              className={ICON_BUTTON}
              aria-label={t('followUps.remove', 'Remove')}
              onClick={() => onRemove(followUp.id)}
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </section>
  );
}
