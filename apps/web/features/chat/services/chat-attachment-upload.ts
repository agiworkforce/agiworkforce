'use client';

import type { RequestAuthority } from '@/lib/identity/request-authority';
import { getCsrfToken } from '@/lib/client/csrf';
import {
  CHAT_FILE_INTAKE_STATUS_READ_ATTEMPTS,
  CHAT_LARGE_FILE_POLICY,
  CHAT_LARGE_FILE_UPLOAD_KIND,
  MANAGED_CLOUD_CHAT_ATTACHMENT_FROM_LIBRARY_PATH,
  MANAGED_CLOUD_CHAT_ATTACHMENT_STAGED_PATH,
  MANAGED_CLOUD_RESUMABLE_UPLOADS_PATH,
  MAX_CHAT_ATTACHMENT_BYTES,
  ManagedCloudChatAttachmentCompleteResponseSchema,
  ManagedCloudChatAttachmentHttpError,
  ManagedCloudChatFileIntakeStatusResponseSchema,
  ManagedCloudChatLargeFileCompleteResponseSchema,
  ManagedCloudResumableUploadAbortResponseSchema,
  ManagedCloudStagedChatAttachmentDiscardResponseSchema,
  createManagedCloudChatAttachmentsClient,
  isRetryableAttachmentUploadError,
  managedCloudChatFileIntakePath,
} from '@agiworkforce/cloud-contracts';
import type {
  ChatAttachmentLimits,
  IncrementalSha256,
  ManagedCloudChatAttachment,
  ManagedCloudChatAttachmentUploadOptions,
  ManagedCloudChatAttachmentUploadStatus,
  ManagedCloudChatFileIntake,
  ResumableUploadSessionStore,
} from '@agiworkforce/cloud-contracts';
import { useBillingStore } from '@/shared/stores/web-auth-store';
import type { Attachment } from '@/shared/stores/web-chat-store';
import {
  pictureMetadataUploadRefusal,
  prepareChatAttachments,
} from '@features/chat/lib/attachment-metadata';

type Fetch = typeof globalThis.fetch;

export interface KeptAfterCancel {
  file: File;
  intakeId: string;
  attachment?: Attachment;
  /** How the kept copy ends: ready with its asset, or refused with the server's reason. */
  settle: (authority?: RequestAuthority) => Promise<KeptFileOutcome>;
  /** The person removed it: once its check ends, a ready copy nothing else uses is discarded. */
  discard: (authority?: RequestAuthority) => Promise<void>;
}

export type KeptFileOutcome =
  { state: 'ready'; attachment: Attachment } | { state: 'refused'; message: string };

interface KeptFile {
  intakeId: string;
  ownerId: string | undefined;
  temporary: boolean;
  conversationId: string | undefined;
  attachment?: Attachment;
  outcome?: Promise<KeptFileOutcome>;
  copy?: KeptCopyState;
}

/** Whether the server still holds the copy: gone once its intake ends without one. */
type KeptCopyState = 'held' | 'gone' | 'unknown';

interface KeptIntakeRead {
  outcome: KeptFileOutcome;
  copy: KeptCopyState;
}

/**
 * Files whose copy the server kept after a cancel came too late. A later
 * upload of the same File reuses that copy, so it is never stored or counted
 * twice.
 */
const keptFiles = new WeakMap<File, KeptFile>();

/** The Library asset whose bytes a File carries, so attaching it does not store them again. */
const libraryAssets = new WeakMap<File, string>();

export function rememberLibraryAsset(file: File, assetId: string): void {
  libraryAssets.set(file, assetId);
}

export interface ChatAttachmentUploadOptions extends ManagedCloudChatAttachmentUploadOptions {
  /**
   * Large files a cancel reached after their copy could no longer be stopped.
   * The receiver shows each one and calls its discard when the person removes
   * it. Uploading the same File again reuses that copy instead of storing and
   * counting a second one.
   */
  onKeptAfterCancel?: (kept: readonly KeptAfterCancel[]) => void;
  /**
   * For a caller with no progress, cancel or kept-copy handling: a file over
   * the inline limit is refused as it is when large files are not offered,
   * whatever the account's handshake says.
   */
  declineLargeFiles?: boolean;
}

const LARGE_FILE_SESSION_PREFIX = 'agi.chat-large-file-upload.';

let largeFileCreateTurn: Promise<void> = Promise.resolve();

function uploadCancelled(): Error {
  return Object.assign(new Error('The upload was cancelled.'), { name: 'AbortError' });
}

