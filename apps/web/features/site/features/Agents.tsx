import type { CSSProperties, ReactNode } from 'react';
import { Ban, Check, LoaderCircle, X, type LucideIcon } from 'lucide-react';
import type { WorkLifecycleStatus } from '@agiworkforce/types';
import { ApprovalScenePreview } from '@/features/marketing/components/app-preview/ScenePreviews';
import { Action } from '@/features/site/components/Action';
import { Box } from '@/features/site/components/Box';
import { Reveal } from '@/features/site/components/Reveal';
import { Window } from '@/features/site/components/Window';
import { AgentFile } from './AgentFile';
import { AgentFilePiece } from './Boxes';
import { More, type PageAction } from './Kit';
import styles from './agents.module.css';

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

const LANES: readonly {
  name: string;
  state: WorkLifecycleStatus;
  from: number;
  to: number;
  Icon: LucideIcon;
}[] = [
  { name: 'reviewer', state: 'completed', from: 6, to: 58, Icon: Check },
  { name: 'test-runner', state: 'running', from: 14, to: 88, Icon: LoaderCircle },
  { name: 'doc-writer', state: 'failed', from: 22, to: 46, Icon: X },
  { name: 'explorer', state: 'cancelled', from: 30, to: 40, Icon: Ban },
];

const HOOKS = [
  'Session start',
  'Prompt submit',
  'Before a tool call',
  'After a tool call',
  'Permission request',
  'Stop',
] as const;

function LanesPiece() {
  return (
    <ul className={styles['lanes']}>
      {LANES.map(({ name, state, from, to, Icon }) => (
        <li key={name} data-state={state} style={{ '--from': from, '--to': to } as CSSProperties}>
          <b>{name}</b>
          <span>
            <Icon />
            {state}
          </span>
          <i />
        </li>
      ))}
    </ul>
  );
}

function HooksPiece() {
  return (
    <ol className={styles['hooks']}>
      {HOOKS.map((hook) => (
        <li key={hook}>{hook}</li>
      ))}
    </ol>
  );
}

export function Agents({
  ids,
  title,
  lead,
  actions,
  file,
  preview,
  anatomy,
  defaults,
  containment,
  close,
}: {
  ids: Record<'hero' | 'anatomy' | 'defaults' | 'containment' | 'close', string>;
  title: string;
  lead: string;
  actions: readonly [PageAction, PageAction];
  file: { label: string; tools: readonly string[]; modes: readonly string[] };
  preview?: ReactNode;
  anatomy: { title: string; body: ReactNode; items: readonly { title: string; body: string }[] };
  defaults: { title: string; list: string; rows: readonly { label: string; value: string }[] };
  containment: { title: string; body: ReactNode; modes: readonly string[]; action: PageAction };
  close: { body: ReactNode; actions: readonly [PageAction, PageAction] };
}) {
  const pieces = [
    <AgentFilePiece key="file" />,
    <LanesPiece key="lanes" />,
    <HooksPiece key="hooks" />,
  ];
  return (
    <>
      <section className={styles['hero']} aria-labelledby={ids.hero}>
        <div className="s-wrap">
          <h1 id={ids.hero} className="s-hero s-arrive">
            {title}
          </h1>
          <div className="s-arrive" style={order(1)}>
            <AgentFile
              label={file.label}
              tools={file.tools}
              modes={file.modes}
              first={{
                name: 'reviewer',
                description: 'Reviews a change before it is merged',
                allowed: ['read_file', 'run_command'],
                mode: 'plan',
                body: 'Read the diff, run the tests and list\nwhat should change before it is merged.',
              }}
              words={{
                name: 'Name',
                tools: 'Tools it may use',
                mode: 'Permission mode',
                copy: 'Copy file',
                copied: 'Copied',
                run: 'Then start a session on it with',
              }}
            />
          </div>
          <div className={`s-arrive ${styles['under']}`} style={order(2)}>
            <p className="s-lead">{lead}</p>
            <div className="s-actions">
              <Action href={actions[0].href} arrow>
                {actions[0].label}
              </Action>
              <Action href={actions[1].href} kind="line">
                {actions[1].label}
              </Action>
            </div>
          </div>
          <div className={styles['inBrowser']}>
            <Window shared>{preview ?? <ApprovalScenePreview />}</Window>
            <p>{anatomy.body}</p>
          </div>
        </div>
      </section>

      <section id="anatomy" className="s-mist s-chapter" aria-labelledby={ids.anatomy}>
        <div className="s-wrap">
          <h2 className={`s-h1 ${styles['anatomyTitle']}`} id={ids.anatomy}>
            {anatomy.title}
          </h2>
          <div className={`s-boxes ${styles['parts']}`}>
            {anatomy.items.map((item, index) => (
              <Reveal key={item.title} order={index}>
                <Box name={item.title} words={item.body}>
                  {pieces[index]}
                </Box>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section
        id="containment"
        className={`s-coal s-chapter ${styles['containment']}`}
        aria-labelledby={ids.containment}
      >
        <div className="s-wrap">
          <p className={styles['prompt']} aria-hidden="true">
            <i>&gt;</i> /sandbox
          </p>
          <h2 className="s-h1" id={ids.containment}>
            {containment.title}
          </h2>
          <ul className="s-chips" aria-label="Permission modes">
            {containment.modes.map((mode) => (
              <li key={mode} className="s-chip">
                {mode}
              </li>
            ))}
          </ul>
          <p className="s-copy">{containment.body}</p>
          <Action href={containment.action.href} kind="line" arrow>
            {containment.action.label}
          </Action>
        </div>
      </section>

      <section id="defaults" className="s-wrap s-chapter" aria-labelledby={ids.defaults}>
        <h2 className={`s-h1 ${styles['defaultsTitle']}`} id={ids.defaults}>
          {defaults.title}
        </h2>
        <ul className={styles['defaults']} aria-label={defaults.list}>
          {defaults.rows.map((row) => (
            <li key={row.label}>
              <h3 className="s-h2">{row.label}</h3>
              <p>{row.value}</p>
            </li>
          ))}
        </ul>
        <div className={styles['source']}>
          <p id={ids.close}>{close.body}</p>
          <div>
            <More href={close.actions[0].href}>{close.actions[0].label}</More>
            <More href={close.actions[1].href}>{close.actions[1].label}</More>
          </div>
        </div>
      </section>
    </>
  );
}
