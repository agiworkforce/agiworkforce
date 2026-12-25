import {
  CLOUD_CODE_AGENT_TURN_REQUEST_LIMIT_MS,
  cloudCodeStopReasonIsRetryable,
  type CloudCodeAgentStep,
  type CloudCodeAgentStopReason,
  type CloudCodeAgentTurnRecord,
  type CloudCodeStepChange,
  type CloudCodeTerminalEntry,
  type CloudCodeTurnMode,
} from '@agiworkforce/types';

export interface CodeApprovalPrompt {
  turnId: string;
  stepIndex: number;
  command: string;
  reason: string;
  goal: string;
}

export interface CodeTurnRecord {
  id: string;
  /** The server's turn id once it is known, which is what a reload dedupes on. */
  turnId: string | null;
  at: string;
  /** When the source recorded the turn as over; absent when it did not say. */
  endedAt?: string | null;
  goal: string;
  mode: CloudCodeTurnMode;
  stopReason: CloudCodeAgentStopReason | null;
  finalMessage: string;
  errorMessage: string | null;
  steps: CloudCodeAgentStep[];
  /** A turn the reader can start again, unchanged, from the transcript. */
  retryable: boolean;
}

/**
 * Whether a stored turn is still being worked on. No healthy run outlives the
 * route ceiling from its last row update, so an unfinished turn older than
 * that was stranded by a killed run and is not shown as working. A record
 * without an update time is taken at its word.
 */
export function isCloudCodeTurnLive(
  turn: Pick<CloudCodeAgentTurnRecord, 'stopReason' | 'updatedAt'>,
  now: number,
): boolean {
  if (turn.stopReason !== null) return false;
  if (turn.updatedAt === undefined) return true;
  const updatedAt = Date.parse(turn.updatedAt);
  return Number.isNaN(updatedAt) || now - updatedAt < CLOUD_CODE_AGENT_TURN_REQUEST_LIMIT_MS;
}

/**
 * When a stored turn ended. A turn that was stopped ended when the reader
 * stopped it. One that timed out was closed by a later sweep, so its row says
 * when it was found, not when it ended.
 */
function turnEndedAt(record: CloudCodeAgentTurnRecord): string | null {
  if (record.stopReason === null || record.stopReason === 'timeout') return null;
  if (record.stopReason === 'cancelled' && record.cancelRequestedAt) {
    return record.cancelRequestedAt;
  }
  return record.updatedAt ?? null;
}

export function toCodeTurnRecord(record: CloudCodeAgentTurnRecord): CodeTurnRecord {
  return {
    id: record.turnId,
    turnId: record.turnId,
    at: record.createdAt,
    endedAt: turnEndedAt(record),
    goal: record.goal,
    mode: record.mode,
    stopReason: record.stopReason,
    finalMessage: record.finalMessage,
    errorMessage: record.errorMessage,
    steps: record.steps,
    retryable: record.stopReason !== null && cloudCodeStopReasonIsRetryable(record.stopReason),
  };
}

export type CodeTranscriptItem =
  | { kind: 'commands'; id: string; at: string; entries: CloudCodeTerminalEntry[] }
  | {
      kind: 'task';
      id: string;
      at: string;
      text: string;
      mode: CloudCodeTurnMode;
      /** The turn this task began, when the session can rewind to before it. */
      rewindTurnId?: string;
    }
  | {
      kind: 'steps';
      id: string;
      at: string;
      steps: CloudCodeAgentStep[];
      /** The server's id of the turn that ran them, which an undo names; absent for a turn still being started. */
      turnId?: string;
      /** When the turn began and ended, where the source recorded both. */
      startedAt?: string;
      endedAt?: string;
      /** The step still running, by its `index`; absent when none is, or when the source cannot say. */
      runningStep?: number;
      /** What the whole turn did to each file, for a source that reports it for the turn and not per step. */
      files?: CloudCodeStepChange[];
    }
  | {
      kind: 'reply';
      id: string;
      at: string;
      text: string;
      /** Null where the source records what was said but not how the turn ended. */
      stopReason: CloudCodeAgentStopReason | null;
      retryGoal: string | null;
      retryMode: CloudCodeTurnMode;
    };

/**
 * Terminal entries and agent turns are two independent histories of the same
 * session, so interleaving by timestamp keeps each block where it happened
 * rather than pinning either one to the end of the transcript.
 */
/** A task, its steps and its reply carry one timestamp, so rank breaks the tie. */
const KIND_RANK: Record<CodeTranscriptItem['kind'], number> = {
  commands: 0,
  task: 1,
  steps: 2,
  reply: 3,
};

export function buildCodeTranscript(
  entries: CloudCodeTerminalEntry[],
  turns: CodeTurnRecord[],
): CodeTranscriptItem[] {
  const items: CodeTranscriptItem[] = [];

  for (const entry of entries) {
    items.push({ kind: 'commands', id: entry.id, at: entry.startedAt, entries: [entry] });
  }

  for (const turn of turns) {
    items.push({
      kind: 'task',
      id: `${turn.id}-task`,
      at: turn.at,
      text: turn.goal,
      mode: turn.mode,
    });
    if (turn.steps.length > 0) {
      items.push({
        kind: 'steps',
        id: `${turn.id}-steps`,
        at: turn.at,
        steps: turn.steps,
        ...(turn.turnId ? { turnId: turn.turnId } : {}),
        ...(turn.endedAt ? { startedAt: turn.at, endedAt: turn.endedAt } : {}),
      });
    }
    if (!turn.stopReason) continue;
    const text = [turn.finalMessage, turn.errorMessage].filter(Boolean).join('\n\n');
    items.push({
      kind: 'reply',
      id: `${turn.id}-reply`,
      at: turn.at,
      text,
      stopReason: turn.stopReason,
      retryGoal: turn.retryable ? turn.goal : null,
      retryMode: turn.mode,
    });
  }

  items.sort((a, b) => {
    const byTime = a.at.localeCompare(b.at);
    if (byTime !== 0) return byTime;
    const byKind = KIND_RANK[a.kind] - KIND_RANK[b.kind];
    if (byKind !== 0) return byKind;
    return a.id.localeCompare(b.id);
  });

  const grouped: CodeTranscriptItem[] = [];
  for (const item of items) {
    const previous = grouped[grouped.length - 1];
    if (item.kind === 'commands' && previous?.kind === 'commands') {
      previous.entries = [...previous.entries, ...item.entries];
      continue;
    }
    grouped.push(item.kind === 'commands' ? { ...item, entries: [...item.entries] } : item);
  }

  return grouped;
}