function untilSettledOrCancel<T>(
  settled: Promise<T>,
  signal: AbortSignal | null | undefined,
): Promise<T> {
  if (!signal) return settled;
  if (signal.aborted) return Promise.reject(uploadCancelled());
  return new Promise((resolve, reject) => {
    const leave = () => reject(uploadCancelled());
    signal.addEventListener('abort', leave, { once: true });
    settled.then(
      (value) => {
        signal.removeEventListener('abort', leave);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', leave);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/** The server refuses overlapping large file creates past the plan's concurrent intake cap. */
function oneLargeFileCreateAtATime(
  send: () => Promise<Response>,
  signal: AbortSignal | null | undefined,
): Promise<Response> {
  const previous = largeFileCreateTurn;
  const turn = untilSettledOrCancel(previous, signal).then(send);
  largeFileCreateTurn = previous
    .then(() => turn)
    .then(
      () => undefined,
      () => undefined,
    );
  return turn;
}

function largeFileOffer(): ChatAttachmentLimits | null {
  const limits = useBillingStore.getState().attachmentLimits;
  return limits?.largeFilesAvailable === true ? limits : null;
}

async function largeFileHasher(): Promise<() => IncrementalSha256> {
  const { sha256 } = await import('@noble/hashes/sha2.js');
  return () => sha256.create();
}

function requestHref(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

function isLargeFileCreate(input: RequestInfo | URL, init: RequestInit | undefined): boolean {
  if ((init?.method ?? 'GET').toUpperCase() !== 'POST' || typeof init?.body !== 'string') {
    return false;
  }
  const path = new URL(requestHref(input), globalThis.location.href).pathname;
  if (path !== MANAGED_CLOUD_RESUMABLE_UPLOADS_PATH) return false;
  try {
    return (JSON.parse(init.body) as { kind?: unknown }).kind === CHAT_LARGE_FILE_UPLOAD_KIND;
  } catch {
    return false;
  }
}

function isUploadSessionCancel(input: RequestInfo | URL, init: RequestInit | undefined): boolean {
  if ((init?.method ?? 'GET').toUpperCase() !== 'DELETE') return false;
  const path = new URL(requestHref(input), globalThis.location.href).pathname;
  return path.startsWith(`${MANAGED_CLOUD_RESUMABLE_UPLOADS_PATH}/`);
}

async function readBody(response: Response): Promise<unknown> {
  return response
    .clone()
    .json()
    .catch(() => null);
}

/**
 * Opens large file creates one at a time and notes each intake the server
 * accepts, whether a complete names it or a cancel that came too late does.
 */
function watchLargeFiles(
  send: Fetch,
  uploadingIndex: () => number,
  intakes: Map<number, string>,
): Fetch {
  return async (input, init) => {
    const response = await (isLargeFileCreate(input, init)
      ? oneLargeFileCreateAtATime(() => send(input, init), init?.signal)
      : send(input, init));
    if (response.status === 202) {
      const accepted = ManagedCloudChatLargeFileCompleteResponseSchema.safeParse(
        await readBody(response),
      );
      if (accepted.success) intakes.set(uploadingIndex(), accepted.data.intake.id);
    } else if (response.ok && isUploadSessionCancel(input, init)) {
      const cancelled = ManagedCloudResumableUploadAbortResponseSchema.safeParse(
        await readBody(response),
      );
      if (cancelled.success && cancelled.data.intake) {
        intakes.set(uploadingIndex(), cancelled.data.intake.id);
      }
    }
    return response;
  };
}

/**
 * Only large file sessions are kept, and under the account that opened them,
 * so a reload resumes the file and another account never reads the session.
 */
function largeFileSessions(ownerId: string): ResumableUploadSessionStore {
  const keyFor = (fingerprint: string) => `${LARGE_FILE_SESSION_PREFIX}${ownerId}.${fingerprint}`;
  const holds = (fingerprint: string) => fingerprint.startsWith(`${CHAT_LARGE_FILE_UPLOAD_KIND}:`);
  return {
    read(fingerprint) {
      if (!holds(fingerprint)) return null;
      try {
        return globalThis.localStorage.getItem(keyFor(fingerprint));
      } catch {
        return null;
      }
    },
    write(fingerprint, value) {
      if (!holds(fingerprint)) return;
      try {
        globalThis.localStorage.setItem(keyFor(fingerprint), value);
      } catch {
        return;
      }
    },
    remove(fingerprint) {
      if (!holds(fingerprint)) return;
      try {
        globalThis.localStorage.removeItem(keyFor(fingerprint));
      } catch {
        return;
      }
    },
  };
}

function toChatAttachment(attachment: ManagedCloudChatAttachment): Attachment {
  return {
    id: attachment.id,
    assetId: attachment.id,
    type: attachment.type,
    name: attachment.name,
    size: attachment.byteCount,
    mimeType: attachment.mimeType,
    url: attachment.url,
  };
}

async function intakeOutlivedCancel(
  send: Fetch,
  intakeId: string,
): Promise<ManagedCloudChatFileIntake | null> {
  const response = await send(managedCloudChatFileIntakePath(intakeId), {
    method: 'GET',
    credentials: 'include',
    signal: AbortSignal.timeout(CHAT_LARGE_FILE_POLICY.intake.statusPollMaxMs),
  }).catch(() => null);
  if (!response?.ok) return null;
  const status = ManagedCloudChatFileIntakeStatusResponseSchema.safeParse(
    await response.json().catch(() => null),
  );
  if (!status.success || status.data.intake.id !== intakeId) return null;
  const { intake } = status.data;
  return intake.state === 'checking' || intake.state === 'ready' ? intake : null;
}

interface MissedByCancel {
  file: File;
  intakeId: string;
  attachment?: Attachment;
}

async function filesTheCancelMissed(
  error: unknown,
  signal: AbortSignal | undefined,
  send: Fetch,
  intakes: ReadonlyMap<number, string>,
  files: readonly File[],
): Promise<MissedByCancel[]> {
  if (!(error instanceof Error) || error.name !== 'AbortError' || !signal?.aborted) return [];
  const kept: MissedByCancel[] = [];
  for (const [index, intakeId] of intakes) {
    const file = files[index];
    const intake = file ? await intakeOutlivedCancel(send, intakeId) : null;
    if (!file || !intake) continue;
    kept.push({
      file,
      intakeId,
      attachment: intake.attachment ? toChatAttachment(intake.attachment) : undefined,
    });
  }
  return kept;
}

function sendAs(authority: RequestAuthority | undefined): Fetch {
  return authority
    ? (input, init) => authority.fetch(input, { ...init, credentials: 'omit' })
    : (input, init) => globalThis.fetch(input, init);
}

function isCancellation(error: unknown): boolean {
  return (error as { name?: unknown } | null)?.name === 'AbortError';
}

function notAttached(file: File): string {
  return `"${file.name}" could not be attached.`;
}

/** Reads a kept intake on the rhythm the upload itself polls at, until it settles. */
async function readKeptIntake(file: File, intakeId: string, send: Fetch): Promise<KeptIntakeRead> {
  const unverifiedMessage = `Could not verify ${file.name}.`;
  const unverified: KeptFileOutcome = { state: 'refused', message: unverifiedMessage };
  const { statusPollMinMs, statusPollMaxMs } = CHAT_LARGE_FILE_POLICY.intake;
  let unanswered = 0;
  for (
    let delay = statusPollMinMs;
    unanswered < CHAT_FILE_INTAKE_STATUS_READ_ATTEMPTS;
    delay = Math.min(delay * 2, statusPollMaxMs)
  ) {
    await new Promise((resolve) => setTimeout(resolve, delay));
    let response: Response;
    try {
      response = await send(managedCloudChatFileIntakePath(intakeId), {
        method: 'GET',
        credentials: 'include',
      });
    } catch (error) {
      if (isCancellation(error)) throw error;
      unanswered += 1;
      continue;
    }
    if (!response.ok) {
      const answer = new ManagedCloudChatAttachmentHttpError(unverifiedMessage, response.status);
      if (isRetryableAttachmentUploadError(answer)) {
        unanswered += 1;
        continue;
      }
      return { outcome: unverified, copy: response.status === 404 ? 'gone' : 'unknown' };
    }
    const status = ManagedCloudChatFileIntakeStatusResponseSchema.safeParse(
      await response.json().catch(() => null),
    );
    if (!status.success || status.data.intake.id !== intakeId) {
      return { outcome: unverified, copy: 'unknown' };
    }
    unanswered = 0;
    const { intake } = status.data;
    if (intake.state === 'ready' && intake.attachment) {
      return {
        outcome: { state: 'ready', attachment: toChatAttachment(intake.attachment) },
        copy: 'held',
      };
    }
    if (intake.state === 'rejected' || intake.state === 'failed' || intake.state === 'cancelled') {
      return {
        outcome: { state: 'refused', message: intake.message ?? notAttached(file) },
        copy: 'gone',
      };
    }
  }
  return { outcome: unverified, copy: 'unknown' };
}

function keptFileFor(file: File, ownerId: string | undefined): KeptFile | null {
  const kept = keptFiles.get(file);
  return kept && kept.ownerId === ownerId ? kept : null;
}

function outcomeOf(file: File, kept: KeptFile, send: Fetch): Promise<KeptFileOutcome> {
  if (kept.outcome) return kept.outcome;
  const read = readKeptIntake(file, kept.intakeId, send);
  const outcome = read.then((settled) => settled.outcome);
  kept.outcome = outcome;
  read.then(
    (settled) => {
      kept.copy = settled.copy;
      if (settled.outcome.state === 'ready') kept.attachment = settled.outcome.attachment;
      if (settled.copy === 'gone' && keptFiles.get(file) === kept) keptFiles.delete(file);
      if (settled.copy === 'unknown' && kept.outcome === outcome) kept.outcome = undefined;
    },
    () => {
      if (kept.outcome === outcome) kept.outcome = undefined;
    },
  );
  return outcome;
}

/** A read another send started ends with that send, so the caller then reads on its own. */
function joinOutcome(
  file: File,
  kept: KeptFile,
  authority: RequestAuthority | undefined,
): Promise<KeptFileOutcome> {
  const send = sendAs(authority);
  return outcomeOf(file, kept, send).catch((error: unknown) => {
    if (isCancellation(error) && (!authority || authority.isCurrent())) {
      return outcomeOf(file, kept, send);
    }
    throw error;
  });
}

function settleKept(
  file: File,
  kept: KeptFile,
  authority: RequestAuthority | undefined,
): Promise<KeptFileOutcome> {
  if (keptFileFor(file, authority?.session.userId) !== kept) {
    return Promise.resolve({ state: 'refused', message: notAttached(file) });
  }
  return joinOutcome(file, kept, authority);
}

function notDeleted(file: File): Error {
  return new Error(`Could not delete ${file.name}. Delete it in your Library.`);
}

/**
 * Asks the server to discard a copy this draft stored. Only the server can tell whether another
 * draft, a message or the Library already uses the same file, so it may keep the file and still
 * answer that the draft let go of it.
 */
async function discardStoredCopy(
  file: File,
  attachment: Attachment | undefined,
  send: Fetch,
  { draftId, keepalive = false }: { draftId?: string; keepalive?: boolean } = {},
): Promise<void> {
  const query = new URLSearchParams({
    ...(attachment ? { assetId: attachment.assetId ?? attachment.id } : {}),
    ...(draftId ? { draftId } : {}),
  });
  const csrfToken = await getCsrfToken();
  const response = await send(`${MANAGED_CLOUD_CHAT_ATTACHMENT_STAGED_PATH}?${query}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { 'x-csrf-token': csrfToken },
    ...(keepalive ? { keepalive: true } : {}),
  });
  const answer = response.ok ? await response.json().catch(() => null) : null;
  if (!ManagedCloudStagedChatAttachmentDiscardResponseSchema.safeParse(answer).success) {
    throw notDeleted(file);
  }
}

async function discardKept(
  file: File,
  kept: KeptFile,
  authority: RequestAuthority | undefined,
): Promise<void> {
  if (keptFileFor(file, authority?.session.userId) !== kept) return;
  keptFiles.delete(file);
  const send = sendAs(authority);
  const outcome = await joinOutcome(file, kept, authority).catch(() => null);
  if (!outcome) throw notDeleted(file);
  if (outcome.state !== 'ready') {
    if (kept.copy === 'gone') return;
    throw notDeleted(file);
  }
  await discardStoredCopy(file, outcome.attachment, send);
}

type StatusReport = (status: ManagedCloudChatAttachmentUploadStatus) => void;

async function reuseKeptFiles(
  files: readonly File[],
  kept: readonly (KeptFile | null)[],
  authority: RequestAuthority | undefined,
  report: StatusReport,
  signal: AbortSignal | undefined,
): Promise<Map<number, Attachment>> {
  const reused = new Map<number, Attachment>();
  for (const [index, file] of files.entries()) {
    const entry = kept[index];
    if (!entry) continue;
    report({ index, fileName: file.name, phase: 'verifying' });
    const outcome = await untilSettledOrCancel(joinOutcome(file, entry, authority), signal);
    if (outcome.state === 'refused') {
      report({
        index,
        fileName: file.name,
        phase: 'failed',
        error: outcome.message,
        retryable: entry.copy === 'unknown',
      });
      throw new Error(outcome.message);
    }
    report({ index, fileName: file.name, phase: 'complete' });
    reused.set(index, outcome.attachment);
  }
  return reused;
}

async function attachFromLibrary(
  assetId: string,
  send: Fetch,
  signal: AbortSignal | undefined,
): Promise<Attachment | null> {
  const csrfToken = await getCsrfToken();
  try {
    const response = await send(MANAGED_CLOUD_CHAT_ATTACHMENT_FROM_LIBRARY_PATH, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken },
      body: JSON.stringify({ assetId }),
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) return null;
    const attached = ManagedCloudChatAttachmentCompleteResponseSchema.safeParse(
      await response.json(),
    );
    return attached.success ? toChatAttachment(attached.data.attachment) : null;
  } catch (error) {
    if (isCancellation(error)) throw error;
    return null;
  }
}

/** A Library file the server cannot attach as it is stays out of the answer and is uploaded. */
async function reuseLibraryFiles(
  files: readonly File[],
  authority: RequestAuthority | undefined,
  report: StatusReport,
  signal: AbortSignal | undefined,
): Promise<Map<number, Attachment>> {
  const reused = new Map<number, Attachment>();
  for (const [index, file] of files.entries()) {
    const assetId = libraryAssets.get(file);
    if (!assetId) continue;
    report({ index, fileName: file.name, phase: 'verifying' });
    const attachment = await attachFromLibrary(assetId, sendAs(authority), signal);
    authority?.assertCurrent();
    if (!attachment) continue;
    report({ index, fileName: file.name, phase: 'complete' });
    reused.set(index, attachment);
  }
  return reused;
}

function keptAfterCancel(file: File, kept: KeptFile): KeptAfterCancel {
  return {
    file,
    intakeId: kept.intakeId,
    ...(kept.attachment ? { attachment: kept.attachment } : {}),
    settle: (authority) => settleKept(file, kept, authority),
    discard: (authority) => discardKept(file, kept, authority),
  };
}

async function uploadFreshFiles(
  files: File[],
  options: ChatAttachmentUploadOptions,
  report: StatusReport,
  authority: RequestAuthority | undefined,
): Promise<Attachment[]> {
  const { onKeptAfterCancel: _receiver, declineLargeFiles, ...uploadOptions } = options;
  const offer = declineLargeFiles === true ? null : largeFileOffer();
  const createSha256 =
    offer && files.some((file) => file.size > MAX_CHAT_ATTACHMENT_BYTES)
      ? await largeFileHasher()
      : undefined;
  authority?.assertCurrent();

  const csrfToken = await getCsrfToken();
  authority?.assertCurrent();
  const apiFetch = sendAs(authority);
  const intakes = new Map<number, string>();
  let uploadingIndex = -1;
  const client = createManagedCloudChatAttachmentsClient({
    ...(authority
      ? {
          sessions: null,
          assertCurrent: authority.assertCurrent,
          getHeaders: async () => ({ Authorization: `Bearer ${await authority.getToken()}` }),
          fetchImpl: apiFetch,
          uploadFetchImpl: async (input, init) => {
            authority.assertCurrent();
            const response = await fetch(input, {
              ...init,
              credentials: 'omit',
              signal: init?.signal
                ? AbortSignal.any([authority.signal, init.signal])
                : authority.signal,
            });
            authority.assertCurrent();
            return response;
          },
        }
      : {}),
    decorateMutationHeaders: (headers) => {
      const decorated = new Headers(headers);
      decorated.set('x-csrf-token', csrfToken);
      return decorated;
    },
    ...(offer ? { limits: offer } : {}),
    ...(createSha256
      ? {
          createSha256,
          fetchImpl: watchLargeFiles(apiFetch, () => uploadingIndex, intakes),
          ...(authority ? { sessions: largeFileSessions(authority.session.userId) } : {}),
        }
      : {}),
  });
  let uploaded: Awaited<ReturnType<typeof client.upload>>;
  try {
    uploaded = await client.upload(files, {
      ...uploadOptions,
      largeFiles: offer !== null,
      onStatus: (status) => {
        uploadingIndex = status.index;
        if (status.phase === 'complete') intakes.delete(status.index);
        report(status);
      },
    });
  } catch (error) {
    const missed = await filesTheCancelMissed(error, options.signal, apiFetch, intakes, files);
    for (const { file, intakeId, attachment } of missed) {
      keptFiles.set(file, {
        intakeId,
        ownerId: authority?.session.userId,
        temporary: options.temporary === true,
        conversationId: options.conversationId,
        ...(attachment
          ? { attachment, outcome: Promise.resolve({ state: 'ready' as const, attachment }) }
          : {}),
      });
    }
    throw error;
  }
  authority?.assertCurrent();
  return uploaded.map(toChatAttachment);
}

async function uploadNow(
  files: File[],
  options: ChatAttachmentUploadOptions,
  authority: RequestAuthority | undefined,
): Promise<Attachment[]> {
  authority?.assertCurrent();
  const { accepted, refused } = await prepareChatAttachments(files);
  authority?.assertCurrent();
  const unreadable = refused[0];
  if (unreadable) throw new Error(pictureMetadataUploadRefusal(unreadable.filename));

  const report: StatusReport = (status) => {
    if (!authority || authority.isCurrent()) options.onStatus?.(status);
  };
  const ownerId = authority?.session.userId;
  const temporary = options.temporary === true;
  const registered = accepted.map((file) => keptFileFor(file, ownerId));
  const kept = registered.map((entry) =>
    entry && entry.temporary === temporary && entry.conversationId === options.conversationId
      ? entry
      : null,
  );
  try {
    await untilSettledOrCancel(
      Promise.all(
        accepted.flatMap((file, index) => {
          const misplaced = kept[index] ? null : registered[index];
          return misplaced ? [discardKept(file, misplaced, authority)] : [];
        }),
      ),
      options.signal,
    );
    authority?.assertCurrent();
    const reused = await reuseLibraryFiles(accepted, authority, report, options.signal);
    const keptCopies = await reuseKeptFiles(accepted, kept, authority, report, options.signal);
    for (const [index, attachment] of keptCopies) reused.set(index, attachment);
    authority?.assertCurrent();
    const freshIndexes = accepted.flatMap((_, index) => (reused.has(index) ? [] : [index]));
    const fresh = freshIndexes.map((index) => accepted[index]!);
    if (fresh.length === 0 && reused.size > 0) {
      return accepted.map((_, index) => reused.get(index)!);
    }
    const uploaded = await uploadFreshFiles(
      fresh,
      { ...options, draftIds: freshIndexes.map((index) => options.draftIds?.[index]) },
      (status) => report({ ...status, index: freshIndexes[status.index] ?? status.index }),
      authority,
    );
    let next = 0;
    return accepted.map((_, index) => reused.get(index) ?? uploaded[next++]!);
  } catch (error) {
    if (isCancellation(error) && options.signal?.aborted) {
      const stillKept = accepted.flatMap((file) => {
        const entry = keptFileFor(file, ownerId);
        return entry ? [keptAfterCancel(file, entry)] : [];
      });
      if (stillKept.length > 0 && (!authority || authority.isCurrent())) {
        options.onKeptAfterCancel?.(stillKept);
      }
    }
    throw error;
  }
}

/** Where an upload started on attach is stored: the retention and chat a send must match. */
export interface ChatAttachmentStageContext {
  temporary: boolean;
  conversationId?: string;
}

export interface StagedChatAttachmentStatus {
  phase: ManagedCloudChatAttachmentUploadStatus['phase'];
  error?: string;
  retryable?: boolean;
}

interface StagedUpload {
  ownerId: string | undefined;
  temporary: boolean;
  conversationId: string | undefined;
  authority: RequestAuthority | undefined;
  controller: AbortController;
  status: StagedChatAttachmentStatus;
  settled: Promise<Attachment | null>;
  attachment?: Attachment;
  /** The server was asked to store the file, so a lost answer or a closed page can leave a copy. */
  mayBeStored: boolean;
  /** An upload tried before this one, under the same draft id, may have left a copy. */
  leftByEarlierTry: boolean;
  released: boolean;
  /** Set once an upload released while the server was storing it lets go of its copy. */
  discarded?: Promise<void>;
  draftId: string;
}

/**
 * The id a draft's File is stored under, kept through a retry and an abandoned send so the server
 * knows the copy is still this draft's. It is retired before a discard can leave: the File may be
 * uploaded again while that discard is on its way, and the discard must not reach the new upload.
 */
const draftIds = new WeakMap<File, string>();

function draftIdOf(file: File): string {
  const known = draftIds.get(file);
  if (known) return known;
  const draftId = globalThis.crypto.randomUUID();
  draftIds.set(file, draftId);
  return draftId;
}

function retireDraftId(file: File, entry: StagedUpload): void {
  if (draftIds.get(file) === entry.draftId) draftIds.delete(file);
}

/**
 * Uploads started when a file is attached, keyed by the draft's own File, so
 * the send that carries the file takes the finished copy instead of uploading
 * it again. A copy stored under another account, retention or chat is never
 * taken: it is deleted and the file is uploaded under the send's own. A Map,
 * not a WeakMap, so leaving the page can find every copy no send has taken.
 */
const stagedUploads = new Map<File, StagedUpload>();
const stagedListeners = new Set<() => void>();
let stagedRevision = 0;

function announceStaged(): void {
  stagedRevision += 1;
  for (const listener of stagedListeners) listener();
}

export function subscribeStagedChatAttachments(listener: () => void): () => void {
  stagedListeners.add(listener);
  return () => {
    stagedListeners.delete(listener);
  };
}

export function stagedChatAttachmentsRevision(): number {
  return stagedRevision;
}

export function stagedChatAttachmentStatus(file: File): StagedChatAttachmentStatus | null {
  return stagedUploads.get(file)?.status ?? null;
}

/** A large file keeps its own resumable upload at send, with its progress and cancel there. */
export function canStageChatAttachment(file: File): boolean {
  return file.size <= MAX_CHAT_ATTACHMENT_BYTES;
}

function stagedFor(
  entry: StagedUpload,
  ownerId: string | undefined,
  context: ChatAttachmentStageContext,
): boolean {
  return (
    entry.ownerId === ownerId &&
    entry.temporary === context.temporary &&
    entry.conversationId === context.conversationId
  );
}

function copyMayExist(entry: StagedUpload): boolean {
  return entry.attachment !== undefined || entry.mayBeStored || entry.leftByEarlierTry;
}

/** Released uploads whose copy is not discarded yet, so leaving the page can still ask for it. */
const releasedUploads = new Map<StagedUpload, File>();

/** Without the attachment the copy is named by its draft alone, which only its own row carries. */
async function letGoOfStoredCopy(
  file: File,
  attachment: Attachment | undefined,
  { authority, draftId }: StagedUpload,
  keepalive = false,
): Promise<void> {
  if (authority && !authority.isCurrent()) return;
  if (attachment && libraryAssets.get(file) === (attachment.assetId ?? attachment.id)) return;
  await discardStoredCopy(file, attachment, sendAs(authority), { draftId, keepalive });
}

/**
 * Stops an upload still running; a finished copy is discarded unless something else uses it. The
 * server finishes storing a file it was asked to store whether or not the page still listens, so
 * that request is waited for and its copy discarded then.
 */
async function discardStaged(file: File, entry: StagedUpload): Promise<void> {
  entry.released = true;
  retireDraftId(file, entry);
  releasedUploads.set(entry, file);
  try {
    if (entry.attachment || entry.status.phase === 'failed') {
      if (copyMayExist(entry)) await letGoOfStoredCopy(file, entry.attachment, entry);
      return;
    }
    if (!entry.mayBeStored) entry.controller.abort();
    await entry.settled;
    await entry.discarded;
  } finally {
    releasedUploads.delete(entry);
  }
}

interface HiddenStagedCopy {
  file: File;
  context: ChatAttachmentStageContext;
  authority: RequestAuthority | undefined;
}

let hiddenStagedCopies: HiddenStagedCopy[] = [];
let pageLifecycleWatched = false;

/**
 * Leaving the page ends the draft, and no unmount runs then, so every copy
 * stored on attach that no send has taken, or that the person removed and that
 * is not discarded yet, is discarded with a request that outlives the page. Best effort: the request leaves only when the CSRF and
 * session tokens are already cached. A page kept in the back-forward cache
 * uploads its files again when it is shown.
 */
function releaseStagedOnPageHide(event: Event): void {
  const persisted = (event as PageTransitionEvent).persisted === true;
  let released = false;
  for (const [entry, file] of releasedUploads) {
    if (!copyMayExist(entry)) continue;
    void letGoOfStoredCopy(file, entry.attachment, entry, true).catch(() => undefined);
  }
  for (const [file, entry] of stagedUploads) {
    if (!copyMayExist(entry) || entry.released) continue;
    stagedUploads.delete(file);
    entry.released = true;
    released = true;
    retireDraftId(file, entry);
    void letGoOfStoredCopy(file, entry.attachment, entry, true).catch(() => undefined);
    if (persisted) {
      hiddenStagedCopies.push({
        file,
        context: {
          temporary: entry.temporary,
          ...(entry.conversationId ? { conversationId: entry.conversationId } : {}),
        },
        authority: entry.authority,
      });
    }
  }
  if (released) announceStaged();
}

function restageOnPageShow(event: Event): void {
  if ((event as PageTransitionEvent).persisted !== true) return;
  const restaged = hiddenStagedCopies;
  hiddenStagedCopies = [];
  for (const { file, context, authority } of restaged) {
    if (!stagedUploads.has(file)) stageChatAttachment(file, context, authority);
  }
}

function watchPageLifecycle(): void {
  if (pageLifecycleWatched || typeof window === 'undefined') return;
  pageLifecycleWatched = true;
  window.addEventListener('pagehide', releaseStagedOnPageHide);
  window.addEventListener('pageshow', restageOnPageShow);
}

/**
 * Starts uploading a draft's file. A file already staged under the same
 * context keeps its upload, finished, running or failed; a failed one is
 * uploaded again only through {@link retryStagedChatAttachment}.
 */
export function stageChatAttachment(
  file: File,
  context: ChatAttachmentStageContext,
  authority?: RequestAuthority,
): void {
  startStaging(file, context, authority, false);
}

function startStaging(
  file: File,
  context: ChatAttachmentStageContext,
  authority: RequestAuthority | undefined,
  leftByEarlierTry: boolean,
): void {
  if (!canStageChatAttachment(file) || (authority && !authority.isCurrent())) return;
  watchPageLifecycle();
  const ownerId = authority?.session.userId;
  const existing = stagedUploads.get(file);
  if (existing && stagedFor(existing, ownerId, context)) return;
  if (existing) {
    stagedUploads.delete(file);
    void discardStaged(file, existing).catch(() => undefined);
  }
  const controller = new AbortController();
  const entry: StagedUpload = {
    ownerId,
    temporary: context.temporary,
    conversationId: context.conversationId,
    authority,
    controller,
    status: { phase: 'preparing' },
    settled: Promise.resolve(null),
    mayBeStored: false,
    leftByEarlierTry,
    released: false,
    draftId: draftIdOf(file),
  };
  const current = () => stagedUploads.get(file) === entry;
  stagedUploads.set(file, entry);
  entry.settled = uploadNow(
    [file],
    {
      temporary: context.temporary,
      ...(context.conversationId ? { conversationId: context.conversationId } : {}),
      signal: controller.signal,
      declineLargeFiles: true,
      draftIds: [entry.draftId],
      onStatus: (status) => {
        if (status.phase === 'verifying') entry.mayBeStored = true;
        else if (status.phase === 'uploading') {
          entry.mayBeStored = false;
          if (entry.released) controller.abort();
        }
        if (!current() || status.phase === 'complete') return;
        entry.status = {
          phase: status.phase,
          ...(status.error ? { error: status.error } : {}),
          ...(status.retryable === undefined ? {} : { retryable: status.retryable }),
        };
        announceStaged();
      },
    },
    authority,
  ).then(
    ([attachment]) => {
      if (!attachment) return null;
      entry.attachment = attachment;
      if (entry.released) {
        entry.discarded = letGoOfStoredCopy(file, attachment, entry);
        entry.discarded.catch(() => undefined);
        return null;
      }
      if (current()) {
        entry.status = { phase: 'complete' };
        announceStaged();
      }
      return attachment;
    },
    (error: unknown) => {
      if (
        error instanceof ManagedCloudChatAttachmentHttpError &&
        !isRetryableAttachmentUploadError(error)
      ) {
        entry.mayBeStored = false;
      }
      if (entry.released && copyMayExist(entry)) {
        entry.discarded = letGoOfStoredCopy(file, undefined, entry);
        entry.discarded.catch(() => undefined);
      }
      if (current() && !entry.released) {
        entry.status =
          entry.status.phase === 'failed'
            ? entry.status
            : {
                phase: 'failed',
                error: error instanceof Error ? error.message : notAttached(file),
                ...(isRetryableAttachmentUploadError(error) ? {} : { retryable: false }),
              };
        announceStaged();
      }
      return null;
    },
  );
  announceStaged();
}

export function retryStagedChatAttachment(
  file: File,
  context: ChatAttachmentStageContext,
  authority?: RequestAuthority,
): void {
  const existing = stagedUploads.get(file);
  if (existing?.status.phase !== 'failed') return;
  stagedUploads.delete(file);
  startStaging(file, context, authority, copyMayExist(existing));
}

/** The person removed the file from the draft: stop its upload and discard what it stored. */
export function releaseStagedChatAttachment(file: File): Promise<void> {
  const entry = stagedUploads.get(file);
  if (!entry) return Promise.resolve();
  stagedUploads.delete(file);
  announceStaged();
  return discardStaged(file, entry);
}

/**
 * Uploads a message's files. A file whose upload started on attach under the
 * same account, retention and chat is taken as it is, waiting for it when it
 * is still running; any other file is uploaded now.
 */
export async function uploadChatAttachments(
  files: File[],
  options: ChatAttachmentUploadOptions = {},
  authority?: RequestAuthority,
): Promise<Attachment[]> {
  const ownerId = authority?.session.userId;
  const context: ChatAttachmentStageContext = {
    temporary: options.temporary === true,
    ...(options.conversationId ? { conversationId: options.conversationId } : {}),
  };
  const taken = new Map<number, StagedUpload>();
  files.forEach((file, index) => {
    const entry = stagedUploads.get(file);
    if (!entry) return;
    stagedUploads.delete(file);
    if (!stagedFor(entry, ownerId, context)) {
      void discardStaged(file, entry).catch(() => undefined);
    } else if (entry.status.phase !== 'failed') {
      // A failed one is uploaded again under the same draft id, which finds the copy it may have.
      taken.set(index, entry);
    }
  });
  if (taken.size > 0) announceStaged();
  const namedOptions = { ...options, draftIds: files.map(draftIdOf) };
  if (taken.size === 0) return uploadNow(files, namedOptions, authority);

  const report = (status: ManagedCloudChatAttachmentUploadStatus) => {
    if (!authority || authority.isCurrent()) options.onStatus?.(status);
  };
  const resolved = new Map<number, Attachment>();
  let uploaded: Attachment[];
  try {
    for (const [index, entry] of taken) {
      const file = files[index]!;
      if (!entry.attachment) report({ index, fileName: file.name, phase: 'uploading' });
      const attachment = await untilSettledOrCancel(entry.settled, options.signal);
      authority?.assertCurrent();
      if (!attachment) continue;
      resolved.set(index, attachment);
      report({ index, fileName: file.name, phase: 'complete' });
    }
    const remaining = files.flatMap((_, index) => (resolved.has(index) ? [] : [index]));
    uploaded =
      remaining.length === 0
        ? []
        : await uploadNow(
            remaining.map((index) => files[index]!),
            {
              ...options,
              draftIds: remaining.map((index) => namedOptions.draftIds[index]),
              onStatus: (status) =>
                options.onStatus?.({ ...status, index: remaining[status.index] ?? status.index }),
            },
            authority,
          );
  } catch (error) {
    // A cancelled send deletes what it stored: the person removed a file from
    // it. Any other failure gives the files back to the draft with the copies
    // already stored for them, so a retry does not upload them again.
    const cancelled = options.signal?.aborted === true;
    for (const [index, entry] of taken) {
      const file = files[index]!;
      if (entry.released || stagedUploads.has(file)) continue;
      if (cancelled) void discardStaged(file, entry).catch(() => undefined);
      else stagedUploads.set(file, entry);
    }
    announceStaged();
    throw error;
  }
  let next = 0;
  return files.map((_, index) => resolved.get(index) ?? uploaded[next++]!);
}
