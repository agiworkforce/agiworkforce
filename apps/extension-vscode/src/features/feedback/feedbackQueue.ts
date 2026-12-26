import {
  FEEDBACK_REPORT_MAX_AGE_DAYS,
  FEEDBACK_REPORT_QUEUE_MAX,
  type FeedbackReportBody,
} from '@agiworkforce/cloud-contracts';
import * as vscode from 'vscode';
import { getAccountToken, resolveAccountSessionOwner } from '../../utils/api';
import { submitFeedback, type FeedbackOutcome } from './submitFeedback';

const QUEUE_KEY = 'agiWorkforce.feedbackQueue';
const MAX_AGE_MS = FEEDBACK_REPORT_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
const DEFAULT_PAUSE_MS = 10 * 60 * 1000;

interface QueuedReport {
  /** The account session that wrote it, or null for one written signed out. */
  ownerId: string | null;
  body: FeedbackReportBody;
}

export type QueuedOutcome = FeedbackOutcome & { kept: boolean };

function isQueuedReport(value: unknown): value is QueuedReport {
  const report = value as Partial<QueuedReport> | null;
  return (
    (report?.ownerId === null || typeof report?.ownerId === 'string') &&
    typeof report.body?.report_id === 'string' &&
    Date.now() - Date.parse(report.body.occurred_at) < MAX_AGE_MS
  );
}

/**
 * The account session a request would go out under. The token is read first
 * because that is what adopts the CLI's sign-in, which is not named before.
 */
async function currentSession(secrets: vscode.SecretStorage): Promise<string | undefined> {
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
    const reports = this._read();
    if (reports.length >= FEEDBACK_REPORT_QUEUE_MAX) return 'full';
    try {
      await this._write([...reports, report]);
      return 'kept';
    } catch {
      return 'unsaved';
    }
  }

  private async _send(report: QueuedReport): Promise<FeedbackOutcome> {
    const ownerId = await currentSession(this._secrets);
    if (ownerId === undefined || ownerId !== report.ownerId) return { status: 'signed-out' };
    const outcome = await submitFeedback(this._secrets, report.body);
    if (outcome.status === 'rate-limited') {
      this._pausedUntil = Date.now() + (outcome.retryAfterMs ?? DEFAULT_PAUSE_MS);
    }
    if (outcome.status === 'sent' || outcome.status === 'refused') {
      // One that could not be crossed off is sent again under the same id, which stores it once.
      await this._remove(report.body.report_id).catch((error: unknown) => {
        console.warn('Feedback that was sent could not be crossed off:', error);
      });
    }
    return outcome;
  }

  /** Writes the report down, then tries to send it. */
  async submit(body: FeedbackReportBody): Promise<QueuedOutcome | { status: 'full' }> {
    const ownerId = (await currentSession(this._secrets)) ?? null;
    const report: QueuedReport = { ownerId, body };
    const stored = await this._store(report);
    const outcome = await this._inTurn(() => this._send(report));
    if (stored === 'full' && outcome.status !== 'sent' && outcome.status !== 'refused') {
      return { status: 'full' };
    }
    return { ...outcome, kept: stored === 'kept' };
  }

  private async _remove(reportId: string): Promise<void> {
    await this._write(this._read().filter((report) => report.body.report_id !== reportId));
  }

  /**
   * Sends what the signed-in session wrote, oldest first, until one cannot go.
   * Returns the last outcome, or undefined when there was nothing to send.
   */
  flush(options: { now?: boolean } = {}): Promise<FeedbackOutcome | undefined> {
    return this._inTurn(async () => {
      if (options.now !== true && Date.now() < this._pausedUntil) return undefined;
      const ownerId = await currentSession(this._secrets);
      if (ownerId === undefined) return undefined;
      let last: FeedbackOutcome | undefined;
      for (const report of this._read().filter((entry) => entry.ownerId === ownerId)) {
        last = await this._send(report);
        if (last.status !== 'sent' && last.status !== 'refused') break;
      }
      return last;
    });
  }

  /** How many reports were written signed out or under another sign-in than the current one. */
  async unclaimed(): Promise<number> {
    const ownerId = await currentSession(this._secrets);
    if (ownerId === undefined) return 0;
    return this._read().filter((report) => report.ownerId !== ownerId).length;
  }

  /** The person chose to send those from the account that is signed in now. */
  async claim(which: 'signed-out' | 'all'): Promise<void> {
    const ownerId = await currentSession(this._secrets);
    if (ownerId === undefined) return;
    await this._write(
      this._read().map((report) =>
        report.ownerId === null || which === 'all' ? { ...report, ownerId } : report,
      ),
    );
  }

  async discardUnclaimed(): Promise<void> {
    const ownerId = await currentSession(this._secrets);
    if (ownerId === undefined) return;
    await this._write(this._read().filter((report) => report.ownerId === ownerId));
  }
}
