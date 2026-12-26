'use client';

import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';

import { Spinner } from '@agiworkforce/ui';

import { readSuspensionAppeal, submitSuspensionAppeal } from '@/features/support/lib/ticket-client';
import {
  MAX_TICKET_MESSAGE_CHARS,
  OPEN_TICKET_STATUSES,
  TICKET_STATUS_LABEL,
  type SupportTicketThread,
} from '@agiworkforce/cloud-contracts/support';
import { readProductIncidentOpen } from '@/lib/client/product-incident';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import { toUserMessage } from '@/lib/user-error-message';

import {
  AUTH_ERROR_CLASS,
  AUTH_HINT_CLASS,
  AUTH_INPUT_CLASS,
  AUTH_LABEL_CLASS,
  AUTH_LINK_CLASS,
  AUTH_PRIMARY_BUTTON_CLASS,
  AUTH_QUIET_BUTTON_CLASS,
  AUTH_TEXTAREA_CLASS,
} from './authStyles';

const SESSION_ENDED =
  'Your session ended. Enter the email address of the suspended account to send your appeal.';

/** Without a session the server cannot tell whose appeal this is, so it needs the address. */
function needsAccountEmail(cause: unknown): boolean {
  if (typeof cause !== 'object' || cause === null) return false;
  const { status, reason } = cause as { status?: unknown; reason?: unknown };
  return status === 401 || reason === 'contact_email_required';
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'failed'; message: string }
  | { kind: 'ready'; appeal: SupportTicketThread | null };

