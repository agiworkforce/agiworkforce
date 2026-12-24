'use client';

import { useId, useState, type ReactNode } from 'react';
import { CopyLine } from '@/features/site/components/CopyLine';
import { Composer, Row, StatusLine, Term } from '../Term';
import styles from './local-machine.module.css';

export interface LocalRuntime {
  /** The name the command line takes after `--provider`. */
  id: string;
  label: string;
  url: string;
  /** How a model gets there before agi looks for it. */
  fetch: string | null;
  fetchNote: string;
  /** The command that starts a session on it. `<model>` stands for the model's name. */
  start: string;
}

const PLACEHOLDER = '<model>';

/**
 * The visitor's own computer. The runtime and the model they name go into the session and into the
 * commands under it, and turning the network off changes nothing in the terminal except that it goes on.
 */
export function LocalMachine({
  runtimes,
  opening,
  setupTitle,
}: {
  runtimes: readonly LocalRuntime[];
  opening: ReactNode;
  setupTitle: ReactNode;
}) {
  const id = useId();
  const [runtimeId, setRuntimeId] = useState(runtimes[0]?.id ?? '');
  const [typed, setTyped] = useState('');
  const [online, setOnline] = useState(true);
  const runtime = runtimes.find((entry) => entry.id === runtimeId) ?? runtimes[0];
  if (!runtime) return null;
  const model = typed.trim() || PLACEHOLDER;
  const named = (command: string) => command.replace(PLACEHOLDER, model);
  const start = named(runtime.start);
  const commands = [
    ...(runtime.fetch ? [{ command: named(runtime.fetch), note: runtime.fetchNote }] : []),
    {
      command: 'agi models scan',
      note: 'List local model servers found on loopback, and the models each one reports.',
    },
    { command: start, note: 'Start a session pinned to that runtime and model.' },
  ];

  return (
    <>
      <div className={`s-wrap s-wrap--full ${styles['machine']}`}>
        <p className={styles['edge']}>Your computer</p>
        <label className={styles['network']}>
          <span>Network</span>
          <input
            type="checkbox"
            role="switch"
            checked={online}
            onChange={(event) => setOnline(event.target.checked)}
          />
          <span className={styles['networkState']}>{online ? 'On' : 'Off'}</span>
        </label>
        <div className={styles['inside']}>
          {opening}
          <Term
            label="Pointing AGI at a local model server"
            shared
            status={<StatusLine access="Local" />}
          >
            <div className={styles['session']}>
              <Row kind="command">agi models scan</Row>
              <Row>Local model servers</Row>
              <Row>
                {runtime.id}
                {'  '}running{'  '}
                <i>{runtime.url}</i>
              </Row>
              <Row indent={2}>models:</Row>
              <Row indent={4}>- {model}</Row>
              <Row kind="command">{start}</Row>
              <Row kind="user">Which file greets people?</Row>
              <Row kind="reply">src/greet.ts. It exports one function, greet.</Row>
              <div className={styles['offline']} aria-live="polite">
                {online ? null : (
                  <>
                    <Row kind="user" at={1}>
                      And what does it do with an empty name?
                    </Row>
                    <Row kind="reply" at={4}>
                      It still answers: Hello, with nothing after the comma.
                    </Row>
                  </>
                )}
              </div>
            </div>
            <Composer />
          </Term>
        </div>
      </div>
      <div className={`s-wrap ${styles['outside']}`}>
        <p>
          <strong>Sent to a provider:</strong> nothing.{' '}
          {online
            ? 'Turn the network off and the session carries on.'
            : 'The network is off and the session carried on.'}
        </p>
      </div>

      <section
        className={`s-wrap s-chapter ${styles['setup']}`}
        aria-labelledby="agi-local-setup-title"
      >
        <div className={styles['setupText']}>
          {setupTitle}
          <fieldset className={styles['runtime']}>
            <legend className="s-label">Runtime</legend>
            <div className="s-seg">
              {runtimes.map((entry) => (
                <label key={entry.id} className="s-seg-item">
                  <input
                    type="radio"
                    name={`${id}-runtime`}
                    checked={entry.id === runtime.id}
                    onChange={() => setRuntimeId(entry.id)}
                  />
                  {entry.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="s-field">
            <label htmlFor={`${id}-model`}>Your model&rsquo;s name</label>
            <input
              id={`${id}-model`}
              className={`s-input ${styles['model']}`}
              value={typed}
              onChange={(event) => setTyped(event.target.value.replace(/\s/gu, ''))}
              placeholder="As the runtime lists it"
              autoCapitalize="none"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
            />
          </div>
        </div>
        <ol role="list" className={styles['commands']}>
          {runtime.fetch ? null : (
            <li>
              <p>{runtime.fetchNote}</p>
            </li>
          )}
          {commands.map((entry) => (
            <li key={entry.note}>
              <CopyLine command={entry.command} />
              <p>{entry.note}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
