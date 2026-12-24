import type { ReactNode } from 'react';
import styles from './security.module.css';

export function SecurityPart({
  id,
  titleId,
  title,
  tone,
  children,
}: {
  id: string;
  titleId: string;
  title: string;
  tone?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className={styles['part']} aria-labelledby={titleId}>
      <h2 className="s-h2" id={titleId}>
        {title}.{tone ? <span className="s-tone"> {tone}</span> : null}
      </h2>
      {children}
    </section>
  );
}
