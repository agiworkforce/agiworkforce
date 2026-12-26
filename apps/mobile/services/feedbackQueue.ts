/**
 * Reports a person wrote about the app and the server has not confirmed yet.
 *
 * Each one is written down before the first attempt and keeps the id it was
 * given, so a report whose answer was lost is stored once however often it is
 * sent. It belongs to the account that wrote it and is sent only while that
 * account is signed in and the app is in Cloud mode; another account's reports
 * stay where they are until their owner is back or they are too old.
 *
 * MMKV key: "feedback-queue:v1" → JSON array of QueuedFeedback
 */
import NetInfo from '@react-native-community/netinfo';
import { EncodingType, readAsStringAsync } from 'expo-file-system/legacy';
import { AppState } from 'react-native';
import {
  FEEDBACK_PATH,
  FEEDBACK_REPORT_MAX_AGE_DAYS,
  FEEDBACK_REPORT_QUEUE_MAX,
  type FeedbackReportBody,
} from '@agiworkforce/cloud-contracts';
import { storage, whenMmkvReady } from '@/lib/mmkv';
import { api } from '@/services/api';
import { ApiHttpError } from '@/services/apiErrors';
import {
  captureCloudAccountEpoch,
  subscribeCloudAccountEpochChange,
} from '@/src/features/auth/services/cloudAccountSession';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { discardPickerCopy } from '@/src/features/media/pickerCache';

export interface SafetyRefusalMetadata {
  feedback_context: 'safety_refusal';
  message_id: string;
  finish_reason: 'refusal' | 'content_filter';
}

export type QueuedFeedbackBody = Omit<FeedbackReportBody, 'metadata'> & {
  metadata: FeedbackReportBody['metadata'] & Partial<SafetyRefusalMetadata>;
};

export interface QueuedFeedback {
  ownerId: string;
  body: QueuedFeedbackBody;
  /** The picker's copy of the picture. The report goes without it once the system removed the copy. */
  picture?: { uri: string; mimeType: string };
}

export type FeedbackDelivery =
  | { kind: 'sent' }
  /** Kept on the device; it goes out by itself. */
  | { kind: 'queued' }
  | { kind: 'rate-limited'; kept: boolean }
  /** The server will never take this report as it is. */
  | { kind: 'refused' }
  | { kind: 'not-sent'; reason: 'queue-full' | 'storage' };

type SendOutcome = 'sent' | 'later' | 'rate-limited' | 'refused';

const QUEUE_KEY = 'feedback-queue:v1';
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_RATE_LIMIT_PAUSE_MS = 10 * 60 * 1000;
const REFUSED_STATUSES: ReadonlySet<number> = new Set([400, 413, 415, 422]);

const listeners = new Set<() => void>();
let pause: { ownerId: string; until: number } | null = null;
let work: Promise<unknown> = Promise.resolve();
let flushing: Promise<void> | null = null;
let resumed = false;

function isQueuedFeedback(value: unknown): value is QueuedFeedback {
  if (typeof value !== 'object' || value === null) return false;
  const { ownerId, body } = value as Partial<QueuedFeedback>;
  return (
    typeof ownerId === 'string' &&
    ownerId.length > 0 &&
    typeof body === 'object' &&
    body !== null &&
    typeof body.report_id === 'string' &&
    typeof body.occurred_at === 'string' &&
    typeof body.message === 'string'
  );
}

function readQueue(): QueuedFeedback[] {
  const raw = storage.getString(QUEUE_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isQueuedFeedback) : [];
  } catch {
    return [];
  }
}

function writeQueue(reports: readonly QueuedFeedback[]): boolean {
  const serialized = JSON.stringify(reports);
  try {
    storage.set(QUEUE_KEY, serialized);
    return storage.getString(QUEUE_KEY) === serialized;
  } catch {
    return false;
  } finally {
    for (const listener of listeners) listener();
  }
}

function isStored(report: QueuedFeedback): boolean {
  return readQueue().some((entry) => entry.body.report_id === report.body.report_id);
}

function removeReport(reportId: string): void {
  const reports = readQueue();
  const kept = reports.filter((report) => report.body.report_id !== reportId);
  if (kept.length !== reports.length) writeQueue(kept);
}

function discardPicture(report: QueuedFeedback): void {
  void discardPickerCopy(report.picture?.uri).catch((error: unknown) => {
    console.warn('[feedback] The picture of a finished report was not removed:', error);
  });
}

function isExpired(report: QueuedFeedback, now: number): boolean {
  return !(now - Date.parse(report.body.occurred_at) < FEEDBACK_REPORT_MAX_AGE_DAYS * DAY_MS);
}

function dropExpired(now: number = Date.now()): void {
  const reports = readQueue();
  const expired = reports.filter((report) => isExpired(report, now));
  if (expired.length === 0) return;
  writeQueue(reports.filter((report) => !isExpired(report, now)));
  expired.forEach(discardPicture);
}

function store(report: QueuedFeedback): 'kept' | 'queue-full' | 'storage' {
  dropExpired();
  const reports = readQueue();
  if (reports.length >= FEEDBACK_REPORT_QUEUE_MAX) return 'queue-full';
  return writeQueue([...reports, report]) ? 'kept' : 'storage';
}

