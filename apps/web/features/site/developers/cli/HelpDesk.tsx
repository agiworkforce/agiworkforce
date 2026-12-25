'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { useTablistKeyboard } from '@agiworkforce/ui';
import { Term } from '../Term';
import { CLI_HELP, CLI_SHARED_OPTIONS, type HelpLine } from './cli-help';
import styles from './help-desk.module.css';

const BINARY = 'agi';
const helpCommand = (name: string) => `${BINARY} ${name} -h`;

function Lines({ title, lines }: { title: string; lines?: readonly HelpLine[] }) {
  if (!lines) return null;
  return (
    <div className={styles['group']}>
      <p>{title}:</p>
      <dl>
        {lines.map(([term, help]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{help}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The command's own help. Choose a command, or type one, and read what the binary prints. */
export function HelpDesk({ label }: { label: string }) {
  const id = useId();
  const [active, setActive] = useState(0);
  const [typed, setTyped] = useState(helpCommand(CLI_HELP[0]!.name));
  const [missing, setMissing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const tabId = (index: number) => `${id}-tab-${index}`;

  const choose = (index: number) => {
    setActive(index);
    setMissing(false);
    setTyped(helpCommand(CLI_HELP[index]!.name));
  };

  const { onKeyDown, tabIndexFor } = useTablistKeyboard({
    count: CLI_HELP.length,
    active,
    onSelect: choose,
    tabId,
  });

  const run = (event: FormEvent) => {
    event.preventDefault();
    const words = typed.trim().split(/\s+/u);
    const name = words[0] === BINARY ? words[1] : words[0];
    const index = CLI_HELP.findIndex((command) => command.name === name);
    if (index < 0) {
      setMissing(true);
      return;
    }
    choose(index);
  };

  return (
    <div className={styles['desk']}>
      <div
        className={styles['list']}
        role="tablist"
        aria-label={label}
        aria-orientation="vertical"
        onKeyDown={onKeyDown}
      >
        {CLI_HELP.map((command, index) => (
          <button
            key={command.name}
            type="button"
            role="tab"
            id={tabId(index)}
            aria-selected={index === active}
            aria-controls={`${id}-panel-${index}`}
            tabIndex={tabIndexFor(index)}
            onClick={() => choose(index)}
          >
            <code>{command.name}</code>
            <span>{command.about}</span>
          </button>
        ))}
      </div>
      <div className={styles['screen']}>
        <Term label="Command help" title={`${BINARY} help`}>
          <form className={styles['prompt']} onSubmit={run}>
            <label htmlFor={`${id}-input`}>
              <span aria-hidden="true">$</span>
              <span className="sr-only">Type a command to read its help</span>
            </label>
            <input
              ref={input}
              id={`${id}-input`}
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value);
                setMissing(false);
              }}
              autoCapitalize="none"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              aria-describedby={missing ? `${id}-missing` : undefined}
              aria-invalid={missing || undefined}
            />
            <button type="submit">
              Run <kbd aria-hidden="true">↵</kbd>
            </button>
          </form>
          {missing ? (
            <p className={styles['missing']} id={`${id}-missing`} role="alert">
              This page only prints help, and only for the commands in the list.
            </p>
          ) : null}
          {CLI_HELP.map((command, index) => (
            <div
              key={command.name}
              role="tabpanel"
              id={`${id}-panel-${index}`}
              aria-labelledby={tabId(index)}
              hidden={index !== active || missing}
              className={styles['panel']}
            >
              <p>{command.about}</p>
              <p>
                Usage: <strong>{command.usage}</strong>
              </p>
              <Lines title="Commands" lines={command.commands} />
              <Lines title="Arguments" lines={command.args} />
              <Lines title="Options" lines={command.options} />
              <p className={styles['shared']}>
                Every command also takes {CLI_SHARED_OPTIONS.join(', ')}
              </p>
            </div>
          ))}
        </Term>
      </div>
    </div>
  );
}
