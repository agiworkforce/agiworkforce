'use client';

import { useId, useState } from 'react';
import { CopyLine } from '@/features/site/components/CopyLine';
import styles from './start-command.module.css';

export interface StartOption {
  id: string;
  name: string;
  detail: string;
  flags: string;
}

export interface StartQuestion {
  id: string;
  question: string;
  options: readonly StartOption[];
}

/** Three choices become the command that starts the session. */
export function StartCommand({
  binary,
  questions,
}: {
  binary: string;
  questions: readonly StartQuestion[];
}) {
  const id = useId();
  const [chosen, setChosen] = useState<Record<string, string>>(() =>
    Object.fromEntries(questions.map((entry) => [entry.id, entry.options[0]?.id ?? ''])),
  );
  const command = [
    binary,
    ...questions.map(
      (entry) => entry.options.find((option) => option.id === chosen[entry.id])?.flags ?? '',
    ),
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={styles['start']}>
      <CopyLine command={command} label="Copy the command" />
      <div className={`s-boxes ${styles['questions']}`} data-joined="">
        {questions.map((entry) => (
          <fieldset key={entry.id} className="s-box">
            <legend>{entry.question}</legend>
            {entry.options.map((option) => (
              <label key={option.id}>
                <input
                  type="radio"
                  name={`${id}-${entry.id}`}
                  checked={chosen[entry.id] === option.id}
                  onChange={() => setChosen((now) => ({ ...now, [entry.id]: option.id }))}
                />
                <span>
                  <strong>{option.name}</strong>
                  <span>{option.detail}</span>
                </span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
    </div>
  );
}
