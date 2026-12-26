import {
  FEEDBACK_REPORT_QUEUE_MAX,
  feedbackWaitUntil,
  isFeedbackWaitOver,
  keptReportSince,
  type FeedbackReportBody,
} from '@agiworkforce/cloud-contracts';
import * as vscode from 'vscode';
import { getAccountToken, resolveAccountSessionOwner } from '../../utils/api';
import { submitFeedback, type FeedbackOutcome } from './submitFeedback';

const QUEUE_KEY = 'agiWorkforce.feedbackQueue';
const DEFAULT_PAUSE_MS = 10 * 60 * 1000;

export interface QueuedReport {
  /** The account session that wrote it, or null for one written signed out. */
  ownerId: string | null;
  body: FeedbackReportBody;
  /** Why and when the server did not accept it. It is not sent again as it is. */
  refused?: { reason: string; at: string };
  /** An attempt got no answer, so the team may already have it. */
  unconfirmed?: true;
}

export type QueuedOutcome = FeedbackOutcome & { kept: boolean };

const isTime = (value: unknown): boolean =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value));

function isQueuedReport(value: unknown): value is QueuedReport {
  const report = value as Partial<QueuedReport> | null;
  return (
    (report?.ownerId === null || typeof report?.ownerId === 'string') &&
    typeof report.body?.report_id === 'string' &&
    isTime(report.body.occurred_at) &&
    (report.refused === undefined || isTime(report.refused.at))
  );
}

/**
 * The account session a request would go out under. The token is read first
 * because that is what adopts the CLI's sign-in, which is not named before.
 */
export async function currentSession(secrets: vscode.SecretStorage): Promise<string | undefined> {
  const token = await getAccountToken(secrets);
  return token === undefined || token === '' ? undefined : resolveAccountSessionOwner(secrets);
}

/**
 * Reports that have not reached AGI Cloud. Each is written down before the first
 * attempt and is sent by itself only under the account session that wrote it.
 */
