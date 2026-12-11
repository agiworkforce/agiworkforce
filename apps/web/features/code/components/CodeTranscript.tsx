'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  Minus,
  RefreshCw,
  Square,
  TriangleAlert,
  Volume2,
} from '@agiworkforce/icons';
import { MarkdownContent } from '@agiworkforce/unified-chat';
import { copyTextToClipboard } from '@agiworkforce/unified-chat/clipboard';
import { Spinner } from '@agiworkforce/ui';
import {
  CLOUD_CODE_STOP_REASON_LABELS,
  cloudCodeCommandRanLabel,
  cloudCodeStopReasonIsFailure,
  type CloudCodeAgentStep,
  type CloudCodeSession,
  type CloudCodeTerminalEntry,
  type CloudCodeTurnMode,
} from '@agiworkforce/types';
import type { CodeApprovalPrompt, CodeTranscriptItem } from '@agiworkforce/cloud-contracts';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { formatRelativeTime } from '@shared/utils/format';
import { useTTS } from '@/lib/hooks/useTTS';
import { codeFilePathFromHref, linkTouchedFiles } from '../code-file-links';
import { CODE_COPY, CODE_TIMING, formatElapsed, provisioningSteps } from '../code-surface';
import { codeTurnFileChanges, codeTurnTouchedPaths } from '../code-turn-changes';
import { CodeChangeChip } from './CodeChangeChip';
import { CodeTurnSteps, turnStepsHaveSummary } from './CodeTurnSteps';
import styles from '../CloudCodePage.module.css';

const ACTION_GLYPH_SIZE = 14;
const CHEVRON_GLYPH_SIZE = 14;
const STEP_GLYPH_SIZE = 13;
const MARK_SIZE = 16;
const EXIT_CODE_OK = 0;
const FIRST_OUTPUT_LINE = 0;

function firstLine(output: string): string {
  return output.split('\n')[FIRST_OUTPUT_LINE]?.trim() ?? '';
}

function firstOutputLine(entry: CloudCodeTerminalEntry): string {
  return firstLine(entry.stdout || entry.stderr);
}

function DisclosureRow({
  label,
  expanded,
  onToggle,
  failed = false,
}: {
  label: string;
  expanded: boolean;
  onToggle: () => void;
  failed?: boolean;
}) {
  return (
    <button
      type="button"
      className={`${styles['activityRow']} ${failed ? styles['activityRowFailed'] : ''}`}
      aria-expanded={expanded}
      onClick={onToggle}
    >
      <span>{label}</span>
      <span
        className={`${styles['activityChevron']} ${expanded ? styles['activityChevronOpen'] : ''}`}
      >
        <ChevronRight size={CHEVRON_GLYPH_SIZE} aria-hidden="true" />
      </span>
    </button>
  );
}

function InitializedSession({ session }: { session: CloudCodeSession }) {
  const [expanded, setExpanded] = useState(false);
  const steps = provisioningSteps(session);
  const failed = steps.some((step) => step.state === 'failed');

  return (
    <div className={styles['activity']}>
      <DisclosureRow
        label={failed ? CODE_COPY.stepFailed : CODE_COPY.initializedSession}
        expanded={expanded}
        onToggle={() => setExpanded((open) => !open)}
        failed={failed}
      />
      {expanded && (
        <ul className={styles['stepList']}>
          {steps.map((step) => (
            <li key={step.id} className={styles['stepRow']}>
              <span
                className={
                  step.state === 'failed' ? styles['stepGlyphFailed'] : styles['stepGlyph']
                }
              >
                {step.state === 'done' && <Check size={STEP_GLYPH_SIZE} aria-hidden="true" />}
                {step.state === 'skipped' && <Minus size={STEP_GLYPH_SIZE} aria-hidden="true" />}
                {step.state === 'failed' && (
                  <TriangleAlert size={STEP_GLYPH_SIZE} aria-hidden="true" />
                )}
              </span>
              <span>{step.label}</span>
            </li>
          ))}
          {session.lastError && <li className={styles['stepError']}>{session.lastError}</li>}
        </ul>
      )}
    </div>
  );
}

