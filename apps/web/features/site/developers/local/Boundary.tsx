'use client';

import { useState } from 'react';
import { Row, StatusLine, Term } from '../Term';
import styles from './boundary.module.css';

/** The replies are the command line's own, from handle_privacy_mode in apps/cli/src/claude_parity.rs. */
export const LEAVING = [
  { arg: 'your-key', label: 'Your key', command: '/continue-with-your-key' },
  { arg: 'managed', label: 'Managed Cloud', command: '/continue-with-cloud' },
] as const;

export function Boundary() {
  const [chosen, setChosen] = useState(0);
  const way = LEAVING[chosen] ?? LEAVING[0];

  return (
    <div className={styles['boundary']}>
      <fieldset className={styles['ways']}>
        <legend>Try to switch a Local session to</legend>
        <div className="s-seg">
          {LEAVING.map((entry, index) => (
            <label key={entry.arg} className="s-seg-item">
              <input
                type="radio"
                name="agi-local-leave"
                checked={index === chosen}
                onChange={() => setChosen(index)}
              />
              <code>/privacy-mode {entry.arg}</code>
            </label>
          ))}
        </div>
      </fieldset>
      <Term
        label="A Local session refusing to change its privacy mode"
        status={<StatusLine access="Local" />}
      >
        <div className={styles['reply']} aria-live="polite" key={way.arg}>
          <Row kind="user" at={0}>
            /privacy-mode {way.arg}
          </Row>
          <Row at={2}>Privacy mode was not changed.</Row>
          <Row at={3}>Local -&gt; {way.label} requires an explicit reviewable handoff.</Row>
          <Row at={4}>
            Run {way.command} to draft a fork with selected context, secret-scan redaction, payload
            preview, and consent before sending.
          </Row>
        </div>
      </Term>
    </div>
  );
}
