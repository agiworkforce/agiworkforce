import type { CSSProperties, ReactNode } from 'react';
import { Pin, Puzzle } from 'lucide-react';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { Action, Arrow } from '@/features/site/components/Action';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import { ChromeWindow } from './ChromeWindow';
import styles from './chrome.module.css';

interface PageLink {
  href: string;
  label: string;
}

interface Named {
  title: string;
  body: string;
}

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

export function ChromeHero({
  id,
  eyebrow,
  title,
  lede,
  ctas,
  windowLabel,
  slate,
}: {
  id: string;
  eyebrow: string;
  title: string;
  lede: string;
  /** The install first, then the way to the part about data. */
  ctas: readonly [PageLink, PageLink];
  windowLabel: string;
  slate: string;
}) {
  const [install, data] = ctas;
  return (
    <section className={styles['hero']} aria-labelledby={id}>
      <div className="s-wrap">
        <div className={styles['words']}>
          <h1 className="s-hero s-arrive" id={id}>
            {title}
          </h1>
          <p className={`s-lead s-arrive ${styles['lede']}`} style={order(1)}>
            {lede}
          </p>
          <div className={`s-arrive ${styles['go']}`} style={order(2)}>
            <Action href={install.href} arrow>
              {install.label}
            </Action>
            <p className="s-small s-soft">{eyebrow}</p>
          </div>
        </div>
        <div className="s-arrive" style={order(3)}>
          <Window shared>
            <ChromeWindow label={windowLabel} />
          </Window>
        </div>
        <Slate
          end={
            <a href={data.href} className={styles['data']}>
              {data.label}
              <Arrow />
            </a>
          }
        >
          {slate}
        </Slate>
      </div>
    </section>
  );
}

export function ChromeHelp({
  id,
  title,
  lede,
  alsoTitle,
  also,
  children,
}: {
  id: string;
  title: string;
  lede: string;
  alsoTitle: string;
  also: readonly Named[];
  children: ReactNode;
}) {
  return (
    <section className={styles['help']} aria-labelledby={id}>
      <div className={`s-wrap ${styles['helpWords']}`}>
        <h2 className="s-h1" id={id}>
          {title}
        </h2>
        <p className="s-lead">{lede}</p>
      </div>
      {children}
      <div className={`s-wrap ${styles['also']}`}>
        <h3 className="s-h3">{alsoTitle}</h3>
        <dl>
          {also.map((item) => (
            <div key={item.title}>
              <dt>{item.title}</dt>
              <dd>{item.body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/** What the toolbar looks like at each step, from nothing to pinned. */
const TOOLBARS = ['store', 'menu', 'pinned'] as const;

function Toolbar({
  stage,
  name,
  install,
}: {
  stage: (typeof TOOLBARS)[number];
  name: string;
  install: string;
}) {
  return (
    <div className={styles['toolbar']} data-stage={stage} aria-hidden="true">
      {stage === 'store' ? (
        <span className={styles['store']}>
          <AgiMark size={40} />
          <span>
            <b>{name}</b>
            <span>{install}</span>
          </span>
        </span>
      ) : (
        <>
          <span className={styles['bar']}>
            <i />
            {stage === 'pinned' ? (
              <span className={styles['here']}>
                <AgiMark size={18} />
              </span>
            ) : null}
            <span data-on={stage === 'menu' || undefined}>
              <Puzzle />
            </span>
          </span>
          <span className={styles['extension']}>
            <AgiMark size={18} />
            {name}
            <Pin data-on={stage === 'pinned' || undefined} />
          </span>
        </>
      )}
    </div>
  );
}

export function ChromeInstall({
  id,
  title,
  name,
  install,
  steps,
}: {
  id: string;
  title: string;
  name: string;
  install: string;
  steps: readonly Named[];
}) {
  return (
    <section className="s-wrap s-chapter" aria-labelledby={id}>
      <h2 className="s-h1" id={id}>
        {title}
      </h2>
      <ol className={styles['install']}>
        {steps.map((step, index) => (
          <li key={step.title}>
            <Toolbar stage={TOOLBARS[index] ?? 'pinned'} name={name} install={install} />
            <h3 className="s-h3">{step.title}</h3>
            <p className="s-small">{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function ChromeAccess({
  id,
  title,
  lede,
  notes,
}: {
  id: string;
  title: string;
  lede: string;
  notes: readonly (Named & { meta: string })[];
}) {
  return (
    <section className="s-mist s-chapter" aria-labelledby={id}>
      <div className={`s-wrap ${styles['access']}`}>
        <div className={styles['accessWords']}>
          <h2 className="s-h1" id={id}>
            {title}
          </h2>
          <p className="s-copy">{lede}</p>
        </div>
        <div className={styles['notes']}>
          {notes.map((note) => (
            <article key={note.title}>
              <p>{note.meta}</p>
              <div>
                <h3 className="s-h3">{note.title}</h3>
                <p>{note.body}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function ChromeRoad({
  id,
  title,
  lede,
  steps,
}: {
  id: string;
  title: string;
  lede: string;
  steps: readonly Named[];
}) {
  return (
    <section className="s-coal s-chapter" aria-labelledby={id}>
      <div className="s-wrap">
        <div className={styles['roadWords']}>
          <h2 className="s-h1" id={id}>
            {title}
          </h2>
          <p className="s-copy">{lede}</p>
        </div>
        <ol className={styles['road']}>
          {steps.map((step) => (
            <li key={step.title}>
              <h3 className="s-h2">{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function ChromeData({
  id,
  title,
  lede,
  rows,
}: {
  id: string;
  title: string;
  lede: ReactNode;
  rows: readonly { k: string; v: string }[];
}) {
  return (
    <section className={`s-wrap s-chapter ${styles['where']}`} aria-labelledby={id}>
      <h2 className="s-h1" id={id}>
        {title}
      </h2>
      <p className={styles['whereLede']}>{lede}</p>
      <dl>
        {rows.map((row) => (
          <div key={row.k}>
            <dt>{row.k}</dt>
            <dd>{row.v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
