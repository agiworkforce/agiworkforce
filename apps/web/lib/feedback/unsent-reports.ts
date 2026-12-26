'use client';

import { FEEDBACK_REPORT_QUEUE_MAX, keptReportSince } from '@agiworkforce/cloud-contracts';
import { recordedAccountId } from '@shared/stores/kept-unsent-work';
import { pictureBytes } from './picture';
import { withoutPicture, type OutgoingReport } from './send';

/** `agi.` matches APP_STORAGE_KEY_PATTERNS in authentication-store.ts, so signing out removes it. */
export const UNSENT_REPORT_PREFIX = 'agi.feedback-report:';
const FORMAT = 'agi-feedback-report/1';
const NOTE_FORMAT = 'agi-feedback-report-note/1';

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
  /** Set with `refused`: its days are counted from here, and another attempt does not clear it. */
  refusedAt?: string;
  report: OutgoingReport;
}

/**
 * What its author still has to be told about a report that is no longer kept. It takes the
 * report's place and holds none of its words.
 */
export interface ReportNote {
  format: typeof NOTE_FORMAT;
  accountId: string | null;
  reportId: string;
  writtenAt: string;
  what: 'expired' | 'sent-without-picture';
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
      (entry.refusedAt !== undefined && Number.isNaN(Date.parse(entry.refusedAt))) ||
      typeof report?.message !== 'string' ||
      typeof report.subject !== 'string' ||
      typeof report.occurred_at !== 'string' ||
      Number.isNaN(Date.parse(report.occurred_at)) ||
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

function parseNote(raw: string | null, key: string): ReportNote | null {
  try {
    const note = JSON.parse(raw ?? 'null') as Partial<ReportNote> | null;
    return note?.format === NOTE_FORMAT &&
      (note.accountId === null || typeof note.accountId === 'string') &&
      typeof note.reportId === 'string' &&
      reportKey(note.reportId) === key &&
      typeof note.writtenAt === 'string' &&
      (note.what === 'expired' || note.what === 'sent-without-picture')
      ? (note as ReportNote)
      : null;
  } catch {
    return null;
  }
}

function remove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage that refuses the removal is cleared at sign-out.
  }
}

/** The report goes, and what is left to say about it stays until the person has seen it. */
function leaveNote({ accountId, report }: UnsentReport, what: ReportNote['what']): ReportNote {
  const note: ReportNote = {
    format: NOTE_FORMAT,
    accountId,
    reportId: report.report_id,
    writtenAt: report.occurred_at,
    what,
  };
  const key = reportKey(report.report_id);
  remove(key);
  try {
    window.localStorage.setItem(key, JSON.stringify(note));
  } catch {
    // The words must go all the same; only the line that says so is lost.
  }
  return note;
}

/** The entry with its times put right for a clock that was ahead, or null once its days are over. */
function entryAt(entry: UnsentReport, now: number): UnsentReport | null {
  const { occurred_at: writtenAt } = entry.report;
  const from = entry.refusedAt ?? writtenAt;
  const since = keptReportSince(from, now);
  if (since === null) return null;
  if (since === from) return entry;
  return entry.refusedAt
    ? { ...entry, refusedAt: since }
    : { ...entry, report: { ...entry.report, occurred_at: since } };
}

interface Kept {
  reports: UnsentReport[];
  notes: ReportNote[];
}

/** All that this browser keeps, oldest first. What is unreadable goes, and what is too old ends. */
function readAll(now: number): Kept {
  const storage = window.localStorage;
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter(
    (key): key is string => key?.startsWith(UNSENT_REPORT_PREFIX) ?? false,
  );
  const reports: UnsentReport[] = [];
  const notes: ReportNote[] = [];
  for (const key of keys) {
    const raw = storage.getItem(key);
    const note = parseNote(raw, key);
    const entry = note ? null : parse(raw, key);
    const current = entry && entryAt(entry, now);
    if (note) {
      notes.push(note);
    } else if (!entry) {
      remove(key);
    } else if (!current) {
      notes.push(leaveNote(entry, 'expired'));
    } else {
      if (current !== entry) write(current);
      reports.push(current);
    }
  }
  notes.sort((a, b) => a.writtenAt.localeCompare(b.writtenAt));
  for (const note of notes.splice(0, notes.length - FEEDBACK_REPORT_QUEUE_MAX)) {
    remove(reportKey(note.reportId));
  }
  reports.sort((a, b) => a.report.occurred_at.localeCompare(b.report.occurred_at));
  return { reports, notes };
}

const NOTHING_KEPT: Kept = { reports: [], notes: [] };

function readKept(accountId: string | null, now: number): Kept {
  try {
    const { reports, notes } = readAll(now);
    return {
      reports: reports.filter((entry) => entry.accountId === accountId),
      notes: notes.filter((note) => note.accountId === accountId),
    };
  } catch {
    return NOTHING_KEPT;
  }
}

const listeners = new Set<() => void>();
let shown: ({ accountId: string | null } & Kept) | null = null;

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
  const shownBefore = shown?.notes.length;
  const { reports, notes } = readKept(accountId, now);
  if (shown?.accountId === accountId && notes.length !== shownBefore) announceUnsentReports();
  return reports;
}

/** The same object until something changes it, as a store read during rendering has to be. */
export function shownFeedback(accountId: string | null): Kept {
  if (shown?.accountId !== accountId) shown = { accountId, ...readKept(accountId, Date.now()) };
  return shown;
}

function write(entry: UnsentReport): boolean {
  try {
    window.localStorage.setItem(reportKey(entry.report.report_id), JSON.stringify(entry));
    return true;
  } catch {
    return false;
  }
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
    others = readAll(Date.now()).reports.filter(
      (entry) => entry.report.report_id !== report.report_id,
    );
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
    const attempts = entry.attempts + 1;
    if (reason === 'refused') {
      write({ ...entry, reason, refusedAt: new Date().toISOString(), notBefore, attempts });
    } else {
      write({ ...entry, reason: entry.refusedAt ? 'refused' : reason, notBefore, attempts });
    }
  } catch {
    return;
  }
  announceUnsentReports();
}

export function removeUnsentReport(reportId: string): void {
  remove(reportKey(reportId));
  announceUnsentReports();
}

/** A report that waited here has reached AGI, but without the picture it was kept with. */
export function noteSentWithoutPicture(entry: UnsentReport): void {
  leaveNote(entry, 'sent-without-picture');
  announceUnsentReports();
}
