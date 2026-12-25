import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { Arrow } from '@/features/site/components/Action';
import { Reveal } from '@/features/site/components/Reveal';
import { Window } from '@/features/site/components/Window';
import styles from './home-story.module.css';

export interface StoryStep {
  title: string;
  body: string;
  href: string;
  more: string;
  scene: ReactNode;
}

const timeline = (index: number) => `--story-${index}`;

/**
 * One window, held still while the page scrolls. A line travels up it and leaves the next part of
 * the product behind. Where the browser has no scroll timelines, each part is simply listed.
 */
export function HomeStory({
  title,
  lead,
  steps,
}: {
  title: string;
  lead: string;
  steps: readonly StoryStep[];
}) {
  return (
    <section
      className={styles['story']}
      aria-labelledby="home-uses"
      style={
        {
          '--steps': steps.length,
          timelineScope: steps.map((_, index) => timeline(index)).join(', '),
        } as CSSProperties
      }
    >
      <div className={`s-wrap ${styles['head']}`}>
        <Reveal as="h2" className="s-h1" id="home-uses">
          {title}
        </Reveal>
        <Reveal as="p" className="s-lead" order={1}>
          {lead}
        </Reveal>
      </div>
      <div className={styles['body']}>
        <ol className={`s-wrap ${styles['stage']}`} role="list">
          {steps.map((step, index) => (
            <li
              key={step.href}
              className={styles['step']}
              style={{ '--at': index, '--line': timeline(index) } as CSSProperties}
            >
              <div className={styles['caption']}>
                <span className={styles['progress']} aria-hidden="true" />
                <h3 className="s-h3">{step.title}</h3>
                <p className="s-small">{step.body}</p>
                <Link href={step.href} className={styles['more']}>
                  {step.more}
                  <Arrow />
                </Link>
              </div>
              <div className={styles['frame']}>
                <Window>{step.scene}</Window>
              </div>
            </li>
          ))}
        </ol>
        <div className={styles['track']} aria-hidden="true">
          {steps.map((step, index) => (
            <i
              key={step.href}
              style={{ viewTimeline: `${timeline(index)} block` } as CSSProperties}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
