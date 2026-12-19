'use client';

import { memo, useState } from 'react';
import { ExternalLink, ThumbsDown, ThumbsUp, UserRound } from 'lucide-react';
import {
  isSupportKnownEventType,
  parseSupportEventPayload,
  type SupportAssistantMessageView,
  type SupportFeedbackRequest,
  type SupportMessageView,
} from '@agiworkforce/cloud-contracts/support';
import { AgiMark } from '@agiworkforce/ui';
import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import { renderSupportText } from '../lib/RenderText';
import { isInternalCitationUrl, isSafeCitationUrl } from '../lib/normalize-answer';
import type { SupportResult } from '../lib/conversation-client';
import type { SupportStepUpRunner } from '../lib/support-client';
import { MessengerActionCard } from './MessengerActionCard';
import styles from './Messenger.module.css';

export const ASSISTANT_NAME = `${COMPANY_SITE_NAME} Support assistant`;

export interface MessageHandlers {
  onFeedback: (request: SupportFeedbackRequest) => Promise<SupportResult<unknown>>;
  onRequestHuman: () => void;
  onRetryAnswer: (answeringSeq: number) => void;
  canRequestHuman: boolean;
  conversationId: string | null;
  signedIn: boolean;
  withStepUp: SupportStepUpRunner | null;
  /** Opened from an email link: feedback needs the signed-in owner. */
  linkMode: boolean;
  /** A new customer turn asking the assistant to prepare a spent offer again. */
  onAskAgain: (title: string) => void;
}

/** A reply written through an email link, marked by the server, never the account holder's own. */
function sentFromEmailLink(payload: { via?: 'access_link' }): boolean {
  return payload.via === 'access_link';
}

function initialOf(name: string): string {
  return name.trim().charAt(0).toLocaleUpperCase() || '?';
}

function AnswerFeedback({
  seq,
  onFeedback,
}: {
  seq: number;
  onFeedback: MessageHandlers['onFeedback'];
}) {
  const [recorded, setRecorded] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  const submit = (helpful: boolean) => {
    if (pending) return;
    setPending(true);
    setFailed(false);
    void onFeedback({ kind: 'answer', messageSeq: seq, helpful }).then((result) => {
      setPending(false);
      if (result.ok) setRecorded(helpful);
      else setFailed(true);
    });
  };

  return (
    <div className={styles['actionsRow']}>
      <button
        type="button"
        className={styles['feedbackButton']}
        aria-label="This answer helped"
        aria-pressed={recorded === true}
        disabled={pending}
        onClick={() => {
          submit(true);
        }}
      >
        <ThumbsUp aria-hidden="true" />
      </button>
      <button
        type="button"
        className={styles['feedbackButton']}
        aria-label="This answer did not help"
        aria-pressed={recorded === false}
        disabled={pending}
        onClick={() => {
          submit(false);
        }}
      >
        <ThumbsDown aria-hidden="true" />
      </button>
      <span className={styles['feedbackNote']} role="status">
        {recorded !== null ? 'Thanks for telling us.' : failed ? 'Not saved. Try again.' : ''}
      </span>
    </div>
  );
}

