'use client';

import { useRef, useState, type FormEvent } from 'react';
import { CONTACT_EMAIL, CONTACT_SUBJECTS, contactMailto } from '@/lib/legal-constants';
import styles from './contact.module.css';

const HELP_SUBJECTS = ['I cannot sign in', 'Payment or refund', 'Something does not work'] as const;

/** An email written on the page and sent from the visitor's own mail app. Nothing typed here is sent or kept. */
export function ContactDraft({ titleId }: { titleId: string }) {
  const [draftOpened, setDraftOpened] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const message = useRef<HTMLTextAreaElement>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const data = new FormData(event.currentTarget);
    try {
      const name = String(data.get('name') ?? '').trim();
      const email = String(data.get('email') ?? '').trim();
      const subject = String(data.get('subject') ?? '').trim();
      const message = String(data.get('message') ?? '').trim();
      const body = `Name: ${name}\nEmail: ${email}\n\n${message}`;
      window.location.href = contactMailto(subject, body);
      setDraftOpened(true);
    } catch {
      setError(`Could not open your mail app. Email ${CONTACT_EMAIL} directly.`);
    }
  }

  const chips = (routes: readonly string[]) => (
    <div className="s-chips">
      {routes.map((route) => (
        <button
          key={route}
          type="button"
          className="s-chip"
          aria-pressed={route === subject}
          onClick={() => {
            setSubject(route);
            message.current?.focus();
          }}
        >
          {route}
        </button>
      ))}
    </div>
  );

  return (
    <div className={styles['mail']}>
      <div className={styles['mailHead']}>
        <h2 className="s-h3" id={titleId}>
          Draft it here, send it from your mail app.
        </h2>
        <p>
          The button opens a pre-filled draft in your own email app, addressed to {CONTACT_EMAIL}.
          Nothing you type here is sent or stored by this site.
        </p>
      </div>
      {draftOpened ? (
        <div className={styles['opened']} role="status" aria-live="polite">
          <h3 className="s-h2">Email draft opened.</h3>
          <p>
            The message sends from your mail app, not from this page. If no draft appeared, email{' '}
            {CONTACT_EMAIL} directly. Your message is still on this page.
          </p>
          <button
            type="button"
            className="s-btn"
            data-kind="line"
            onClick={() => setDraftOpened(false)}
          >
            Back to your message
          </button>
        </div>
      ) : null}
      {/* Kept while the draft is open: with no mail app set up, this is the only copy of the text. */}
      <form onSubmit={onSubmit} hidden={draftOpened}>
        <p className={styles['line']}>
          <span>To</span>
          <strong>{CONTACT_EMAIL}</strong>
        </p>
        <div className={styles['from']}>
          <div className={styles['line']}>
            <label htmlFor="contact-name">Name</label>
            <input required id="contact-name" name="name" type="text" autoComplete="name" />
          </div>
          <div className={styles['line']}>
            <label htmlFor="contact-email">Email</label>
            <input required id="contact-email" name="email" type="email" autoComplete="email" />
          </div>
        </div>
        <div className={styles['line']}>
          <label htmlFor="contact-subject">Subject</label>
          <input
            required
            id="contact-subject"
            name="subject"
            type="text"
            autoComplete="off"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
          />
        </div>
        <div className={styles['routes']} role="group" aria-labelledby="contact-routes">
          <p id="contact-routes">Common subjects</p>
          {chips(HELP_SUBJECTS)}
          <details>
            <summary>Legal and privacy requests</summary>
            {chips(Object.values(CONTACT_SUBJECTS))}
          </details>
        </div>
        <label className="sr-only" htmlFor="contact-message">
          Message
        </label>
        <textarea
          ref={message}
          required
          id="contact-message"
          name="message"
          autoComplete="off"
          rows={6}
          placeholder="Your message"
        />
        {error ? (
          <p role="alert" className="s-error">
            {error}
          </p>
        ) : null}
        <div className={styles['send']}>
          <button type="submit" className="s-btn">
            Open email draft
          </button>
          <a href={contactMailto()} className="s-btn" data-kind="text">
            Or email us
          </a>
        </div>
      </form>
    </div>
  );
}
