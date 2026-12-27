'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, X } from 'lucide-react';
import { AgiMark, useDialogKeyboard } from '@agiworkforce/ui';
import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import type {
  SupportCaseCategory,
  SupportConversationView,
} from '@agiworkforce/cloud-contracts/support';
import { clerkSessionEnded, subscribeToClerkSessionChange } from '@/lib/clerk-session';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { useSupportConversations } from '../hooks/useSupportConversations';
import { useSupportThread } from '../hooks/useSupportThread';
import {
  clearMessengerRequest,
  showMessengerView,
  type MessengerView,
} from '../lib/messenger-store';
import { MessengerConversation } from './MessengerConversation';
import { MessengerConversationList, MessengerHome } from './MessengerHome';
import { MessengerSessionEnded } from './MessengerMissing';
import { MessengerSession } from './MessengerSession';
import styles from './Messenger.module.css';

export const MESSENGER_TITLE = `${COMPANY_SITE_NAME} Support`;
export const MESSENGER_DIALOG_LABEL = 'Product support';

function subtitleFor(view: MessengerView, conversation: SupportConversationView | null): string {
  if (view.kind === 'conversations') return 'Your conversations';
  if (view.kind !== 'conversation') return 'Assistant and support team';
  if (!conversation) return 'Support assistant';
  if (conversation.case) {
    const open =
      conversation.case.customerStatus !== 'resolved' &&
      conversation.case.customerStatus !== 'closed';
    if (conversation.handler === 'ai' && open) return 'Support assistant';
    if (conversation.handler === 'human' && conversation.case.assigneeDisplayName) {
      return `${conversation.case.assigneeDisplayName}, Support team`;
    }
    return conversation.case.statusLabel;
  }
  if (conversation.status === 'closed') return 'Closed';
  return 'Support assistant';
}

