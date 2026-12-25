import Link from 'next/link';
import { Check } from 'lucide-react';
import { Action, Arrow } from '@/features/site/components/Action';
import styles from './home-plans.module.css';
import type { HomePlan } from './plan-cards';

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
    <section className={`s-wrap ${styles['section']}`} aria-labelledby="home-plans">
      <div className={styles['head']}>
        <h2 className="s-h1" id="home-plans">
          {title}
        </h2>
        <p className="s-copy">{lead}</p>
      </div>
      <ul className={styles['plans']} role="list">
        {plans.map((plan) => (
          <li key={plan.id} className={styles['plan']}>
            <h3 className={styles['name']}>{plan.name}</h3>
            <p className={styles['price']}>
              {plan.price} <span>/ month</span>
            </p>
            <p className={styles['body']}>{plan.body}</p>
            <Action href={plan.action.href} kind={plan.lead ? 'dark' : 'line'}>
              {plan.action.label}
            </Action>
            <div className={styles['gets']}>
              {plan.lead ? <p>{plan.lead}</p> : null}
              <ul role="list">
                {plan.features.map((feature) => (
                  <li key={feature}>
                    <Check aria-hidden="true" strokeWidth={2.25} />
                    {feature}
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ul>
      <div className={styles['foot']}>
        <p className="s-small">{note}</p>
        <div className={styles['links']}>
          {links.map((link) => (
            <Link key={link.href} href={link.href} className={styles['more']}>
              {link.label}
              <Arrow />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
