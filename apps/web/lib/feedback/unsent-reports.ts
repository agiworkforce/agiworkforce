'use client';

import {
  FEEDBACK_REPORT_MAX_AGE_DAYS,
  FEEDBACK_REPORT_QUEUE_MAX,
} from '@agiworkforce/cloud-contracts';
import { recordedAccountId } from '@shared/stores/kept-unsent-work';
import { pictureBytes } from './picture';
import type { OutgoingReport } from './send';

/** `agi.` matches APP_STORAGE_KEY_PATTERNS in authentication-store.ts, so signing out removes it. */
export const UNSENT_REPORT_PREFIX = 'agi.feedback-report:';
const FORMAT = 'agi-feedback-report/1';
const MAX_AGE_MS = FEEDBACK_REPORT_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;

/** What one kept picture may weigh; the caller makes a larger one smaller before it is kept. */
export const KEPT_PICTURE_MAX_BYTES = 512 * 1024;
/** All of a browser's storage for this site is about 5 million characters, and chats need it too. */
const KEPT_CHARS_MAX = 2_000_000;

export type UnsentReason =
  /** It never got an answer: the next connection may be all it needs. */
  | 'offline'
  /** The server could not take it, or asked to wait. */
  | 'server'
  /** The server will not take it as it is, so it is only sent when the person says so. */
  | 'refused';

export interface UnsentReport {
  format: typeof FORMAT;
  /** Whose words these are: null for a visitor's. Sent and shown for nobody else. */
  accountId: string | null;
  reason: UnsentReason;
  attempts: number;
  /** Not sent again on its own before this time. */
  notBefore: number;
  report: OutgoingReport;
}

export type KeepResult =
  { kept: true; withoutPicture: boolean } | { kept: false; why: 'full' | 'storage' };

const reportKey = (reportId: string) => `${UNSENT_REPORT_PREFIX}${reportId}`;

function parse(raw: string | null, key: string): UnsentReport | null {
  try {
    const entry = JSON.parse(raw ?? 'null') as Partial<UnsentReport> | null;
    const report = entry?.report;
    if (
      entry?.format !== FORMAT ||
      (entry.accountId !== null && typeof entry.accountId !== 'string') ||
      typeof entry.attempts !== 'number' ||
      typeof entry.notBefore !== 'number' ||
      typeof report?.message !== 'string' ||
      typeof report.subject !== 'string' ||
      typeof report.occurred_at !== 'string' ||
      typeof report.report_id !== 'string' ||
      reportKey(report.report_id) !== key
    ) {
      return null;
    }
    return entry as UnsentReport;
  } catch {
    return null;
  }
}

function isExpired(entry: UnsentReport, now: number): boolean {
  const writtenAt = Date.parse(entry.report.occurred_at);
  return !Number.isFinite(writtenAt) || now - writtenAt > MAX_AGE_MS;
}

function remove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage that refuses the removal is cleared at sign-out.
  }
}

/** Every kept report of this browser, oldest first. One that is unreadable or too old goes. */
function readAll(now: number): UnsentReport[] {
  const storage = window.localStorage;
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter(
    (key): key is string => key?.startsWith(UNSENT_REPORT_PREFIX) ?? false,
  );
  const entries: UnsentReport[] = [];
  for (const key of keys) {
    const entry = parse(storage.getItem(key), key);
    if (!entry || isExpired(entry, now)) remove(key);
    else entries.push(entry);
  }
  return entries.sort((a, b) => a.report.occurred_at.localeCompare(b.report.occurred_at));
}

const listeners = new Set<() => void>();
let shown: { accountId: string | null; entries: readonly UnsentReport[] } | null = null;

export function announceUnsentReports(): void {
  shown = null;
  for (const listener of listeners) listener();
}

export function onUnsentReports(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function readUnsentReports(
  accountId: string | null,
  now: number = Date.now(),
): UnsentReport[] {
  try {
    return readAll(now).filter((entry) => entry.accountId === accountId);
  } catch {
    return [];
  }
}

/** The same list until something changes it, as a store read during rendering has to be. */
export function shownUnsentReports(accountId: string | null): readonly UnsentReport[] {
  if (shown?.accountId !== accountId) shown = { accountId, entries: readUnsentReports(accountId) };
  return shown.entries;
}

function write(entry: UnsentReport): boolean {
  try {
    window.localStorage.setItem(reportKey(entry.report.report_id), JSON.stringify(entry));
    return true;
  } catch {
    return false;
  }
}

function withoutPicture(report: OutgoingReport): OutgoingReport {
  const { screenshot: _picture, ...rest } = report;
  return rest;
}

/** Keeps a report that could not be sent. A picture there is no room for is left out, and said so. */
export function keepUnsentReport(
  accountId: string | null,
  report: OutgoingReport,
  reason: Extract<UnsentReason, 'offline' | 'server'>,
  notBefore: number,
): KeepResult {
  // A send can still be on its way when the person logs out. Written after the clean-up of that
  // log-out, the report would stay behind in a browser that is no longer theirs.
  if (accountId !== null && recordedAccountId() !== accountId) {
    return { kept: false, why: 'storage' };
  }
  let others: UnsentReport[];
  try {
    others = readAll(Date.now()).filter((entry) => entry.report.report_id !== report.report_id);
  } catch {
    return { kept: false, why: 'storage' };
  }
  if (others.length >= FEEDBACK_REPORT_QUEUE_MAX) return { kept: false, why: 'full' };

  const entry: UnsentReport = {
    format: FORMAT,
    accountId,
    reason,
    attempts: 1,
    notBefore,
    report: { ...report, written_by: accountId },
  };
  const picture = report.screenshot?.data_url;
  const keptChars = others.reduce(
    (sum, other) => sum + (other.report.screenshot?.data_url.length ?? 0),
    0,
  );
  const fits =
    picture === undefined ||
    (pictureBytes(picture) <= KEPT_PICTURE_MAX_BYTES &&
      keptChars + picture.length <= KEPT_CHARS_MAX);
  if (fits && write(entry)) {
    announceUnsentReports();
    return { kept: true, withoutPicture: false };
  }
  if (picture !== undefined && write({ ...entry, report: withoutPicture(entry.report) })) {
    announceUnsentReports();
    return { kept: true, withoutPicture: true };
  }
  return { kept: false, why: 'storage' };
}

/** Notes another attempt, unless the report was sent or deleted from another tab meanwhile. */
export function noteFailedAttempt(reportId: string, reason: UnsentReason, notBefore: number): void {
  const key = reportKey(reportId);
  try {
    const entry = parse(window.localStorage.getItem(key), key);
    if (!entry) return;
    write({ ...entry, reason, notBefore, attempts: entry.attempts + 1 });
  } catch {
    return;
  }
  announceUnsentReports();
}

export function removeUnsentReport(reportId: string): void {
  remove(reportKey(reportId));
  announceUnsentReports();
}
