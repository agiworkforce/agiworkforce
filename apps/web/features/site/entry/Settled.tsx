import type { ReactNode } from 'react';
import styles from './entry.module.css';

/** An outcome that already happened, announced once and left on the card for as long as it is read. */
export function Settled({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div role="status" aria-live="polite" aria-label={title} className={styles['stack']}>
      <p className={`s-h2 ${styles['settled']}`}>{title}</p>
      <p className="s-copy">{description}</p>
      {children}
    </div>
  );
}