function AppealThread({ appeal }: { appeal: SupportTicketThread }) {
  const { ticket, replies } = appeal;
  return (
    <section aria-label="Your appeal" className="flex flex-col gap-3 text-sm">
      <p className="text-text-secondary">
        Reference {ticket.id} · {TICKET_STATUS_LABEL[ticket.status]}
      </p>
      <ol className="flex flex-col gap-3">
        <li className="rounded-xl border border-rule px-4 py-3">
          <p className="font-medium text-text-primary">You</p>
          <p className="mt-1 whitespace-pre-wrap text-text-primary">{ticket.message}</p>
        </li>
        {replies.map((reply) => (
          <li key={reply.id} className="rounded-xl border border-rule px-4 py-3">
            <p className="font-medium text-text-primary">{reply.isStaff ? 'Support' : 'You'}</p>
            <p className="mt-1 whitespace-pre-wrap text-text-primary">{reply.message}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ContactLink() {
  return (
    <a href={contactMailto()} className={AUTH_LINK_CLASS}>
      {CONTACT_EMAIL}
    </a>
  );
}

type SuspensionAppealProps =
  { signedIn: true; emailDeliverable?: never } | { signedIn: false; emailDeliverable: boolean };

export function SuspensionAppeal({ signedIn, emailDeliverable }: SuspensionAppealProps) {
  const emailId = useId();
  const messageId = useId();
  const [load, setLoad] = useState<LoadState>(
    signedIn ? { kind: 'loading' } : { kind: 'ready', appeal: null },
  );
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ReactNode>(null);
  const [received, setReceived] = useState(false);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const asksForEmail = !signedIn || sessionEnded;

  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    readSuspensionAppeal()
      .then((appeal) => {
        if (!cancelled) setLoad({ kind: 'ready', appeal });
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        if (needsAccountEmail(cause)) {
          setSessionEnded(true);
          setLoad({ kind: 'ready', appeal: null });
          return;
        }
        setLoad({
          kind: 'failed',
          message: toUserMessage(cause, 'Your appeal could not be loaded.'),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn, loadAttempt]);

  if (load.kind === 'loading') {
    return (
      <div className="mt-8 flex justify-center">
        <Spinner aria-label="Loading your appeal" />
      </div>
    );
  }

  if (received) {
    return (
      <p role="status" className={AUTH_HINT_CLASS}>
        {signedIn ? (
          'If that address belongs to a suspended account, your appeal is recorded. Sign in again to read replies.'
        ) : emailDeliverable ? (
          'If that address belongs to a suspended account, your appeal is recorded and a receipt with its reference is on its way there. Replies come to the same address.'
        ) : (
          <>
            If that address belongs to a suspended account, your appeal is recorded. We cannot send
            email right now, so please also write to <ContactLink /> from the same address.
          </>
        )}
      </p>
    );
  }

  const appeal = load.kind === 'ready' ? load.appeal : null;
  const appealOpen = appeal !== null && OPEN_TICKET_STATUSES.includes(appeal.ticket.status);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || sending) return;
    if (asksForEmail && !email.trim()) {
      setError('Enter the email address of the suspended account.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      const next = await submitSuspensionAppeal(
        asksForEmail ? { message: trimmed, email: email.trim() } : { message: trimmed },
      );
      if (next) {
        setMessage('');
        setLoad({ kind: 'ready', appeal: next });
        return;
      }
      // A signed-out appeal is accepted before it is written, so during an incident
      // the answer does not show that it was kept.
      if (await readProductIncidentOpen()) {
        setError(
          <>
            We are having a problem right now, so your appeal may not have been recorded. Write to{' '}
            <ContactLink /> from the same address, or send this again later.
          </>,
        );
        return;
      }
      setMessage('');
      setReceived(true);
    } catch (cause) {
      if (!asksForEmail && needsAccountEmail(cause)) {
        setSessionEnded(true);
        return;
      }
      setError(toUserMessage(cause, 'Your appeal was not sent.'));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {load.kind === 'failed' ? (
        <div role="alert" className="mb-5">
          <p className={AUTH_ERROR_CLASS}>{load.message}</p>
          <button
            type="button"
            className={AUTH_QUIET_BUTTON_CLASS}
            onClick={() => {
              setLoad({ kind: 'loading' });
              setLoadAttempt((attempt) => attempt + 1);
            }}
          >
            Try again
          </button>
        </div>
      ) : null}
      {appeal ? <AppealThread appeal={appeal} /> : null}
      <form onSubmit={handleSubmit} noValidate className={appeal ? 'mt-6' : undefined}>
        {asksForEmail ? (
          <div className="mb-5">
            {sessionEnded ? (
              <p role="status" className={`${AUTH_HINT_CLASS} mb-5`}>
                {SESSION_ENDED}
              </p>
            ) : null}
            <label htmlFor={emailId} className={AUTH_LABEL_CLASS}>
              Email address of the suspended account
            </label>
            <input
              id={emailId}
              type="email"
              autoComplete="email"
              required
              value={email}
              disabled={sending}
              onChange={(event) => setEmail(event.target.value)}
              className={`${AUTH_INPUT_CLASS} mt-2`}
            />
          </div>
        ) : null}
        <label htmlFor={messageId} className={AUTH_LABEL_CLASS}>
          {appealOpen ? 'Add to your appeal' : 'Why should the suspension be lifted?'}
        </label>
        <textarea
          id={messageId}
          rows={5}
          required
          maxLength={MAX_TICKET_MESSAGE_CHARS}
          value={message}
          disabled={sending}
          onChange={(event) => setMessage(event.target.value)}
          className={AUTH_TEXTAREA_CLASS}
        />
        {error ? (
          <p role="alert" className={AUTH_ERROR_CLASS}>
            {error}
          </p>
        ) : (
          <p className={AUTH_HINT_CLASS}>A person reviews every appeal.</p>
        )}
        <button
          type="submit"
          disabled={sending || !message.trim()}
          className={AUTH_PRIMARY_BUTTON_CLASS}
        >
          {sending ? <Spinner size="sm" aria-hidden="true" /> : null}
          {appealOpen ? 'Send' : 'Submit appeal'}
        </button>
      </form>
    </>
  );
}
