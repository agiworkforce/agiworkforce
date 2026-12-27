'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { RotateCcw } from 'lucide-react';
import { Box, Row, StatusLine, Term, ToolRow } from '../Term';
import { APPROVAL_CHOICES, APPROVAL_KEYS } from './approval-choices';
import styles from './approval-session.module.css';

const FILE = 'src/greet.ts';
const REMOVED = ['  return `Hello, ${name}`;'];
const ADDED = [
  '  const trimmed = name.trim();',
  "  return trimmed ? `Hello, ${trimmed}` : 'Hello';",
];

function Change({ from }: { from?: number }) {
  const lines = [
    ...REMOVED.map((text) => ({ kind: 'remove' as const, text })),
    ...ADDED.map((text) => ({ kind: 'add' as const, text })),
  ];
  return lines.map(({ kind, text }, index) => (
    <Row key={text} kind={kind} indent={2} at={from === undefined ? undefined : from + index}>
      {text}
    </Row>
  ));
}

/** A session stopped at the command line's own approval prompt. Answering it changes what happens. */
export function ApprovalSession({ label, home }: { label: string; home: string }) {
  const [cursor, setCursor] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const again = useRef<HTMLButtonElement>(null);
  const chosen = answer === null ? null : APPROVAL_CHOICES[answer];

  const decide = (index: number) => {
    flushSync(() => setAnswer(index));
    again.current?.focus({ preventScroll: true });
  };

  const ask = () => {
    flushSync(() => {
      setAnswer(null);
      setCursor(0);
    });
    buttons.current[0]?.focus({ preventScroll: true });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (step !== undefined) {
      const next = (cursor + step + APPROVAL_CHOICES.length) % APPROVAL_CHOICES.length;
      event.preventDefault();
      setCursor(next);
      buttons.current[next]?.focus();
      return;
    }
    const key = event.key === 'Escape' ? 'n' : event.key.toLowerCase();
    const index = APPROVAL_CHOICES.findIndex((choice) => choice.key === key);
    if (index < 0) return;
    event.preventDefault();
    decide(index);
  };

  return (
    <Term
      label={label}
      shared
      tools={
        <button
          type="button"
          ref={again}
          className={styles['again']}
          onClick={ask}
          data-shown={chosen ? '' : undefined}
          disabled={!chosen}
        >
          <RotateCcw aria-hidden="true" strokeWidth={1.75} />
          Ask again
        </button>
      }
      status={<StatusLine access="Your key" />}
    >
      <div className={styles['head']}>
        <span>{home}</span>
        <span>Auto</span>
        <span>~/projects/greeter</span>
        <span className={styles['count']}>
          {chosen
            ? '0 awaiting input · 0 working · 3 completed'
            : '1 awaiting input · 0 working · 2 completed'}
        </span>
      </div>
      <div className={styles['log']}>
        <Row kind="user" at={1}>
          Add a fallback for an empty name.
        </Row>
        <ToolRow tool="read_file" target={FILE} at={5} />
        <ToolRow tool="read_file" target="src/greet.test.ts" at={7} />
      </div>
      <div className={styles['turn']} aria-live="polite">
        {chosen ? (
          <div className={styles['log']} key={chosen.key}>
            {chosen.allows ? (
              <>
                <ToolRow
                  tool="edit_file"
                  target={FILE}
                  tail={
                    <>
                      <span className={styles['plus']}>+2</span>{' '}
                      <span className={styles['minus']}>-1</span>
                    </>
                  }
                  at={0}
                />
                <Row indent={2} at={1}>
                  └ Updated {FILE} with 2 additions and 1 removal
                </Row>
                <Change from={2} />
                <Row kind="reply" at={7}>
                  An empty name now gets a plain Hello.
                </Row>
              </>
            ) : (
              <>
                <ToolRow tool="edit_file" target={FILE} at={0} state="refused" />
                <Row kind="reply" at={3}>
                  I left {FILE} as it was.
                </Row>
              </>
            )}
          </div>
        ) : (
          <Box title="Tool Approval">
            <Row>Allow edit_file to modify:</Row>
            <Row indent={2}>
              {FILE} <i> (+2 / -1 lines)</i>
            </Row>
            <Change />
            <div
              className={styles['choices']}
              role="toolbar"
              aria-label="Answer the approval prompt"
              onKeyDown={onKeyDown}
            >
              {APPROVAL_CHOICES.map((choice, index) => (
                <button
                  key={choice.key}
                  ref={(node) => {
                    buttons.current[index] = node;
                  }}
                  type="button"
                  tabIndex={index === cursor ? 0 : -1}
                  data-on={index === cursor || undefined}
                  aria-label={choice.label}
                  onFocus={() => setCursor(index)}
                  onPointerEnter={() => setCursor(index)}
                  onClick={() => decide(index)}
                >
                  [ {choice.key} {choice.label} ]
                </button>
              ))}
            </div>
            <Row kind="soft">{APPROVAL_CHOICES[cursor]?.help}</Row>
            <Row kind="soft">{APPROVAL_KEYS}</Row>
          </Box>
        )}
      </div>
    </Term>
  );
}
