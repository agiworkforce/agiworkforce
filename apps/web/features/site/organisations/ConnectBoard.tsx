'use client';

import { useId, useState } from 'react';
import { siLmstudio, siModelcontextprotocol, siOllama } from 'simple-icons';
import { AppMark } from '@/features/site/components/AppMark';
import { CompanyMark } from '@/features/site/components/CompanyMark';
import { CopyLine } from '@/features/site/components/CopyLine';
import styles from './connect-board.module.css';

export interface Connection {
  id: string;
  name: string;
  /** Who draws the logo: a company in the shared set, or an app with an official mark. */
  mark: string;
  kind: 'key' | 'local' | 'server';
  /** What travels between the two ends, in the interface's own words. */
  wire: string;
  command: string;
}

const RUNTIME_MARKS = {
  ollama: siOllama,
  lmstudio: siLmstudio,
  mcp: siModelcontextprotocol,
} as const;
const FIRST_NAME = 'my-server';
const FIRST_URL = 'https://example.com/mcp';
const NAME = /[^a-z0-9-]+/giu;

/** One command per connection. Choose what to plug in and copy the line that plugs it in. */
export function ConnectBoard({
  legend,
  connections,
  notes,
  target,
}: {
  legend: string;
  connections: readonly Connection[];
  notes: Readonly<Record<Connection['kind'], string>>;
  target: string;
}) {
  const [chosen, setChosen] = useState(connections[0]?.id ?? '');
  const [server, setServer] = useState({ name: FIRST_NAME, url: FIRST_URL });
  const group = useId();
  const connection = connections.find((item) => item.id === chosen) ?? connections[0];
  if (!connection) return null;
  const command =
    connection.kind === 'server'
      ? `${connection.command} ${server.name.replace(NAME, '-') || FIRST_NAME} --url ${server.url.trim().replace(/\s+/gu, '') || FIRST_URL}`
      : connection.command;

  return (
    <div className={styles['board']}>
      <fieldset className={styles['sockets']}>
        <legend className="sr-only">{legend}</legend>
        {connections.map((item) => (
          <label key={item.id}>
            <input
              type="radio"
              name={group}
              value={item.id}
              checked={item.id === connection.id}
              onChange={() => setChosen(item.id)}
            />
            <span>
              <b className="s-tile">
                {item.mark in RUNTIME_MARKS ? (
                  <AppMark mark={RUNTIME_MARKS[item.mark as keyof typeof RUNTIME_MARKS]} />
                ) : (
                  <CompanyMark company={item.mark} size={22} />
                )}
              </b>
              {item.name}
            </span>
          </label>
        ))}
      </fieldset>
      <div className={styles['run']}>
        <p className={styles['wire']} aria-live="polite">
          <strong>{connection.name}</strong>
          <span key={connection.id}>{connection.wire}</span>
          <strong>{target}</strong>
        </p>
        {connection.kind === 'server' ? (
          <div className={styles['server']}>
            <label className="s-field">
              <span className="s-label">Name</span>
              <input
                className="s-input"
                value={server.name}
                onChange={(event) => setServer({ ...server, name: event.target.value })}
              />
            </label>
            <label className="s-field">
              <span className="s-label">Address</span>
              <input
                className="s-input"
                type="url"
                inputMode="url"
                value={server.url}
                onChange={(event) => setServer({ ...server, url: event.target.value })}
              />
            </label>
          </div>
        ) : null}
        <CopyLine command={command} />
        <p className="s-small">{notes[connection.kind]}</p>
      </div>
    </div>
  );
}
