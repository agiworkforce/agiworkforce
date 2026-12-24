'use client';

import {
  createContext,
  use,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Check, Plus, Telescope, X } from 'lucide-react';
import { Piece } from './Kit';
import styles from './deep-research.module.css';

type Phase = 'plan' | 'running' | 'done';

const STEP_MS = 620;

const Run = createContext<{ phase: Phase; setPhase: (phase: Phase) => void }>({
  phase: 'plan',
  setPhase: () => {},
});

export function ResearchRun({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>('plan');
  const value = useMemo(() => ({ phase, setPhase }), [phase]);
  return <Run value={value}>{children}</Run>;
}

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The plan, open for changes until it is started, as it is in the app. */
export function PlanDesk({
  label,
  steps,
  words,
}: {
  label: string;
  steps: readonly string[];
  words: {
    title: string;
    step: string;
    add: string;
    remove: string;
    cancel: string;
    start: string;
    running: string;
    done: string;
    fresh: string;
  };
}) {
  const { phase, setPhase } = use(Run);
  const id = useId();
  const [rows, setRows] = useState(() => steps.map((text, key) => ({ key, text })));
  const [ticked, setTicked] = useState(0);
  const nextKey = useRef(steps.length);
  const locked = phase !== 'plan';

  useEffect(() => {
    if (phase !== 'running') return;
    if (ticked >= rows.length) {
      setPhase('done');
      document
        .getElementById('research-report')
        ?.scrollIntoView({ behavior: still() ? 'auto' : 'smooth', block: 'center' });
      return;
    }
    const timer = window.setTimeout(() => setTicked(ticked + 1), still() ? 0 : STEP_MS);
    return () => window.clearTimeout(timer);
  }, [phase, ticked, rows.length, setPhase]);

  const reset = () => {
    setTicked(0);
    setRows(steps.map((text) => ({ key: nextKey.current++, text })));
    setPhase('plan');
  };

  return (
    <Piece label={label} operable scale={1.15} className={styles['plan']}>
      <div className={styles['planHead']}>
        <Telescope aria-hidden="true" />
        <span>{words.title}</span>
        <span className={styles['planState']} aria-live="polite">
          {phase === 'running' ? words.running : phase === 'done' ? words.done : ''}
        </span>
      </div>
      <ol className={styles['steps']}>
        {rows.map((row, index) => (
          <li
            key={row.key}
            data-status={
              index < ticked
                ? 'done'
                : phase === 'running' && index === ticked
                  ? 'running'
                  : 'pending'
            }
          >
            <i aria-hidden="true">
              <Check />
            </i>
            <textarea
              rows={1}
              aria-label={`${words.step} ${index + 1}`}
              defaultValue={row.text}
              readOnly={locked}
              maxLength={200}
            />
            {locked || rows.length === 1 ? null : (
              <button
                type="button"
                aria-label={`${words.remove} ${index + 1}`}
                onClick={() => setRows(rows.filter((entry) => entry.key !== row.key))}
              >
                <X aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ol>
      <div className={styles['planFoot']} id={`${id}-foot`}>
        <button
          type="button"
          className={styles['quietButton']}
          disabled={locked || rows.length >= 6}
          onClick={() => setRows([...rows, { key: nextKey.current++, text: '' }])}
        >
          <Plus aria-hidden="true" />
          {words.add}
        </button>
        {locked ? (
          <button type="button" className={styles['quietButton']} onClick={reset}>
            {phase === 'done' ? words.fresh : words.cancel}
          </button>
        ) : (
          <button
            type="button"
            className={styles['startButton']}
            onClick={() => setPhase('running')}
          >
            {words.start}
          </button>
        )}
      </div>
    </Piece>
  );
}

export function ReportStage({ children }: { children: ReactNode }) {
  const { phase } = use(Run);
  return (
    <div id="research-report" className={styles['reportStage']} data-phase={phase}>
      {children}
    </div>
  );
}