function CommandCard({ entry, verbose }: { entry: CloudCodeTerminalEntry; verbose: boolean }) {
  const [expanded, setExpanded] = useState(verbose);
  const failed = entry.exitCode !== EXIT_CODE_OK;
  const summary = firstOutputLine(entry);

  useEffect(() => setExpanded(verbose), [verbose]);

  return (
    <div className={styles['commandCard']}>
      <DisclosureRow
        label={entry.command}
        expanded={expanded}
        onToggle={() => setExpanded((open) => !open)}
        failed={failed}
      />
      {!expanded && summary && <p className={styles['commandSummary']}>{summary}</p>}
      {expanded && (
        <div className={styles['activityDetail']}>
          {entry.stdout && <pre className={styles['activityOutput']}>{entry.stdout}</pre>}
          {entry.stderr && (
            <pre className={`${styles['activityOutput']} ${styles['terminalError']}`}>
              {entry.stderr}
            </pre>
          )}
          <p className={failed ? styles['activityFailure'] : styles['activityExit']}>
            {`exit ${entry.exitCode}`}
          </p>
        </div>
      )}
    </div>
  );
}

function CommandGroup({
  entries,
  verbose,
}: {
  entries: CloudCodeTerminalEntry[];
  verbose: boolean;
}) {
  const [expanded, setExpanded] = useState(verbose);
  const failed = entries.filter((entry) => entry.exitCode !== EXIT_CODE_OK);

  useEffect(() => setExpanded(verbose), [verbose]);

  return (
    <div className={styles['activity']}>
      <DisclosureRow
        label={cloudCodeCommandRanLabel(entries.length)}
        expanded={expanded}
        onToggle={() => setExpanded((open) => !open)}
      />

      {!expanded &&
        failed.map((entry) => (
          <p key={entry.id} className={styles['activityFailure']}>
            {`${entry.command} exited ${entry.exitCode}`}
          </p>
        ))}

      {expanded && (
        <div className={styles['commandCards']}>
          {entries.map((entry) => (
            <CommandCard key={entry.id} entry={entry} verbose={verbose} />
          ))}
        </div>
      )}
    </div>
  );
}

function StepCard({ step, verbose }: { step: CloudCodeAgentStep; verbose: boolean }) {
  const [expanded, setExpanded] = useState(verbose);

  useEffect(() => setExpanded(verbose), [verbose]);

  return (
    <div className={styles['commandCard']}>
      <DisclosureRow
        label={step.label ?? step.toolName}
        expanded={expanded}
        onToggle={() => setExpanded((open) => !open)}
        failed={step.isError}
      />
      {!expanded && step.output && (
        <p className={styles['commandSummary']}>{firstLine(step.output)}</p>
      )}
      {expanded && step.output && (
        <div className={styles['activityDetail']}>
          <pre
            className={`${styles['activityOutput']} ${step.isError ? styles['terminalError'] : ''}`}
          >
            {step.output}
          </pre>
        </div>
      )}
    </div>
  );
}

function StepGroup({
  steps,
  verbose,
  onOpenFile,
}: {
  steps: CloudCodeAgentStep[];
  verbose: boolean;
  onOpenFile?: ((path: string) => void) | undefined;
}) {
  if (turnStepsHaveSummary(steps)) {
    return <CodeTurnSteps steps={steps} verbose={verbose} onOpenFile={onOpenFile} />;
  }
  return (
    <div className={styles['commandCards']}>
      {steps.map((step) => (
        <StepCard key={step.index} step={step} verbose={verbose} />
      ))}
    </div>
  );
}

