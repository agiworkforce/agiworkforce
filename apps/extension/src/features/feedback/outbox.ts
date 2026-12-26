import {
  FEEDBACK_PATH,
  FEEDBACK_REPORT_MAX_AGE_DAYS,
  FEEDBACK_REPORT_QUEUE_MAX,
  type FeedbackReportBody,
} from '@agiworkforce/cloud-contracts';

import { platformRequestHeaders } from '../../platformHeaders';
import { syncHostSessionCookieState } from '../cloud-bridge/clerkAuth';
import { readCloudRefusal } from '../cloud-bridge/cloudRefusal';
import {
  FREE_TRIAL_GATEWAY,
  getManagedCloudAuthContextOrThrow,
  type ManagedCloudAuthContext,
} from '../cloud-bridge/freeTrialClient';

export const FEEDBACK_OUTBOX_KEY = 'agi_feedback_outbox';
export const FEEDBACK_OUTBOX_ALARM = 'agi-feedback-outbox';

const RETRY_PERIOD_MINUTES = 10;
const DEFAULT_PAUSE_MS = RETRY_PERIOD_MINUTES * 60_000;
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_AGE_MS = FEEDBACK_REPORT_MAX_AGE_DAYS * 24 * 60 * 60_000;
const WRITE_LOCK = 'agi-feedback-outbox-write';
const SEND_LOCK = 'agi-feedback-outbox-send';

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
}

interface Outbox {
  /** Set by the hourly limit or an outage; nothing is retried by itself before it. */
  retryAt: number;
  reports: OutboxReport[];
}

export type ReportDelivery =
  | { kind: 'sent' }
  /** Kept in this browser; it goes out by itself. */
  | { kind: 'queued' }
  | { kind: 'rate-limited'; kept: boolean }
  /** The server will never take this report as it is. */
  | { kind: 'refused' }
  | { kind: 'not-sent'; reason: 'queue-full' | 'storage' };

type Session =
  | { status: 'signed-in'; context: ManagedCloudAuthContext }
  | { status: 'signed-out' }
  | { status: 'unreadable' };

type SendOutcome =
  { kind: 'sent' | 'refused' | 'later' } | { kind: 'rate-limited' | 'outage'; pauseMs: number };

const turns = new Map<string, Promise<unknown>>();

