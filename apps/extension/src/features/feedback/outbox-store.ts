import {
  FEEDBACK_REPORT_QUEUE_MAX,
  keptReportSince,
  type FeedbackReportBody,
} from '@agiworkforce/cloud-contracts';

export const FEEDBACK_OUTBOX_KEY = 'agi_feedback_outbox';

const WRITE_LOCK = 'agi-feedback-outbox-write';

/**
 * Who wrote a report. A report is never sent as anyone else: one written signed
 * out goes without an account, and one whose sign-in could not be read (the
 * browser was offline) takes the first answer that can be, because nobody can
 * change accounts while offline.
 */
export type ReportOwner =
  { kind: 'account'; accountId: string } | { kind: 'signed-out' } | { kind: 'unread' };

export interface OutboxReport {
  owner: ReportOwner;
  body: FeedbackReportBody;
  /** When the server did not accept it. It goes again only when its author says so. */
  refusedAt?: string;
  /** An attempt got no answer, so the team may already have it. */
  unconfirmed?: true;
}

/** A report that was too old to send any more. Its words are gone; its author is told once. */
export interface ExpiredReport {
  owner: ReportOwner;
  writtenAt: string;
}

export interface Outbox {
  /** Set by the hourly limit or an outage; nothing is retried by itself before it. */
  retryAt: number;
  reports: OutboxReport[];
  expired: ExpiredReport[];
}

const turns = new Map<string, Promise<unknown>>();

/** The settings page and the worker share one outbox, so each change holds a lock both can see. */
export async function inTurn<T>(name: string, task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (locks?.request) return (await locks.request(name, task)) as T;
  const run = (turns.get(name) ?? Promise.resolve()).then(task);
  turns.set(
    name,
    run.catch(() => undefined),
  );
  return run;
}

function isOwner(value: unknown): value is ReportOwner {
  const owner = value as Partial<{ kind: string; accountId: unknown }> | null | undefined;
  return (
    owner?.kind === 'signed-out' ||
    owner?.kind === 'unread' ||
    (owner?.kind === 'account' && typeof owner.accountId === 'string')
  );
}

const isTime = (value: unknown): value is string =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value));

function isOutboxReport(value: unknown): value is OutboxReport {
  const report = value as Partial<OutboxReport> | null;
  return (
    isOwner(report?.owner) &&
    typeof report?.body?.report_id === 'string' &&
    isTime(report.body.occurred_at) &&
    (report.refusedAt === undefined || isTime(report.refusedAt))
  );
}

function isExpiredReport(value: unknown): value is ExpiredReport {
  const report = value as Partial<ExpiredReport> | null;
  return isOwner(report?.owner) && isTime(report?.writtenAt);
}

/**
 * Damaged records are left out and reports whose time is up are ended; both are
 * written down with the next change. A read that fails throws: taken for an empty
 * outbox, it would have the next write erase every report.
 */
export async function readOutbox(): Promise<Outbox> {
  const stored = (await chrome.storage.local.get([FEEDBACK_OUTBOX_KEY]))[FEEDBACK_OUTBOX_KEY] as
    Partial<Outbox> | undefined;
  const now = Date.now();
  const reports: OutboxReport[] = [];
  const expired = Array.isArray(stored?.expired) ? stored.expired.filter(isExpiredReport) : [];
  for (const report of Array.isArray(stored?.reports)
    ? stored.reports.filter(isOutboxReport)
    : []) {
    const { owner, body, refusedAt } = report;
    const since = keptReportSince(refusedAt ?? body.occurred_at, now);
    if (since === null) expired.push({ owner, writtenAt: body.occurred_at });
    else if (refusedAt) reports.push({ ...report, refusedAt: since });
    else reports.push({ ...report, body: { ...body, occurred_at: since } });
  }
  return {
    retryAt: typeof stored?.retryAt === 'number' ? stored.retryAt : 0,
    reports,
    expired: expired.slice(-FEEDBACK_REPORT_QUEUE_MAX),
  };
}

export function changeOutbox(change: (outbox: Outbox) => Outbox): Promise<Outbox> {
  return inTurn(WRITE_LOCK, async () => {
    const next = change(await readOutbox());
    if (next.reports.length > 0 || next.expired.length > 0)
      await chrome.storage.local.set({ [FEEDBACK_OUTBOX_KEY]: next });
    else await chrome.storage.local.remove(FEEDBACK_OUTBOX_KEY);
    return next;
  });
}

/**
 * The person logged out, so what their account had not sent goes with it. With the account
 * unknown everything written signed in goes, because nobody could tell whose is left.
 */
export async function eraseReportsOfAccount(accountId: string | null): Promise<void> {
  const stays = ({ owner }: { owner: ReportOwner }): boolean =>
    owner.kind === 'signed-out' ||
    (owner.kind === 'account' && accountId !== null && owner.accountId !== accountId);
  await changeOutbox((outbox) => ({
    ...outbox,
    reports: outbox.reports.filter(stays),
    expired: outbox.expired.filter(stays),
  }));
}
