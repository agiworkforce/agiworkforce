'use client';

import { useDeferredValue, useId, useState, type ReactNode } from 'react';
import { Plus, Search } from 'lucide-react';
import type { Claim, ClaimKind } from './claims';
import styles from './claim-ledger.module.css';

export interface ClaimGroup {
  id: string;
  titleId: string;
  title: string;
  intro: ReactNode;
  claims: readonly Claim[];
}

const KINDS: readonly { id: ClaimKind | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'done', label: 'In place' },
  { id: 'part', label: 'In part' },
  { id: 'not', label: 'Not in place' },
];
const OPEN_BELOW = 5;

const matches = (claim: Claim, words: readonly string[], kind: ClaimKind | 'all') => {
  if (kind !== 'all' && claim.kind !== kind) return false;
  const text = `${claim.label} ${claim.state} ${claim.detail}`.toLowerCase();
  return words.every((word) => text.includes(word));
};

/** Every dated claim on one screen, found by word or by state, each opening on its reason. */
export function ClaimLedger({ groups }: { groups: readonly ClaimGroup[] }) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<ClaimKind | 'all'>('all');
  const field = useId();
  const words = useDeferredValue(query).trim().toLowerCase().split(/\s+/u).filter(Boolean);
  const total = groups.reduce((sum, group) => sum + group.claims.length, 0);
  const shown = new Set(
    groups.flatMap((group) => group.claims.filter((claim) => matches(claim, words, kind))),
  );
  const opened = words.length > 0 && shown.size < OPEN_BELOW;

  return (
    <div className={styles['ledger']}>
      <div className={styles['tools']}>
        <div className={styles['bar']} role="search" aria-label="Find a claim">
          <label className={styles['find']} htmlFor={field}>
            <Search size={18} aria-hidden="true" />
            <span className="sr-only">Find a claim</span>
            <input
              id={field}
              type="search"
              placeholder="Find a claim: encryption, GDPR, backup"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div
            className={`s-seg ${styles['kinds']}`}
            role="group"
            aria-label="Show claims that are"
          >
            {KINDS.map((option) => (
              <button
                key={option.id}
                type="button"
                className="s-seg-item"
                aria-pressed={kind === option.id}
                onClick={() => setKind(option.id)}
              >
                {option.id === 'all' ? null : (
                  <i className={styles['mark']} data-kind={option.id} aria-hidden="true" />
                )}
                {option.label}
              </button>
            ))}
          </div>
          <p className={styles['count']} role="status">
            {shown.size === total ? `${total} claims` : `${shown.size} of ${total} claims`}
          </p>
        </div>
      </div>

      {shown.size === 0 ? (
        <p className={styles['none']}>
          No claim on this page mentions that.{' '}
          <button
            type="button"
            className="s-link"
            onClick={() => {
              setQuery('');
              setKind('all');
            }}
          >
            Show every claim
          </button>
        </p>
      ) : null}

      {groups.map((group) => {
        const rest = group.claims.filter((claim) => shown.has(claim)).length;
        return (
          <section
            key={group.id}
            id={group.id}
            className={styles['group']}
            aria-labelledby={group.titleId}
            hidden={rest === 0}
          >
            <div className={styles['head']}>
              <h2 className="s-h2" id={group.titleId}>
                {group.title}
              </h2>
              <p className="s-small">{group.intro}</p>
            </div>
            <ul role="list">
              {group.claims.map((claim) => (
                <li key={claim.id} id={claim.id} hidden={!shown.has(claim)}>
                  <details open={opened || undefined}>
                    <summary>
                      <i className={styles['mark']} data-kind={claim.kind} aria-hidden="true" />
                      <strong>{claim.label}</strong>
                      <span className={styles['state']}>{claim.state}</span>
                      <span className={styles['date']}>
                        {claim.checked ? (
                          <time dateTime={claim.checked}>{claim.checked}</time>
                        ) : (
                          'At each build'
                        )}
                      </span>
                      <Plus aria-hidden="true" strokeWidth={1.5} />
                    </summary>
                    <p>{claim.detail}</p>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