function ReplyActions({
  text,
  at,
  readAloudScope,
  readAloudUnavailableReason,
}: {
  text: string;
  at: string;
  readAloudScope?: string;
  readAloudUnavailableReason?: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const { isSpeaking, isSupported, speak, stop } = useTTS(
    readAloudScope,
    !readAloudUnavailableReason,
  );

  const copy = async () => {
    if (!(await copyTextToClipboard(text))) return;
    setCopied(true);
  };

  return (
    <div className={styles['actionRow']}>
      <button
        type="button"
        className={styles['actionButton']}
        aria-label={CODE_COPY.copyReply}
        onClick={() => void copy()}
      >
        {copied ? (
          <Check size={ACTION_GLYPH_SIZE} aria-hidden="true" />
        ) : (
          <Copy size={ACTION_GLYPH_SIZE} aria-hidden="true" />
        )}
        <span>{copied ? CODE_COPY.copiedReply : CODE_COPY.copyReply}</span>
      </button>
      {isSupported && (
        <button
          type="button"
          className={styles['actionButton']}
          disabled={Boolean(readAloudUnavailableReason)}
          aria-label={
            readAloudUnavailableReason ?? (isSpeaking ? CODE_COPY.stopReading : CODE_COPY.readAloud)
          }
          onClick={() => (isSpeaking ? stop() : speak(text))}
        >
          {isSpeaking ? (
            <Square size={ACTION_GLYPH_SIZE} aria-hidden="true" />
          ) : (
            <Volume2 size={ACTION_GLYPH_SIZE} aria-hidden="true" />
          )}
          <span>
            {readAloudUnavailableReason ??
              (isSpeaking ? CODE_COPY.stopReading : CODE_COPY.readAloud)}
          </span>
        </button>
      )}
      <span className={styles['actionTime']}>{formatRelativeTime(at)}</span>
    </div>
  );
}

/** A reply, with each mention of a file the turn touched made a link that opens it. */
function ReplyText({
  text,
  touched,
  onOpenFile,
}: {
  text: string;
  touched: readonly string[];
  onOpenFile?: ((path: string) => void) | undefined;
}) {
  const content = useMemo(() => linkTouchedFiles(text, touched), [text, touched]);
  return (
    // The links inside are real anchors, so the keyboard reaches them; this only reads their clicks.
    <div
      role="presentation"
      className={styles['reply']}
      onClick={(event) => {
        const anchor = (event.target as HTMLElement).closest('a');
        const path = codeFilePathFromHref(anchor?.getAttribute('href'));
        if (path === null) return;
        event.preventDefault();
        onOpenFile?.(path);
      }}
    >
      <MarkdownContent content={content} />
    </div>
  );
}

function RunningRow({ startedAt, phase }: { startedAt: string; phase: string }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CODE_TIMING.elapsedTickMs);
    return () => window.clearInterval(timer);
  }, []);

  const elapsed = formatElapsed(now - new Date(startedAt).getTime());

  return (
    <div className={styles['runningRow']} role="status">
      <AgiMark size={MARK_SIZE} spinning />
      <span>{`${elapsed} · ${phase}`}</span>
    </div>
  );
}

export interface CodeTranscriptProps {
  session: CloudCodeSession;
  items: CodeTranscriptItem[];
  approvals: CodeApprovalPrompt[];
  busy: boolean;
  busySince: string | null;
  verbose: boolean;
  onDecideApproval: (approval: CodeApprovalPrompt, decision: 'approve' | 'reject') => void;
  onRetryTask?: (goal: string, mode: CloudCodeTurnMode) => void;
  /** Opens a file the agent wrote or read; with it, a path in a reply becomes a link. */
  onOpenFile?: ((path: string) => void) | undefined;
  /** Puts a turn's files back and resolves true when it did; with it, the change chip offers Undo. */
  onUndoChanges?: ((paths: string[], turnId: string | null) => Promise<boolean>) | undefined;
  /** False where the Undo handler asks for its own confirmation. */
  confirmUndo?: boolean | undefined;
  /** What Undo restores: the last commit (a repository session) or how a file stood before the turn. */
  undoBasis?: 'commit' | 'checkpoint' | undefined;
}

