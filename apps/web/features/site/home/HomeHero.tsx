import type { CSSProperties } from 'react';
import { Action } from '@/features/site/components/Action';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import { LiveWindow, type LiveModelGroup } from './LiveWindow';
import styles from './home.module.css';

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

export function HomeHero({
  title,
  lead,
  note,
  slate,
  start,
  plans,
  groups,
  tour,
}: {
  title: readonly string[];
  lead: string;
  note: string;
  slate: string;
  start: { href: string; label: string };
  plans: { href: string; label: string };
  groups: readonly LiveModelGroup[];
  tour: readonly string[];
}) {
  return (
    <section className={styles.hero} aria-labelledby="home-title">
      <div className={`s-wrap ${styles.heroHead}`}>
        <h1 id="home-title" className={`s-hero ${styles.title}`}>
          {title.map((line, index) => (
            <span key={line} className="s-arrive-line" style={order(index)}>
              {line}{' '}
            </span>
          ))}
        </h1>
        <p className={`s-lead s-arrive ${styles.heroLead}`} style={order(3)}>
          {lead}
        </p>
        <div className="s-actions s-arrive" style={order(4)}>
          <Action href={start.href} arrow>
            {start.label}
          </Action>
          <Action href={plans.href} kind="line">
            {plans.label}
          </Action>
        </div>
        <p className={`s-arrive ${styles.heroNote}`} style={order(5)}>
          {note}
        </p>
      </div>
      <div className="s-wrap">
        <div className={styles.heroStage}>
          <div className={styles.heroWindow}>
            <Window shared>
              <LiveWindow
                groups={groups}
                tour={tour}
                question="Compare the EU AI Act duties for providers versus deployers."
                label="A working example of the chat app: pick a model, then send the question"
              />
            </Window>
          </div>
        </div>
        <Slate>{slate}</Slate>
      </div>
    </section>
  );
}
