'use client';

import { useDeferredValue, useId, useState } from 'react';
import type { EndpointGroup } from './endpoints';
import styles from './endpoint-index.module.css';

/** Every published operation, narrowed by whatever part of it you remember. */
export function EndpointIndex({ groups }: { groups: readonly EndpointGroup[] }) {
  const id = useId();
  const [typed, setTyped] = useState('');
  const needle = useDeferredValue(typed.trim().toLowerCase());
  const shown = groups
    .map((group) => ({
      ...group,
      endpoints: group.endpoints.filter((endpoint) =>
        `${endpoint.method} ${endpoint.path} ${endpoint.summary} ${endpoint.credential}`
          .toLowerCase()
          .includes(needle),
      ),
    }))
    .filter((group) => group.endpoints.length > 0);
  const total = groups.reduce((sum, group) => sum + group.endpoints.length, 0);
  const count = shown.reduce((sum, group) => sum + group.endpoints.length, 0);

  return (
    <div className={styles['index']}>
      <div className={styles['find']}>
        <div className="s-field">
          <label htmlFor={`${id}-find`}>Find an endpoint</label>
          <input
            id={`${id}-find`}
            type="search"
            className="s-input"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="A path, a word or a credential"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <p aria-live="polite">{needle ? `${count} of ${total}` : `${total} endpoints`}</p>
      </div>
      {shown.map((group) => (
        <div key={group.name} className={styles['group']}>
          <h3 className="s-h3">{group.name}</h3>
          <ul role="list">
            {group.endpoints.map((endpoint) => (
              <li key={`${endpoint.method} ${endpoint.path}`}>
                <code>
                  <b>{endpoint.method}</b> <span>{endpoint.path}</span>
                </code>
                <span>{endpoint.summary}</span>
                <span className={styles['credential']}>{endpoint.credential}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {shown.length === 0 ? (
        <p>Nothing in the bundle matches. Try a shorter part of the path.</p>
      ) : null}
    </div>
  );
}
