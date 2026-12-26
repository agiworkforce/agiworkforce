'use client';

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { MessageCircle } from 'lucide-react';
import { Spinner } from '@agiworkforce/ui';
import { useSettingsModal } from '@/features/settings/components/SettingsModalProvider';
import { useSupportConversations } from '../hooks/useSupportConversations';
import { describeSupportFailure } from '../lib/conversation-client';
import { hasUnseenActivity } from '../lib/last-seen';
import {
  onBeforeMessengerAccountForgotten,
  openSupportMessenger,
  useMessengerAccountEpoch,
} from '../lib/messenger-store';
import { ACCESSIBILITY_CATEGORY } from '../lib/categories';
import { ReportedProblems } from './ReportedProblems';
import { formatDaysAgo } from '@agiworkforce/utils/format';

const ROW_CLASS =
  'flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-start transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const PRIMARY_BUTTON_CLASS =
  'inline-flex min-h-9 items-center justify-center gap-2 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const GHOST_BUTTON_CLASS =
  'inline-flex min-h-9 items-center justify-center rounded-md border border-border px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted';

/**
 * Which control of a list that held keyboard focus the one that replaces it should focus. The
 * two buttons above the list are in every list; a row or a list control belongs to the account
 * that left, so focus from one of those goes to the first button.
 */
type FocusLeftBehind = 'message' | 'accessibility';

function SupportConversations({
  focusLeftBehind,
}: {
  focusLeftBehind: RefObject<FocusLeftBehind | null>;
}) {
  const { closeSettings } = useSettingsModal();
  const list = useSupportConversations(true);
  const sectionRef = useRef<HTMLElement | null>(null);
  const messageRef = useRef<HTMLButtonElement | null>(null);
  const accessibilityRef = useRef<HTMLButtonElement | null>(null);

  // An account change rebuilds this list while the settings dialog stays open. Focus that sat
  // in it would fall back to the top of the dialog, so the list that is leaving notes it and
  // the one that replaces it takes focus back.
  useEffect(
    () =>
      onBeforeMessengerAccountForgotten(() => {
        const active = document.activeElement;
        focusLeftBehind.current = !sectionRef.current?.contains(active)
          ? null
          : active === accessibilityRef.current
            ? 'accessibility'
            : 'message';
      }),
    [focusLeftBehind],
  );
  useLayoutEffect(() => {
    const left = focusLeftBehind.current;
    focusLeftBehind.current = null;
    if (!left) return;
    (left === 'accessibility' ? accessibilityRef : messageRef).current?.focus();
  }, [focusLeftBehind]);

  const open = (conversationId: string | null) => {
    closeSettings();
    if (conversationId) openSupportMessenger({ conversationId });
    else openSupportMessenger({ newConversation: true });
  };

  return (
    <section
      ref={sectionRef}
      aria-labelledby="settings-support-conversations"
      className="rounded-lg border border-border bg-background p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="settings-support-conversations" className="text-sm font-medium text-foreground">
            Support conversations
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Ask the support assistant, or reach a person from the support team. Replies stay in the
            conversation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            ref={messageRef}
            type="button"
            className={PRIMARY_BUTTON_CLASS}
            onClick={() => {
              open(null);
            }}
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            Message support
          </button>
          <button
            ref={accessibilityRef}
            type="button"
            className={GHOST_BUTTON_CLASS}
            onClick={() => {
              closeSettings();
              openSupportMessenger({ requestCategory: ACCESSIBILITY_CATEGORY });
            }}
          >
            Report an accessibility barrier
          </button>
        </div>
      </div>

      <div className="mt-3">
        {list.state.kind === 'loading' ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
            <Spinner size="sm" aria-hidden="true" />
            Loading your conversations
          </div>
        ) : null}
        {list.state.kind === 'error' ? (
          <div className="flex flex-wrap items-center gap-3" role="alert">
            <p className="text-xs text-danger">
              {describeSupportFailure(list.state.failure, 'list')}
            </p>
            <button type="button" className={GHOST_BUTTON_CLASS} onClick={list.refresh}>
              Try again
            </button>
          </div>
        ) : null}
        {list.state.kind === 'ready' && list.state.conversations.length === 0 ? (
          <p className="text-xs text-muted-foreground">No support conversations yet.</p>
        ) : null}
        {list.state.kind === 'ready' && list.state.conversations.length > 0 ? (
          <ul className="-mx-3 flex flex-col">
            {list.state.conversations.map((summary) => {
              const unseen = hasUnseenActivity(summary.id, summary.lastSeq);
              return (
                <li key={summary.id}>
                  <button
                    type="button"
                    className={ROW_CLASS}
                    onClick={() => {
                      open(summary.id);
                    }}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-foreground">
                        {summary.title ?? summary.lastMessagePreview ?? 'Support conversation'}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {summary.case?.statusLabel ??
                          (summary.status === 'closed' ? 'Closed' : 'With the assistant')}
                        {' · '}
                        <time dateTime={summary.lastActivityAt}>
                          {formatDaysAgo(summary.lastActivityAt)}
                        </time>
                      </span>
                    </span>
                    {unseen ? (
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-foreground">
                        <span className="sr-only">New activity</span>
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
        {list.state.kind === 'ready' && list.state.nextCursor ? (
          <button
            type="button"
            className={`${GHOST_BUTTON_CLASS} mt-2`}
            disabled={list.loadingMore}
            onClick={list.loadMore}
          >
            {list.loadingMore ? 'Loading' : 'Show older conversations'}
          </button>
        ) : null}
      </div>
    </section>
  );
}

/**
 * Settings, Help: the customer's support conversations and a way to start one, then the
 * problems they reported.
 * Each opens in the support messenger; settings closes first, so the messenger
 * is not behind the settings dialog's backdrop. The list starts again when the
 * signed-in account changes: the rows it holds belong to the account that left.
 */
export function SupportConversationsPanel() {
  const account = useMessengerAccountEpoch();
  const focusLeftBehind = useRef<FocusLeftBehind | null>(null);
  return (
    <>
      <SupportConversations key={account} focusLeftBehind={focusLeftBehind} />
      <ReportedProblems key={`reported-${account}`} />
    </>
  );
}
