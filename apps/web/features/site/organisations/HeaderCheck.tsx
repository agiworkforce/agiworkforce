'use client';

import { useState } from 'react';
import styles from './header-check.module.css';

const HEADERS = [
  'Strict-Transport-Security',
  'Content-Security-Policy',
  'X-Frame-Options',
  'X-Content-Type-Options',
  'Permissions-Policy',
] as const;
const NONCE = /'nonce-([^']+)'/u;

type Reading = Readonly<Record<string, string | null>>;
type Check =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'failed' }
  | { status: 'read'; first: Reading; second: Reading; address: string };

async function read(address: string): Promise<Reading> {
  const response = await fetch(address, { method: 'HEAD', cache: 'no-store' });
  return Object.fromEntries(HEADERS.map((name) => [name, response.headers.get(name)]));
}

const nonceOf = (reading: Reading) =>
  NONCE.exec(reading['Content-Security-Policy'] ?? '')?.[1] ?? null;

/** Asks this very page for its headers twice, from the visitor's browser, and prints what came back. */
export function HeaderCheck() {
  const [check, setCheck] = useState<Check>({ status: 'idle' });

  const run = async () => {
    setCheck({ status: 'running' });
    try {
      const address = window.location.pathname;
      const [first, second] = [await read(address), await read(address)];
      setCheck({ status: 'read', first, second, address });
    } catch {
      setCheck({ status: 'failed' });
    }
  };

  const nonces = check.status === 'read' ? [nonceOf(check.first), nonceOf(check.second)] : [];

  return (
    <div className={styles['check']}>
      <div className={styles['bar']}>
        <button type="button" className="s-btn" disabled={check.status === 'running'} onClick={run}>
          {check.status === 'read' || check.status === 'failed'
            ? 'Run it again'
            : 'Run this check now'}
        </button>
        <p role="status">
          {check.status === 'idle' ? 'Your browser asks this page for its headers, twice.' : null}
          {check.status === 'running' ? 'Asking' : null}
          {check.status === 'failed'
            ? 'The request did not come back. Check your connection and run it again.'
            : null}
          {check.status === 'read'
            ? `Two answers from ${window.location.host}${check.address}`
            : null}
        </p>
      </div>
      <dl>
        {HEADERS.map((name) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd data-waiting={check.status !== 'read' || undefined}>
              {check.status === 'read' ? (check.first[name] ?? 'Not sent by this address') : ''}
            </dd>
          </div>
        ))}
        <div>
          <dt>The nonce, both times</dt>
          <dd data-waiting={check.status !== 'read' || undefined}>
            {check.status === 'read'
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