export function SupportMessenger({
  panelId,
  view,
  requestCategory,
  sessionEnded,
  narrow,
  coarsePointer,
  signedIn,
  onSignInDoubted,
  surface,
  accessToken,
  linkMode,
  openArticlesInNewTab,
  nonce,
  onClose,
}: {
  panelId: string;
  view: MessengerView;
  /** Set when something outside opened the messenger on a request for a person. */
  requestCategory: SupportCaseCategory | null;
  /** The session of the account whose conversation this was is over. */
  sessionEnded: boolean;
  narrow: boolean;
  coarsePointer: boolean;
  /** Null while the server has not said. */
  signedIn: boolean | null;
  /** The server no longer gives this browser a conversation it had, as after a sign-in elsewhere. */
  onSignInDoubted: () => void;
  surface: 'app' | 'marketing';
  accessToken: string | null;
  /** Opened from an email link: reading and replying only. */
  linkMode: boolean;
  openArticlesInNewTab: boolean;
  nonce: string;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState('');
  const [pendingFirstMessage, setPendingFirstMessage] = useState<string | null>(null);
  const [startWithRequest, setStartWithRequest] = useState(false);
  const [requestFromHome, setRequestFromHome] = useState<SupportCaseCategory | null>(null);

  // The conversation takes the request on mounting; the store forgets it then.
  useEffect(() => {
    if (requestCategory && view.kind === 'conversation') clearMessengerRequest();
  }, [requestCategory, view.kind]);

  const conversationId = view.kind === 'conversation' ? view.conversationId : null;
  const inConversation = view.kind === 'conversation';

  const thread = useSupportThread({
    conversationId,
    active: inConversation && !sessionEnded,
    surface,
    accessToken,
    onConversationCreated: useCallback((id: string) => {
      showMessengerView({ kind: 'conversation', conversationId: id });
    }, []),
  });
  const list = useSupportConversations(!inConversation);

  // Somebody signed in, perhaps in another tab: the conversation is asked for as theirs.
  useEffect(() => {
    if (!sessionEnded) return;
    const look = () => {
      if (!clerkSessionEnded()) showMessengerView({ kind: 'conversation', conversationId });
    };
    look();
    return subscribeToClerkSessionChange(look);
  }, [conversationId, sessionEnded]);

  const missing = thread.load === 'missing';
  useEffect(() => {
    if (missing) onSignInDoubted();
  }, [missing, onSignInDoubted]);

  useDialogKeyboard({ open: narrow, onClose, panelRef, autoFocus: false });
  const { withStepUp, dialog: stepUpDialog } = useStepUp();

  // On a phone the messenger is a full-screen sheet; the page behind holds still.
  useEffect(() => {
    if (!narrow) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [narrow]);

  // Focus lands where the customer acts next. On a touch screen that would open
  // the keyboard over the content, so the panel itself takes focus there.
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const frame = window.requestAnimationFrame(() => {
      // A view that already put the customer in one of its fields (the request
      // form does) keeps that choice.
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== panel && panel.contains(active)) {
        if (active.matches('input, select, textarea')) return;
      }
      const target = coarsePointer
        ? null
        : panel.querySelector<HTMLElement>('textarea, input[type="search"]');
      (target ?? panel).focus({ preventScroll: true });
    });
    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [view.kind, coarsePointer]);

  const goHome = useCallback(() => {
    showMessengerView({ kind: 'home' });
  }, []);

  const start = useCallback(
    (
      firstMessage: string | null,
      requestPerson = false,
      category: SupportCaseCategory | null = null,
    ) => {
      setPendingFirstMessage(firstMessage);
      setStartWithRequest(requestPerson);
      setRequestFromHome(category);
      showMessengerView({ kind: 'conversation', conversationId: null });
    },
    [],
  );

  const openConversation = useCallback((id: string) => {
    showMessengerView({ kind: 'conversation', conversationId: id });
  }, []);

  const takeFirstMessage = useCallback(() => {
    setPendingFirstMessage(null);
  }, []);

  const showBack = view.kind !== 'home';
  const subtitle = subtitleFor(view, thread.conversation);

  return (
    <div
      ref={panelRef}
      id={panelId}
      className={styles['panel']}
      role="dialog"
      aria-modal={narrow}
      aria-label={MESSENGER_DIALOG_LABEL}
      tabIndex={-1}
      data-support-messenger=""
      data-view={view.kind}
    >
      <div className={styles['header']} data-back={showBack ? 'true' : 'false'}>
        {showBack ? (
          <button
            type="button"
            className={styles['iconButton']}
            onClick={goHome}
            aria-label="Back to support home"
          >
            <ChevronLeft aria-hidden="true" />
          </button>
        ) : null}
        <div className={styles['identity']}>
          <span className={styles['identityMark']} aria-hidden="true">
            <AgiMark size={20} />
          </span>
          <span className={styles['identityText']}>
            <h2 className={styles['title']}>{MESSENGER_TITLE}</h2>
            <p className={styles['subtitle']} aria-live="polite">
              {subtitle}
            </p>
          </span>
        </div>
        <button
          type="button"
          className={styles['iconButton']}
          onClick={onClose}
          aria-label="Close support"
        >
          <X aria-hidden="true" />
        </button>
      </div>

      {sessionEnded ? (
        <div className={styles['body']}>
          <MessengerSessionEnded conversationId={conversationId} />
        </div>
      ) : view.kind === 'conversation' ? (
        <MessengerConversation
          thread={thread}
          conversationId={conversationId}
          signedIn={signedIn}
          startWithRequest={startWithRequest || requestCategory !== null}
          initialCategory={requestCategory ?? requestFromHome}
          pendingFirstMessage={pendingFirstMessage}
          onFirstMessageTaken={takeFirstMessage}
          withStepUp={signedIn === true && !linkMode ? withStepUp : null}
          linkMode={linkMode}
        />
      ) : (
        <div className={styles['body']}>
          {view.kind === 'conversations' ? (
            <MessengerConversationList
              list={list}
              onOpen={openConversation}
              onStart={() => {
                start(null);
              }}
            />
          ) : (
            <MessengerHome
              signedIn={signedIn}
              list={list}
              query={query}
              onQueryChange={setQuery}
              openArticlesInNewTab={openArticlesInNewTab}
              onStart={start}
              onOpenConversation={openConversation}
              onSeeAll={() => {
                showMessengerView({ kind: 'conversations' });
              }}
            />
          )}
        </div>
      )}

      <p className={styles['disclosure']}>
        {`Support conversations are stored and read by the ${COMPANY_SITE_NAME} support team. `}
        <Link href="/privacy" target="_blank" rel="noopener">
          Privacy
          <span className="sr-only"> (opens in a new tab)</span>
        </Link>
      </p>
      <MessengerSession nonce={nonce}>{stepUpDialog}</MessengerSession>
    </div>
  );
}
