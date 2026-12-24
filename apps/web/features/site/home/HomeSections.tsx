import Link from 'next/link';
import { ArrowUp } from 'lucide-react';
import type { ReactNode } from 'react';
import { Action, Arrow } from '@/features/site/components/Action';
import { Fold } from '@/features/site/components/Fold';
import { Reveal } from '@/features/site/components/Reveal';
import styles from './home-sections.module.css';

export interface HomePlan {
  name: string;
  price: string;
  per: string;
  summary: string;
}

export function HomePlans({
  title,
  lead,
  plans,
  links,
  note,
}: {
  title: string;
  lead: string;
  plans: readonly HomePlan[];
  links: readonly { href: string; label: string }[];
  note: string;
}) {
  return (
    <section className={`s-wrap ${styles.plansSection}`} aria-labelledby="home-plans">
      <div className={styles.plansHead}>
        <h2 className="s-h1" id="home-plans">
          {title}
        </h2>
        <p className="s-copy">{lead}</p>
      </div>
      <ul className={`s-boxes ${styles.plans}`} role="list">
        {plans.map((plan, index) => (
          <Reveal as="li" key={plan.name} order={index}>
            <Link href="/pricing" className={styles.plan}>
              <span className={styles.planName}>{plan.name}</span>
              <span className={styles.price}>
                {plan.price} <span className={styles.per}>{plan.per}</span>
              </span>
              <span className={styles.planSummary}>{plan.summary}</span>
            </Link>
          </Reveal>
        ))}
      </ul>
      <div className={styles.plansFoot}>
        <p className="s-small">{note}</p>
        <div className={styles.links}>
          {links.map((link) => (
            <Link key={link.href} href={link.href} className={styles.more}>
              {link.label}
              <Arrow />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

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
    <section className={`s-wrap ${styles.questions}`} aria-labelledby="home-questions">
      <div className={styles.questionsHead}>
        <h2 className="s-h2" id="home-questions">
          {title}
        </h2>
        <Link href={more.href} className={styles.more}>
          {more.label}
          <Arrow />
        </Link>
      </div>
      <div className={styles.asked}>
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
    <section className={`s-wrap ${styles.releases}`} aria-labelledby="home-releases">
      <div className={styles.releasesHead}>
        <h2 className="s-h3" id="home-releases">
          {title}
        </h2>
        <Link href="/release-notes" className={styles.more}>
          All release notes
          <Arrow />
        </Link>
      </div>
      <ul role="list">
        {releases.map((release) => (
          <li key={release.href}>
            <Link href={release.href} className={styles.release}>
              <time className="s-mono" dateTime={release.date}>
                {release.date}
              </time>
              <span className={styles.releaseTitle}>{release.title}</span>
              <span className={styles.releaseBody}>{release.body}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The page ends on the product, waiting for a first message. The field is real. */
export function HomeAsk({
  title,
  placeholder,
  routes,
}: {
  title: string;
  placeholder: string;
  routes: readonly { title: string; body: string; action: { href: string; label: string } }[];
}) {
  return (
    <section className={`s-coal ${styles.ask}`} aria-labelledby="home-ask">
      <div className={`s-wrap ${styles.askInner}`}>
        <h2 className={styles.askTitle} id="home-ask">
          {title}
        </h2>
        <form action="/chat" method="get" className={styles.askField}>
          <label className="sr-only" htmlFor="home-first-message">
            Your first message
          </label>
          <textarea
            id="home-first-message"
            name="starterPrompt"
            rows={2}
            maxLength={2000}
            required
            placeholder={placeholder}
          />
          <button type="submit">
            <span>Ask</span>
            <ArrowUp aria-hidden="true" />
          </button>
        </form>
        <div className={styles.askRoutes}>
          {routes.map((route) => (
            <div key={route.title}>
              <h3 className="s-h3">{route.title}</h3>
              <p>{route.body}</p>
              <Action href={route.action.href} kind="line">
                {route.action.label}
              </Action>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
