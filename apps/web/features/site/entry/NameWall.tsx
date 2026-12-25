'use client';

import { useState } from 'react';
import { contactMailto } from '@/lib/legal-constants';
import styles from './customers.module.css';

const PLACES = 14;
/** The one place on the wall a visitor can write in, counted from zero. */
const YOURS = 6;
const NAME_LIMIT = 40;

/**
 * A wall of customer names with nobody on it. One place can be written in: the name stays in this
 * browser, and the button opens a letter to us that carries it.
 */
export function NameWall({ subject }: { subject: string }) {
  const [name, setName] = useState('');
  const written = name.trim();

  return (
    <div className={styles['wall']}>
      <ul className={styles['places']} aria-hidden="true">
        {Array.from({ length: PLACES }, (_, place) => (
          <li key={place} data-yours={place === YOURS || undefined}>
            {place === YOURS ? <span key={written}>{written}</span> : null}
          </li>
        ))}
      </ul>
      <div className={styles['sign']}>
        <label htmlFor="name-wall" className="s-label">
          Your company
        </label>
        <div className={styles['signRow']}>
          <input
            id="name-wall"
            className="s-input"
            type="text"
            autoComplete="organization"
            maxLength={NAME_LIMIT}
            value={name}
            aria-describedby="name-wall-note"
            onChange={(event) => setName(event.target.value)}
          />
          <a
            className="s-btn"
            data-kind="dark"
            href={contactMailto(subject, written ? `Our company: ${written}` : undefined)}
          >
            Tell us
          </a>
        </div>
        <p id="name-wall-note" className={styles['signNote']}>
          Only you see the name here. The button opens an email to us.
        </p>
      </div>
    </div>
  );
}
