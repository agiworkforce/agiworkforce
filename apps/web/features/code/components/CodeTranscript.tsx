'use client';

import { Fragment, useMemo, useRef, useState } from 'react';
import { Check, Copy, Minus, RefreshCw, Square, TriangleAlert, Volume2 } from '@agiworkforce/icons';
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
import { formatRelativeTime } from '@shared/utils/format';
import { useTTS } from '@/lib/hooks/useTTS';
import { codeFilePathFromHref, linkTouchedFiles } from '../code-file-links';
import { compactAge } from '../code-rail-model';
import { CODE_COPY, provisioningSteps } from '../code-surface';
import {
  changeStepsOf,
  codeTranscriptView,
  type CodeTranscriptBlock,
  type CodeTurnWork,
} from '../code-transcript-turns';
import { codeTurnTouchedPaths } from '../code-turn-changes';
import { CODE_TURN_COPY, workedLabel } from '../code-turn-copy';
import { CloudApprovalCard } from './CloudApprovalCard';
import { CodeChangeChip } from './CodeChangeChip';
import { CodeLiveLine, LiveAnnouncer, liveActivity } from './CodeLiveLine';
import { CodeTurnSteps, FoldChevron } from './CodeTurnSteps';
import frame from '../CloudCodePage.module.css';
import turn from '../CodeTurn.module.css';
import styles from './CodeTranscript.module.css';

const ACTION_GLYPH_SIZE = 14;
const STEP_GLYPH_SIZE = 13;
const EXIT_CODE_OK = 0;

