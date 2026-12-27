import type { CSSProperties, ReactNode } from 'react';
import { ApprovalScenePreview } from '@/features/marketing/components/app-preview/ScenePreviews';
import { Action } from '@/features/site/components/Action';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import { Act } from './Act';
import { More, type PageAction } from './Kit';
import {
  ApprovalCard,
  GateRun,
  PolicyWall,
  type CardAnswer,
  type GateCase,
  type GateRule,
  type PolicyChoice,
} from './ToolDesk';
import styles from './tools.module.css';

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

export function Tools({
  ids,
  status,
  title,
  lead,
  slate,
  actions,
  policies,
  tools,
  gate,
  standing,
  saved,
  close,
}: {
  ids: Record<'hero' | 'gate' | 'standing' | 'saved' | 'close', string>;
  status?: string;
  title: string;
  lead: ReactNode;
  slate: string;
  actions: readonly [PageAction, PageAction];
  policies: readonly PolicyChoice[];
  tools: readonly { label: string; runsUnder: readonly string[] }[];
  gate: {
    title: string;
    body: ReactNode;
    ask: string;
    list: string;
    cases: readonly GateCase[];
    rules: readonly GateRule[];
  };
  standing: {
    title: string;
    body: ReactNode;
    also: ReactNode;
    reason: string;
    leavesReason: string;
    deny: CardAnswer;
    allow: CardAnswer;
    chat: CardAnswer;
    write: CardAnswer;
    more: string;
  };
  saved: {
    title: string;
    note: ReactNode;
    list: string;
    rows: readonly { label: string; value: ReactNode }[];
    more: PageAction;
  };
  close: { title: string; body: string; actions: readonly [PageAction, PageAction] };
}) {
  const [reference, directory] = actions;
  return (
    <>
      <section className={styles['hero']} aria-labelledby={ids.hero}>
        <div className="s-wrap">
          {status ? <p className={styles['status']}>{status}</p> : null}
          <h1 id={ids.hero} className="s-hero s-arrive">
            {title}
          </h1>
          <p className="s-lead s-arrive" style={order(1)}>
            {lead}
          </p>
          <div className="s-arrive" style={order(2)}>
            <PolicyWall
              policies={policies}
              tools={tools}
              label="Account setting for tools"
              words={{
                default: 'This is the default.',
                runs: 'run on their own',
                asks: 'ask first',
                list: 'Built-in tools',
              }}
            />
            <div className={styles['heroLinks']}>
              <Action href={reference.href}>{reference.label}</Action>
              <Action href={directory.href} kind="line">
                {directory.label}
              </Action>
            </div>
          </div>
        </div>
      </section>

      <section id="standing-grants" className="s-mist s-chapter" aria-labelledby={ids.standing}>
        <div className="s-wrap">
          <h2 className={`s-h1 ${styles['standingTitle']}`} id={ids.standing}>
            {standing.title}
          </h2>
          <div className={styles['cards']}>
            <ApprovalCard
              label="Example question about a file"
              question="Write File?"
              reason={standing.reason}
              change={{ path: 'q3-launch-summary.md', content: 'Q3 launch summary' }}
              deny={standing.deny}
              allow={standing.allow}
              further={[standing.chat, standing.write]}
              words={{ more: standing.more, again: 'Ask again' }}
            />
            <ApprovalCard
              label="Example question about private data"
              question="Send message?"
              reason={standing.leavesReason}
              change={{ to: 'press@example.com', body: 'Q3 launch summary' }}
              deny={standing.deny}
              allow={standing.allow}
              further={[standing.write]}
              words={{ more: standing.more, again: 'Ask again' }}
            />
          </div>
          <div className={styles['standingBody']}>
            <p>{standing.body}</p>
            <p>{standing.also}</p>
          </div>
          <Act className={styles['inChat']}>
            <Window shared>
              <ApprovalScenePreview />
            </Window>
          </Act>
          <Slate>{slate}</Slate>
        </div>
      </section>

      <section id="gate-order" className="s-wrap s-chapter" aria-labelledby={ids.gate}>
        <div className={styles['gateHead']}>
          <h2 className="s-h1" id={ids.gate}>
            {gate.title}
          </h2>
          <p className="s-copy">{gate.body}</p>
        </div>
        <GateRun
          cases={gate.cases}
          rules={gate.rules}
          label={gate.ask}
          list={gate.list}
          words={{ allow: 'Runs', ask: 'Asks you', deny: 'Refused' }}
        />
      </section>

      <section id="saved-rules" className={`s-wrap ${styles['saved']}`} aria-labelledby={ids.saved}>
        <div className={styles['savedHead']}>
          <h2 className="s-h1" id={ids.saved}>
            {saved.title}
          </h2>
          {saved.note}
        </div>
        <ul className={styles['savedRows']} aria-label={saved.list}>
          {saved.rows.map((row) => (
            <li key={row.label}>
              <h3 className="s-h3">{row.label}</h3>
              <p>{row.value}</p>
            </li>
          ))}
        </ul>
        <More href={saved.more.href}>{saved.more.label}</More>
      </section>

      <section className={`s-wrap s-chapter ${styles['close']}`} aria-labelledby={ids.close}>
        <h2 className="s-h2" id={ids.close}>
          {close.title}
        </h2>
        <p className="s-copy">{close.body}</p>
        <div className={styles['closeLinks']}>
          <More href={close.actions[0].href}>{close.actions[0].label}</More>
          <More href={close.actions[1].href}>{close.actions[1].label}</More>
        </div>
      </section>
    </>
  );
}
