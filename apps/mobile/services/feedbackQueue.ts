/**
 * Reports a person wrote about the app and the server has not confirmed yet.
 *
 * Each one is written down before the first attempt and keeps the id it was
 * given, so a report whose answer was lost is stored once however often it is
 * sent. It belongs to the account that wrote it and is sent only while that
 * account is signed in and the app is in Cloud mode; another account's reports
 * stay where they are until their owner is back or they are too old. One the
 * server refuses stays too, marked, until its author sends or deletes it.
 *
 * MMKV key: "feedback-queue:v1" → JSON array of QueuedFeedback and FeedbackNote
 */
import NetInfo from '@react-native-community/netinfo';
import { EncodingType, readAsStringAsync } from 'expo-file-system/legacy';
import { AppState } from 'react-native';
import {
  FEEDBACK_PATH,
  FEEDBACK_PICTURE_TIMEOUT_MS,
  FEEDBACK_REPORT_QUEUE_MAX,
  feedbackAnswer,
  feedbackWaitUntil,
  isFeedbackWaitOver,
  keptReportSince,
  type FeedbackAnswer,
  type FeedbackReportBody,
} from '@agiworkforce/cloud-contracts';
import { storage, whenMmkvReady } from '@/lib/mmkv';
import { api } from '@/services/api';
import { ApiHttpError } from '@/services/apiErrors';
import {
  captureCloudAccountEpoch,
  subscribeCloudAccountEpochChange,
  type CloudAccountEpoch,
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
  /** When the server did not accept it. It is sent again only when its author says so. */
  refusedAt?: string;
}

/** What its author still has to be told about a report that is no longer kept. It holds no words. */
export interface FeedbackNote {
  ownerId: string;
  reportId: string;
  writtenAt: string;
  note: 'expired' | 'sent-without-picture';
}

export type FeedbackDelivery =
  | { kind: 'sent'; pictureLost?: true }
  /** Kept on the device; it goes out by itself. */
  | { kind: 'queued' }
  | { kind: 'rate-limited'; kept: boolean }
  /** The server will never take this report as it is. */
  | { kind: 'refused' }
  | { kind: 'not-sent'; reason: 'queue-full' | 'storage' };

type SendOutcome = 'sent' | 'sent-without-picture' | 'later' | 'slow' | 'rate-limited' | 'refused';

interface Kept {
  reports: QueuedFeedback[];
  notes: FeedbackNote[];
}

const QUEUE_KEY = 'feedback-queue:v1';
const DEFAULT_RATE_LIMIT_PAUSE_MS = 10 * 60 * 1000;

const listeners = new Set<() => void>();
let pause: { ownerId: string; until: number } | null = null;
let work: Promise<unknown> = Promise.resolve();
let flushing: Promise<void> | null = null;
let resumed = false;
let shown: { raw: string | undefined; ownerId: string | null; feedback: ShownFeedback } | null =
  null;

function isQueuedFeedback(value: unknown): value is QueuedFeedback {
  if (typeof value !== 'object' || value === null) return false;
  const { ownerId, body, refusedAt } = value as Partial<QueuedFeedback>;
  return (
    typeof ownerId === 'string' &&
    ownerId.length > 0 &&
    typeof body === 'object' &&
    body !== null &&
    typeof body.report_id === 'string' &&
    typeof body.occurred_at === 'string' &&
    !Number.isNaN(Date.parse(body.occurred_at)) &&
    typeof body.message === 'string' &&
    (refusedAt === undefined || !Number.isNaN(Date.parse(refusedAt)))
  );
}

function isNote(value: unknown): value is FeedbackNote {
  const entry = value as Partial<FeedbackNote> | null;
  return (
    typeof entry?.ownerId === 'string' &&
    typeof entry.reportId === 'string' &&
    typeof entry.writtenAt === 'string' &&
    (entry.note === 'expired' || entry.note === 'sent-without-picture')
  );
}

function parseKept(raw: string | undefined): Kept {
  if (!raw) return { reports: [], notes: [] };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { reports: [], notes: [] };
    return { reports: parsed.filter(isQueuedFeedback), notes: parsed.filter(isNote) };
  } catch {
    return { reports: [], notes: [] };
  }
}

const readKept = (): Kept => parseKept(storage.getString(QUEUE_KEY));

function writeKept({ reports, notes }: Kept): boolean {
  const serialized = JSON.stringify([...notes.slice(-FEEDBACK_REPORT_QUEUE_MAX), ...reports]);
  try {
    storage.set(QUEUE_KEY, serialized);
    return storage.getString(QUEUE_KEY) === serialized;
  } catch {
    return false;
  } finally {
    for (const listener of listeners) listener();
  }
}

function noteOf({ ownerId, body }: QueuedFeedback, note: FeedbackNote['note']): FeedbackNote {
  return { ownerId, reportId: body.report_id, writtenAt: body.occurred_at, note };
}

function keptReport(reportId: string): QueuedFeedback | undefined {
  return readKept().reports.find((entry) => entry.body.report_id === reportId);
}

