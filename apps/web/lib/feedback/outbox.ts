'use client';

import {
  FEEDBACK_LONGEST_WAIT_MS,
  feedbackWaitUntil,
  isFeedbackWaitOver,
} from '@agiworkforce/cloud-contracts';
import { clerkSessionEnded } from '@/lib/clerk-session';
import { secureRandomFloat } from '@/lib/secure-random';
import { onPageAccount, pageReaderId } from '@shared/stores/page-account';
import { fitPicture } from './picture';
import { sendReport, type OutgoingReport, type SendOutcome } from './send';
import {
  KEPT_PICTURE_MAX_BYTES,
  UNSENT_REPORT_PREFIX,
  announceUnsentReports,
  keepUnsentReport,
  noteFailedAttempt,
  noteSentWithoutPicture,
  readUnsentReports,
  removeUnsentReport,
  type KeepResult,
  type UnsentReport,
} from './unsent-reports';

const FIRST_WAIT_MS = 30_000;
const SHORTEST_TIMER_MS = 5_000;
const LOCK_NAME = 'agi.feedback-outbox';

/** Doubles with each attempt, spread out so that a server that recovers is not met by everyone. */
export function waitBeforeNextAttempt(
  attempts: number,
  random: number = secureRandomFloat(),
): number {
  const wait = Math.min(FIRST_WAIT_MS * 2 ** Math.max(0, attempts - 1), FEEDBACK_LONGEST_WAIT_MS);
  return Math.round(wait * (0.5 + random / 2));
}

export type RetryableOutcome = Extract<SendOutcome, { kind: 'unreachable' | 'unavailable' }>;

/** Keeps a report that got no answer, or an answer that says to come back, until it can go. */
export async function keepForLater(
  accountId: string | null,
  report: OutgoingReport,
  outcome: RetryableOutcome,
): Promise<KeepResult> {
  let kept = report;
  if (report.screenshot) {
    try {
      kept = {
        ...report,
        screenshot: {
          data_url: await fitPicture(report.screenshot.data_url, KEPT_PICTURE_MAX_BYTES),
        },
      };
    } catch {
      // Too large to keep as it is: the report is kept without it, and the person is told.
    }
  }
  const result = keepUnsentReport(
    accountId,
    kept,
    outcome.kind === 'unreachable' ? 'offline' : 'server',
    Date.now() + waitBeforeNextAttempt(1),
  );
  scheduleNext();
  return result;
}

/**
 * Whose kept reports may go now. A visitor's go only while nobody is signed in, and nothing goes
 * before it is known which of the two it is. The server checks the author again.
 */
function currentAuthor(): { accountId: string | null } | null {
  const accountId = pageReaderId();
  if (accountId !== null) return { accountId };
  return clerkSessionEnded() ? { accountId: null } : null;
}

export type OutboxTrigger = 'timer' | 'connection' | 'person';

function isDue(entry: UnsentReport, trigger: OutboxTrigger, now: number): boolean {
  if (trigger === 'person') return true;
  if (entry.reason === 'refused') return false;
  if (trigger === 'connection' && entry.reason === 'offline') return true;
  return isFeedbackWaitOver(entry.notBefore, now);
}

const sentHere = new Set<string>();

export function wasSentFromOutbox(reportId: string): boolean {
  return sentHere.has(reportId);
}

/** Records what became of one report. False when the others would only meet the same. */
function settleAttempt(entry: UnsentReport, outcome: SendOutcome): boolean {
  const reportId = entry.report.report_id;
  if (outcome.kind === 'sent') {
    sentHere.add(reportId);
    if (entry.report.screenshot && outcome.screenshotStored === false) {
      noteSentWithoutPicture(entry);
    } else {
      removeUnsentReport(reportId);
    }
    return true;
  }
  if (outcome.kind === 'refused') {
    noteFailedAttempt(reportId, 'refused', Date.now());
    return true;
  }
  const asked = outcome.kind === 'limited' ? (outcome.retryAfterMs ?? 0) : 0;
  const wait = Math.max(waitBeforeNextAttempt(entry.attempts + 1), asked);
  noteFailedAttempt(
    reportId,
    outcome.kind === 'unreachable' ? 'offline' : 'server',
    feedbackWaitUntil(wait, Date.now()),
  );
  return false;
}

async function sendDue(trigger: OutboxTrigger): Promise<void> {
  const author = currentAuthor();
  if (!author) return;
  const now = Date.now();
  for (const entry of readUnsentReports(author.accountId, now)) {
    if (!isDue(entry, trigger, now)) continue;
    if (navigator.onLine === false) return;
    if (!settleAttempt(entry, await sendReport(entry.report))) return;
  }
}

/** One tab at a time where the browser can say so. Where it cannot, the report's id is enough. */
async function inOneTab(task: () => Promise<void>): Promise<void> {
  const locks = (navigator as { locks?: LockManager }).locks;
  if (!locks) return task();
  await locks.request(LOCK_NAME, { ifAvailable: true }, async (lock) => {
    if (lock) await task();
  });
}

let sending: Promise<void> | null = null;
let users = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

export function sendUnsentReports(trigger: OutboxTrigger): Promise<void> {
  sending ??= inOneTab(() => sendDue(trigger)).finally(() => {
    sending = null;
    scheduleNext();
  });
  return sending;
}

function scheduleNext(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  // Without a connection there is nothing to wait for but the `online` event.
  if (users === 0 || navigator.onLine === false) return;
  const author = currentAuthor();
  if (!author) return;
  const now = Date.now();
  const next = Math.min(
    ...readUnsentReports(author.accountId)
      .filter((entry) => entry.reason !== 'refused')
      .map((entry) => (isFeedbackWaitOver(entry.notBefore, now) ? now : entry.notBefore)),
  );
  if (!Number.isFinite(next)) return;
  timer = setTimeout(
    () => void sendUnsentReports('timer'),
    Math.max(next - now, SHORTEST_TIMER_MS),
  );
}

let stopListening: (() => void) | null = null;

/**
 * Sends what waits now, on every reconnection, when the account is known, and after each wait.
 * Every screen with a feedback form starts it; they share the one outbox of the page.
 */
export function startFeedbackOutbox(): () => void {
  users += 1;
  if (users === 1) {
    const connect = () => void sendUnsentReports('connection');
    const accountKnown = () => {
      announceUnsentReports();
      connect();
    };
    const changedElsewhere = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(UNSENT_REPORT_PREFIX)) announceUnsentReports();
    };
    window.addEventListener('online', connect);
    window.addEventListener('storage', changedElsewhere);
    const stopAccount = onPageAccount(accountKnown);
    stopListening = () => {
      window.removeEventListener('online', connect);
      window.removeEventListener('storage', changedElsewhere);
      stopAccount();
    };
    connect();
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    users -= 1;
    if (users > 0) return;
    stopListening?.();
    stopListening = null;
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
}
