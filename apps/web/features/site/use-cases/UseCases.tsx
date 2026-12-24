import type { CSSProperties } from 'react';
import { Action } from '@/features/site/components/Action';
import { More } from '@/features/site/features/kit';
import { UseCaseRail, type RailPanel } from './UseCaseRail';
import styles from './use-cases.module.css';

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

export function UseCases({
  ids,
  title,
  lead,
  actions,
  index,
  facts,
  cost,
}: {
  ids: Record<'hero' | 'index' | 'cost', string>;
  title: string;
  lead: string;
  actions: readonly { href: string; label: string }[];
  index: { title: string; body: string; label: string; panels: readonly RailPanel[] };
  facts: readonly { name: string; body: string }[];
  cost: { title: string; body: string; action: { href: string; label: string } };
}) {
  return (
    <>
      <section className={`s-wrap ${styles['hero']}`} aria-labelledby={ids.hero}>
        <h1 id={ids.hero} className="s-hero s-arrive">
          {title}
        </h1>
        <div className="s-arrive" style={order(1)}>
          <p className="s-lead">{lead}</p>
          <div className="s-actions">
            {actions.map((action, place) => (
              <Action key={action.href} href={action.href} kind={place === 0 ? 'solid' : 'line'}>
                {action.label}
              </Action>
            ))}
          </div>
        </div>
      </section>

      <section
        id="usecases-index"
        className={`s-mist ${styles['index']}`}
        aria-labelledby={ids.index}
      >
        <UseCaseRail panels={index.panels} label={index.label} />
        <div className={`s-wrap ${styles['indexText']}`}>
          <h2 className="s-h1" id={ids.index}>
            {index.title}
          </h2>
          <p className="s-lead">{index.body}</p>
        </div>
      </section>

      <section className={`s-wrap s-chapter ${styles['cost']}`} aria-labelledby={ids.cost}>
        <div>
          <h2 className="s-h1" id={ids.cost}>
            {cost.title}
          </h2>
          <p>{cost.body}</p>
          <More href={cost.action.href}>{cost.action.label}</More>
        </div>
        <dl>
          {facts.map((fact) => (
            <div key={fact.name}>
              <dt>{fact.name}</dt>
              <dd>{fact.body}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