/** Takes a report out of the queue; what is left to say about it takes its place. */
function removeReport(reportId: string, note?: FeedbackNote['note']): void {
  const { reports, notes } = readKept();
  const removed = reports.find((report) => report.body.report_id === reportId);
  if (!removed) return;
  writeKept({
    reports: reports.filter((report) => report !== removed),
    notes: note ? [...notes, noteOf(removed, note)] : notes,
  });
}

function markRefused(reportId: string): void {
  const { reports, notes } = readKept();
  const refusedAt = new Date().toISOString();
  writeKept({
    reports: reports.map((report) =>
      report.body.report_id === reportId ? { ...report, refusedAt } : report,
    ),
    notes,
  });
}

function discardPicture(report: QueuedFeedback): void {
  void discardPickerCopy(report.picture?.uri).catch((error: unknown) => {
    console.warn('[feedback] The picture of a finished report was not removed:', error);
  });
}

/** Ends the reports whose time is up, and says so to whoever wrote them. */
function endExpired(now: number = Date.now()): void {
  const { reports, notes } = readKept();
  const expired: QueuedFeedback[] = [];
  let clockWasAhead = false;
  const kept = reports.flatMap((report): QueuedFeedback[] => {
    const { body, refusedAt } = report;
    const from = refusedAt ?? body.occurred_at;
    const since = keptReportSince(from, now);
    if (since === null) {
      expired.push(report);
      return [];
    }
    if (since === from) return [report];
    clockWasAhead = true;
    return [
      refusedAt
        ? { ...report, refusedAt: since }
        : { ...report, body: { ...body, occurred_at: since } },
    ];
  });
  if (expired.length === 0 && !clockWasAhead) return;
  writeKept({
    reports: kept,
    notes: [...notes, ...expired.map((report) => noteOf(report, 'expired'))],
  });
  expired.forEach(discardPicture);
}

