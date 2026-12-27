'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { cloudCodeStepWords, type CloudCodeAgentStep } from '@agiworkforce/types';
import { RunningRing } from '@agiworkforce/ui';
import type { CodeTurnWork } from '../code-transcript-turns';
import { CODE_TIMING, formatElapsed } from '../code-surface';
import { FailedSteps, FoldChevron, StepList } from './CodeTurnSteps';
import styles from '../CodeTurn.module.css';

const ANNOUNCE_EVERY_MS = 8_000;

function LiveTime({ startedAt }: { startedAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CODE_TIMING.elapsedTickMs);
    return () => window.clearInterval(timer);
  }, []);
  const elapsed = now - Date.parse(startedAt);
  return Number.isNaN(elapsed) ? null : (
    <span className={styles['liveTime']}>{formatElapsed(elapsed)}</span>
  );
}

function runningStepOf(work: CodeTurnWork | null): CloudCodeAgentStep | null {
  if (work === null || work.runningStep === null) return null;
  return work.steps.find((step) => step.index === work.runningStep) ?? null;
}

/** What a running turn is doing, as words. The clock is left out, so it is read once and not every second. */
export function liveActivity(work: CodeTurnWork | null, phase: string): string {
  const step = runningStepOf(work);
  if (step === null) return phase;
  const { doing, text } = cloudCodeStepWords(step);
  return doing === null ? text : `${doing} ${text}`;
}

/** The one line of a running turn. It opens to the steps already done, and their failures stay in view. */
export function CodeLiveLine({
  work,
  phase,
  startedAt,
  onOpenFile,
}: {
  work: CodeTurnWork | null;
  phase: string;
  startedAt: string | null;
  onOpenFile?: ((path: string) => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const running = runningStepOf(work);
  const done = work === null ? [] : work.steps.filter((step) => step !== running);
  const words = running === null ? null : cloudCodeStepWords(running);
  const line = (
    <>
      <RunningRing />
      {words === null || words.doing !== null ? <span>{words?.doing ?? phase}</span> : null}
      {words !== null && (
        <span className={words.isLiteral ? styles['object'] : styles['words']} title={words.text}>
          <bdi>{words.text}</bdi>
        </span>
      )}
      {startedAt !== null && <LiveTime startedAt={startedAt} />}
    </>
  );
  return (
    <div className={styles['work']} data-testid="code-live-line">
      {done.length > 0 ? (
        <button
          type="button"
          className={styles['live']}
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          onClick={() => setOpen((shown) => !shown)}
        >
          {line}
          <FoldChevron open={open} />
        </button>
      ) : (
        <p className={styles['live']}>{line}</p>
      )}
      {open ? (
        <StepList id={listId} steps={done} onOpenFile={onOpenFile} />
      ) : (
        <FailedSteps steps={done} onOpenFile={onOpenFile} onShowAll={() => setOpen(true)} />
      )}
    </div>
  );
}

/**
 * Reads what a turn does to a screen reader, politely and at most once every
 * few seconds, so a run of quick steps is heard as its latest one.
 */
export function LiveAnnouncer({ text }: { text: string }) {
  const [spoken, setSpoken] = useState('');
  const spokenAt = useRef(Number.NEGATIVE_INFINITY);
  useEffect(() => {
    if (text === '') {
      setSpoken('');
      return;
    }
    const wait = Math.max(0, spokenAt.current + ANNOUNCE_EVERY_MS - Date.now());
    const timer = window.setTimeout(() => {
      spokenAt.current = Date.now();
      setSpoken(text);
    }, wait);
    return () => window.clearTimeout(timer);
  }, [text]);
  return (
    <p className="sr-only" role="status" data-testid="code-live-status">
      {spoken}
    </p>
  );
}