export function CodeTranscript({ session, ...rest }: CodeTranscriptProps) {
  const provisioning = session.state === 'provisioning';
  const provisioningStatus = session.repositoryUrl
    ? CODE_COPY.cloningRepository
    : CODE_COPY.preparingEnvironment;
  return (
    <CodeTranscriptBody
      {...rest}
      header={<InitializedSession session={session} />}
      readAloudScope={session.id}
      pending={provisioning && session.repositoryUrl && !rest.busy ? provisioningStatus : null}
      busyPhase={provisioning ? provisioningStatus : CODE_COPY.agentWorking}
    />
  );
}

export interface CodeTranscriptBodyProps extends Omit<
  CodeTranscriptProps,
  'session' | 'busySince'
> {
  busySince: string | null;
  header?: React.ReactNode;
  /** Playback lifetime only; this does not classify the content trust boundary. */
  readAloudScope?: string;
  /** Absent for existing cloud/shared transcripts, whose origin is unclassified. */
  readAloudUnavailableReason?: string | null;
  /** A one-line status between the transcript and the working row. */
  pending?: string | null;
  busyPhase?: string;
  /** Offered on a task that began a turn the session can rewind to. */
  onRewindTask?: (turnId: string) => void;
  rewindLabel?: string;
  /** Offered on the same tasks: a new session carrying the conversation through that turn. */
  onForkTask?: (turnId: string) => void;
  forkLabel?: string;
  forkDescription?: string;
}

