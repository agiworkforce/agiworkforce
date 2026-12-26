import {
  FEEDBACK_PATH,
  FEEDBACK_REPORT_QUEUE_MAX,
  feedbackAnswer,
  feedbackWaitUntil,
  isFeedbackWaitOver,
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
import {
  FEEDBACK_OUTBOX_KEY,
  changeOutbox,
  inTurn,
  readOutbox,
  type OutboxReport,
  type ReportOwner,
} from './outbox-store';

export const FEEDBACK_OUTBOX_ALARM = 'agi-feedback-outbox';

const RETRY_PERIOD_MINUTES = 10;
const DEFAULT_PAUSE_MS = RETRY_PERIOD_MINUTES * 60_000;
const REQUEST_TIMEOUT_MS = 20_000;
const SEND_LOCK = 'agi-feedback-outbox-send';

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
  | { kind: 'sent' | 'refused' | 'later' | 'unconfirmed' }
  | { kind: 'rate-limited'; pauseMs: number }
  | { kind: 'outage'; pauseMs: number };

/** The alarm wakes the worker only while something is waiting. */
async function settleAlarm(): Promise<void> {
  if ((await readOutbox()).reports.every((report) => report.refusedAt)) {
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

async function post(
  { body }: OutboxReport,
  session: Session,
  identity: Record<string, string>,
  fetchImpl: typeof fetch,
): Promise<SendOutcome> {
  const signedIn = session.status === 'signed-in';
  const response = await fetchImpl(`${FREE_TRIAL_GATEWAY}${FEEDBACK_PATH}`, {
    method: 'POST',
    credentials: signedIn ? 'omit' : 'include',
    headers: {
      ...identity,
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...platformRequestHeaders(),
    },
    // A signed-out report has no author, so the server refuses to put a cookie's account on it.
    body: JSON.stringify(signedIn ? body : { ...body, written_by: null }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const { status } = response;
  if (response.ok) {
    const answer = feedbackAnswer(status, await response.json().catch(() => null));
    return { kind: answer === 'stored' ? 'sent' : 'unconfirmed' };
  }
  const answer = feedbackAnswer(status, null);
  if (answer === 'refused') return { kind: 'refused' };
  const { retryAfterSeconds } = await readCloudRefusal(response);
  const pauseMs = retryAfterSeconds === undefined ? DEFAULT_PAUSE_MS : retryAfterSeconds * 1000;
  if (status === 429) return { kind: 'rate-limited', pauseMs };
  return answer === 'unconfirmed' ? { kind: 'outage', pauseMs } : { kind: 'later' };
}

async function send(
  report: OutboxReport,
  session: Session,
  fetchImpl: typeof fetch,
): Promise<SendOutcome> {
  if (!mayGo(report.owner, session)) return { kind: 'later' };
  const identity = await identityHeaders(session, fetchImpl).catch(() => null);
  if (!identity) return { kind: 'later' };
  return post(report, session, identity, fetchImpl).catch(() => ({ kind: 'unconfirmed' }));
}

/**
 * Sends one report and records what became of it. Runs while the send lock is held. A refused
 * one is given back to the form that shows its words, or else stays here for its author.
 */
async function deliver(
  report: OutboxReport,
  session: Session,
  fetchImpl: typeof fetch,
  formShowsWords: boolean,
): Promise<SendOutcome['kind']> {
  const outcome = await send(report, session, fetchImpl);
  const isDone = outcome.kind === 'sent' || (outcome.kind === 'refused' && formShowsWords);
  await changeOutbox((outbox) => ({
    ...outbox,
    ...('pauseMs' in outcome ? { retryAt: feedbackWaitUntil(outcome.pauseMs, Date.now()) } : {}),
    reports: outbox.reports.flatMap((entry): OutboxReport[] => {
      if (entry.body.report_id !== report.body.report_id) return [entry];
      if (isDone) return [];
      if (outcome.kind === 'refused') return [{ ...entry, refusedAt: new Date().toISOString() }];
      return outcome.kind === 'unconfirmed' || outcome.kind === 'outage'
        ? [{ ...entry, unconfirmed: true }]
        : [entry];
    }),
  })).catch((error: unknown) => {
    // A report that could not be crossed off is sent again under the same id, which stores it once.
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
    return deliver(report, session, fetchImpl, true);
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
    if (options.now || isFeedbackWaitOver(retryAt, Date.now())) {
      for (const report of reports) {
        if (report.refusedAt || !mayGo(report.owner, session)) continue;
        const outcome = await deliver(report, session, options.fetchImpl ?? fetch, false);
        if (outcome !== 'sent' && outcome !== 'refused') break;
      }
    }
    await settleAlarm();
  });
}

/** The note about an expired report holds a date and no words, so only another account's is held back. */
function mayBeTold(owner: ReportOwner, session: Session): boolean {
  return owner.kind !== 'account' || mayGo(owner, session);
}

export interface KeptReports {
  /** Reports that go out by themselves for whoever is signed in now. */
  sending: number;
  /** Reports written signed out, which wait while an account is signed in. */
  signedOut: number;
  /** The team may already have one of those, so sending it from the account can make a second. */
  signedOutUnconfirmed: boolean;
  /** Not accepted: its author reads it here and sends it again or deletes it. */
  refused: Array<{ reportId: string; message: string }>;
  /** When each report was written that was too old to be sent any more. */
  expired: string[];
}

export async function keptReports(): Promise<KeptReports> {
  const { reports, expired } = await readOutbox();
  const nothing: KeptReports = {
    sending: 0,
    signedOut: 0,
    signedOutUnconfirmed: false,
    refused: [],
    expired: [],
  };
  if (reports.length === 0 && expired.length === 0) return nothing;
  const session = await readSession();
  const waiting = reports.filter((report) => !report.refusedAt);
  if (session.status === 'unreadable') return { ...nothing, sending: waiting.length };
  const isShown = ({ owner }: OutboxReport): boolean => mayGo(owner, session);
  const signedOut =
    session.status === 'signed-in'
      ? waiting.filter(({ owner }) => owner.kind === 'signed-out')
      : [];
  return {
    sending: waiting.filter(isShown).length,
    signedOut: signedOut.length,
    signedOutUnconfirmed: signedOut.some((report) => report.unconfirmed),
    refused: reports
      .filter((report) => report.refusedAt && isShown(report))
      .map(({ body }) => ({ reportId: body.report_id, message: body.message })),
    expired: expired
      .filter(({ owner }) => mayBeTold(owner, session))
      .map(({ writtenAt }) => writtenAt),
  };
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

/** Its author wants a refused report sent once more, as it is. It stays marked until it has gone. */
export async function sendRefusedReportAgain(
  reportId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  await inTurn(SEND_LOCK, async () => {
    const { reports } = await readOutbox();
    const report = reports.find(({ body }) => body.report_id === reportId);
    if (report) await deliver(report, await readSession(), fetchImpl, false);
  });
}

export async function deleteReport(reportId: string): Promise<void> {
  await changeOutbox((outbox) => ({
    ...outbox,
    reports: outbox.reports.filter((report) => report.body.report_id !== reportId),
  }));
}

/** The person has read that these were too old. Others keep theirs until they are back. */
export async function forgetExpiredReports(): Promise<void> {
  const session = await readSession();
  await changeOutbox((outbox) => ({
    ...outbox,
    expired: outbox.expired.filter(({ owner }) => !mayBeTold(owner, session)),
  }));
}
