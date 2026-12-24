'use client';

import { useId, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { CHAT_ROOT_HREF } from '@/features/marketing/components/system/nav';
import styles from './first-message.module.css';

/** The last step, done here: what is written goes along to the chat and waits there. */
export function FirstMessage({
  label,
  send,
  after,
  examples,
}: {
  label: string;
  send: string;
  after: string;
  examples: readonly string[];
}) {
  const id = useId();
  const [words, setWords] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);

  return (
    <form action={CHAT_ROOT_HREF} method="get" className={styles['message']}>
      <div className={styles['composer']}>
        <label className="sr-only" htmlFor={id}>
          {label}
        </label>
        <textarea
          ref={field}
          id={id}
          data-composer-textarea=""
          name="starterPrompt"
          rows={2}
          maxLength={2000}
          required
          placeholder={label}
          value={words}
          onChange={(event) => setWords(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
        />
        <button type="submit" data-ready={words.trim() ? '' : undefined}>
          <span>{send}</span>
          <ArrowUp aria-hidden="true" />
        </button>
      </div>
      <ul className="s-chips">
        {examples.map((example) => (
          <li key={example}>
            <button
              type="button"
              className={`s-chip ${styles['example']}`}
              onClick={() => {
                setWords(example);
                field.current?.focus();
              }}
            >
              {example}
            </button>
          </li>
        ))}
      </ul>
      <p className="s-small s-soft">{after}</p>
    </form>
  );
}