export function CodeTranscriptBody({
  items,
  approvals,
  busy,
  busySince,
  verbose,
  onDecideApproval,
  onRetryTask,
  onOpenFile,
  onUndoChanges,
  confirmUndo,
  undoBasis,
  header,
  readAloudScope,
  readAloudUnavailableReason,
  pending,
  busyPhase = CODE_COPY.agentWorking,
  onRewindTask,
  rewindLabel,
  onForkTask,
  forkLabel,
  forkDescription,
}: CodeTranscriptBodyProps) {
  const canRewind = Boolean(onRewindTask && rewindLabel);
  const canFork = Boolean(onForkTask && forkLabel);
  const lastReplyId = [...items].reverse().find((item) => item.kind === 'reply')?.id ?? null;
  const turnsByReply = useMemo(() => {
    const turns: { replyId: string; turnId: string | null; steps: CloudCodeAgentStep[] }[] = [];
    let turnSteps: CloudCodeAgentStep[] = [];
    let turnId: string | null = null;
    for (const item of items) {
      if (item.kind === 'task') {
        turnSteps = [];
        turnId = null;
      } else if (item.kind === 'steps') {
        turnSteps = [...turnSteps, ...item.steps];
        turnId = item.turnId ?? turnId;
      } else if (item.kind === 'reply') {
        turns.push({ replyId: item.id, turnId, steps: turnSteps });
      }
    }
    // What a turn's undo would also take back: files that a later turn wrote again.
    const byReply = new Map<
      string,
      { turnId: string | null; steps: CloudCodeAgentStep[]; laterEdits: string[] }
    >();
    turns.forEach((turn, index) => {
      const later = new Set<string>();
      for (const next of turns.slice(index + 1)) {
        for (const change of codeTurnFileChanges(next.steps)) later.add(change.path);
      }
      byReply.set(turn.replyId, { ...turn, laterEdits: [...later] });
    });
    return byReply;
  }, [items]);

  return (
    <div className={styles['transcript']} data-testid="code-transcript">
      {header}

      {items.map((item) => {
        if (item.kind === 'commands') {
          return <CommandGroup key={item.id} entries={item.entries} verbose={verbose} />;
        }
        if (item.kind === 'task') {
          const rewindTurnId = item.rewindTurnId;
          const modeLine = item.mode === 'plan' && (
            <p className={styles['taskMode']}>{CODE_COPY.planMode}</p>
          );
          if (rewindTurnId === undefined || (!canRewind && !canFork)) {
            return (
              <Fragment key={item.id}>
                {modeLine}
                <p className={styles['task']}>{item.text}</p>
              </Fragment>
            );
          }
          return (
            <Fragment key={item.id}>
              {modeLine}
              <div className={styles['taskRow']}>
                <p className={styles['task']}>{item.text}</p>
                <div className={styles['taskActions']}>
                  {canFork && (
                    <button
                      type="button"
                      className={styles['taskAction']}
                      title={forkDescription}
                      onClick={() => onForkTask?.(rewindTurnId)}
                    >
                      {forkLabel}
                    </button>
                  )}
                  {canRewind && (
                    <button
                      type="button"
                      className={styles['taskAction']}
                      onClick={() => onRewindTask?.(rewindTurnId)}
                    >
                      {rewindLabel}
                    </button>
                  )}
                </div>
              </div>
            </Fragment>
          );
        }
        if (item.kind === 'steps') {
          return (
            <StepGroup key={item.id} steps={item.steps} verbose={verbose} onOpenFile={onOpenFile} />
          );
        }
        const turn = turnsByReply.get(item.id);
        const turnSteps = turn?.steps ?? [];
        return (
          <div key={item.id} className={styles['replyBlock']}>
            {item.text && (
              <ReplyText
                text={item.text}
                touched={onOpenFile ? codeTurnTouchedPaths(turnSteps) : []}
                onOpenFile={onOpenFile}
              />
            )}
            <CodeChangeChip
              steps={turnSteps}
              onOpenFile={onOpenFile}
              onUndo={
                onUndoChanges ? (paths) => onUndoChanges(paths, turn?.turnId ?? null) : undefined
              }
              undoBasis={undoBasis}
              laterEdits={turn?.laterEdits ?? []}
              {...(confirmUndo === undefined ? {} : { confirmUndo })}
            />
            {item.stopReason && (
              <p
                className={
                  cloudCodeStopReasonIsFailure(item.stopReason)
                    ? styles['activityFailure']
                    : styles['statusLine']
                }
              >
                {CLOUD_CODE_STOP_REASON_LABELS[item.stopReason]}
              </p>
            )}
            {item.retryGoal && onRetryTask && (
              <button
                type="button"
                className={`${styles['secondaryButton']} ${styles['retryButton']}`}
                onClick={() => onRetryTask(item.retryGoal ?? '', item.retryMode)}
              >
                <RefreshCw size={ACTION_GLYPH_SIZE} aria-hidden="true" />
                {CODE_COPY.retryTask}
              </button>
            )}
            {item.id === lastReplyId && item.text && (
              <ReplyActions
                text={item.text}
                at={item.at}
                readAloudScope={readAloudScope}
                readAloudUnavailableReason={readAloudUnavailableReason}
              />
            )}
          </div>
        );
      })}

      {approvals.map((approval) => (
        <div
          key={`${approval.turnId}:${approval.stepIndex}`}
          className={styles['approval']}
          role="group"
          aria-label={CODE_COPY.approvalHeading}
        >
          <span className={styles['approvalHeading']}>{CODE_COPY.approvalHeading}</span>
          <span>{approval.reason}</span>
          <pre className={styles['approvalCommand']}>{approval.command}</pre>
          <div className={styles['approvalActions']}>
            <button
              type="button"
              className={styles['secondaryButton']}
              disabled={busy}
              onClick={() => onDecideApproval(approval, 'reject')}
            >
              {CODE_COPY.reject}
            </button>
            <button
              type="button"
              className={styles['primaryButton']}
              disabled={busy}
              onClick={() => onDecideApproval(approval, 'approve')}
            >
              {CODE_COPY.approve}
            </button>
          </div>
        </div>
      ))}

      {pending && (
        <div className={styles['activityRow']} role="status">
          <Spinner size="sm" aria-hidden="true" />
          <span>{pending}</span>
        </div>
      )}

      {busy && busySince && <RunningRow startedAt={busySince} phase={busyPhase} />}
    </div>
  );
}
