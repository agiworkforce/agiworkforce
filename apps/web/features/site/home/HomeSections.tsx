import Link from 'next/link';
import type { ReactNode } from 'react';
import { Arrow } from '@/features/site/components/Action';
import { Fold } from '@/features/site/components/Fold';
import styles from './home-sections.module.css';
import { RelativeDate } from '@shared/components/RelativeDate';

export interface HomeQuestion {
  question: string;
  answer: ReactNode;
}

export function HomeQuestions({
  title,
  questions,
  more,
}: {
  title: string;
  questions: readonly HomeQuestion[];
  more: { href: string; label: string };
}) {
  return (
    <section className={`s-wrap ${styles['questions']}`} aria-labelledby="home-questions">
      <div className={styles['questionsHead']}>
        <h2 className="s-h2" id="home-questions">
          {title}
        </h2>
        <Link href={more.href} className={styles['more']}>
          {more.label}
          <Arrow />
        </Link>
      </div>
      <div className={styles['asked']}>
        {questions.map((entry, index) => (
          <Fold key={entry.question} title={entry.question} open={index === 0}>
            <p>{entry.answer}</p>
          </Fold>
        ))}
      </div>
    </section>
  );
}

export function HomeReleases({
  title,
  releases,
}: {
  title: string;
  releases: readonly { date: string; title: string; body: string; href: string }[];
}) {
  return (
    <section className={`s-wrap ${styles['releases']}`} aria-labelledby="home-releases">
      <div className={styles['releasesHead']}>
        <h2 className="s-h3" id="home-releases">
          {title}
        </h2>
        <Link href="/release-notes" className={styles['more']}>
          All release notes
          <Arrow />
        </Link>
      </div>
      <ul role="list">
        {releases.map((release) => (
          <li key={release.href}>
            <Link href={release.href} className={styles['release']}>
              <span className="s-mono">
                <RelativeDate date={release.date} />
              </span>
              <span className={styles['releaseTitle']}>{release.title}</span>
              <span className={styles['releaseBody']}>{release.body}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The page ends on the product, waiting for a first message. The field is real. */
