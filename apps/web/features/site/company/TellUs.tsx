'use client';

import { useId, useState } from 'react';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import { Arrow } from '@/features/site/components/Action';
import styles from './careers.module.css';

/** A letter begun on the page and finished in the visitor's own mail app. Nothing is sent from here. */
export function TellUs({ subject, name, words }: { subject: string; name: string; words: string }) {
  const id = useId();
  const [message, setMessage] = useState('');
  return (
    <div className={`s-box ${styles['tell']}`}>
      <div className={styles['mail']}>
        <p>
          <span>To</span> {CONTACT_EMAIL}
        </p>
        <p>
          <span>Subject</span> {subject}
        </p>
        <label className="sr-only" htmlFor={id}>
          What you are building
        </label>
        <textarea
          id={id}
          value={message}
          rows={5}
          placeholder="What you are building"
          onChange={(event) => setMessage(event.target.value)}
        />
        <a
          className="s-btn"
          data-kind="dark"
          href={contactMailto(subject, message.trim() || undefined)}
        >
          Open in your mail app
          <Arrow />
        </a>
      </div>
      <div className="s-box-words">
        <div>
          <h3>
            <span className="s-box-name">{name}.</span>
          </h3>{' '}
          <p>{words}</p>
        </div>
      </div>
    </div>
  );
}
