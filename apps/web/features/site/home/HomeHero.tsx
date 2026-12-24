import type { CSSProperties } from 'react';
import { Window } from '@/features/site/components/Window';
import { Action } from '@/features/site/components/Action';
import { LiveWindow, type LiveModelGroup } from './LiveWindow';
import styles from './home.module.css';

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
        <h1 id="home-title" className={styles.title}>
          {title.map((line, index) => (
            <span key={line} className="s-arrive-line" style={{ '--s-i': index } as CSSProperties}>
              {line}{' '}
            </span>
          ))}
        </h1>
        <div className={`s-arrive ${styles.heroAside}`} style={{ '--s-i': 5 } as CSSProperties}>
          <p className="s-lead">{lead}</p>
          <div className="s-actions">
            <Action href={start.href} arrow>
              {start.label}
            </Action>
            <Action href={plans.href} kind="line">
              {plans.label}
            </Action>
          </div>
          <p className="s-small">{note}</p>
        </div>
      </div>
      <div className={`s-wrap ${styles.heroStage}`}>
        <div className={styles.heroWindow}>
          <Window shared>
            <LiveWindow
              groups={groups}
              tour={tour}
              question="Compare the EU AI Act duties for providers versus deployers."
              slate={slate}
              label="A working example of the chat app: pick a model, then send the question"
            />
          </Window>
        </div>
      </div>
    </section>
  );
}
