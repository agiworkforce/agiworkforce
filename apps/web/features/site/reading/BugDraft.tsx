'use client';

import { useId, useState } from 'react';
import { contactMailto } from '@/lib/legal-constants';
import styles from './support.module.css';

const PARTS = [
  { key: 'did', label: 'What you did' },
  { key: 'expected', label: 'What you expected' },
  { key: 'happened', label: 'What happened instead' },
] as const;

type Part = (typeof PARTS)[number]['key'];

/** A bug report written on the page and sent from the visitor's own mail app; nothing is kept here. */
export function BugDraft({ action }: { action: string }) {
  const id = useId();
  const [draft, setDraft] = useState<Record<Part, string>>({ did: '', expected: '', happened: '' });
  const body = PARTS.filter(({ key }) => draft[key].trim())
    .map(({ key, label }) => `${label}:\n${draft[key].trim()}`)
    .join('\n\n');

  return (
    <div className={styles['draft']}>
      {PARTS.map(({ key, label }) => (
        <div key={key}>
          <label htmlFor={`${id}-${key}`}>{label}</label>
          <textarea
            id={`${id}-${key}`}
            className="s-input"
            rows={2}
            value={draft[key]}
            onChange={(event) => setDraft((was) => ({ ...was, [key]: event.target.value }))}
          />
        </div>
      ))}
      <p>
        <a className="s-btn" data-kind="line" href={contactMailto(undefined, body || undefined)}>
          {action}
        </a>
      </p>
    </div>
  );
}
