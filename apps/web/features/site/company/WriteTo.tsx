'use client';

import { useId, useState } from 'react';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import { Arrow } from '@/features/site/components/Action';
import styles from './founder.module.css';

/** Says what a message is about, then opens it in the visitor's own mail app. */
export function WriteTo({ topics }: { topics: readonly string[] }) {
  const id = useId();
  const [topic, setTopic] = useState(topics[0] ?? '');
  return (
    <div className={styles['reply']}>
      <div className="s-seg" role="radiogroup" aria-label="What it is about">
        {topics.map((option) => (
          <label key={option} className="s-seg-item">
            <input
              type="radio"
              name={`${id}-topic`}
              checked={option === topic}
              onChange={() => setTopic(option)}
            />
            {option}
          </label>
        ))}
      </div>
      <a className="s-btn" data-kind="dark" href={contactMailto(topic)}>
        Write to {CONTACT_EMAIL}
        <Arrow />
      </a>
    </div>
  );
}
