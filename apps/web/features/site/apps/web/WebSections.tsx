import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { Action, Arrow } from '@/features/site/components/Action';
import { Reveal } from '@/features/site/components/Reveal';
import { Window } from '@/features/site/components/Window';
import { BrowserTabs, type BrowserTab } from './BrowserTabs';
import styles from './web.module.css';

interface PageLink {
  href: string;
  label: string;
}

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

export function WebHero({
  id,
  status,
  title,
  lead,
  start,
  plans,
  tabsLabel,
  tabs,
  newTab,
}: {
  id: string;
  status: string;
  title: string;
  lead: string;
  start: PageLink;
  plans: PageLink;
  tabsLabel: string;
  tabs: readonly BrowserTab[];
  newTab: PageLink;
}) {
  return (
    <section className={styles['hero']} aria-labelledby={id}>
      <div className="s-wrap">
        <div className={styles['words']}>
          <div>
            <p className={`s-arrive ${styles['now']}`}>
              <i aria-hidden="true" />
              {status}
            </p>
            <h1 className="s-hero s-arrive" style={order(1)} id={id}>
              {title}
            </h1>
          </div>
          <div className={`s-arrive ${styles['beside']}`} style={order(2)}>
            <p className="s-lead">{lead}</p>
            <div className="s-actions">
              <Action href={start.href} arrow>
                {start.label}
              </Action>
              <Action href={plans.href} kind="line">
                {plans.label}
              </Action>
            </div>
          </div>
        </div>
        <div className="s-arrive" style={order(3)}>
          <Window shared>
            <BrowserTabs label={tabsLabel} tabs={tabs} newTab={newTab} />
          </Window>
        </div>
      </div>
    </section>
  );
}

export function WebParts({
  id,
  anchor,
  title,
  parts,
}: {
  id: string;
  anchor: string;
  title: string;
  parts: readonly { name: string; title: string; body: string; href: string }[];
}) {
  return (
    <section className={`s-wrap ${styles['inside']}`} id={anchor} aria-labelledby={id}>
      <h2 className="s-h3" id={id}>
        {title}
      </h2>
      <ul className={styles['parts']}>
        {parts.map((part) => (
          <li key={part.href} className={styles['part']}>
            <h3>
              <Link href={part.href}>
                {part.name}
                <Arrow />
              </Link>
            </h3>
            <p className="s-small">
              <b>{part.title}.</b> {part.body}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function WebReply({
  id,
  title,
  notes,
  window,
  caption,
}: {
  id: string;
  title: string;
  notes: readonly string[];
  window: ReactNode;
  caption: string;
}) {
  return (
    <section className="s-mist s-chapter" aria-labelledby={id}>
      <div className={`s-wrap ${styles['reply']}`}>
        <h2 className="s-h1" id={id}>
          {title}
        </h2>
        <Reveal className={styles['close']}>
          <Window>{window}</Window>
        </Reveal>
        <ol className={styles['legend']}>
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ol>
        <p className="s-small s-soft">{caption}</p>
      </div>
    </section>
  );
}

export function WebResearch({
  id,
  title,
  steps,
  note,
}: {
  id: string;
  title: string;
  steps: readonly { title: string; body: string; visual: ReactNode }[];
  note: string;
}) {
  return (
    <section className={`s-coal s-chapter ${styles['research']}`} aria-labelledby={id}>
      <div className="s-wrap">
        <h2 className="s-h1" id={id}>
          {title}
        </h2>
        <ol className={styles['steps']}>
          {steps.map((step, index) => (
            <Reveal as="li" key={step.title} order={index} className={styles['step']}>
              <Window>{step.visual}</Window>
              <div className={styles['stepWords']}>
                <h3 className="s-h3">{step.title}</h3>
                <p className="s-small">{step.body}</p>
              </div>
            </Reveal>
          ))}
        </ol>
        <p className={styles['note']}>{note}</p>
      </div>
    </section>
  );
}

export function WebElsewhere({
  title,
  body,
  links,
  children,
}: {
  title: string;
  body: string;
  links: readonly PageLink[];
  children: ReactNode;
}) {
  return (
    <section className="s-wrap s-chapter">
      <div className={styles['elsewhere']}>
        <h2 className="s-h1">{title}</h2>
        <div className={styles['elsewhereWords']}>
          <p className="s-lead">{body}</p>
          <p className="s-copy">{children}</p>
          <div className="s-actions">
            {links.map((link) => (
              <Action key={link.href} href={link.href} kind="line">
                {link.label}
              </Action>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
