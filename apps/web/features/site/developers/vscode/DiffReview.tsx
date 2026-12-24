'use client';

import { useState } from 'react';
import { Check, CheckCheck, Undo2, X } from 'lucide-react';
import { CodeLine } from '../code-tokens';
import styles from './diff-review.module.css';

type Verdict = 'open' | 'accepted' | 'rejected';

interface Hunk {
  before: readonly string[];
  after: readonly string[];
}

const FILE = 'greet.ts';
const PARTS: readonly (Hunk | readonly string[])[] = [
  ['export function greet(name: string): string {'],
  {
    before: ['  return `Hello, ${name}`;'],
    after: ['  const trimmed = name.trim();', "  return trimmed ? `Hello, ${trimmed}` : 'Hello';"],
  },
  ['}', '', 'export function greetAll(names: string[]): string {'],
  {
    before: ["  return names.map(greet).join(' ');"],
    after: ["  return names.map((name) => greet(name)).join('\\n');"],
  },
  ['}'],
];
const HUNKS = PARTS.filter((part): part is Hunk => 'before' in part);

function Lines({ lines, kind }: { lines: readonly string[]; kind?: 'add' | 'remove' }) {
  return lines.map((line, index) => (
    <span key={`${index}-${line}`} className={styles['line']} data-change={kind}>
      <b aria-hidden="true">{kind === 'add' ? '+' : kind === 'remove' ? '-' : ''}</b>
      <code>
        <CodeLine line={line} language="typescript" />
      </code>
    </span>
  ));
}

/** Two proposed changes in one file. Each can be accepted or rejected, and a rejected one restored. */
export function DiffReview() {
  const [verdicts, setVerdicts] = useState<readonly Verdict[]>(() => HUNKS.map(() => 'open'));
  const open = verdicts.filter((verdict) => verdict === 'open').length;
  const rejected = verdicts.includes('rejected');

  const judge = (index: number, verdict: Verdict) =>
    setVerdicts((now) => now.map((entry, position) => (position === index ? verdict : entry)));
  const judgeAll = (verdict: Verdict) =>
    setVerdicts((now) => now.map((entry) => (entry === 'open' ? verdict : entry)));
  const restore = () =>
    setVerdicts((now) => now.map((entry) => (entry === 'rejected' ? 'open' : entry)));

  return (
    <div className={styles['review']} role="group" aria-label={`Proposed changes to ${FILE}`}>
      <div className={styles['bar']}>
        <span>{FILE}</span>
        <span aria-live="polite">
          {open === 0 ? 'Nothing left to review' : `${open} of ${HUNKS.length} to review`}
        </span>
      </div>
      <div className={styles['code']}>
        {PARTS.map((part, position) => {
          if (!('before' in part)) return <Lines key={position} lines={part} />;
          const index = HUNKS.indexOf(part);
          const verdict = verdicts[index] ?? 'open';
          if (verdict === 'rejected') return <Lines key={position} lines={part.before} />;
          if (verdict === 'accepted') return <Lines key={position} lines={part.after} />;
          return (
            <div key={position} className={styles['hunk']}>
              <div className={styles['lens']}>
                <button type="button" onClick={() => judge(index, 'accepted')}>
                  <Check aria-hidden="true" />
                  Accept
                </button>
                <button type="button" onClick={() => judge(index, 'rejected')}>
                  <X aria-hidden="true" />
                  Reject
                </button>
              </div>
              <Lines lines={part.before} kind="remove" />
              <Lines lines={part.after} kind="add" />
            </div>
          );
        })}
      </div>
      <div className={styles['foot']}>
        <button type="button" disabled={open === 0} onClick={() => judgeAll('accepted')}>
          <CheckCheck aria-hidden="true" />
          Accept All in File
        </button>
        <button type="button" disabled={open === 0} onClick={() => judgeAll('rejected')}>
          <X aria-hidden="true" />
          Reject All in File
        </button>
        <button type="button" disabled={!rejected} onClick={restore}>
          <Undo2 aria-hidden="true" />
          Restore Discarded Changes
        </button>
      </div>
    </div>
  );
}
