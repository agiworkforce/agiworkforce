import type { CSSProperties, ReactNode } from 'react';
import { Check, Hand } from 'lucide-react';
import type { LifecycleStatus } from '@agiworkforce/types';
import { AgentRunScenePreview } from '@/features/marketing/components/app-preview/WorkScenePreviews';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import { Act } from './Act';
import { Ask, More, type PageAction } from './Kit';
import { Action } from '@/features/site/components/Action';
import styles from './agi-work.module.css';

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

/** The shared states of a run that a person sees by the same name, and the stops the map draws between. */
export type TaskState =
  | Exclude<
      LifecycleStatus,
      'idle' | 'pending' | 'awaiting_input' | `completed${string}` | 'outcome_unknown'
    >
  | 'planning'
  | 'waiting'
  | 'paused'
  | 'ready'
  | 'partial';

export function AgiWork({
  ids,
  title,
  lead,
  slate,
  goal,
  actions,
  how,
  asks,
  states,
  close,
}: {
  ids: Record<'hero' | 'how' | 'asks' | 'states' | 'close', string>;
  title: string;
  lead: string;
  slate: string;
  goal: { label: string; value: string };
  actions: readonly [PageAction, PageAction];
  how: { title: string; steps: readonly { title: string; body: string }[] };
  asks: {
    title: string;
    alone: { title: string; items: readonly string[] };
    first: { title: string; items: readonly string[] };
    after: string;
    more: ReactNode;
  };
  states: {
    title: string;
    list: string;
    rows: readonly { id: TaskState; label: string; value: string }[];
  };
  close: { title: string; body: ReactNode };
}) {
  return (
    <>
      <section className={styles['hero']} aria-labelledby={ids.hero}>
        <div className="s-wrap">
          <div className={styles['brief']}>
            <h1 id={ids.hero} className="s-hero s-arrive">
              {title}
            </h1>
            <div className={`s-arrive ${styles['goal']}`} style={order(1)}>
              <Ask id="task-goal" label={goal.label} value={goal.value} />
            </div>
            <p className="s-lead s-arrive" style={order(2)}>
              {lead}
            </p>
            <div className="s-actions s-arrive" style={order(3)}>
              <Action href={actions[0].href} arrow>
                {actions[0].label}
              </Action>
              <Action href={actions[1].href} kind="line">
                {actions[1].label}
              </Action>
            </div>
          </div>
          <div className="s-arrive" style={order(4)}>
            <Act className={styles['run']} share={0.25}>
              <Window shared>
                <AgentRunScenePreview />
              </Window>
            </Act>
            <Slate>{slate}</Slate>
          </div>
        </div>
      </section>

      <section id="agi-work-how" className="s-wrap s-chapter" aria-labelledby={ids.how}>
        <h2 className={`s-h1 ${styles['howTitle']}`} id={ids.how}>
          {how.title}
        </h2>
        <ol className={styles['steps']} role="list">
          {how.steps.map((step) => (
            <li key={step.title}>
              <span aria-hidden="true">
                <Check />
              </span>
              <h3 className="s-h2">{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="agi-work-asks" className="s-mist s-chapter" aria-labelledby={ids.asks}>
        <div className="s-wrap">
          <h2 className={`s-h1 ${styles['asksTitle']}`} id={ids.asks}>
            {asks.title}
          </h2>
          <div className={styles['sorting']}>
            <div>
              <h3 className="s-h3">{asks.alone.title}</h3>
              <ul role="list">
                {asks.alone.items.map((item) => (
                  <li key={item}>
                    <Check aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="s-h3">{asks.first.title}</h3>
              <ul role="list">
                {asks.first.items.map((item) => (
                  <li key={item}>
                    <Hand aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <p>{asks.after}</p>
            </div>
          </div>
          <p className={styles['asksMore']}>{asks.more}</p>
        </div>
      </section>

      <section id="agi-work-states" className="s-wrap s-chapter" aria-labelledby={ids.states}>
        <h2 className="s-h1" id={ids.states}>
          {states.title}
        </h2>
        <ul className={styles['map']} aria-label={states.list}>
          {states.rows.map((row) => (
            <li key={row.id} data-state={row.id}>
              <span className="s-chip" data-raised="">
                <i aria-hidden="true" />
                {row.label}
              </span>
              <p className="s-small">{row.value}</p>
            </li>
          ))}
        </ul>
      </section>

      <section
        id="agi-work-close"
        className={`s-wrap ${styles['close']}`}
        aria-labelledby={ids.close}
      >
        <h2 className="s-h1" id={ids.close}>
          {close.title}
        </h2>
        <p>{close.body}</p>
        <More href={actions[1].href}>{actions[1].label}</More>
      </section>
    </>
  );
}
