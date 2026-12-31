'use client';

import { useId, useState, type FormEvent, type ReactNode } from 'react';

import { Spinner } from '@agiworkforce/ui';

import { addCsrfHeaders } from '@/lib/client/csrf';
import { readProductIncidentOpen } from '@/lib/client/product-incident';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import { toUserMessage } from '@/lib/user-error-message';

import {
  AUTH_ERROR_CLASS,
  AUTH_HINT_CLASS,
  AUTH_INPUT_CLASS,
  AUTH_LABEL_CLASS,
  AUTH_LINK_CLASS,
  AUTH_OPTION_CLASS,
  AUTH_PRIMARY_BUTTON_CLASS,
  AUTH_TEXTAREA_CLASS,
} from './authStyles';
import {
  MAX_TICKET_MESSAGE_CHARS,
  SUPPORT_RECOVERY_PATH,
} from '@agiworkforce/cloud-contracts/support';

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_PROBLEM = 'Check the email addresses. Each one needs a name, an @ and a domain.';
const NOT_SENT = 'Your request was not sent. Try again.';

export type RecoveryLoss = 'password' | 'email' | 'factor';

const LOSSES: ReadonlyArray<{ id: RecoveryLoss; label: string }> = [
  { id: 'password', label: 'My password, and the reset email did not help' },
  { id: 'email', label: 'Access to the email address on the account' },
  { id: 'factor', label: 'My two-factor device and backup codes' },
];

function ContactLink() {
  return (
    <a href={contactMailto()} className={AUTH_LINK_CLASS}>
      {CONTACT_EMAIL}
    </a>
  );
}

export function AccountRecoveryForm({
  initialLoss,
  emailDeliverable,
}: {
  initialLoss: RecoveryLoss;
  emailDeliverable: boolean;
}) {
  const accountId = useId();
  const contactId = useId();
  const detailsId = useId();
  const [lost, setLost] = useState<RecoveryLoss>(initialLoss);
  const [accountEmail, setAccountEmail] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ReactNode>(null);
  const [received, setReceived] = useState(false);

  if (received) {
    return (
      <p role="status" className={AUTH_HINT_CLASS}>
        If the address has an account, we got your request.{' '}
        {emailDeliverable ? (
          'A person will check that the account is yours and reply to the address you gave. The account owner is told about the request.'
        ) : (
          <>
            We can’t send email right now. Write to <ContactLink /> from the address where you want
            a reply. A person will check that the account is yours.
          </>
        )}{' '}
        Accounts with Advanced Account Security need a recovery key.
      </p>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const reply = (lost === 'email' ? contactEmail : contactEmail || accountEmail).trim();
    if (!accountEmail.trim() || !reply || !details.trim()) {
      setError('Fill in every field so we can check the account is yours.');
      return;
    }
    if (!EMAIL_SHAPE.test(accountEmail.trim()) || !EMAIL_SHAPE.test(reply)) {
      setError(EMAIL_PROBLEM);
      return;
    }
    setSending(true);
    setError(null);
    try {
      const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
      const response = await fetch(SUPPORT_RECOVERY_PATH, {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({
          accountEmail: accountEmail.trim(),
          contactEmail: reply,
          lost,
          details: details.trim(),
        }),
      });
      if (!response.ok) {
        setError(
          response.status === 429
            ? 'Too many requests from this network. Wait a while and try again.'
            : response.status === 400
              ? EMAIL_PROBLEM
              : NOT_SENT,
        );
        return;
      }
      // The request is accepted before it is written, so during an incident the
      // answer does not show that it was kept.
      if (await readProductIncidentOpen()) {
        setError(
          <>
            Your request may not have been saved. Write to <ContactLink />, or try again later.
          </>,
        );
        return;
      }
      setReceived(true);
    } catch (cause) {
      setError(toUserMessage(cause, NOT_SENT));
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
      <fieldset>
        <legend className={AUTH_LABEL_CLASS}>What have you lost?</legend>
        <div className="auth-options mt-2">
          {LOSSES.map((option) => (
            <label key={option.id} className={AUTH_OPTION_CLASS}>
              <input
                type="radio"
                name="lost"
                value={option.id}
                checked={lost === option.id}
                disabled={sending}
                onChange={() => setLost(option.id)}
                className="auth-radio"
              />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor={accountId} className={AUTH_LABEL_CLASS}>
          Email address on the account
        </label>
        <input
          id={accountId}
          type="email"
          autoComplete="email"
          value={accountEmail}
          disabled={sending}
          onChange={(event) => setAccountEmail(event.target.value)}
          className={`${AUTH_INPUT_CLASS} mt-2`}
        />
      </div>
      <div>
        <label htmlFor={contactId} className={AUTH_LABEL_CLASS}>
          {lost === 'email' ? 'An email address we can reach you at' : 'Reply to (optional)'}
        </label>
        <input
          id={contactId}
          type="email"
          value={contactEmail}
          disabled={sending}
          onChange={(event) => setContactEmail(event.target.value)}
          className={`${AUTH_INPUT_CLASS} mt-2`}
        />
      </div>
      <div>
        <label htmlFor={detailsId} className={AUTH_LABEL_CLASS}>
          Anything that shows the account is yours
        </label>
        <textarea
          id={detailsId}
          rows={5}
          maxLength={MAX_TICKET_MESSAGE_CHARS}
          value={details}
          disabled={sending}
          placeholder="Roughly when you signed up, your plan, the last chat you remember"
          onChange={(event) => setDetails(event.target.value)}
          className={AUTH_TEXTAREA_CLASS}
        />
      </div>
      {error ? (
        <p role="alert" className={AUTH_ERROR_CLASS}>
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={sending} className={AUTH_PRIMARY_BUTTON_CLASS}>
        {sending ? <Spinner size="sm" aria-hidden="true" /> : null}
        Request recovery
      </button>
    </form>
  );
}
