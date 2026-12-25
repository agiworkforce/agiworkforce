import type { ReactNode } from 'react';
import styles from './facts.module.css';

export interface Fact {
  label: string;
  value: ReactNode;
}

/** The first sentence of a dated claim is its state; what follows is the reason. */
export function splitClaim(value: string): { state: string; detail: string } {
  const end = value.search(/\.\s/u);
  return end < 0
    ? { state: value, detail: '' }
    : { state: value.slice(0, end), detail: value.slice(end + 2) };
}

/** Names on the left edge, what is true about each on the right. */
export function Facts({
  caption,
  rows,
  dense = false,
}: {
  caption: string;
  rows: readonly Fact[];
  dense?: boolean;
}) {
  return (
    <ul
      className={styles['facts']}
      role="list"
      aria-label={caption}
      data-dense={dense || undefined}
    >
      {rows.map((row) => (
        <li key={row.label}>
          <strong>{row.label}</strong>
          <div>{row.value}</div>
        </li>
      ))}
    </ul>
  );
}

/** Three columns that line up: the name, its state, and why. */
export function ClaimRows({
  caption,
  rows,
}: {
  caption: string;
  rows: readonly { label: string; value: string }[];
}) {
  return (
    <ul className={styles['claims']} role="list" aria-label={caption}>
      {rows.map((row) => {
        const { state, detail } = splitClaim(row.value);
        return (
          <li key={row.label}>
            <strong>{row.label}</strong>
            <span className={styles['state']}>{state}. </span>
            <span>{detail}</span>
          </li>
        );
      })}
    </ul>
  );
}
