'use client';

import { useState } from 'react';
import { Check, Undo2, X } from 'lucide-react';
import { proposedTab } from '@/features/marketing/components/app-preview/EditorPanel';
import { CodeLine } from '../CodeTokens';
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
      <b aria-hidden="true">{kind === 'add' ? '+' : kind === 'remove' ? '\u2212' : ''}</b>
      <code>
        <CodeLine line={line} language="typescript" />
      </code>
    </span>
  ));
}

/**
 * Two proposed changes in one file, and the comparison that holds the new code of one of them. Each can
 * be accepted or rejected, and a rejected one restored.
 */
export function DiffReview() {
  const [verdicts, setVerdicts] = useState<readonly Verdict[]>(() => HUNKS.map(() => 'open'));
  const [picked, setPicked] = useState(0);
  const open = verdicts.filter((verdict) => verdict === 'open').length;
  const rejected = verdicts.includes('rejected');

  const first = verdicts.indexOf('open');
  const shown = verdicts[picked] === 'open' ? picked : first;
  const compared = HUNKS[shown];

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
                  Accept
                </button>
                <button type="button" onClick={() => judge(index, 'rejected')}>
                  Reject
                </button>
                <button type="button" onClick={() => setPicked(index)}>
                  {`+${part.after.length} \u2212${part.before.length}, show change`}
                </button>
                {index === first && open > 1 ? (
                  <>
                    <button type="button" onClick={() => judgeAll('accepted')}>
                      Accept all {open}
                    </button>
                    <button type="button" onClick={() => judgeAll('rejected')}>
                      Reject all {open}
                    </button>
                  </>
                ) : null}
              </div>
              <Lines lines={part.before} kind="remove" />
            </div>
          );
        })}
      </div>
      {compared ? (
        <div className={styles['compare']} role="group" aria-label={proposedTab(FILE)}>
          <div className={styles['bar']}>
            <span>{proposedTab(FILE)}</span>
            <span className={styles['tools']}>
              <button
                type="button"
                aria-label="Accept Diff"
                onClick={() => judge(shown, 'accepted')}
              >
                <Check aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Reject Diff"
                onClick={() => judge(shown, 'rejected')}
              >
                <X aria-hidden="true" />
              </button>
            </span>
          </div>
          <Lines lines={compared.before} kind="remove" />
          <Lines lines={compared.after} kind="add" />
        </div>
      ) : null}
      <div className={styles['foot']}>
        <button type="button" disabled={!rejected} onClick={restore}>
          <Undo2 aria-hidden="true" />
          Restore Discarded Changes
        </button>
      </div>
    </div>
  );
}
