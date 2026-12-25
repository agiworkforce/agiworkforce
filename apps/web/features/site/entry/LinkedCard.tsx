import type { ReactNode } from 'react';
import styles from './entry.module.css';

export type LinkState = 'waiting' | 'joined' | 'apart';

/** Two things and the line between them: dashed until it is decided, then whole or broken. */
export function Ends({
  from,
  to,
  state,
  className,
}: {
  from: ReactNode;
  to: ReactNode;
  state: LinkState;
  className?: string;
}) {
  return (
    <div
      className={[styles['ends'], className].filter(Boolean).join(' ')}
      data-state={state}
      aria-hidden="true"
    >
      <span className="s-tile">{from}</span>
      <i />
      <i />
      <span className="s-tile">{to}</span>
    </div>
  );
}

/** A card held between the two things it is about: the line runs along its top edge. */
export function LinkedCard({
  from,
  to,
  state,
  labelledBy,
  busy,
  children,
}: {
  from: ReactNode;
  to: ReactNode;
  state: LinkState;
  labelledBy: string;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={labelledBy}
      aria-busy={busy}
      className={styles['linked']}
      style={{ maxWidth: '30rem', width: '100%', marginInline: 'auto' }}
    >
      <Ends from={from} to={to} state={state} className={styles['overEdge']} />
      {children}
    </section>
  );
}
