import Link from 'next/link';
import type { ReactNode } from 'react';
import { Arrow } from '@/features/site/components/Action';
import styles from './lists.module.css';

export function ContractList({
  id,
  title,
  letter,
  form,
  after,
}: {
  id: string;
  title: string;
  letter: ReactNode;
  form: ReactNode;
  after: ReactNode;
}) {
  return (
    <section className={`s-wrap ${styles['contract']}`} aria-labelledby={id}>
      <div className={styles['letter']}>
        <h1 className="s-hero s-arrive" id={id}>
          {title}
        </h1>
        <div>{letter}</div>
      </div>
      <div className={styles['reply']} id="join">
        {form}
        <p className="s-small">{after}</p>
      </div>
    </section>
  );
}

export interface OpenWay {
  title: string;
  body: string;
  href: string;
  meta?: string;
}

export function OpenWays({
  id,
  title,
  caption,
  standing,
  ways,
}: {
  id: string;
  title: string;
  caption: string;
  standing: readonly { label: string; value: string; quiet: boolean }[];
  ways: readonly OpenWay[];
}) {
  return (
    <section id="meanwhile" aria-labelledby={id} className="s-mist s-chapter">
      <div className={`s-wrap ${styles['routes']}`}>
        <div>
          <h2 className="s-h1" id={id}>
            {title}
          </h2>
          <p className={styles['caption']}>{caption}</p>
          <dl className={styles['standing']}>
            {standing.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd data-quiet={row.quiet || undefined}>{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <ul className={styles['ways']}>
          {ways.map((way) => (
            <li key={way.href}>
              <h3 className="s-h3">
                <Link href={way.href}>{way.title}</Link>
                {way.meta ? <small>{way.meta}</small> : null}
              </h3>
              <Arrow />
              <p>{way.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Application({
  id,
  title,
  lead,
  children,
}: {
  id: string;
  title: string;
  lead: string;
  children: ReactNode;
}) {
  return (
    <section className={`s-wrap ${styles['apply']}`} aria-labelledby={id}>
      <div className={styles['ask']}>
        <h1 className="s-hero s-arrive" id={id}>
          {title}
        </h1>
        <p className="s-lead">{lead}</p>
      </div>
      <div id="apply">{children}</div>
    </section>
  );
}
