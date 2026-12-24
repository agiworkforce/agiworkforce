'use client';

import { useId, useState, type ReactNode } from 'react';
import { CopyLine } from '@/features/site/components/CopyLine';
import { Row, StatusLine, Term } from '../Term';
import styles from './key-desk.module.css';

export interface KeyProvider {
  id: string;
  label: string;
  /** The name the command line prints for it. */
  cliLabel: string;
  envVar: string;
  mark: ReactNode;
}

/** Choose who holds the account. The sign-in, the variable and the bill all follow that choice. */
export function KeyDesk({ providers }: { providers: readonly KeyProvider[] }) {
  const id = useId();
  const [chosen, setChosen] = useState(providers[0]?.id ?? '');
  const provider = providers.find((entry) => entry.id === chosen) ?? providers[0];
  if (!provider) return null;
  const login = `agi login ${provider.id}`;

  return (
    <div className={styles['desk']}>
      <fieldset className={styles['providers']}>
        <legend>Whose key do you have?</legend>
        <div>
          {providers.map((entry) => (
            <label
              key={entry.id}
              className="s-chip"
              data-raised={entry.id === provider.id ? '' : undefined}
            >
              <input
                type="radio"
                name={`${id}-provider`}
                checked={entry.id === provider.id}
                onChange={() => setChosen(entry.id)}
              />
              {entry.mark}
              <span>{entry.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className={styles['key']}>
        <Term
          label={`Adding a key for ${provider.label}`}
          shared
          status={<StatusLine access="Your key" />}
        >
          <div className={styles['session']} aria-live="polite" key={provider.id}>
            <Row kind="command" at={0}>
              {login}
            </Row>
            <Row at={2}>
              Enter {provider.cliLabel} API key ({provider.envVar}):
            </Row>
            <Row at={4} indent={2}>
              <span className={styles['done']}>Done!</span> {provider.cliLabel} API key saved to the
              OS credential store.
            </Row>
          </div>
        </Term>
        <div className={styles['copies']}>
          <CopyLine command={login} label="Copy the sign-in command" />
          <CopyLine command={`export ${provider.envVar}=`} label="Copy the variable" />
        </div>
      </div>

      <dl className={styles['bill']} aria-live="polite">
        <div>
          <dt>Your request goes</dt>
          <dd>straight to {provider.label}</dd>
        </div>
        <div>
          <dt>{provider.label} bills</dt>
          <dd>you, directly</dd>
        </div>
        <div>
          <dt>We add</dt>
          <dd>no charge</dd>
        </div>
      </dl>
    </div>
  );
}
