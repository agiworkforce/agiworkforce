'use client';

import { useId, useState } from 'react';
import { Ask } from './kit';
import styles from './ai-chat.module.css';

export interface SlashCommand {
  command: string;
  example: string;
  body: string;
}

/** Pick a command and the composer has it typed. The composer is real: sending opens the chat. */
export function SlashDeck({
  commands,
  label,
  field,
  send,
}: {
  commands: readonly SlashCommand[];
  label: string;
  field: string;
  send: string;
}) {
  const id = useId();
  const [at, setAt] = useState(0);
  const current = commands[at] ?? commands[0];
  if (!current) return null;

  return (
    <div className={styles['deck']}>
      <fieldset className={`s-seg ${styles['commands']}`}>
        <legend className="sr-only">{label}</legend>
        {commands.map((entry, index) => (
          <label key={entry.command} className="s-seg-item">
            <input
              type="radio"
              name={id}
              checked={index === at}
              onChange={() => setAt(index)}
              aria-describedby={`${id}-${index}`}
            />
            {entry.command}
          </label>
        ))}
      </fieldset>
      <div className={styles['meanings']}>
        {commands.map((entry, index) => (
          <p key={entry.command} id={`${id}-${index}`} data-on={index === at || undefined}>
            {entry.body}
          </p>
        ))}
      </div>
      <Ask id={`${id}-message`} label={field} value={current.example} send={send} />
    </div>
  );
}