/** The settings page and the worker share one outbox, so each change holds a lock both can see. */
async function inTurn<T>(name: string, task: () => Promise<T>): Promise<T> {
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

function isOutboxReport(value: unknown): value is OutboxReport {
  const report = value as Partial<OutboxReport> | null;
  return (
    isOwner(report?.owner) &&
    typeof report?.body?.report_id === 'string' &&
    Date.now() - Date.parse(report.body.occurred_at) < MAX_AGE_MS
  );
}

/**
 * Damaged records and reports too old to describe the extension are left out, and
 * go with the next write. A read that fails throws: taken for an empty outbox, it
 * would have the next write erase every report.
 */
async function readOutbox(): Promise<Outbox> {
  const stored = (await chrome.storage.local.get([FEEDBACK_OUTBOX_KEY]))[FEEDBACK_OUTBOX_KEY] as
    Partial<Outbox> | undefined;
  return {
    retryAt: typeof stored?.retryAt === 'number' ? stored.retryAt : 0,
    reports: Array.isArray(stored?.reports) ? stored.reports.filter(isOutboxReport) : [],
  };
}

function changeOutbox(change: (outbox: Outbox) => Outbox): Promise<Outbox> {
  return inTurn(WRITE_LOCK, async () => {
    const next = change(await readOutbox());
    if (next.reports.length > 0) await chrome.storage.local.set({ [FEEDBACK_OUTBOX_KEY]: next });
    else await chrome.storage.local.remove(FEEDBACK_OUTBOX_KEY);
    return next;
  });
}

/** The alarm wakes the worker only while something is waiting. */
async function settleAlarm(): Promise<void> {
  if ((await readOutbox()).reports.length === 0) {
    await chrome.alarms.clear(FEEDBACK_OUTBOX_ALARM);
    return;
  }
  if (await chrome.alarms.get(FEEDBACK_OUTBOX_ALARM)) return;
  await chrome.alarms.create(FEEDBACK_OUTBOX_ALARM, { periodInMinutes: RETRY_PERIOD_MINUTES });
}

async function readSession(): Promise<Session> {
  try {
    const context = await getManagedCloudAuthContextOrThrow();
    return context ? { status: 'signed-in', context } : { status: 'signed-out' };
  } catch {
    return { status: 'unreadable' };
  }
}

function ownerOf(session: Session): ReportOwner {
  if (session.status === 'unreadable') return { kind: 'unread' };
  return session.status === 'signed-in'
    ? { kind: 'account', accountId: session.context.owner.accountId }
    : { kind: 'signed-out' };
}

function mayGo(owner: ReportOwner, session: Session): boolean {
  if (session.status === 'unreadable') return false;
  if (owner.kind === 'unread') return true;
  return owner.kind === 'account'
    ? session.status === 'signed-in' && session.context.owner.accountId === owner.accountId
    : session.status === 'signed-out';
}

/** Headers that say who is asking, or null while the request could reach the wrong account. */
async function identityHeaders(
  session: Session,
  fetchImpl: typeof fetch,
): Promise<Record<string, string> | null> {
  if (session.status === 'signed-in') return { Authorization: `Bearer ${session.context.token}` };
  // A request without a token carries the site's cookies, and a web session there would put
  // that account's name on a report written signed out.
  if ((await syncHostSessionCookieState()) !== 'absent') return null;
  const response = await fetchImpl(`${FREE_TRIAL_GATEWAY}/api/csrf`, {
    credentials: 'include',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const token = response.ok ? ((await response.json()) as { token?: unknown }).token : undefined;
  return typeof token === 'string' && token ? { 'x-csrf-token': token } : null;
}

async function send(
  report: OutboxReport,
  session: Session,
  fetchImpl: typeof fetch,
): Promise<SendOutcome> {
  if (!mayGo(report.owner, session)) return { kind: 'later' };
  try {
    const identity = await identityHeaders(session, fetchImpl);
    if (!identity) return { kind: 'later' };
    const response = await fetchImpl(`${FREE_TRIAL_GATEWAY}${FEEDBACK_PATH}`, {
      method: 'POST',
      credentials: session.status === 'signed-in' ? 'omit' : 'include',
      headers: {
        ...identity,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...platformRequestHeaders(),
      },
      // A signed-out report has no author, so the server refuses to put a cookie's account on it.
      body: JSON.stringify(
        session.status === 'signed-in' ? report.body : { ...report.body, written_by: null },
      ),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.ok) return { kind: 'sent' };
    const refusal = await readCloudRefusal(response);
    if (refusal.kind === 'invalid' || response.status === 413) return { kind: 'refused' };
    const pauseMs =
      refusal.retryAfterSeconds === undefined ? DEFAULT_PAUSE_MS : refusal.retryAfterSeconds * 1000;
    if (refusal.kind === 'rate_limited') return { kind: 'rate-limited', pauseMs };
    return response.status >= 500 ? { kind: 'outage', pauseMs } : { kind: 'later' };
  } catch {
    return { kind: 'later' };
  }
}

/** Sends one report and records what became of it. Runs while the send lock is held. */
async function deliver(
  report: OutboxReport,
  session: Session,
  fetchImpl: typeof fetch,
): Promise<SendOutcome['kind']> {
  const outcome = await send(report, session, fetchImpl);
  const settle = (outbox: Outbox): Outbox => {
    if ('pauseMs' in outcome) return { ...outbox, retryAt: Date.now() + outcome.pauseMs };
    if (outcome.kind === 'later') return outbox;
    return {
      ...outbox,
      reports: outbox.reports.filter((entry) => entry.body.report_id !== report.body.report_id),
    };
  };
  // A report that could not be crossed off is sent again under the same id, which stores it once.
  await changeOutbox(settle).catch((error: unknown) => {
    console.warn('[Feedback] The outbox could not be updated:', error);
  });
  return outcome.kind;
}

async function enqueue(report: OutboxReport): Promise<'kept' | 'queue-full' | 'storage'> {
  try {
    const { reports } = await changeOutbox((outbox) =>
      outbox.reports.length >= FEEDBACK_REPORT_QUEUE_MAX
        ? outbox
        : { ...outbox, reports: [...outbox.reports, report] },
    );
    return reports.includes(report) ? 'kept' : 'queue-full';
  } catch {
    return 'storage';
  }
}

async function isGone(reportId: string): Promise<boolean> {
  try {
    return !(await readOutbox()).reports.some((report) => report.body.report_id === reportId);
  } catch {
    return false;
  }
}

/** Writes the report down, then tries to send it. */
export async function submitReport(
  body: FeedbackReportBody,
  fetchImpl: typeof fetch = fetch,
): Promise<ReportDelivery> {
  const session = await readSession();
  const report: OutboxReport = { owner: ownerOf(session), body };
  const stored = await enqueue(report);
  const outcome = await inTurn(SEND_LOCK, async () => {
    // The worker may have sent it between the two locks.
    if (stored === 'kept' && (await isGone(body.report_id))) return 'sent';
    return deliver(report, session, fetchImpl);
  });
  if (stored === 'kept') {
    await settleAlarm().catch((error: unknown) => {
      console.warn('[Feedback] The retry alarm could not be set:', error);
    });
  }
  if (outcome === 'sent' || outcome === 'refused') return { kind: outcome };
  if (outcome === 'rate-limited') return { kind: 'rate-limited', kept: stored === 'kept' };
  return stored === 'kept' ? { kind: 'queued' } : { kind: 'not-sent', reason: stored };
}

export interface FlushOptions {
  /** The person asked for it, so a pause is not waited out. */
  now?: boolean;
  fetchImpl?: typeof fetch;
}

/** Sends what is waiting for whoever is signed in, oldest first, until one cannot go. */
export async function flushFeedbackOutbox(options: FlushOptions = {}): Promise<void> {
  const stored = await chrome.storage.local.get([FEEDBACK_OUTBOX_KEY]);
  if (stored[FEEDBACK_OUTBOX_KEY] === undefined) return;
  await inTurn(SEND_LOCK, async () => {
    const session = await readSession();
    const { retryAt, reports } = await changeOutbox((outbox) => ({
      ...outbox,
      reports: outbox.reports.map((report) =>
        report.owner.kind === 'unread' ? { ...report, owner: ownerOf(session) } : report,
      ),
    }));
    if (options.now || retryAt <= Date.now()) {
      for (const report of reports.filter(({ owner }) => mayGo(owner, session))) {
        const outcome = await deliver(report, session, options.fetchImpl ?? fetch);
        if (outcome !== 'sent' && outcome !== 'refused') break;
      }
    }
    await settleAlarm();
  });
}

export interface WaitingReports {
  /** Reports that go out by themselves for whoever is signed in now. */
  sending: number;
  /** Reports written signed out, which wait while an account is signed in. */
  signedOut: number;
}

export async function waitingReports(): Promise<WaitingReports> {
  const { reports } = await readOutbox();
  if (reports.length === 0) return { sending: 0, signedOut: 0 };
  const session = await readSession();
  const signedOut =
    session.status === 'signed-in'
      ? reports.filter(({ owner }) => owner.kind === 'signed-out').length
      : 0;
  const sending =
    session.status === 'unreadable'
      ? reports.length
      : reports.filter(({ owner }) => mayGo(owner, session)).length;
  return { sending, signedOut };
}

/** The person chose to put their account on the reports they wrote signed out. */
export async function sendSignedOutReportsFromAccount(
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const session = await readSession();
  if (session.status !== 'signed-in') return;
  const owner = ownerOf(session);
  await changeOutbox((outbox) => ({
    ...outbox,
    reports: outbox.reports.map((report) =>
      report.owner.kind === 'signed-out' ? { ...report, owner } : report,
    ),
  }));
  await flushFeedbackOutbox({ now: true, fetchImpl });
}