function InitializedSession({ session }: { session: CloudCodeSession }) {
  const [open, setOpen] = useState(false);
  const steps = provisioningSteps(session);
  const failed = steps.some((step) => step.state === 'failed');

  return (
    <div className={turn['work']}>
      <button
        type="button"
        className={`${turn['fold']} ${failed ? styles['foldFailed'] : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((shown) => !shown)}
      >
        {failed ? CODE_COPY.stepFailed : CODE_COPY.initializedSession}
        <FoldChevron open={open} />
      </button>
      {open && (
        <ul className={frame['stepList']}>
          {steps.map((step) => (
            <li key={step.id} className={frame['stepRow']}>
              <span
                className={step.state === 'failed' ? frame['stepGlyphFailed'] : frame['stepGlyph']}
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
          {session.lastError && <li className={frame['stepError']}>{session.lastError}</li>}
        </ul>
      )}
    </div>
  );
}

/** The commands the reader ran in the terminal, drawn like the agent's own. */
function commandSteps(entries: readonly CloudCodeTerminalEntry[]): CloudCodeAgentStep[] {
  return entries.map((entry, index) => ({
    index,
    toolName: 'run_command',
    label: entry.command,
    output: `${[entry.stdout, entry.stderr].filter(Boolean).join('\n')}\n[exit ${entry.exitCode}]`,
    isError: entry.exitCode !== EXIT_CODE_OK,
  }));
}

function ReplyActions({
  text,
  at,
  readAloudScope,
  readAloudUnavailableReason,
}: {
  text: string;
  at: string | null;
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
      {at && (
        <time className={styles['actionTime']} dateTime={at}>
          <span aria-hidden="true">{CODE_TURN_COPY.ago(compactAge(at, Date.now()))}</span>
          <span className="sr-only">{formatRelativeTime(at)}</span>
        </time>
      )}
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
  /** The turn waits for the reader's own answer, so nothing is said to be running. */
  waitingForReader?: boolean;
  /** Offered on a task that began a turn the session can rewind to. */
  onRewindTask?: (turnId: string) => void;
  rewindLabel?: string;
  /** Offered on the same tasks: a new session carrying the conversation through that turn. */
  onForkTask?: (turnId: string) => void;
  forkLabel?: string;
  forkDescription?: string;
}

function TurnChanges({
  work,
  onOpenFile,
  onUndoChanges,
  undoBasis,
  confirmUndo,
}: { work: CodeTurnWork } & Pick<
  CodeTranscriptProps,
  'onOpenFile' | 'onUndoChanges' | 'undoBasis' | 'confirmUndo'
>) {
  return (
    <CodeChangeChip
      steps={changeStepsOf(work)}
      onOpenFile={onOpenFile}
      onUndo={onUndoChanges ? (paths) => onUndoChanges(paths, work.turnId) : undefined}
      undoBasis={undoBasis}
      laterEdits={work.laterEdits}
      {...(confirmUndo === undefined ? {} : { confirmUndo })}
    />
  );
}

/** What the screen reader hears: the running turn's activity, then how it ended. */
function statusText(
  view: { blocks: readonly CodeTranscriptBlock[]; live: CodeTurnWork | null },
  busy: boolean,
  phase: string,
): string {
  if (busy) return liveActivity(view.live, phase);
  const last = view.blocks.at(-1);
  if (last?.kind !== 'reply' || last.item.stopReason === null) return '';
  return [
    last.work ? workedLabel(last.work.durationMs) : CODE_TURN_COPY.worked,
    CLOUD_CODE_STOP_REASON_LABELS[last.item.stopReason],
  ].join('. ');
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
  waitingForReader = false,
  onRewindTask,
  rewindLabel,
  onForkTask,
  forkLabel,
  forkDescription,
}: CodeTranscriptBodyProps) {
  const canRewind = Boolean(onRewindTask && rewindLabel);
  const canFork = Boolean(onForkTask && forkLabel);
  const view = useMemo(() => codeTranscriptView(items, busy), [items, busy]);
  const lastReply = view.blocks.findLast((block) => block.kind === 'reply' && !block.live);
  const lastReplyId = lastReply?.kind === 'reply' ? lastReply.item.id : null;
  const firstApproval = approvals[0];
  const working = busy && !waitingForReader;
  // A transcript that was only opened has nothing to announce.
  const hasRun = useRef(false);
  hasRun.current ||= busy;
  const spoken = hasRun.current && !waitingForReader ? statusText(view, busy, busyPhase) : '';
  const changes = { onOpenFile, onUndoChanges, undoBasis, confirmUndo };

  return (
    <div className={styles['transcript']} data-testid="code-transcript">
      {header}

      {view.blocks.map((block) => {
        if (block.kind === 'commands') {
          return (
            <CodeTurnSteps
              key={block.item.id}
              label={cloudCodeCommandRanLabel(block.item.entries.length)}
              steps={commandSteps(block.item.entries)}
              verbose={verbose}
            />
          );
        }
        if (block.kind === 'work') {
          return (
            <CodeTurnSteps
              key={block.work.id}
              steps={block.work.steps}
              durationMs={block.work.durationMs}
              verbose={verbose}
              onOpenFile={onOpenFile}
            />
          );
        }
        if (block.kind === 'changes') {
          return <TurnChanges key={`${block.work.id}-changes`} work={block.work} {...changes} />;
        }
        if (block.kind === 'task') {
          const { item } = block;
          const turnId = item.rewindTurnId;
          return (
            <Fragment key={item.id}>
              {item.mode === 'plan' && <p className={styles['taskMode']}>{CODE_COPY.planMode}</p>}
              <div className={styles['taskRow']}>
                <p className={styles['task']} dir="auto">
                  {item.text}
                </p>
                {turnId !== undefined && (canRewind || canFork) && (
                  <div className={styles['taskActions']}>
                    {canFork && (
                      <button
                        type="button"
                        className={styles['taskAction']}
                        title={forkDescription}
                        onClick={() => onForkTask?.(turnId)}
                      >
                        {forkLabel}
                      </button>
                    )}
                    {canRewind && (
                      <button
                        type="button"
                        className={styles['taskAction']}
                        onClick={() => onRewindTask?.(turnId)}
                      >
                        {rewindLabel}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </Fragment>
          );
        }
        const { item, work, closesTurn, live } = block;
        const shownReason =
          item.stopReason === 'done' && (item.text !== '' || work !== null)
            ? null
            : item.stopReason;
        return (
          <div key={item.id} className={styles['replyBlock']}>
            {item.text && (
              <ReplyText
                text={item.text}
                touched={onOpenFile ? codeTurnTouchedPaths((work ?? view.live)?.steps ?? []) : []}
                onOpenFile={onOpenFile}
              />
            )}
            {closesTurn && work && <TurnChanges work={work} {...changes} />}
            {shownReason && (
              <p
                className={
                  cloudCodeStopReasonIsFailure(shownReason) ? styles['failure'] : styles['note']
                }
              >
                {cloudCodeStopReasonIsFailure(shownReason) && (
                  <TriangleAlert size={ACTION_GLYPH_SIZE} aria-hidden="true" />
                )}
                {CLOUD_CODE_STOP_REASON_LABELS[shownReason]}
              </p>
            )}
            {item.retryGoal && onRetryTask && (
              <button
                type="button"
                className={`${frame['secondaryButton']} ${styles['retryButton']}`}
                onClick={() => onRetryTask(item.retryGoal ?? '', item.retryMode)}
              >
                <RefreshCw size={ACTION_GLYPH_SIZE} aria-hidden="true" />
                {CODE_COPY.retryTask}
              </button>
            )}
            {!live && item.id === lastReplyId && item.text && (
              <ReplyActions
                text={item.text}
                at={work?.endedAt ?? (item.at || null)}
                readAloudScope={readAloudScope}
                readAloudUnavailableReason={readAloudUnavailableReason}
              />
            )}
          </div>
        );
      })}

      {firstApproval && (
        <CloudApprovalCard
          key={`${firstApproval.turnId}:${firstApproval.stepIndex}`}
          approval={firstApproval}
          waiting={approvals.length - 1}
          busy={busy}
          onDecide={onDecideApproval}
        />
      )}

      {pending && (
        <div className={turn['live']} role="status">
          <Spinner size="sm" aria-hidden="true" />
          <span>{pending}</span>
        </div>
      )}

      {working && (
        <CodeLiveLine
          work={view.live}
          phase={busyPhase}
          startedAt={busySince}
          onOpenFile={onOpenFile}
        />
      )}
      {hasRun.current && <LiveAnnouncer text={spoken} />}
    </div>
  );
}
