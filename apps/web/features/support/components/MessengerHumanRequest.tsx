'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Spinner } from '@agiworkforce/ui';
import {
  SUPPORT_CASE_CATEGORIES,
  SUPPORT_CASE_CATEGORY_LABEL,
  SUPPORT_ESCALATION_DETAILS_MAX_CHARS,
  type SupportCaseCategory,
  type SupportEscalateRequest,
  type SupportResponseCommitment,
} from '@agiworkforce/cloud-contracts/support';
import { readHostApp } from '@/features/desktop-host/lib/host';
import { ATTACH_DIAGNOSTICS_NOTICE, collectDiagnostics } from '@/lib/support/diagnostics/collect';
import type { DiagnosticsExport } from '@/lib/support/diagnostics/export';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import {
  describeSupportFailure,
  newSupportClientId,
  type SupportRequestFailure,
  type SupportResult,
} from '../lib/conversation-client';
import { reviewSupportDiagnostics } from '../lib/ticket-client';
import styles from './Messenger.module.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function MessengerHumanRequest({
  initialCategory = null,
  signedIn,
  reason,
  onSubmit,
  onCancel,
  onOpened,
}: {
  initialCategory?: SupportCaseCategory | null;
  /** Null while unknown: the email field then appears only if the server asks for it. */
  signedIn: boolean | null;
  reason: SupportEscalateRequest['reason'];
  onSubmit: (
    request: SupportEscalateRequest,
  ) => Promise<
    SupportResult<{ commitment: SupportResponseCommitment | null; alreadyOpen: boolean }>
  >;
  onCancel: () => void;
  onOpened: () => void;
}) {
  const headingId = useId();
  const categoryId = useId();
  const detailsId = useId();
  const emailId = useId();
  const emailErrorId = useId();
  // The topic the form opened with; the caller forgets it once the form is up.
  const [openedFor] = useState(initialCategory);
  const [category, setCategory] = useState<SupportCaseCategory | ''>(initialCategory ?? '');
  const [details, setDetails] = useState('');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [serverAskedEmail, setServerAskedEmail] = useState(false);
  const askEmail = signedIn === false || serverAskedEmail;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<SupportRequestFailure | null>(null);
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [reviewed, setReviewed] = useState<DiagnosticsExport | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const diagnosticsId = useId();
  const firstFieldRef = useRef<HTMLSelectElement | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);

  const detailsRef = useRef<HTMLTextAreaElement | null>(null);
  /** The words last sent and their id: sent again after a lost answer, they are one message. */
  const sentRef = useRef<{ details: string; clientMessageId: string } | null>(null);

  // With the topic already chosen, the next thing to fill in is the details.
  // `openedFor` never changes, so this runs once, where the form opens.
  useEffect(() => {
    if (openedFor) detailsRef.current?.focus();
    else firstFieldRef.current?.focus();
  }, [openedFor]);

  // When the server asks for an address the field appears; take the customer to it.
  useEffect(() => {
    if (serverAskedEmail) emailRef.current?.focus();
  }, [serverAskedEmail]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const trimmedEmail = email.trim();
    if (askEmail && !EMAIL_PATTERN.test(trimmedEmail)) {
      setEmailError('Enter the email address the team should reply to.');
      emailRef.current?.focus();
      return;
    }
    setEmailError(null);
    setError(null);
    setPending(true);
    const request: SupportEscalateRequest = { reason };
    if (category) request.category = category;
    const words = details.trim();
    if (words) {
      if (sentRef.current?.details !== words) {
        sentRef.current = { details: words, clientMessageId: newSupportClientId() };
      }
      request.details = words;
      request.clientMessageId = sentRef.current.clientMessageId;
    }
    if (askEmail) request.contactEmail = trimmedEmail;
    if (signedIn === true && includeDiagnostics) {
      const app = readHostApp();
      request.diagnostics =
        reviewed?.diagnostics ??
        collectDiagnostics({ surface: app.surface, appVersion: app.version });
    }
    void onSubmit(request).then((result) => {
      setPending(false);
      if (result.ok) {
        onOpened();
        return;
      }
      if (result.failure.kind === 'invalid' && result.failure.reason === 'contact_email_required') {
        setServerAskedEmail(true);
        setEmailError('Enter the email address the team should reply to.');
        return;
      }
      setError(result.failure);
    });
  };

  return (
    <form
      className={styles['requestForm']}
      aria-labelledby={headingId}
      onSubmit={submit}
      noValidate
    >
      <h3 id={headingId}>
        {openedFor === 'accessibility' ? 'Report an accessibility barrier' : 'Talk to a person'}
      </h3>
      <p>
        A support specialist reads this and replies here. See the{' '}
        <Link href="/sla" target="_blank" rel="noopener">
          usual reply times
        </Link>
        .
      </p>
      <div className={styles['field']}>
        <label className={styles['fieldLabel']} htmlFor={categoryId}>
          What is it about?
        </label>
        <select
          ref={firstFieldRef}
          id={categoryId}
          className={styles['select']}
          value={category}
          onChange={(event) => {
            setCategory(event.target.value as SupportCaseCategory | '');
          }}
        >
          <option value="">Choose a topic (optional)</option>
          {SUPPORT_CASE_CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {SUPPORT_CASE_CATEGORY_LABEL[value]}
            </option>
          ))}
        </select>
      </div>
      <div className={styles['field']}>
        <label className={styles['fieldLabel']} htmlFor={detailsId}>
          Anything the specialist should know (optional)
        </label>
        <textarea
          ref={detailsRef}
          id={detailsId}
          className={styles['textarea']}
          maxLength={SUPPORT_ESCALATION_DETAILS_MAX_CHARS}
          value={details}
          onChange={(event) => {
            setDetails(event.target.value);
          }}
        />
      </div>
      {signedIn === true ? (
        <div className={styles['field']}>
          <label className={styles['checkRow']} htmlFor={diagnosticsId}>
            <input
              id={diagnosticsId}
              type="checkbox"
              checked={includeDiagnostics}
              onChange={(event) => {
                setIncludeDiagnostics(event.target.checked);
              }}
            />
            <span>{ATTACH_DIAGNOSTICS_NOTICE}</span>
          </label>
          {includeDiagnostics ? (
            <div className={styles['actionsRow']}>
              <button
                type="button"
                className={styles['textButton']}
                disabled={reviewing}
                onClick={() => {
                  setReviewing(true);
                  setReviewError(null);
                  reviewSupportDiagnostics()
                    .then(setReviewed)
                    .catch(() => {
                      setReviewError('The diagnostics could not be prepared. You can still send.');
                    })
                    .finally(() => {
                      setReviewing(false);
                    });
                }}
              >
                {reviewing
                  ? 'Preparing'
                  : reviewed
                    ? 'Refresh what is sent'
                    : 'Review what is sent'}
              </button>
            </div>
          ) : null}
          {includeDiagnostics && reviewed ? (
            <pre
              className={styles['diagnosticsPreview']}
              aria-label="Diagnostics that will be sent"
            >
              {reviewed.summary}
            </pre>
          ) : null}
          {reviewError ? <p className={styles['errorText']}>{reviewError}</p> : null}
        </div>
      ) : null}
      {askEmail ? (
        <div className={styles['field']}>
          <label className={styles['fieldLabel']} htmlFor={emailId}>
            Your email
          </label>
          <span className={styles['fieldHint']}>
            {signedIn === false
              ? "You aren't signed in, so add an address where we can reach you."
              : 'The team needs an address to reach you.'}
          </span>
          <input
            ref={emailRef}
            id={emailId}
            className={styles['input']}
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? emailErrorId : undefined}
            onChange={(event) => {
              setEmail(event.target.value);
            }}
          />
          {emailError ? (
            <p id={emailErrorId} className={styles['errorText']}>
              {emailError}
            </p>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p className={styles['errorText']} role="alert">
          {describeSupportFailure(error)}{' '}
          {error.kind === 'rate_limited' || error.kind === 'server' ? (
            <a className={styles['textButton']} href={contactMailto()}>
              {`Email ${CONTACT_EMAIL} instead`}
            </a>
          ) : null}
        </p>
      ) : null}
      <div className={styles['formActions']}>
        <button type="button" className={styles['secondaryButton']} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={styles['primaryButton']} disabled={pending}>
          {pending ? <Spinner size="sm" aria-hidden="true" /> : null}
          {pending ? 'Sending request' : 'Request a person'}
        </button>
      </div>
    </form>
  );
}
