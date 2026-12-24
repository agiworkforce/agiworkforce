import type { ReactNode } from 'react';
import type { Access } from './Term';
import styles from './pieces.module.css';

/** Small parts of the command line at reading size, for boxes. Commands and names are the real ones. */

export function Lines({ children }: { children: ReactNode }) {
  return <div className={styles['lines']}>{children}</div>;
}

export function Cmd({ children }: { children: ReactNode }) {
  return (
    <p className={styles['cmd']}>
      <b>$</b> <span>{children}</span>
    </p>
  );
}

export function JsonEvent({
  event,
  fields = [],
}: {
  event: string;
  fields?: readonly (readonly [string, string])[];
}) {
  return (
    <p className={styles['json']}>
      {'{'}
      <i>&quot;event&quot;</i>:<b>&quot;{event}&quot;</b>
      {fields.map(([name, value]) => (
        <span key={name}>
          ,<i>&quot;{name}&quot;</i>:{value}
        </span>
      ))}
      {'}'}
    </p>
  );
}

export function Chips({ items, raised }: { items: readonly string[]; raised?: string }) {
  return (
    <ul className={`s-chips ${styles['chips']}`}>
      {items.map((item) => (
        <li key={item} className="s-chip" data-raised={item === raised ? '' : undefined}>
          {item}
        </li>
      ))}
    </ul>
  );
}

export function AccessLine({ access, children }: { access: Access; children: ReactNode }) {
  return (
    <p className={styles['access']} data-access={access}>
      <b>◉ {access}</b>
      <span>{children}</span>
    </p>
  );
}

/** One session and the one that left it, from the turn where they part. */
export function Branch() {
  return (
    <div className={styles['branch']}>
      <p>
        <span>refactor</span>
        <i data-on="" />
        <i data-on="" />
        <i data-on="" />
        <i data-on="" />
        <i data-on="" />
      </p>
      <p>
        <span>refactor-alt</span>
        <i />
        <i />
        <i data-turn="" />
        <i data-on="" />
        <i data-next="" />
      </p>
    </div>
  );
}

export function Finding({
  severity,
  at,
  children,
}: {
  severity: 'MAJOR' | 'MINOR';
  at: string;
  children: ReactNode;
}) {
  return (
    <div className={styles['finding']} data-severity={severity}>
      <p>
        <b>[{severity}]</b> {at}
      </p>
      <p>{children}</p>
    </div>
  );
}