export class FeedbackQueue {
  private _pausedUntil = 0;
  private _turn: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly _secrets: vscode.SecretStorage,
    private readonly _state: vscode.Memento,
  ) {}

  private _read(): QueuedReport[] {
    const stored = this._state.get<unknown>(QUEUE_KEY);
    return Array.isArray(stored) ? stored.filter(isQueuedReport) : [];
  }

  /**
   * Erases damaged records and reports whose days are over, and counts the latter for the person
   * to be told. Nothing else would write the list again while it only holds such reports.
   */
  async expire(now: number = Date.now()): Promise<number> {
    if (this._state.get<unknown>(QUEUE_KEY) === undefined) return 0;
    const reports = this._read();
    const kept = reports.flatMap((report): QueuedReport[] => {
      const { body, refused } = report;
      const since = keptReportSince(refused?.at ?? body.occurred_at, now);
      if (since === null) return [];
      return [
        refused === undefined
          ? { ...report, body: { ...body, occurred_at: since } }
          : { ...report, refused: { ...refused, at: since } },
      ];
    });
    await this._write(kept);
    return reports.length - kept.length;
  }

  private async _write(reports: QueuedReport[]): Promise<void> {
    await this._state.update(QUEUE_KEY, reports.length === 0 ? undefined : reports);
  }

  get isEmpty(): boolean {
    return this._read().length === 0;
  }

  /** One request at a time, so a report is never sent by two callers at once. */
  private _inTurn<T>(task: () => Promise<T>): Promise<T> {
    const run = this._turn.then(task);
    this._turn = run.catch(() => undefined);
    return run;
  }

  private async _store(report: QueuedReport): Promise<'kept' | 'full' | 'unsaved'> {
    const reports = this._read().filter(({ body }) => body.report_id !== report.body.report_id);
    if (reports.length >= FEEDBACK_REPORT_QUEUE_MAX) return 'full';
    try {
      await this._write([...reports, report]);
      return 'kept';
    } catch {
      return 'unsaved';
    }
  }

  private async _send(report: QueuedReport, wordsAreDrafted: boolean): Promise<FeedbackOutcome> {
    const ownerId = await currentSession(this._secrets);
    if (ownerId === undefined || ownerId !== report.ownerId) return { status: 'signed-out' };
    const outcome = await submitFeedback(this._secrets, report.body);
    if (outcome.status === 'rate-limited') {
      this._pausedUntil = feedbackWaitUntil(outcome.retryAfterMs ?? DEFAULT_PAUSE_MS, Date.now());
    }
    // One that could not be crossed off is sent again under the same id, which stores it once.
    await this._settle(report.body.report_id, outcome, wordsAreDrafted).catch((error: unknown) => {
      console.warn('What became of kept feedback could not be written down:', error);
    });
    return outcome;
  }

  /** A refused report stays for its author, unless its words are still in the draft. */
  private async _settle(
    reportId: string,
    outcome: FeedbackOutcome,
    wordsAreDrafted: boolean,
  ): Promise<void> {
    if (outcome.status === 'sent' || (outcome.status === 'refused' && wordsAreDrafted)) {
      await this.remove(reportId);
    } else if (outcome.status === 'refused') {
      const { reason } = outcome;
      await this._mark(reportId, { refused: { reason, at: new Date().toISOString() } });
    } else if (outcome.status === 'failed' && outcome.unconfirmed) {
      await this._mark(reportId, { unconfirmed: true });
    }
  }

  private async _mark(reportId: string, mark: Partial<QueuedReport>): Promise<void> {
    await this._write(
      this._read().map((report) =>
        report.body.report_id === reportId ? { ...report, ...mark } : report,
      ),
    );
  }

  /** Writes the report down, then tries to send it. */
  async submit(
    body: FeedbackReportBody,
    wordsAreDrafted: boolean,
  ): Promise<QueuedOutcome | { status: 'full' }> {
    const ownerId = (await currentSession(this._secrets)) ?? null;
    const report: QueuedReport = { ownerId, body };
    const stored = await this._store(report);
    const outcome = await this._inTurn(() => this._send(report, wordsAreDrafted));
    if (stored === 'full' && outcome.status !== 'sent' && outcome.status !== 'refused') {
      return { status: 'full' };
    }
    return { ...outcome, kept: stored === 'kept' };
  }

  async remove(reportId: string): Promise<void> {
    await this._write(this._read().filter((report) => report.body.report_id !== reportId));
  }

  /**
   * Sends what the signed-in session wrote, oldest first, until one cannot go.
   * Returns the last outcome, or undefined when there was nothing to send.
   */
  flush(options: { now?: boolean } = {}): Promise<FeedbackOutcome | undefined> {
    return this._inTurn(async () => {
      if (options.now !== true && !isFeedbackWaitOver(this._pausedUntil, Date.now())) {
        return undefined;
      }
      const ownerId = await currentSession(this._secrets);
      if (ownerId === undefined) return undefined;
      let last: FeedbackOutcome | undefined;
      for (const report of this._read()) {
        if (report.ownerId !== ownerId || report.refused !== undefined) continue;
        last = await this._send(report, false);
        if (last.status !== 'sent' && last.status !== 'refused') break;
      }
      return last;
    });
  }

  /** Reports written signed out or under another sign-in than the current one. */
  async unclaimed(): Promise<QueuedReport[]> {
    const ownerId = await currentSession(this._secrets);
    if (ownerId === undefined) return [];
    return this._read().filter((report) => report.ownerId !== ownerId);
  }

  /** What the signed-in session wrote and the server did not accept. */
  async refused(): Promise<QueuedReport[]> {
    const ownerId = await currentSession(this._secrets);
    return this._read().filter(
      (report) => report.ownerId === ownerId && report.refused !== undefined,
    );
  }

  /**
   * How many reports go when the person signs out. An ended editor session cannot be matched to
   * an account, so every report written signed in counts as the leaving account's.
   */
  get signedInCount(): number {
    return this._read().filter((report) => report.ownerId !== null).length;
  }

  async eraseSignedIn(): Promise<void> {
    await this._write(this._read().filter((report) => report.ownerId === null));
  }

  /** The person chose to send those from the account that is signed in now. */
  async claim(which: 'signed-out' | 'all'): Promise<void> {
    const ownerId = await currentSession(this._secrets);
    if (ownerId === undefined) return;
    await this._write(
      this._read().map((report) => {
        if (report.ownerId === ownerId || (report.ownerId !== null && which !== 'all')) {
          return report;
        }
        const { refused: _refused, ...again } = report;
        return { ...again, ownerId };
      }),
    );
  }

  async discardUnclaimed(): Promise<void> {
    const ownerId = await currentSession(this._secrets);
    if (ownerId === undefined) return;
    await this._write(this._read().filter((report) => report.ownerId === ownerId));
  }
}