/** One request at a time, so a flush and a new report never send the same one twice. */
function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const run = work.then(task);
  work = run.catch(() => undefined);
  return run;
}

async function pictureDataUrl(report: QueuedFeedback): Promise<string | undefined> {
  if (!report.picture) return undefined;
  try {
    const base64 = await readAsStringAsync(report.picture.uri, { encoding: EncodingType.Base64 });
    return `data:${report.picture.mimeType};base64,${base64}`;
  } catch {
    return undefined;
  }
}

async function send(report: QueuedFeedback, pictureInMemory?: string): Promise<SendOutcome> {
  const account = captureCloudAccountEpoch();
  if (account?.ownerId !== report.ownerId) return 'later';
  if (useChatAppModeStore.getState().appMode !== 'cloud') return 'later';
  if (pause?.ownerId === report.ownerId && Date.now() < pause.until) return 'rate-limited';
  const picture = pictureInMemory ?? (await pictureDataUrl(report));
  try {
    await api.post(
      FEEDBACK_PATH,
      { ...report.body, ...(picture ? { screenshot: { data_url: picture } } : {}) },
      { accountEpoch: account },
    );
    return 'sent';
  } catch (error) {
    if (!(error instanceof ApiHttpError)) return 'later';
    if (error.status === 429) {
      const wait = error.retryAfterSeconds;
      pause = {
        ownerId: report.ownerId,
        until: Date.now() + (wait === undefined ? DEFAULT_RATE_LIMIT_PAUSE_MS : wait * 1000),
      };
      return 'rate-limited';
    }
    return REFUSED_STATUSES.has(error.status) ? 'refused' : 'later';
  }
}

/** Runs inside a turn, so the next one finds a report that is finished already gone. */
async function deliver(report: QueuedFeedback, pictureInMemory?: string): Promise<SendOutcome> {
  const outcome = await send(report, pictureInMemory);
  if (outcome === 'sent' || outcome === 'refused') removeReport(report.body.report_id);
  if (outcome === 'sent') discardPicture(report);
  return outcome;
}

/**
 * Writes the report down, then tries to send it. While the outcome is `sent`,
 * `queued` or kept, the queue owns the picture's copy and removes it itself.
 */
export async function submitFeedbackReport(
  report: QueuedFeedback,
  pictureInMemory?: string,
): Promise<FeedbackDelivery> {
  const stored = store(report);
  const outcome = await inTurn(() => deliver(report, pictureInMemory));
  if (outcome === 'sent' || outcome === 'refused') return { kind: outcome };
  if (outcome === 'rate-limited') return { kind: 'rate-limited', kept: stored === 'kept' };
  return stored === 'kept' ? { kind: 'queued' } : { kind: 'not-sent', reason: stored };
}

function reportsToSend(): QueuedFeedback[] {
  const ownerId = captureCloudAccountEpoch()?.ownerId;
  return ownerId ? readQueue().filter((report) => report.ownerId === ownerId) : [];
}

/** Sends what is waiting for the signed-in account, oldest first, until one cannot go. */
export function flushFeedbackQueue(): Promise<void> {
  if (flushing) return flushing;
  dropExpired();
  const waiting = reportsToSend();
  if (waiting.length === 0 || useChatAppModeStore.getState().appMode !== 'cloud') {
    return Promise.resolve();
  }
  flushing = inTurn(async () => {
    for (const report of waiting) {
      if (!isStored(report)) continue;
      const outcome = await deliver(report);
      if (outcome === 'later' || outcome === 'rate-limited') return;
      if (outcome === 'refused') {
        console.warn('[feedback] The server refused a queued report, so it was dropped.');
        discardPicture(report);
      }
    }
  }).finally(() => {
    flushing = null;
  });
  return flushing;
}

/** Sends what an earlier session left, now and each time that becomes possible. Runs once per process. */
export function resumeFeedbackQueue(): void {
  if (resumed) return;
  resumed = true;
  const flush = () => void flushFeedbackQueue();
  whenMmkvReady(flush);
  NetInfo.addEventListener((state) => {
    if (state.isConnected) flush();
  });
  AppState.addEventListener('change', (state) => {
    if (state === 'active') flush();
  });
  subscribeCloudAccountEpochChange(flush);
  useChatAppModeStore.subscribe((state, previous) => {
    if (state.appMode !== previous.appMode) flush();
  });
}

/** Erases unsent reports, all of them or only those of one account. */
export function clearFeedbackQueue(ownerId?: string): void {
  const reports = readQueue();
  const dropped = reports.filter((report) => !ownerId || report.ownerId === ownerId);
  if (dropped.length === 0) return;
  writeQueue(reports.filter((report) => !dropped.includes(report)));
  dropped.forEach(discardPicture);
}

export function subscribeFeedbackQueue(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function hasWaitingFeedback(): boolean {
  return reportsToSend().length > 0;
}

export function resetFeedbackQueueForTests(): void {
  pause = null;
  work = Promise.resolve();
  flushing = null;
  resumed = false;
  listeners.clear();
}
