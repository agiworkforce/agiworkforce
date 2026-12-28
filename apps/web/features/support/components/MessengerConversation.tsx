'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, UserRound } from 'lucide-react';
import { Spinner } from '@agiworkforce/ui';
import type {
  SupportCaseCategory,
  SupportCaseView,
  SupportEscalateRequest,
  SupportHandler,
  SupportMessageView,
} from '@agiworkforce/cloud-contracts/support';
import type { SupportThread } from '../hooks/useSupportThread';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import { describeSupportFailure, type SupportRequestFailure } from '../lib/conversation-client';
import { supportSignInHref } from '../lib/sign-in-return';
import type { SupportStepUpRunner } from '../lib/support-client';
import { MessengerComposer, type MessengerComposerHandle } from './MessengerComposer';
import { MessengerHumanRequest } from './MessengerHumanRequest';
import { MessengerMissing } from './MessengerMissing';
import { MessengerResolution } from './MessengerResolution';
import { ASSISTANT_NAME, MessengerMessage, type MessageHandlers } from './MessengerMessage';
import styles from './Messenger.module.css';

/**
 * Who has the conversation, from server state only: a person is never implied
 * to be assigned or present before the server says one is.
 */
export function whoHasIt(
  handler: SupportHandler,
  caseView: SupportCaseView | null,
  messages: readonly SupportMessageView[],
): string {
  const name = caseView?.assigned ? caseView.assigneeDisplayName : null;
  if (handler === 'human' && messages.some((message) => message.author === 'agent')) {
    return name
      ? `${name}, Support team, has this conversation`
      : 'A person from the support team has this conversation';
  }
  if (caseView?.assigned) {
    return name ? `${name} from the support team has your case` : caseView.statusLabel;
  }
  return 'Waiting for a person from the support team';
}

/**
 * The case banner's second line. The status label comes from the server; this
 * line says who is answering, from the handler, so the assistant is never
 * presented as a person or a person as present before one is.
 */
export function caseDetailFor(handler: SupportHandler, caseView: SupportCaseView): string {
  if (caseView.customerStatus === 'resolved' || caseView.customerStatus === 'closed') {
    return caseView.statusDetail;
  }
  if (handler !== 'ai' && caseView.customerStatus === 'waiting_for_you' && !caseView.assigned) {
    return caseView.statusDetail;
  }
  const name = caseView.assigned ? caseView.assigneeDisplayName : null;
  switch (handler) {
    case 'ai':
      return 'The support assistant is answering. You can ask for a person at any time.';
    case 'human_requested':
      return name
        ? `${name} from the support team has your case.`
        : 'Waiting for a person from the support team.';
    case 'human':
      return name
        ? `${name} from the support team is handling it.`
        : 'A person from the support team is handling it.';
  }
}

/** Failures after which only email still reaches a person. */
function reachesNoOne(failure: SupportRequestFailure): boolean {
  return failure.kind === 'rate_limited' || failure.kind === 'server';
}

/** Distance from the end within which new messages keep the thread pinned to the bottom. */
const STICK_TO_END_PX = 96;