function AssistantTurn({
  message,
  handlers,
}: {
  message: SupportAssistantMessageView;
  handlers: MessageHandlers;
}) {
  const { payload } = message;
  return (
    <li className={styles['turn']} data-author="ai">
      <span className={styles['author']}>
        <span className={styles['avatar']} aria-hidden="true">
          <AgiMark size={14} />
        </span>
        {ASSISTANT_NAME}
      </span>
      <div className={styles['prose']}>{renderSupportText(message.body)}</div>
      {payload.verifiedFacts.length > 0 ? (
        <dl className={styles['facts']} aria-label="What the assistant checked on your account">
          {payload.verifiedFacts.map((fact) => (
            <div key={fact.label} className={styles['factRow']}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {payload.offeredActions.map((action) => (
        <MessengerActionCard
          key={action.proposalId}
          action={action}
          conversationId={handlers.conversationId}
          signedIn={handlers.signedIn}
          withStepUp={handlers.withStepUp}
          onAskAgain={handlers.onAskAgain}
        />
      ))}
      {payload.citations.length > 0 ? (
        <ul className={styles['sources']} aria-label="Sources">
          {payload.citations
            .filter((citation) => isSafeCitationUrl(citation.url))
            .map((citation) => {
              const internal = isInternalCitationUrl(citation.url);
              return (
                <li key={citation.id}>
                  <a
                    className={styles['source']}
                    href={citation.url}
                    target="_blank"
                    rel={internal ? 'noopener' : 'noopener noreferrer'}
                  >
                    <span className={styles['sourceText']}>
                      <span className={styles['sourceTitle']}>{citation.title}</span>
                      {citation.section ? (
                        <span className={styles['sourceSection']}>{citation.section}</span>
                      ) : null}
                    </span>
                    <ExternalLink aria-hidden="true" />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </li>
              );
            })}
        </ul>
      ) : null}
      {payload.humanOffered && handlers.canRequestHuman ? (
        <div className={styles['actionsRow']}>
          <button
            type="button"
            className={styles['secondaryButton']}
            onClick={handlers.onRequestHuman}
          >
            Talk to a person
          </button>
        </div>
      ) : null}
      {handlers.linkMode ? null : (
        <AnswerFeedback seq={message.seq} onFeedback={handlers.onFeedback} />
      )}
    </li>
  );
}

function EventLine({
  message,
  handlers,
}: {
  message: Extract<SupportMessageView, { kind: 'event' }>;
  handlers: MessageHandlers;
}) {
  if (isSupportKnownEventType(message.eventType) && message.eventType === 'assistant_unavailable') {
    const payload = parseSupportEventPayload('assistant_unavailable', message.payload);
    return (
      <li className={styles['turn']} data-author="system">
        <p className={styles['systemNote']}>{message.body}</p>
        <div className={styles['centerRow']}>
          {payload?.retryable ? (
            <button
              type="button"
              className={styles['secondaryButton']}
              onClick={() => {
                handlers.onRetryAnswer(payload.answeringSeq);
              }}
            >
              Ask again
            </button>
          ) : null}
          {handlers.canRequestHuman ? (
            <button
              type="button"
              className={styles['secondaryButton']}
              onClick={handlers.onRequestHuman}
            >
              Talk to a person
            </button>
          ) : null}
        </div>
      </li>
    );
  }
  return (
    <li className={styles['event']} data-event={message.eventType}>
      <span className={styles['eventText']}>{message.body}</span>
    </li>
  );
}

export const MessengerMessage = memo(function MessengerMessage({
  message,
  handlers,
}: {
  message: SupportMessageView;
  handlers: MessageHandlers;
}) {
  switch (message.author) {
    case 'user':
      return (
        <li className={styles['turn']} data-author="user">
          <span className="sr-only">You said</span>
          <div className={styles['bubble']}>{message.body}</div>
          {sentFromEmailLink(message.payload) ? (
            <span className={styles['delivery']}>Sent from an email link</span>
          ) : null}
        </li>
      );
    case 'ai':
      return <AssistantTurn message={message} handlers={handlers} />;
    case 'agent': {
      const name = message.authorDisplayName;
      return (
        <li className={styles['turn']} data-author="agent">
          <span className={styles['author']}>
            <span className={styles['avatar']} aria-hidden="true">
              {name ? initialOf(name) : <UserRound width={12} height={12} />}
            </span>
            {name ? `${name}, Support team` : 'Support team'}
            <span className={styles['personBadge']}>Person</span>
          </span>
          <div className={styles['prose']}>{renderSupportText(message.body)}</div>
        </li>
      );
    }
    case 'system':
      if (message.kind === 'event') return <EventLine message={message} handlers={handlers} />;
      return (
        <li className={styles['turn']} data-author="system">
          <p className={styles['systemNote']}>{message.body}</p>
        </li>
      );
  }
});
