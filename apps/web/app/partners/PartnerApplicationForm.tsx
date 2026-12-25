'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import {
  PARTNER_APPLICATION_KINDS,
  PARTNER_APPLICATION_KIND_LABELS,
  PARTNER_APPLICATION_MAX_MESSAGE_LENGTH,
  PARTNER_APPLICATION_PATH,
  PartnerApplicationResponseSchema,
  type PartnerApplicationKind,
} from '@agiworkforce/cloud-contracts';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { apiErrorMessage } from '@/lib/client/api-error-message';
import styles from '@/features/site/company/partners.module.css';
import { partnerKindAnchor } from './partner-kind-anchor';

const NOT_SENT = 'Your application was not sent, so nothing reached us. Try again.';
const MIN_MESSAGE_LENGTH = 20;

export function PartnerApplicationForm() {
  const nameId = useId();
  const emailId = useId();
  const companyId = useId();
  const websiteId = useId();
  const kindId = useId();
  const messageId = useId();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [website, setWebsite] = useState('');
  const [kind, setKind] = useState<PartnerApplicationKind | ''>('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState<string | null>(null);

  /* A link elsewhere on the page can arrive with its choice already made. */
  useEffect(() => {
    const follow = () => {
      const named = PARTNER_APPLICATION_KINDS.find(
        (entry) => window.location.hash === `#${partnerKindAnchor(entry)}`,
      );
      if (named) setKind(named);
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (!fullName.trim() || !email.trim() || !company.trim() || !kind) {
      setError('Add your name, email, company and what you want to build.');
      return;
    }
    if (message.trim().length < MIN_MESSAGE_LENGTH) {
      setError(`Tell us a little more: at least ${MIN_MESSAGE_LENGTH} characters.`);
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch(PARTNER_APPLICATION_PATH, {
        method: 'POST',
        credentials: 'same-origin',
        headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          company: company.trim(),
          website: website.trim() || null,
          kind,
          message: message.trim(),
        }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(
          response.status === 429
            ? 'Too many applications from this network. Try again later.'
            : apiErrorMessage(body, NOT_SENT),
        );
        return;
      }
      setReference(PartnerApplicationResponseSchema.parse(body).reference);
    } catch {
      setError(NOT_SENT);
    } finally {
      setSubmitting(false);
    }
  }

  if (reference) {
    return (
      <div className={styles['sent']} role="status">
        <h3 className="s-h2">Application sent.</h3>
        <p>
          {`Your reference is ${reference}. We read every application and reply to the email you gave us.`}
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className={styles['form']}>
      <fieldset className={styles['kinds']}>
        <legend className="s-label">What do you want to build with us?</legend>
        {PARTNER_APPLICATION_KINDS.map((entry) => (
          <label key={entry} id={partnerKindAnchor(entry)}>
            <input
              type="radio"
              name={kindId}
              value={entry}
              required
              checked={kind === entry}
              onChange={() => setKind(entry)}
            />
            <span>{PARTNER_APPLICATION_KIND_LABELS[entry]}</span>
          </label>
        ))}
      </fieldset>
      <div className={styles['pair']}>
        <div className="s-field">
          <label htmlFor={nameId}>Your name</label>
          <input
            id={nameId}
            type="text"
            required
            maxLength={120}
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            autoComplete="name"
            className="s-input"
          />
        </div>
        <div className="s-field">
          <label htmlFor={emailId}>Work email</label>
          <input
            id={emailId}
            type="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            className="s-input"
          />
        </div>
        <div className="s-field">
          <label htmlFor={companyId}>Company</label>
          <input
            id={companyId}
            type="text"
            required
            maxLength={160}
            value={company}
            onChange={(event) => setCompany(event.target.value)}
            autoComplete="organization"
            className="s-input"
          />
        </div>
        <div className="s-field">
          <label htmlFor={websiteId}>
            Website <span className="s-soft">(optional)</span>
          </label>
          <input
            id={websiteId}
            type="url"
            maxLength={300}
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
            autoComplete="url"
            className="s-input"
          />
        </div>
      </div>
      <div className="s-field">
        <label htmlFor={messageId}>
          Tell us about it{' '}
          <span className="s-soft">(at least {MIN_MESSAGE_LENGTH} characters)</span>
        </label>
        <textarea
          id={messageId}
          rows={5}
          required
          maxLength={PARTNER_APPLICATION_MAX_MESSAGE_LENGTH}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          className="s-input"
        />
      </div>
      {error ? (
        <p role="alert" className="s-error">
          {error}
        </p>
      ) : null}
      <button type="submit" className="s-btn" disabled={submitting} aria-busy={submitting}>
        {submitting ? 'Sending…' : 'Send application'}
      </button>
    </form>
  );
}
