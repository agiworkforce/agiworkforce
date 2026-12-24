import type { CSSProperties, ReactNode } from 'react';
import { Action } from '@/features/site/components/Action';
import { CopyLine } from '@/features/site/components/CopyLine';
import { Reveal } from '@/features/site/components/Reveal';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import styles from './start.module.css';

interface PageLink {
  href: string;
  label: string;
}

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

export function StartHero({
  id,
  title,
  lede,
  ctas,
  steps,
  answer,
  slate,
  children,
}: {
  id: string;
  title: string;
  lede: string;
  ctas: readonly [PageLink, PageLink];
  steps: readonly { lead: string; body: string }[];
  /** The window a first answer arrives in. */
  answer: ReactNode;
  slate: string;
  /** The last step, which can be done here. */
  children: ReactNode;
}) {
  const [chat, check] = ctas;
  return (
    <section className={`s-wrap ${styles['hero']}`} aria-labelledby={id}>
      <h1 className="s-hero s-arrive" id={id}>
        {title}
      </h1>
      <div className={`s-arrive ${styles['lead']}`} style={order(1)}>
        <p className="s-lead">{lede}</p>
        <div className="s-actions">
          <Action href={chat.href} arrow>
            {chat.label}
          </Action>
          <Action href={check.href} kind="line">
            {check.label}
          </Action>
        </div>
      </div>
      <ol className={styles['path']}>
        {steps.map((step, index) => (
          <li key={step.lead} className="s-arrive" style={order(index + 2)}>
            <p>
              <strong>
                {index + 1}. {step.lead}
              </strong>{' '}
              {step.body}
            </p>
            {index === steps.length - 1 ? children : null}
          </li>
        ))}
      </ol>
      <Reveal className={styles['answer']}>
        <Window shared>{answer}</Window>
        <Slate>{slate}</Slate>
      </Reveal>
    </section>
  );
}

export interface StartSurface {
  name: string;
  status: string;
  available: boolean;
  detail: string;
  action?: PageLink;
}

export function StartSurfaces({
  id,
  title,
  lead,
  surfaces,
}: {
  id: string;
  title: string;
  lead: string;
  surfaces: readonly StartSurface[];
}) {
  return (
    <section id="install" aria-labelledby={id} className="s-mist s-chapter">
      <div className="s-wrap">
        <div className={styles['surfacesHead']}>
          <h2 className="s-h1" id={id}>
            {title}
          </h2>
          <p className="s-copy">{lead}</p>
        </div>
        <ul className={styles['surfaces']}>
          {surfaces.map((surface) => (
            <li key={surface.name}>
              <h3 className="s-h2">{surface.name}</h3>
              <p className={styles['state']} data-available={surface.available || undefined}>
                {surface.status}
              </p>
              <p>{surface.detail}</p>
              {surface.action ? (
                <Action href={surface.action.href} kind="line" size="small">
                  {surface.action.label}
                </Action>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export interface CliPane {
  note: string;
  commands: readonly string[];
  title: string;
  body: ReactNode;
}

/** One terminal split three ways, with what each way of running means under its own pane. */
export function StartCli({
  id,
  title,
  modesId,
  modesTitle,
  label,
  lead,
  panes,
}: {
  id: string;
  title: string;
  modesId: string;
  modesTitle: string;
  label: string;
  lead: ReactNode;
  panes: readonly CliPane[];
}) {
  return (
    <section className="s-coal s-chapter">
      <div className="s-wrap">
        <div id="cli-preview" className={styles['cliHead']}>
          <h2 className="s-h1" id={id}>
            {title}
          </h2>
          <div>{lead}</div>
        </div>
        <div className={styles['terminal']} role="region" aria-label={label}>
          <div className={styles['lights']} aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <div className={styles['panes']}>
            {panes.map((pane) => (
              <div key={pane.note}>
                <p>{pane.note}</p>
                {pane.commands.map((command) => (
                  <CopyLine key={command} command={command} />
                ))}
              </div>
            ))}
          </div>
        </div>
        <div id="pick-mode" className={styles['modes']}>
          <h2 className="s-h2" id={modesId}>
            {modesTitle}
          </h2>
          {panes.map((pane) => (
            <div key={pane.title} className={styles['mode']}>
              <h3 className="s-h3">{pane.title}</h3>
              <p className="s-small">{pane.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function StartNext({
  id,
  title,
  body,
  links,
}: {
  id: string;
  title: string;
  body: string;
  links: readonly PageLink[];
}) {
  return (
    <section id="whats-next" aria-labelledby={id} className={`s-wrap s-chapter ${styles['next']}`}>
      <h2 className="s-h1" id={id}>
        {title}
      </h2>
      <div>
        <p className="s-lead">{body}</p>
        <div className="s-actions">
          {links.map((link) => (
            <Action key={link.href} href={link.href} kind="line">
              {link.label}
            </Action>
          ))}
        </div>
      </div>
    </section>
  );
}