function store(report: QueuedFeedback): 'kept' | 'queue-full' | 'storage' {
  endExpired();
  const { reports, notes } = readKept();
  if (reports.length >= FEEDBACK_REPORT_QUEUE_MAX) return 'queue-full';
  return writeKept({ reports: [...reports, report], notes }) ? 'kept' : 'storage';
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

interface Answer {
  answer: FeedbackAnswer | 'slow' | 'limited';
  pictureStored: boolean;
}

/** One request. Whatever is no answer of the server leaves the report waiting. */
async function post(
  { ownerId, body }: QueuedFeedback,
  picture: string | undefined,
  account: CloudAccountEpoch,
): Promise<Answer> {
  const withPicture = picture !== undefined;
  try {
    const answer = await api.post<{ screenshot_stored?: unknown } | null>(
      FEEDBACK_PATH,
      { ...body, ...(withPicture ? { screenshot: { data_url: picture } } : {}) },
      { accountEpoch: account, ...(withPicture ? { timeout: FEEDBACK_PICTURE_TIMEOUT_MS } : {}) },
    );
    return {
      answer: feedbackAnswer(200, answer),
      pictureStored: withPicture && answer?.screenshot_stored !== false,
    };
  } catch (error) {
    const pictureStored = false;
    if (error instanceof Error && error.name === 'AbortError') {
      return { answer: 'slow', pictureStored };
    }
    if (!(error instanceof ApiHttpError)) return { answer: 'unconfirmed', pictureStored };
    if (error.status === 429) {
      const wait = error.retryAfterSeconds;
      pause = {
        ownerId,
        until: feedbackWaitUntil(
          wait === undefined ? DEFAULT_RATE_LIMIT_PAUSE_MS : wait * 1000,
          Date.now(),
        ),
      };
      return { answer: 'limited', pictureStored };
    }
    return { answer: feedbackAnswer(error.status, null, withPicture), pictureStored };
  }
}

async function send(report: QueuedFeedback, pictureInMemory?: string): Promise<SendOutcome> {
  const account = captureCloudAccountEpoch();
  if (account?.ownerId !== report.ownerId) return 'later';
  if (useChatAppModeStore.getState().appMode !== 'cloud') return 'later';
  if (pause?.ownerId === report.ownerId && !isFeedbackWaitOver(pause.until, Date.now())) {
    return 'rate-limited';
  }
  const picture = pictureInMemory ?? (await pictureDataUrl(report));
  let result = await post(report, picture, account);
  if (result.answer === 'picture-refused') result = await post(report, undefined, account);
  switch (result.answer) {
    case 'stored':
      return report.picture && !result.pictureStored ? 'sent-without-picture' : 'sent';
    case 'refused':
      return 'refused';
    case 'limited':
      return 'rate-limited';
    case 'slow':
      return 'slow';
    default:
      return 'later';
  }
}

/**
 * Runs inside a turn, so the next one finds a report that is finished already gone. `told` says
 * whether its author is being told on the screen, where a refused report's words still are.
 */
async function deliver(
  report: QueuedFeedback,
  told: (outcome: SendOutcome) => boolean,
  pictureInMemory?: string,
): Promise<SendOutcome> {
  const outcome = await send(report, pictureInMemory);
  const reportId = report.body.report_id;
  if (outcome === 'refused') {
    if (told(outcome)) removeReport(reportId);
    else markRefused(reportId);
  } else if (outcome === 'sent' || outcome === 'sent-without-picture') {
    removeReport(reportId, outcome === 'sent' || told(outcome) ? undefined : outcome);
    discardPicture(report);
  }
  return outcome;
}

/**
 * Writes the report down, then tries to send it. While the outcome is `sent`,
 * `queued` or kept, the queue owns the picture's copy and removes it itself.
 * A refused report is given back to the form that still shows its words, and
 * kept for its author when that form is gone.
 */
export async function submitFeedbackReport(
  report: QueuedFeedback,
  pictureInMemory?: string,
  formShowsWords: () => boolean = () => true,
): Promise<FeedbackDelivery> {
  const stored = store(report);
  const told = (outcome: SendOutcome) => outcome !== 'refused' || formShowsWords();
  const outcome = await inTurn(() => deliver(report, told, pictureInMemory));
  if (outcome === 'sent' || outcome === 'refused') return { kind: outcome };
  if (outcome === 'sent-without-picture') return { kind: 'sent', pictureLost: true };
  if (outcome === 'rate-limited') return { kind: 'rate-limited', kept: stored === 'kept' };
  return stored === 'kept' ? { kind: 'queued' } : { kind: 'not-sent', reason: stored };
}

function reportsToSend(): QueuedFeedback[] {
  const ownerId = captureCloudAccountEpoch()?.ownerId;
  if (!ownerId) return [];
  return readKept().reports.filter((report) => report.ownerId === ownerId && !report.refusedAt);
}

/**
 * Sends what is waiting for the signed-in account, oldest first, until one cannot go. One that
 * takes too long is not waited for by the others: its picture may be all that is slow.
 */
export function flushFeedbackQueue(): Promise<void> {
  if (flushing) return flushing;
  endExpired();
  const waiting = reportsToSend();
  if (waiting.length === 0 || useChatAppModeStore.getState().appMode !== 'cloud') {
    return Promise.resolve();
  }
  flushing = inTurn(async () => {
    for (const { body } of waiting) {
      const report = keptReport(body.report_id);
      if (!report || report.refusedAt) continue;
      const outcome = await deliver(report, () => false);
      if (outcome === 'later' || outcome === 'rate-limited') return;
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

/** Its author wants a refused report sent once more, as it is. It stays marked until it has gone. */
export async function sendRefusedFeedbackAgain(reportId: string): Promise<void> {
  await inTurn(async () => {
    const report = keptReport(reportId);
    if (report) await deliver(report, () => false);
  });
}

export function deleteKeptFeedback(reportId: string): void {
  const report = keptReport(reportId);
  if (!report) return;
  removeReport(reportId);
  discardPicture(report);
}

/** Erases unsent reports, all of them or only those of one account. */
export function clearFeedbackQueue(ownerId?: string): void {
  const { reports, notes } = readKept();
  const stays = (entry: { ownerId: string }) => Boolean(ownerId) && entry.ownerId !== ownerId;
  const dropped = reports.filter((report) => !stays(report));
  if (dropped.length === 0 && notes.every(stays)) return;
  writeKept({ reports: reports.filter(stays), notes: notes.filter(stays) });
  dropped.forEach(discardPicture);
}

/** The picker's copies that a kept report still needs. */
export function listFeedbackPictureUris(): string[] {
  return readKept().reports.flatMap(({ picture }) => (picture ? [picture.uri] : []));
}

export function subscribeFeedbackQueue(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface ShownFeedback {
  waiting: boolean;
  refused: readonly QueuedFeedback[];
  notes: readonly FeedbackNote[];
}

/** What the signed-in person is shown; the same object until something in it changes. */
export function shownFeedback(): ShownFeedback {
  const raw = storage.getString(QUEUE_KEY);
  const ownerId = captureCloudAccountEpoch()?.ownerId ?? null;
  if (shown && shown.raw === raw && shown.ownerId === ownerId) return shown.feedback;
  const { reports, notes } = parseKept(raw);
  const own = reports.filter((report) => report.ownerId === ownerId);
  const feedback: ShownFeedback = {
    waiting: own.some((report) => !report.refusedAt),
    refused: own.filter((report) => report.refusedAt),
    notes: notes.filter((note) => note.ownerId === ownerId),
  };
  shown = { raw, ownerId, feedback };
  return feedback;
}

export function forgetFeedbackNotes(ownerId: string): void {
  const { reports, notes } = readKept();
  writeKept({ reports, notes: notes.filter((note) => note.ownerId !== ownerId) });
}

export function resetFeedbackQueueForTests(): void {
  pause = null;
  work = Promise.resolve();
  flushing = null;
  resumed = false;
  shown = null;
  listeners.clear();
}
