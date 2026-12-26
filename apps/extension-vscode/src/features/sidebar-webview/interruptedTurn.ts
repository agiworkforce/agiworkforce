import type { AgentMode } from '@agiworkforce/types';
import type * as vscode from 'vscode';
import { z } from 'zod';

import { Config } from '../../platform/config';

const KEY_PREFIX = 'agiWorkforce.interruptedTurn.';
const MAX_AGE_MS = 60 * 60_000;
const REFRESH_MS = 60_000;
const SURFACE_CLOSE_GRACE_MS = 1_000;

const interruptedTurnSchema = z.object({
  threadId: z.string().min(1),
  at: z.number(),
  /** The limits as last chosen, which can be tighter than the ones the turn began with. */
  agentMode: z.enum(['ask', 'auto', 'plan', 'bypass']),
  editAutomatically: z.boolean(),
  ranInBypass: z.boolean(),
  approvalOpen: z.boolean(),
  continued: z.boolean(),
  disallowedTools: z.array(z.string()).optional(),
});

/** What a window needs to go on with a turn. Never what was written in it. */
export type InterruptedTurn = z.infer<typeof interruptedTurnSchema> & { agentMode: AgentMode };

let windowClosing = false;

/**
 * While a window closes, its chats are disposed and their turns are stopped. That
 * must not read as the person pressing Stop, so from here on the records stay as
 * they are.
 */
export function setWindowClosing(closing: boolean): void {
  windowClosing = closing;
}

function read(
  storage: vscode.Memento | undefined,
  restoreKey: string,
): InterruptedTurn | undefined {
  const saved = interruptedTurnSchema.safeParse(storage?.get(`${KEY_PREFIX}${restoreKey}`));
  return saved.success ? saved.data : undefined;
}

function isRecent(turn: InterruptedTurn): boolean {
  const age = Date.now() - turn.at;
  return Config.continueAfterReload() && age >= 0 && age <= MAX_AGE_MS;
}

export function mayContinue(turn: InterruptedTurn): boolean {
  return (
    isRecent(turn) &&
    !turn.approvalOpen &&
    !turn.continued &&
    !turn.ranInBypass &&
    turn.agentMode !== 'bypass'
  );
}

/** Also true for a turn that must not go on by itself: its chat is still shown, with Retry. */
export function hasRecentCutOffTurn(storage: vscode.Memento, restoreKey: string): boolean {
  const turn = read(storage, restoreKey);
  return turn !== undefined && isRecent(turn);
}

/**
 * The record that a turn runs on one chat surface. It is kept while the turn runs
 * instead of being written when the window goes away, because VS Code does not
 * promise to save what an extension stores while it shuts down.
 */
export class InterruptedTurnRecord {
  private _describe: (() => Omit<InterruptedTurn, 'at'>) | undefined;
  private _timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly _storage: vscode.Memento | undefined,
    private readonly _restoreKey: () => string | undefined,
  ) {}

  begin(describe: () => Omit<InterruptedTurn, 'at'>): void {
    clearInterval(this._timer);
    this._describe = describe;
    this._timer = setInterval(() => this.refresh(), REFRESH_MS);
    this.refresh();
  }

  refresh(): void {
    if (this._describe !== undefined) this._write({ ...this._describe(), at: Date.now() });
  }

  end(): void {
    if (this._describe === undefined) return;
    this._stop();
    this._write(undefined);
  }

  /**
   * For a chat surface that goes away. Its close can arrive before the extension is told
   * that the whole window closes, so the record outlives it for a moment.
   */
  endUnlessWindowCloses(): void {
    if (this._describe === undefined) return;
    this._stop();
    setTimeout(() => {
      if (this._describe === undefined) this._write(undefined);
    }, SURFACE_CLOSE_GRACE_MS);
  }

  private _stop(): void {
    clearInterval(this._timer);
    this._describe = undefined;
  }

  /** Reads the record of the last window and removes it, so it is used once at most. */
  async take(): Promise<InterruptedTurn | undefined> {
    const key = this._restoreKey();
    const turn = key === undefined ? undefined : read(this._storage, key);
    if (key !== undefined) await this._storage?.update(`${KEY_PREFIX}${key}`, undefined);
    return turn;
  }

  private _write(turn: InterruptedTurn | undefined): void {
    const key = this._restoreKey();
    if (key === undefined || windowClosing) return;
    void this._storage?.update(`${KEY_PREFIX}${key}`, turn);
  }
}
