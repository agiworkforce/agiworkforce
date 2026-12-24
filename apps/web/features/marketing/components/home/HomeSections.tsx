import type { ReactNode } from 'react';
import Link from 'next/link';
import { HeroSymbol } from '../HeroSymbol';
import { Columns, Container, type Column } from '../system';

export interface HomeAction {
  href: string;
  label: string;
}

function Actions({ actions }: { actions: readonly HomeAction[] }) {
  return (
    <div className="agi-ds-actions">
      {actions.map((action, index) => (
        <Link
          key={action.href}
          href={action.href}
          className={`agi-fl-cta agi-fl-cta--${index === 0 ? 'primary' : 'secondary'}`}
        >
          {action.label}
        </Link>
      ))}
    </div>
  );
}

export function HomeHero({
  title,
  lede,
  note,
  actions,
  children,
}: {
  title: string;
  lede: string;
  note: string;
  actions: readonly HomeAction[];
  children: ReactNode;
}) {
  return (
    <section className="agi-home-hero" aria-labelledby="agi-home-title">
      <Container>
        <div className="agi-home-hero-head">
          <HeroSymbol />
          <h1 id="agi-home-title" className="agi-home-title">
            {title}
          </h1>
        </div>
        <div className="agi-home-hero-body">
          <div className="agi-home-hero-copy">
            <p className="agi-home-lede">{lede}</p>
            <Actions actions={actions} />
            <p className="agi-ds-note">{note}</p>
          </div>
          {children}
        </div>
      </Container>
    </section>
  );
}

export interface HomePlan {
  name: string;
  price: string;
  summary: string;
}

export function HomePlans({
  plans,
  note,
  actions,
}: {
  plans: readonly HomePlan[];
  note: string;
  actions: readonly HomeAction[];
}) {
  return (
    <div data-wide="">
      <ul className="agi-home-plans">
        {plans.map((plan) => (
          <li key={plan.name}>
            <h3 className="agi-home-plan-name">{plan.name}</h3>
            <p className="agi-home-plan-price">{plan.price}</p>
            <p className="agi-home-plan-summary">{plan.summary}</p>
          </li>
        ))}
      </ul>
      <p className="agi-ds-note">{note}</p>
      <div className="agi-ds-actions">
        {actions.map((action, index) => (
          <Link
            key={action.href}
            href={action.href}
            className={`agi-fl-cta agi-fl-cta--${index === 0 ? 'secondary' : 'ghost'}`}
          >
            {action.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

export interface HomeQuestion {
  question: string;
  answer: ReactNode;
}

export function HomeQuestions({
  questions,
  more,
}: {
  questions: readonly HomeQuestion[];
  more: HomeAction;
}) {
  return (
    <div>
      <div className="agi-home-questions">
        {questions.map((entry) => (
          <div key={entry.question}>
            <h3 className="agi-ds-h3">{entry.question}</h3>
            <p className="agi-ds-prose">{entry.answer}</p>
          </div>
        ))}
      </div>
      <p className="agi-home-more">
        <Link href={more.href} className="agi-ds-link">
          {more.label}
        </Link>
      </p>
    </div>
  );
}

export function HomeStart({ title, routes }: { title: string; routes: readonly Column[] }) {
  return (
    <section className="agi-home-start agi-ds-slab" aria-labelledby="agi-home-start-title">
      <Container>
        <h2 className="agi-home-start-title" id="agi-home-start-title">
          {title}
        </h2>
        <Columns columns={routes} />
      </Container>
    </section>
  );
}
