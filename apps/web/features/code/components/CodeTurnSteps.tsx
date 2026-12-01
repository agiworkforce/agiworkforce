'use client';

import { useEffect, useState } from 'react';
import { ChevronRight } from '@agiworkforce/icons';
import {
  cloudCodeChangeTotals,
  cloudCodeStepKind,
  cloudCodeStepSentence,
  cloudCodeTurnSummary,
  type CloudCodeAgentStep,
} from '@agiworkforce/types';
import { CODE_TURN_COPY } from '../code-turn-copy';
import { DiffBody } from './CodeDiffFile';
import styles from '../CodeTurn.module.css';

const CHEVRON_GLYPH_SIZE = 14;
const EXIT_MARKER = /\n?\[exit (-?\d+|unknown)\]\s*$/;
const COMMAND_KIND = 'command';

/** Whether the table of plain verbs knows any step of the turn; a turn it knows none of keeps its raw rows. */
export function turnStepsHaveSummary(steps: readonly CloudCodeAgentStep[]): boolean {
  return steps.some((step) => step.change || cloudCodeStepKind(step.toolName) !== null);
}

function Counts({ added, removed }: { added: number; removed: number }) {
  if (added === 0 && removed === 0) return null;
  return (
    <span className={styles['counts']}>
      {added > 0 && <span className={styles['added']}>{`+${added}`}</span>}
      {removed > 0 && <span className={styles['removed']}>{`-${removed}`}</span>}
    </span>
  );
}

function withoutExitMarker(output: string): { text: string; exit: string | null } {
  const marker = EXIT_MARKER.exec(output);
  return marker
    ? { text: output.slice(0, marker.index), exit: marker[1] ?? null }
    : { text: output, exit: null };
}

function StepDetail({
  step,
  onOpenFile,
}: {
  step: CloudCodeAgentStep;
  onOpenFile?: ((path: string) => void) | undefined;
}) {
  const change = step.change ?? null;
  if (change && change.diff !== '') {
    return (
      <div className={styles['detail']}>
        <DiffBody body={change.diff} />
        {onOpenFile && change.kind !== 'deleted' && (
          <button
            type="button"
            className={styles['openFile']}
            onClick={() => onOpenFile(change.path)}
          >
            {CODE_TURN_COPY.openFile(change.path)}
          </button>
        )}
      </div>
    );
  }
  const { text, exit } = withoutExitMarker(step.output);
  const isCommand = cloudCodeStepKind(step.toolName) === COMMAND_KIND;
  const command = isCommand ? (step.label ?? '') : '';
  const body = change
    ? ''
    : [command ? `$ ${command}` : '', text.trimEnd()].filter(Boolean).join('\n');
  const failedExit = exit !== null && exit !== '0';
  return (
    <div className={styles['detail']}>
      {body !== '' && (
        <pre className={`${styles['output']} ${step.isError ? styles['outputFailed'] : ''}`}>
          {body}
        </pre>
      )}
      {failedExit && <span className={styles['removed']}>{CODE_TURN_COPY.exitCode(exit)}</span>}
      {change && onOpenFile && change.kind !== 'deleted' && (
        <button
          type="button"
          className={styles['openFile']}
          onClick={() => onOpenFile(change.path)}
        >
          {CODE_TURN_COPY.openFile(change.path)}
        </button>
      )}
    </div>
  );
}

function hasDetail(step: CloudCodeAgentStep): boolean {
  if (step.change) return step.change.kind !== 'deleted' || step.change.diff !== '';
  return step.output.trim() !== '';
}

function StepRow({
  step,
  verbose,
  onOpenFile,
}: {
  step: CloudCodeAgentStep;
  verbose: boolean;
  onOpenFile?: ((path: string) => void) | undefined;
}) {
  const [expanded, setExpanded] = useState(verbose);
  useEffect(() => setExpanded(verbose), [verbose]);

  const sentence = cloudCodeStepSentence(step) ?? step.label ?? step.toolName;
  const counts = step.change ? (
    <Counts added={step.change.added ?? 0} removed={step.change.removed ?? 0} />
  ) : null;
  if (!hasDetail(step)) {
    return (
      <li className={styles['step']}>
        <span
          className={`${styles['summaryRow']} ${step.isError ? styles['summaryRowFailed'] : ''}`}
        >
          <span className={styles['summaryText']}>{sentence}</span>
          {counts}
        </span>
      </li>
    );
  }
  return (
    <li className={styles['step']}>
      <button
        type="button"
        className={`${styles['summaryRow']} ${step.isError ? styles['summaryRowFailed'] : ''}`}
        aria-expanded={expanded}
        onClick={() => setExpanded((open) => !open)}
      >
        <span className={styles['summaryText']}>{sentence}</span>
        {counts}
        <span className={`${styles['chevron']} ${expanded ? styles['chevronOpen'] : ''}`}>
          <ChevronRight size={CHEVRON_GLYPH_SIZE} aria-hidden="true" />
        </span>
      </button>
      {expanded && <StepDetail step={step} onOpenFile={onOpenFile} />}
    </li>
  );
}

/**
 * One turn's steps folded into a single plain line, like "Created hello.py, ran
 * a command +12", that opens into one line per step. A file step opens to the
 * lines it wrote and a command to what it printed.
 */
export function CodeTurnSteps({
  steps,
  verbose,
  onOpenFile,
}: {
  steps: readonly CloudCodeAgentStep[];
  verbose: boolean;
  onOpenFile?: ((path: string) => void) | undefined;
}) {
  const [expanded, setExpanded] = useState(verbose);
  useEffect(() => setExpanded(verbose), [verbose]);

  const summary = cloudCodeTurnSummary(steps);
  if (summary === null) return null;
  const totals = cloudCodeChangeTotals(steps);
  const failed = steps[steps.length - 1]?.isError === true;

  return (
    <div className={styles['summary']} data-testid="code-turn-steps">
      <button
        type="button"
        className={`${styles['summaryRow']} ${failed ? styles['summaryRowFailed'] : ''}`}
        aria-expanded={expanded}
        onClick={() => setExpanded((open) => !open)}
      >
        <span className={styles['summaryText']}>{summary}</span>
        <Counts added={totals.added} removed={totals.removed} />
        <span className={`${styles['chevron']} ${expanded ? styles['chevronOpen'] : ''}`}>
          <ChevronRight size={CHEVRON_GLYPH_SIZE} aria-hidden="true" />
        </span>
      </button>
      {expanded && (
        <ul className={styles['steps']}>
          {steps.map((step) => (
            <StepRow key={step.index} step={step} verbose={verbose} onOpenFile={onOpenFile} />
          ))}
        </ul>
      )}
    </div>
  );
}