export function MessengerConversation({
  thread,
  conversationId = null,
  signedIn,
  startWithRequest = false,
  initialCategory = null,
  pendingFirstMessage,
  onFirstMessageTaken,
  withStepUp,
  linkMode = false,
}: {
  linkMode?: boolean;
  thread: SupportThread;
  /** The conversation asked for, which the thread may not have. */
  conversationId?: string | null;
  signedIn: boolean | null;
  withStepUp: SupportStepUpRunner | null;
  /** Open on the request-a-person form (the home's Talk to a person). */
  startWithRequest?: boolean;
  /** The topic the request form opens with, such as an accessibility barrier. */
  initialCategory?: SupportCaseCategory | null;
  pendingFirstMessage: string | null;
  onFirstMessageTaken: () => void;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<MessengerComposerHandle | null>(null);
  const pinnedRef = useRef(true);
  const [showJump, setShowJump] = useState(false);
  const [requesting, setRequesting] = useState<SupportEscalateRequest['reason'] | null>(
    startWithRequest ? 'user_requested' : null,
  );

  const { conversation, messages, outgoing, load, assistantPending } = thread;
  const handler = conversation?.handler ?? 'ai';
  const caseView = conversation?.case ?? null;
  const canRequestHuman = handler === 'ai' && !linkMode;

  const takenRef = useRef<string | null>(null);
  const { send } = thread;
  useEffect(() => {
    if (!pendingFirstMessage || takenRef.current === pendingFirstMessage) return;
    takenRef.current = pendingFirstMessage;
    onFirstMessageTaken();
    send(pendingFirstMessage);
  }, [pendingFirstMessage, onFirstMessageTaken, send]);

  const onScroll = useCallback(() => {
    const node = scrollerRef.current;
    if (!node) return;
    const distance = node.scrollHeight - node.scrollTop - node.clientHeight;
    pinnedRef.current = distance <= STICK_TO_END_PX;
    setShowJump(!pinnedRef.current);
  }, []);

  const scrollToEnd = useCallback(() => {
    const node = scrollerRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
    pinnedRef.current = true;
    setShowJump(false);
  }, []);

  const addedRef = useRef(false);
  const { reload } = thread;
  const onAdded = useCallback(() => {
    addedRef.current = true;
    reload();
  }, [reload]);
  useEffect(() => {
    if (!addedRef.current || load !== 'ready') return;
    addedRef.current = false;
    composerRef.current?.focus();
  }, [load]);

  const lastSeq = messages.at(-1)?.seq ?? 0;
  // A send turning into a failure grows its row (the reason and its controls).
  const outgoingState = outgoing.map((item) => `${item.clientMessageId}:${item.status}`).join('|');
  useLayoutEffect(() => {
    if (pinnedRef.current) scrollToEnd();
  }, [lastSeq, outgoingState, assistantPending, requesting, load, scrollToEnd]);

  const lastOwnSend = outgoing.at(-1)?.clientMessageId;
  useLayoutEffect(() => {
    if (lastOwnSend) scrollToEnd();
  }, [lastOwnSend, scrollToEnd]);

  const { feedback } = thread;
  const handlers = useMemo<MessageHandlers>(
    () => ({
      onFeedback: feedback,
      onRequestHuman: () => {
        setRequesting('ai_recommended');
      },
      onRetryAnswer: (answeringSeq) => {
        const original = messages.find(
          (message) => message.seq === answeringSeq && message.author === 'user',
        );
        if (original) send(original.body);
      },
      canRequestHuman,
      conversationId: conversation?.id ?? null,
      signedIn: signedIn === true && !linkMode,
      withStepUp,
      linkMode,
      onAskAgain: (title) => {
        send(`Please set up "${title}" again.`);
      },
    }),
    [feedback, messages, send, canRequestHuman, conversation?.id, signedIn, withStepUp, linkMode],
  );

  const lastMessage = messages.at(-1);
  const resolutionPrompt =
    caseView?.customerStatus === 'resolved'
      ? {
          key: `${conversation?.id ?? ''}:case:${caseView.resolvedAt ?? ''}`,
          question: 'Did the support team resolve this?',
          closeOnYes: false,
          askRating: true,
          needPerson: false,
        }
      : handler === 'ai' &&
          conversation?.status === 'active' &&
          lastMessage?.author === 'ai' &&
          // Only an answer asks "did that solve it"; a clarifying question does not.
          lastMessage.payload.turn === 'answer' &&
          lastMessage.payload.abstention === null &&
          !assistantPending &&
          outgoing.length === 0
        ? {
            key: `${conversation.id}:${String(lastMessage.seq)}`,
            question: 'Did that solve it?',
            closeOnYes: true,
            askRating: false,
            needPerson: true,
          }
        : null;

  const askedAfter = lastMessage?.seq ?? 0;
  const [sticky, setSticky] = useState({ prompt: resolutionPrompt, askedAfter });
  if (resolutionPrompt && resolutionPrompt.key !== sticky.prompt?.key) {
    setSticky({ prompt: resolutionPrompt, askedAfter });
  }
  const wroteSince = messages.some(
    (message) => message.author === 'user' && message.seq > sticky.askedAfter,
  );
  // Answering "yes" closes the conversation, which ends the condition that
  // asked; the same prompt stays to collect the rating unless the customer
  // has written again since.
  const shownPrompt =
    resolutionPrompt ??
    (!wroteSince && outgoing.length === 0 && !assistantPending ? sticky.prompt : null);

  const placeholder =
    handler === 'ai'
      ? 'Ask a question'
      : handler === 'human' || caseView?.customerStatus === 'waiting_for_you'
        ? 'Reply to the support team'
        : 'Add anything else for the specialist';

  const toolbar = linkMode ? (
    <span className={styles['handledBy']}>
      Opened from an email link: you can read and reply here.{' '}
      <a className={styles['textButton']} href={supportSignInHref(conversationId)}>
        Sign in to do more
      </a>
    </span>
  ) : canRequestHuman ? (
    <button
      type="button"
      className={styles['humanButton']}
      onClick={() => {
        setRequesting('user_requested');
      }}
    >
      <UserRound aria-hidden="true" />
      Talk to a person
    </button>
  ) : caseView ? null : (
    // With a case the banner above says who has it; this line is only for a
    // conversation a person handles without one.
    <span className={styles['handledBy']}>
      <UserRound aria-hidden="true" width={14} height={14} />
      {whoHasIt(handler, caseView, messages)}
    </span>
  );

  return (
    <>
      {caseView ? (
        <div className={styles['caseBanner']} role="status">
          <div>
            <p className={styles['caseLabel']}>{caseView.statusLabel}</p>
            <p className={styles['caseDetail']}>{caseDetailFor(handler, caseView)}</p>
          </div>
        </div>
      ) : null}

      <div
        ref={scrollerRef}
        className={styles['body']}
        onScroll={onScroll}
        tabIndex={-1}
        data-support-thread=""
      >
        {load === 'loading' ? (
          <div className={styles['loadingRow']} role="status">
            <Spinner size="sm" aria-hidden="true" />
            Loading the conversation
          </div>
        ) : null}
        {load === 'missing' ? (
          <MessengerMissing
            conversationId={conversationId}
            signedIn={signedIn}
            linkMode={linkMode}
            onAdded={onAdded}
          />
        ) : null}
        {load === 'error' && thread.loadFailure ? (
          <div className={styles['notice']} role="alert">
            <p>{describeSupportFailure(thread.loadFailure)}</p>
            <button type="button" className={styles['secondaryButton']} onClick={thread.reload}>
              Try again
            </button>
          </div>
        ) : null}

        {load === 'ready' || messages.length > 0 || (load === 'missing' && outgoing.length > 0) ? (
          <div
            className={styles['threadLog']}
            role="log"
            aria-label="Conversation"
            aria-live="polite"
          >
            <ol className={styles['thread']}>
              {load === 'missing' ? null : (
                <li className={`${styles['systemNote']} ${styles['threadStart']}`}>
                  {`The ${ASSISTANT_NAME} answers right away. Ask for a person at any point.`}
                </li>
              )}
              {messages.map((message) => (
                <MessengerMessage key={message.seq} message={message} handlers={handlers} />
              ))}
              {outgoing.map((item) => (
                <li key={item.clientMessageId} className={styles['turn']} data-author="user">
                  <div className={styles['bubble']} data-state={item.status}>
                    {item.body}
                  </div>
                  {item.status === 'sending' ? (
                    <span className={styles['delivery']}>Sending</span>
                  ) : (
                    <div className={styles['delivery']} data-state="failed" role="alert">
                      <span className={styles['deliveryText']}>
                        {item.failure ? describeSupportFailure(item.failure) : 'Not sent.'}
                      </span>
                      <span className={styles['deliveryActions']}>
                        <button
                          type="button"
                          className={styles['textButton']}
                          onClick={() => {
                            thread.retry(item.clientMessageId);
                          }}
                        >
                          Retry
                        </button>
                        <button
                          type="button"
                          className={styles['textButton']}
                          onClick={() => {
                            thread.discard(item.clientMessageId);
                          }}
                        >
                          Delete
                        </button>
                      </span>
                      {item.failure && reachesNoOne(item.failure) ? (
                        <a className={styles['deliveryEmail']} href={contactMailto()}>
                          {`Or email ${CONTACT_EMAIL}`}
                        </a>
                      ) : null}
                    </div>
                  )}
                </li>
              ))}
              {shownPrompt && !requesting && !linkMode ? (
                <li className={styles['turn']}>
                  <MessengerResolution
                    key={shownPrompt.key}
                    promptKey={shownPrompt.key}
                    question={shownPrompt.question}
                    closeOnYes={shownPrompt.closeOnYes}
                    askRating={shownPrompt.askRating}
                    onFeedback={thread.feedback}
                    onClose={thread.close}
                    onNeedPerson={
                      shownPrompt.needPerson
                        ? () => {
                            setRequesting('user_requested');
                          }
                        : null
                    }
                    onStillWrong={() => composerRef.current?.focus()}
                  />
                </li>
              ) : null}
              {assistantPending ? (
                <li className={styles['turn']} data-author="ai" aria-live="off">
                  <span className={styles['author']}>{ASSISTANT_NAME}</span>
                  <span
                    className={styles['typing']}
                    data-waiting=""
                    role="status"
                    aria-label="The assistant is writing"
                  >
                    <span />
                    <span />
                    <span />
                  </span>
                </li>
              ) : null}
            </ol>
          </div>
        ) : null}
      </div>

      {showJump ? (
        <div className={styles['centerRow']}>
          <button type="button" className={styles['secondaryButton']} onClick={scrollToEnd}>
            <ArrowDown aria-hidden="true" width={16} height={16} />
            Latest messages
          </button>
        </div>
      ) : null}

      {thread.pollFailure && load === 'ready' ? (
        <p className={styles['pollNotice']} role="status">
          {describeSupportFailure(thread.pollFailure)} New replies will show once it is back.
        </p>
      ) : null}

      {requesting ? (
        <MessengerHumanRequest
          initialCategory={initialCategory}
          signedIn={signedIn}
          reason={requesting}
          onSubmit={thread.escalate}
          onCancel={() => {
            setRequesting(null);
            composerRef.current?.focus();
          }}
          onOpened={() => {
            setRequesting(null);
            composerRef.current?.focus();
          }}
        />
      ) : load === 'missing' ? null : (
        <MessengerComposer
          ref={composerRef}
          onSend={thread.send}
          placeholder={placeholder}
          toolbar={toolbar}
          draftKey={conversation?.id ?? conversationId ?? 'new'}
        />
      )}
    </>
  );
}
