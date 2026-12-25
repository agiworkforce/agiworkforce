import type { ReactNode } from 'react';
import { Window } from '@/features/site/components/Window';
import styles from './term.module.css';

export type RowKind =
  'command' | 'user' | 'reply' | 'plain' | 'soft' | 'add' | 'remove' | 'done' | 'refused' | 'stop';

/** What the terminal prints before a line, in the glyphs the command line itself uses. */
const LEAD: Record<RowKind, string> = {
  command: '$',
  user: '>',
  reply: '✦',
  plain: '',
  soft: '',
  add: '+',
  remove: '-',
  done: '✔',
  refused: '⊘',
  stop: '✗',
};

/** A terminal window: dark in both themes, set in real text at reading size. */
export function Term({
  label,
  title = 'agi',
  shared = false,
  fill = false,
  tools,
  status,
  children,
}: {
  label: string;
  title?: string;
  shared?: boolean;
  /** Takes the height it is given, so windows standing side by side end together. */
  fill?: boolean;
  /** Controls that belong to the window, at the end of its title bar. */
  tools?: ReactNode;
  status?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Window shared={shared} className={fill ? styles['fill'] : undefined}>
      <div
        className={`dark ${styles['term']}`}
        data-theme="dark"
        data-site="window"
        data-terminal=""
        role="group"
        aria-label={label}
      >
        <div className={styles['bar']}>
          <span className={styles['lights']} aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className={styles['title']}>{title}</span>
          <span className={styles['tools']}>{tools}</span>
        </div>
        <div className={styles['body']}>{children}</div>
        {status ? <div className={styles['status']}>{status}</div> : null}
      </div>
    </Window>
  );
}

/** One line of the terminal. `at` places it in the order the lines appear. */
export function Row({
  kind = 'plain',
  at,
  indent = 0,
  children,
}: {
  kind?: RowKind;
  at?: number;
  indent?: number;
  children: ReactNode;
}) {
  return (
    <p
      className={styles['row']}
      data-kind={kind}
      data-in={at === undefined ? undefined : ''}
      style={
        {
          ...(at === undefined ? null : { '--at': at }),
          ...(indent ? { '--indent': `${indent}ch` } : null),
        } as React.CSSProperties
      }
    >
      {LEAD[kind] ? <b aria-hidden="true">{LEAD[kind]}</b> : null}
      <span>{children}</span>
    </p>
  );
}

/** A tool call as the transcript prints it: state, icon, name, what it touched. */
export function ToolRow({
  tool,
  target,
  tail,
  at,
  state = 'done',
}: {
  tool: string;
  target: string;
  tail?: ReactNode;
  at?: number;
  state?: 'done' | 'refused';
}) {
  return (
    <Row kind={state} at={at}>
      <strong>{tool}</strong> <i>{target}</i>
      {tail ? <> {tail}</> : null}
    </Row>
  );
}

/** The bordered boxes of the full-screen interface, with the title set into the rule. */
export function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={styles['box']}>
      <p className={styles['boxTitle']}>{title}</p>
      {children}
    </div>
  );
}

export type Access = 'Local' | 'Your key' | 'Cloud';

/** The footer line that always names the mode and where the active model runs. */
export function StatusLine({
  access,
  mode = 'Default',
  hints = true,
}: {
  access: Access;
  mode?: string;
  hints?: boolean;
}) {
  return (
    <>
      <span className={styles['mode']}>{mode}</span>
      <span className={styles['access']} data-access={access}>
        <span aria-hidden="true">◉ </span>
        {access}
      </span>
      {hints ? (
        <>
          <span>/: commands</span>
          <span>ctrl+d: quit</span>
        </>
      ) : null}
    </>
  );
}

/** The message box at the foot of an idle session. */
export function Composer({ mode = 'Default' }: { mode?: string }) {
  return (
    <div className={styles['composer']}>
      <Box title={mode}>
        <Row kind="user">
          <i>Message… / for commands</i>
        </Row>
      </Box>
    </div>
  );
}
