'use client';

import { useState } from 'react';
import type { LifecycleStatus } from '@agiworkforce/types';
import { CHECKED_HEADERS } from './checked-headers';
import styles from './header-check.module.css';

const NONCE = /'nonce-([^']+)'/u;

type Reading = Readonly<Record<string, string | null>>;
type Check =
  | { status: Extract<LifecycleStatus, 'idle' | 'running' | 'failed'> }
  | { status: 'read'; first: Reading; second: Reading; address: string };

async function read(address: string): Promise<Reading> {
  const response = await fetch(address, { method: 'HEAD', cache: 'no-store' });
  return Object.fromEntries(CHECKED_HEADERS.map((name) => [name, response.headers.get(name)]));
}

const nonceOf = (reading: Reading) =>
  NONCE.exec(reading['Content-Security-Policy'] ?? '')?.[1] ?? null;

/** Asks this very page for its headers twice, from the visitor's browser, and prints what came back. */
export function HeaderCheck() {
  const [state, setState] = useState<Check>({ status: 'idle' });

  const run = async () => {
    setState({ status: 'running' });
    try {
      const address = window.location.pathname;
      const [first, second] = [await read(address), await read(address)];
      setState({ status: 'read', first, second, address });
    } catch {
      setState({ status: 'failed' });
    }
  };

  const nonces = state.status === 'read' ? [nonceOf(state.first), nonceOf(state.second)] : [];

  // Before the button is pressed nothing is on its way, so the empty places only stand there.
  const unanswered = {
    'data-empty': state.status !== 'read' || undefined,
    'data-waiting': state.status === 'running' || undefined,
  };

  return (
    <div className={styles['check']} aria-busy={state.status === 'running'}>
      <div className={styles['bar']}>
        <button type="button" className="s-btn" disabled={state.status === 'running'} onClick={run}>
          {state.status === 'read' || state.status === 'failed'
            ? 'Run it again'
            : 'Run this check now'}
        </button>
        <p role="status">
          {state.status === 'idle' ? 'Your browser asks this page for its headers, twice.' : null}
          {state.status === 'running' ? 'Asking' : null}
          {state.status === 'failed'
            ? 'The request did not come back. Check your connection and run it again.'
            : null}
          {state.status === 'read'
            ? `Two answers from ${window.location.host}${state.address}`
            : null}
        </p>
      </div>
      <dl>
        {CHECKED_HEADERS.map((name) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd {...unanswered}>
              {state.status === 'read' ? (state.first[name] ?? 'Not sent by this address') : ''}
            </dd>
          </div>
        ))}
        <div>
          <dt>The nonce, both times</dt>
          <dd {...unanswered}>
            {state.status === 'read'
              ? nonces[0] && nonces[1]
                ? `${nonces.join('\n')}\n${nonces[0] === nonces[1] ? 'The same: the claim on /security is wrong.' : 'Different, as /security says.'}`
                : 'No nonce was sent by this address'
              : ''}
          </dd>
        </div>
      </dl>
    </div>
  );
}
