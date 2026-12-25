import type { CodeTranscriptItem } from '@agiworkforce/cloud-contracts';
import type { CloudCodeAgentStep, CloudCodeStepChange } from '@agiworkforce/types';
import { codeTurnFileChanges } from './code-turn-changes';

type ItemOf<Kind extends CodeTranscriptItem['kind']> = Extract<CodeTranscriptItem, { kind: Kind }>;

/** What one turn did, gathered from its items. */
export interface CodeTurnWork {
  id: string;
  turnId: string | null;
  steps: CloudCodeAgentStep[];
  /** The turn's own record of its files, where the source keeps one; else the steps say. */
  files: CloudCodeStepChange[] | null;
  /** Null unless both ends were recorded and stand in order. */
  durationMs: number | null;
  endedAt: string | null;
  /** The step still running, while the turn is. */
  runningStep: number | null;
  /** Files a later turn wrote again, which undoing this turn would lose. */
  laterEdits: string[];
}

export type CodeTranscriptBlock =
  | { kind: 'commands'; item: ItemOf<'commands'> }
  | { kind: 'task'; item: ItemOf<'task'> }
  | { kind: 'work'; work: CodeTurnWork }
  | {
      kind: 'reply';
      item: ItemOf<'reply'>;
      work: CodeTurnWork | null;
      /** The turn's last words, which its changes follow. */
      closesTurn: boolean;
      live: boolean;
    }
  /** The changes of a turn that ended without saying anything. */
  | { kind: 'changes'; work: CodeTurnWork };

export interface CodeTranscriptView {
  blocks: CodeTranscriptBlock[];
  /** What the running turn has done so far, or null when none runs or it has done nothing. */
  live: CodeTurnWork | null;
}

function durationOf(startedAt: string | undefined, endedAt: string | undefined): number | null {
  if (!startedAt || !endedAt) return null;
  const elapsed = Date.parse(endedAt) - Date.parse(startedAt);
  return Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : null;
}

function workOf(items: readonly ItemOf<'steps'>[]): CodeTurnWork | null {
  const [first] = items;
  const last = items.at(-1);
  if (!first || !last) return null;
  const files = items.flatMap((item) => item.files ?? []);
  return {
    id: first.id,
    turnId: last.turnId ?? null,
    steps: items.flatMap((item) => item.steps),
    files: items.some((item) => item.files !== undefined) ? files : null,
    durationMs: durationOf(first.startedAt, last.endedAt),
    endedAt: last.endedAt ?? null,
    runningStep: last.runningStep ?? null,
    laterEdits: [],
  };
}

/** The changes a turn made, as the steps or the turn's own record tell them. */
export function changeStepsOf(work: CodeTurnWork): Pick<CloudCodeAgentStep, 'change'>[] {
  return work.files === null ? work.steps : work.files.map((change) => ({ change }));
}

/** The items of one turn: what the reader sent, then everything up to the next thing they sent. */
function turnsOf(items: readonly CodeTranscriptItem[]): CodeTranscriptItem[][] {
  const turns: CodeTranscriptItem[][] = [];
  for (const item of items) {
    const current = turns.at(-1);
    if (current && item.kind !== 'task') current.push(item);
    else turns.push([item]);
  }
  return turns;
}

function isEnded(turn: readonly CodeTranscriptItem[]): boolean {
  return turn.some((item) => item.kind === 'reply' && item.stopReason !== null);
}

/**
 * The transcript as it is read: each turn's steps folded into one line before
 * its answer, and the steps of a running turn held back for the live line.
 */
export function codeTranscriptView(
  items: readonly CodeTranscriptItem[],
  busy: boolean,
): CodeTranscriptView {
  const turns = turnsOf(items);
  const lastTurn = turns.at(-1);
  const liveTurn = busy && lastTurn && !isEnded(lastTurn) ? lastTurn : null;
  const blocks: CodeTranscriptBlock[] = [];
  const finished: CodeTurnWork[] = [];
  let live: CodeTurnWork | null = null;

  for (const turn of turns) {
    const work = workOf(turn.filter((item) => item.kind === 'steps'));
    const running = turn === liveTurn;
    if (running) live = work;
    else if (work) finished.push(work);
    const lastReply = turn.findLast((item) => item.kind === 'reply');
    let workShown = false;
    for (const item of turn) {
      if (item.kind === 'steps') {
        if (work && !running && !workShown && work.steps.length > 0) {
          blocks.push({ kind: 'work', work });
        }
        workShown = true;
      } else if (item.kind === 'reply') {
        blocks.push({
          kind: 'reply',
          item,
          work: running ? null : work,
          closesTurn: item === lastReply,
          live: running,
        });
      } else if (item.kind === 'task') {
        blocks.push({ kind: 'task', item });
      } else {
        blocks.push({ kind: 'commands', item });
      }
    }
    if (work && !running && !lastReply) blocks.push({ kind: 'changes', work });
  }

  const rewritten = new Set<string>();
  for (const work of finished.reverse()) {
    work.laterEdits = [...rewritten];
    for (const change of codeTurnFileChanges(changeStepsOf(work))) rewritten.add(change.path);
  }
  return { blocks, live };
}
