'use client';

import { useEffect, useId, useState } from 'react';
import {
  ChevronRight,
  CircleDot,
  CircleX,
  Eye,
  FilePlus2,
  Folder,
  Globe,
  List,
  Pencil,
  Search,
  Terminal,
  Trash2,
  type Icon,
} from '@agiworkforce/icons';
import {
  cloudCodeStepKind,
  cloudCodeStepWords,
  cloudCodeTurnSummary,
  type CloudCodeAgentStep,
  type CloudCodeChangeKind,
  type CloudCodeStepKind,
} from '@agiworkforce/types';
import { CODE_COPY } from '../code-surface';
import { CODE_TURN_COPY, workedLabel } from '../code-turn-copy';
import { DiffBody } from './CodeDiffFile';
import styles from '../CodeTurn.module.css';

const STEP_GLYPH_SIZE = 15;
const CHEVRON_GLYPH_SIZE = 14;
const MAX_FAILED_SHOWN = 3;
const EXIT_OK = '0';

const STEP_GLYPHS: Record<CloudCodeStepKind, Icon> = {
  command: Terminal,
  write: FilePlus2,
  edit: Pencil,
  delete: Trash2,
  read: Eye,
  list: List,
  search: Search,
  'web-search': Globe,
  'web-page': Globe,
  folder: Folder,
};

const CHANGE_GLYPHS: Record<CloudCodeChangeKind, Icon> = {
  created: FilePlus2,
  wrote: Pencil,
  edited: Pencil,
  deleted: Trash2,
};

/** The cloud agent ends a command's output with its exit code; the CLI starts with it. */
const EXIT_MARKERS = [/\n?\[exit (-?\d+|unknown)\]\s*$/, /^Exit code: (-?\d+)[ \t]*(?:\n|$)/m];

function readOutput(output: string): { text: string; exit: string | null } {
  for (const marker of EXIT_MARKERS) {
    const found = marker.exec(output);
    if (found) return { text: output.replace(marker, '').trimEnd(), exit: found[1] ?? null };
  }
  return { text: output.trimEnd(), exit: null };
}

function glyphOf(step: CloudCodeAgentStep): Icon {
  if (step.isError) return CircleX;
  if (step.change) return CHANGE_GLYPHS[step.change.kind];
  const kind = cloudCodeStepKind(step.toolName);
  return kind === null ? CircleDot : STEP_GLYPHS[kind];
}

function failureOf(step: CloudCodeAgentStep): string | null {
  if (!step.isError) return null;
  const { exit } = readOutput(step.output);
  return exit !== null && /^-?\d+$/.test(exit) && exit !== EXIT_OK
    ? CODE_TURN_COPY.failedWithExit(exit)
    : CODE_TURN_COPY.failed;
}

export function LineCounts({ added, removed }: { added: number; removed: number }) {
  if (added === 0 && removed === 0) return null;
  return (
    <span className={styles['counts']}>
      <span className="sr-only">{CODE_COPY.changesLineCount(added, removed)}</span>
      {added > 0 && <span className={styles['added']} aria-hidden="true">{`+${added}`}</span>}
      {removed > 0 && <span className={styles['removed']} aria-hidden="true">{`-${removed}`}</span>}
    </span>
  );
}

export function FoldChevron({ open }: { open: boolean }) {
  return (
    <span className={`${styles['chevron']} ${open ? styles['chevronOpen'] : ''}`}>
      <ChevronRight size={CHEVRON_GLYPH_SIZE} aria-hidden="true" />
    </span>
  );
}

function StepDetail({
  id,
  step,
  text,
  onOpenFile,
}: {
  id: string;
  step: CloudCodeAgentStep;
  text: string;
  onOpenFile?: ((path: string) => void) | undefined;
}) {
  const change = step.change ?? null;
  const command =
    cloudCodeStepKind(step.toolName) === 'command' && step.label?.includes('\n')
      ? `$ ${step.label}\n`
      : '';
  return (
    <div id={id} className={styles['detail']}>
      {change && change.diff !== '' ? (
        <DiffBody body={change.diff} />
      ) : (
        text !== '' && <pre className={styles['output']}>{`${command}${text}`}</pre>
      )}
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

function StepRow({
  step,
  initiallyOpen,
  onOpenFile,
}: {
  step: CloudCodeAgentStep;
  initiallyOpen: boolean;
  onOpenFile?: ((path: string) => void) | undefined;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const detailId = useId();
  useEffect(() => setOpen(initiallyOpen), [initiallyOpen]);

  const Glyph = glyphOf(step);
  const { verb, text, isLiteral } = cloudCodeStepWords(step);
  const failure = failureOf(step);
  const output = readOutput(step.output).text;
  const change = step.change ?? null;
  const canOpen = change
    ? change.diff !== '' ||
      (onOpenFile !== undefined && change.kind !== 'deleted') ||
      (step.isError && output !== '')
    : output !== '' || Boolean(step.label?.includes('\n'));

  const line = (
    <>
      <Glyph size={STEP_GLYPH_SIZE} className={styles['glyph']} aria-hidden="true" />
      {verb !== null && <span className={styles['verb']}>{verb}</span>}
      <span className={isLiteral ? styles['object'] : styles['words']} title={text}>
        <bdi>{text}</bdi>
      </span>
      <span className={styles['result']}>
        {failure}
        {change && <LineCounts added={change.added ?? 0} removed={change.removed ?? 0} />}
      </span>
    </>
  );
  const className = `${styles['stepLine']} ${step.isError ? styles['stepFailed'] : ''}`;
  return (
    <li className={styles['step']}>
      {canOpen ? (
        <button
          type="button"
          className={className}
          aria-expanded={open}
          aria-controls={open ? detailId : undefined}
          onClick={() => setOpen((shown) => !shown)}
        >
          {line}
          <FoldChevron open={open} />
        </button>
      ) : (
        <span className={className}>{line}</span>
      )}
      {open && canOpen && (
        <StepDetail id={detailId} step={step} text={output} onOpenFile={onOpenFile} />
      )}
    </li>
  );
}

export function StepList({
  id,
  steps,
  openAll = false,
  openFailed = false,
  onOpenFile,
}: {
  id?: string;
  steps: readonly CloudCodeAgentStep[];
  openAll?: boolean;
  openFailed?: boolean;
  onOpenFile?: ((path: string) => void) | undefined;
}) {
  return (
    <ul id={id} className={styles['steps']}>
      {steps.map((step) => (
        <StepRow
          key={step.index}
          step={step}
          initiallyOpen={openAll || (openFailed && step.isError)}
          onOpenFile={onOpenFile}
        />
      ))}
    </ul>
  );
}

/** The failed steps of a folded turn, so nobody has to open it to learn that something went wrong. */
export function FailedSteps({
  steps,
  onOpenFile,
  onShowAll,
}: {
  steps: readonly CloudCodeAgentStep[];
  onOpenFile?: ((path: string) => void) | undefined;
  onShowAll: () => void;
}) {
  const failed = steps.filter((step) => step.isError);
  if (failed.length === 0) return null;
  const hidden = failed.length - MAX_FAILED_SHOWN;
  return (
    <>
      <StepList steps={failed.slice(0, MAX_FAILED_SHOWN)} onOpenFile={onOpenFile} />
      {hidden > 0 && (
        <button type="button" className={styles['moreButton']} onClick={onShowAll}>
          {CODE_TURN_COPY.moreFailed(hidden)}
        </button>
      )}
    </>
  );
}

/** Finished steps folded into one line that opens into a row for each. */
export function CodeTurnSteps({
  steps,
  label,
  durationMs = null,
  verbose,
  onOpenFile,
}: {
  steps: readonly CloudCodeAgentStep[];
  /** What the line says, for steps that are not an agent's turn. */
  label?: string;
  durationMs?: number | null;
  verbose: boolean;
  onOpenFile?: ((path: string) => void) | undefined;
}) {
  const [open, setOpen] = useState(verbose);
  const listId = useId();
  useEffect(() => setOpen(verbose), [verbose]);
  if (steps.length === 0) return null;

  return (
    <div className={styles['work']} data-testid="code-turn-steps">
      <button
        type="button"
        className={styles['fold']}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-description={label ? undefined : (cloudCodeTurnSummary(steps) ?? undefined)}
        onClick={() => setOpen((shown) => !shown)}
      >
        {label ?? workedLabel(durationMs)}
        <FoldChevron open={open} />
      </button>
      {open ? (
        <StepList id={listId} steps={steps} openAll={verbose} openFailed onOpenFile={onOpenFile} />
      ) : (
        <FailedSteps steps={steps} onOpenFile={onOpenFile} onShowAll={() => setOpen(true)} />
      )}
    </div>
  );
}
