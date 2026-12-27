import { computeDerivedArtifactId } from '@agiworkforce/artifacts';
import { UNSENT_WORK_KEPT_DAYS } from '@agiworkforce/cloud-contracts/account-security';
import {
  DRAFT_DOCUMENT_OWNER_KEY,
  onPageAccount,
  pageAuthorId,
  pageReaderId,
} from '@shared/stores/page-account';
import { textFingerprint } from '../../lib/text-fingerprint';

const DRAFT_STORAGE_PREFIX = 'agi-composer-draft';
const DRAFT_RECORD_VERSION = 2;
const LEGACY_DRAFT_RECORD_VERSION = 1;
const NEW_CHAT_DRAFT_KEY = 'new-chat';
const ORPHAN_DRAFT_MAX_AGE_MS = UNSENT_WORK_KEPT_DAYS * 24 * 60 * 60 * 1000;

/** A follow-up waiting for its turn, as its chat's draft record keeps it across a reload. */
export interface StoredQueuedMessage {
  id: string;
  text: string;
  /** Files only this tab held: a reload cannot bring them back, so it names them instead. */
  files?: string[];
  skillId?: string;
  /** The send options chosen when it was written. */
  meta?: object;
  toolsLabel?: string;
  steerId?: string;
  invertFollowUp?: boolean;
  /** The message of the council it waits for. */
  awaits?: string;
  /** Only the person sends it: the end of a reply does not. */
  held?: boolean;
}

/** A message that left the box and that the server has not been seen to hold. */
export interface StoredUnsentQuestion {
  id: string;
  text: string;
}

interface StoredDraftContent {
  text: string;
  /** Files only this tab held: a reload cannot bring them back, so it names them instead. */
  attachments: readonly string[];
  queued: readonly StoredQueuedMessage[];
  unsent: readonly StoredUnsentQuestion[];
}

interface DraftOrigin {
  /** Whose words these are. Absent for a visitor's, which only their own document shows. */
  accountId?: string;
  /** The returned draft these words already took in, so it is not taken in twice. */
  tookIn?: string;
  /**
   * Fingerprints of what the server's copy of the draft could say when these words were written.
   * While it still says one of them, nobody else has changed it and these words are the newer ones.
   */
  over?: string[];
}

interface StoredDraftRecord extends DraftOrigin {
  version: number;
  /** Names one returned draft; see `returnedDraftKey`. */
  id?: string;
  text: string;
  attachments?: string[];
  queued?: StoredQueuedMessage[];
  unsent?: StoredUnsentQuestion[];
  updatedAt?: number;
}

function attachmentNamesOf(record: StoredDraftRecord | null): string[] {
  const names = record?.attachments;
  return Array.isArray(names) ? names.filter((name) => typeof name === 'string') : [];
}

function isStoredQueuedMessage(value: unknown): value is StoredQueuedMessage {
  if (!value || typeof value !== 'object') return false;
  const message = value as Record<string, unknown>;
  return (
    typeof message['id'] === 'string' &&
    typeof message['text'] === 'string' &&
    (message['files'] === undefined ||
      (Array.isArray(message['files']) &&
        message['files'].every((name) => typeof name === 'string'))) &&
    (message['meta'] === undefined ||
      (typeof message['meta'] === 'object' && message['meta'] !== null))
  );
}

function isStoredUnsentQuestion(value: unknown): value is StoredUnsentQuestion {
  if (!value || typeof value !== 'object') return false;
  const { id, text } = value as Record<string, unknown>;
  return typeof id === 'string' && typeof text === 'string';
}

function contentOf(record: StoredDraftRecord | null): StoredDraftContent {
  const queued: unknown = record?.queued;
  const unsent: unknown = record?.unsent;
  return {
    text: record?.text ?? '',
    attachments: attachmentNamesOf(record),
    queued: Array.isArray(queued) ? queued.filter(isStoredQueuedMessage) : [],
    unsent: Array.isArray(unsent) ? unsent.filter(isStoredUnsentQuestion) : [],
  };
}

function isEmptyContent(content: StoredDraftContent): boolean {
  return (
    !content.text &&
    content.attachments.length === 0 &&
    content.queued.length === 0 &&
    content.unsent.length === 0
  );
}

function isEmptyRecord(record: StoredDraftRecord): boolean {
  return isEmptyContent(contentOf(record));
}

/** Each entry once, in order. */
function byId<Entry extends { id: string }>(entries: readonly Entry[]): Entry[] {
  return [...new Map(entries.map((entry) => [entry.id, entry] as const)).values()];
}

interface DocumentOwnerState {
  current: string;
  previous: string[];
}

function draftScope(conversationId: string | null): string {
  return encodeURIComponent(conversationId ?? NEW_CHAT_DRAFT_KEY);
}

/**
 * Words that came back after a session ended belong to no document: every page of the account reads
 * them, until one of them sends or deletes them.
 */
function returnedDraftKey(accountId: string, scope: string): string {
  return `${DRAFT_STORAGE_PREFIX}:v${DRAFT_RECORD_VERSION}:returned-${encodeURIComponent(accountId)}:${scope}`;
}

function originOf(record: StoredDraftRecord | null): DraftOrigin {
  return {
    ...(typeof record?.accountId === 'string' ? { accountId: record.accountId } : {}),
    ...(typeof record?.tookIn === 'string' ? { tookIn: record.tookIn } : {}),
    ...(Array.isArray(record?.over) ? { over: record.over } : {}),
  };
}

/** Each text once, in order, leaving out one that a later text already contains. */
function joinTexts(texts: readonly string[]): string {
  const written = [...new Set(texts.map((text) => text.trim()).filter(Boolean))];
  return written
    .filter((text) => !written.some((other) => other !== text && other.includes(text)))
    .join('\n\n');
}

function draftStorageKey(ownerId: string, conversationId: string | null): string {
  return `${DRAFT_STORAGE_PREFIX}:v${DRAFT_RECORD_VERSION}:${ownerId}:${draftScope(conversationId)}`;
}

function readRecord(storage: Storage, key: string, version: number): StoredDraftRecord | null {
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }
  if (raw === null) return null;
  try {
    const record: unknown = JSON.parse(raw);
    if (
      !record ||
      typeof record !== 'object' ||
      !('version' in record) ||
      record.version !== version ||
      !('text' in record) ||
      typeof record.text !== 'string'
    ) {
      return { version, text: '' };
    }
    return record as StoredDraftRecord;
  } catch {
    return { version, text: '' };
  }
}

function writeRecord(
  storage: Storage,
  key: string,
  { text, attachments, queued, unsent }: StoredDraftContent,
  origin: DraftOrigin & { id?: string },
): boolean {
  try {
    storage.setItem(
      key,
      JSON.stringify({
        version: DRAFT_RECORD_VERSION,
        text,
        ...(attachments.length > 0 ? { attachments } : {}),
        ...(queued.length > 0 ? { queued } : {}),
        ...(unsent.length > 0 ? { unsent } : {}),
        ...origin,
        updatedAt: Date.now(),
      }),
    );
    return true;
  } catch {
    return false;
  }
}

function removeKey(storage: Storage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // A key that cannot be removed is reaped by the orphan sweep or at sign-out.
  }
}

function sweepOrphanDrafts(storage: Storage, liveOwnerIds: ReadonlySet<string>): void {
  const prefix = `${DRAFT_STORAGE_PREFIX}:v${DRAFT_RECORD_VERSION}:`;
  const expired: string[] = [];
  const unstamped: Array<{ key: string; record: StoredDraftRecord }> = [];
  try {
    const now = Date.now();
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (!key?.startsWith(prefix)) continue;
      const ownerId = key.slice(prefix.length).split(':')[0] as string;
      if (liveOwnerIds.has(ownerId)) continue;
      const record = readRecord(storage, key, DRAFT_RECORD_VERSION);
      if (!record) continue;
      if (isEmptyRecord(record)) expired.push(key);
      else if (typeof record.updatedAt !== 'number') unstamped.push({ key, record });
      else if (now - record.updatedAt > ORPHAN_DRAFT_MAX_AGE_MS) expired.push(key);
    }
  } catch {
    return;
  }
  for (const key of expired) removeKey(storage, key);
  for (const { key, record } of unstamped) {
    writeRecord(storage, key, contentOf(record), {
      ...originOf(record),
      ...(record.id ? { id: record.id } : {}),
    });
  }
}

export interface DraftIdentity {
  author: () => string | null;
  reader: () => string | null;
}

const PAGE_IDENTITY: DraftIdentity = { author: pageAuthorId, reader: pageReaderId };

export function createComposerDraftStorage(
  storage: Storage,
  ownerId: string,
  previousOwnerIds: readonly string[],
  retirePreviousOwners = false,
  identity: DraftIdentity = PAGE_IDENTITY,
) {
  const isShownHere = (record: StoredDraftRecord): boolean =>
    record.accountId === undefined || record.accountId === identity.reader();
  const authored = (origin: DraftOrigin = {}): DraftOrigin => {
    const accountId = identity.author();
    return {
      ...(accountId === null ? {} : { accountId }),
      ...(origin.tookIn ? { tookIn: origin.tookIn } : {}),
      ...(origin.over ? { over: origin.over } : {}),
    };
  };
  /** By chat: what the server's copy of the draft was last seen to say, then a save on its way. */
  const serverCopies = new Map<string, string[]>();

  let migrationComplete = true;
  for (const previousOwnerId of previousOwnerIds) {
    if (previousOwnerId === ownerId) continue;
    const previousPrefix = `${DRAFT_STORAGE_PREFIX}:v${DRAFT_RECORD_VERSION}:${previousOwnerId}:`;
    const keys: string[] = [];
    try {
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index);
        if (key?.startsWith(previousPrefix)) keys.push(key);
      }
    } catch {
      migrationComplete = false;
    }
    for (const previousKey of keys) {
      const currentKey = `${DRAFT_STORAGE_PREFIX}:v${DRAFT_RECORD_VERSION}:${ownerId}:${previousKey.slice(previousPrefix.length)}`;
      const record = readRecord(storage, previousKey, DRAFT_RECORD_VERSION);
      // Another account's words stay where they are, for it to find or the sweep to remove.
      if (!record || !isShownHere(record)) {
        migrationComplete = false;
        continue;
      }
      if (readRecord(storage, currentKey, DRAFT_RECORD_VERSION) === null) {
        const content = contentOf(record);
        // A copied tab may still have its original open, and both would see the
        // same reply end: only a reload keeps a message sending on its own.
        const queued = retirePreviousOwners
          ? content.queued
          : content.queued.map((message) => ({ ...message, held: true }));
        if (!writeRecord(storage, currentKey, { ...content, queued }, originOf(record))) {
          migrationComplete = false;
          continue;
        }
      }
      if (retirePreviousOwners) {
        try {
          storage.removeItem(previousKey);
        } catch {
          migrationComplete = false;
        }
      }
    }
  }

  sweepOrphanDrafts(storage, new Set([ownerId, ...previousOwnerIds]));

  const recordAt = (key: string, version = DRAFT_RECORD_VERSION): StoredDraftRecord | null => {
    const record = readRecord(storage, key, version);
    return record && isShownHere(record) ? record : null;
  };

  const ownRecord = (conversationId: string | null): StoredDraftRecord | null =>
    recordAt(draftStorageKey(ownerId, conversationId));

  const returnedKey = (conversationId: string | null): string | null => {
    const reader = identity.reader();
    return reader === null ? null : returnedDraftKey(reader, draftScope(conversationId));
  };

  const returnedRecord = (conversationId: string | null): StoredDraftRecord | null => {
    const key = returnedKey(conversationId);
    return key === null ? null : recordAt(key);
  };

  /** This document's copy, made from the one it follows on when it has none of its own yet. */
  const settledRecord = (conversationId: string | null): StoredDraftRecord | null => {
    const current = ownRecord(conversationId);
    if (current) return current;
    const currentKey = draftStorageKey(ownerId, conversationId);
    for (const previousOwnerId of previousOwnerIds) {
      const previous = recordAt(draftStorageKey(previousOwnerId, conversationId));
      if (previous) {
        const content = { ...contentOf(previous), queued: [], unsent: [] };
        writeRecord(storage, currentKey, content, originOf(previous));
        return { ...previous, queued: [], unsent: [] };
      }
    }
    const legacyKey = `${DRAFT_STORAGE_PREFIX}:v${LEGACY_DRAFT_RECORD_VERSION}:${draftScope(conversationId)}`;
    const legacy = recordAt(legacyKey, LEGACY_DRAFT_RECORD_VERSION);
    // The new copy is durable then; an old key that cannot go waits for sign-out cleanup.
    if (legacy && writeRecord(storage, currentKey, contentOf(legacy), authored())) {
      removeKey(storage, legacyKey);
    }
    return legacy;
  };

  /** What is written here, with what came back for the account in front of it, once. */
  const currentRecord = (conversationId: string | null): StoredDraftRecord | null => {
    const own = settledRecord(conversationId);
    const returned = returnedRecord(conversationId);
    if (!returned?.id || own?.tookIn === returned.id) return own;
    const mine = contentOf(own);
    const back = contentOf(returned);
    const content: StoredDraftContent = {
      text: joinTexts([back.text, mine.text]),
      attachments: [...new Set([...back.attachments, ...mine.attachments])],
      queued: byId([...back.queued, ...mine.queued]),
      unsent: byId([...back.unsent, ...mine.unsent]),
    };
    const origin = { ...authored(originOf(own)), tookIn: returned.id };
    writeRecord(storage, draftStorageKey(ownerId, conversationId), content, origin);
    return { ...content, ...origin, version: DRAFT_RECORD_VERSION } as StoredDraftRecord;
  };

  const read = (conversationId: string | null): string =>
    contentOf(currentRecord(conversationId)).text;

  /** What was sent or deleted here is gone for the other pages of the account as well. */
  const settleReturned = (conversationId: string | null, left: StoredDraftContent): void => {
    const key = returnedKey(conversationId);
    const returned = returnedRecord(conversationId);
    if (key === null || !returned?.id) return;
    const back = contentOf(returned);
    const stillWaiting = new Set([...left.queued, ...left.unsent].map((message) => message.id));
    const content: StoredDraftContent = {
      text: left.text.trim() ? back.text : '',
      attachments: left.text.trim() || left.attachments.length > 0 ? back.attachments : [],
      queued: back.queued.filter((message) => stillWaiting.has(message.id)),
      unsent: back.unsent.filter((message) => stillWaiting.has(message.id)),
    };
    if (isEmptyContent(content)) {
      removeKey(storage, key);
    } else if (JSON.stringify(content) !== JSON.stringify(back)) {
      writeRecord(storage, key, content, { ...originOf(returned), id: returned.id });
    }
  };

  // An emptied draft removes every copy this document could inherit it from, so
  // nothing is left to read back and no empty record is stored.
  const remove = (conversationId: string | null): void => {
    removeKey(storage, draftStorageKey(ownerId, conversationId));
    for (const previousOwnerId of previousOwnerIds) {
      removeKey(storage, draftStorageKey(previousOwnerId, conversationId));
    }
    removeKey(
      storage,
      `${DRAFT_STORAGE_PREFIX}:v${LEGACY_DRAFT_RECORD_VERSION}:${draftScope(conversationId)}`,
    );
  };

  /**
   * A saved chat's draft follows the account, so the words in this box can be the ones another tab
   * of the browser wrote down, and that copy outlives its tab. It counts for as long as the words
   * are in the box here: once they are sent, deleted or changed, it would only bring them back.
   */
  const copiesOfDraft = new Map<string, { key: string; text: string }[]>();
  const copiesWithin = (scope: string, text: string): { key: string; text: string }[] => {
    const prefix = `${DRAFT_STORAGE_PREFIX}:v${DRAFT_RECORD_VERSION}:`;
    const found: { key: string; text: string }[] = [];
    try {
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index);
        if (!key?.startsWith(prefix) || !key.endsWith(`:${scope}`)) continue;
        const writer = key.slice(prefix.length, -scope.length - 1);
        if (writer === ownerId || writer.startsWith('returned-')) continue;
        const copy = contentOf(recordAt(key)).text.trim();
        if (copy && text.includes(copy)) found.push({ key, text: copy });
      }
    } catch {
      return [];
    }
    return found;
  };
  const forgetCopy = ({ key, text }: { key: string; text: string }): void => {
    const record = recordAt(key);
    const { text: kept, queued, unsent } = contentOf(record);
    if (kept.trim() !== text) return;
    const content = { text: '', attachments: [], queued, unsent };
    if (isEmptyContent(content)) removeKey(storage, key);
    else writeRecord(storage, key, content, originOf(record));
  };
  const settleCopies = (conversationId: string | null, before: string, after: string): void => {
    if (conversationId === null || before === after) return;
    const scope = draftScope(conversationId);
    const known = copiesOfDraft.get(scope) ?? copiesWithin(scope, before);
    const left = known.filter((copy) => {
      if (after.includes(copy.text)) return true;
      forgetCopy(copy);
      return false;
    });
    if (!after.trim()) {
      copiesOfDraft.delete(scope);
      return;
    }
    // Words put there in one go came from somewhere; those typed or deleted by hand did not.
    const arrived = !before.trim() || !(after.includes(before) || before.includes(after));
    copiesOfDraft.set(scope, arrived ? copiesWithin(scope, after) : left);
  };

  const store = (conversationId: string | null, change: Partial<StoredDraftContent>): boolean => {
    const current = currentRecord(conversationId);
    const content = { ...contentOf(current), ...change };
    settleReturned(conversationId, content);
    settleCopies(conversationId, contentOf(current).text, content.text);
    if (!isEmptyContent({ ...content, text: content.text.trim() })) {
      const over = conversationId === null ? undefined : serverCopies.get(conversationId);
      return writeRecord(storage, draftStorageKey(ownerId, conversationId), content, {
        ...authored(originOf(current)),
        ...(over ? { over } : {}),
      });
    }
    remove(conversationId);
    return true;
  };

  const write = (conversationId: string | null, text: string): boolean =>
    store(conversationId, { text });

  const noteServerCopies = (conversationId: string, copies: string[]): void => {
    serverCopies.set(conversationId, copies);
    if (ownRecord(conversationId)) store(conversationId, {});
  };

  const readQueued = (conversationId: string | null): StoredQueuedMessage[] => [
    ...contentOf(currentRecord(conversationId)).queued,
  ];

  const writeQueued = (
    conversationId: string | null,
    queued: readonly StoredQueuedMessage[],
  ): boolean => store(conversationId, { queued });

  const readUnsent = (conversationId: string | null): StoredUnsentQuestion[] => [
    ...contentOf(currentRecord(conversationId)).unsent,
  ];

  const writeUnsent = (
    conversationId: string | null,
    unsent: readonly StoredUnsentQuestion[],
  ): boolean => store(conversationId, { unsent });

  const readAttachments = (conversationId: string | null): string[] =>
    attachmentNamesOf(currentRecord(conversationId));

  const inheritable = (conversationId: string | null): boolean =>
    previousOwnerIds.some(
      (previousOwnerId) =>
        previousOwnerId !== ownerId &&
        readRecord(
          storage,
          draftStorageKey(previousOwnerId, conversationId),
          DRAFT_RECORD_VERSION,
        ) !== null,
    );

  // Emptying only the file names leaves other documents' records alone: a
  // duplicated tab inherits them from a tab that still holds the files. A blank
  // record of its own stops this document inheriting them again.
  const writeAttachments = (
    conversationId: string | null,
    attachments: readonly string[],
  ): boolean => {
    const { text, queued, unsent } = contentOf(currentRecord(conversationId));
    if (!isEmptyContent({ text: text.trim(), attachments, queued, unsent })) {
      return store(conversationId, { attachments });
    }
    if (inheritable(conversationId)) {
      return writeRecord(
        storage,
        draftStorageKey(ownerId, conversationId),
        contentOf(null),
        authored(originOf(currentRecord(conversationId))),
      );
    }
    removeKey(storage, draftStorageKey(ownerId, conversationId));
    return true;
  };

  return {
    read,
    write,
    /** The server's copy of this draft was read into the box or saved from it. */
    noteOnServer: (conversationId: string, text: string): void =>
      noteServerCopies(conversationId, [textFingerprint(text.trim())]),
    /** A save that is never answered may have arrived or not, so the copy before it counts too. */
    noteOnItsWay: (conversationId: string, text: string): void =>
      noteServerCopies(conversationId, [
        ...(serverCopies.get(conversationId) ?? []).slice(0, 1),
        textFingerprint(text.trim()),
      ]),
    readAheadOf: (conversationId: string, serverDraft: string): string => {
      const record = currentRecord(conversationId);
      const isAhead = record?.over?.includes(textFingerprint(serverDraft.trim())) === true;
      return isAhead ? contentOf(record).text : '';
    },
    readAttachments,
    writeAttachments,
    readQueued,
    writeQueued,
    readUnsent,
    writeUnsent,
    // The draft goes; messages that already left the box were never part of it.
    clear: (conversationId: string | null): void => {
      const { text, queued, unsent } = contentOf(currentRecord(conversationId));
      settleReturned(conversationId, { text: '', attachments: [], queued, unsent });
      settleCopies(conversationId, text, '');
      remove(conversationId);
      if (queued.length > 0 || unsent.length > 0) store(conversationId, { queued, unsent });
    },
    /** Words typed before the account was known are that account's once it is. */
    signOwn: (): void => {
      const accountId = identity.author();
      if (accountId === null) return;
      const prefix = `${DRAFT_STORAGE_PREFIX}:v${DRAFT_RECORD_VERSION}:${ownerId}:`;
      const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
      for (const key of keys) {
        if (!key?.startsWith(prefix)) continue;
        const record = readRecord(storage, key, DRAFT_RECORD_VERSION);
        if (!record || record.accountId !== undefined || isEmptyRecord(record)) continue;
        writeRecord(storage, key, contentOf(record), { ...originOf(record), accountId });
      }
    },
    migrationComplete,
  };
}

let activeStorage: ReturnType<typeof createComposerDraftStorage> | null | undefined;

function currentStorage(): ReturnType<typeof createComposerDraftStorage> | null {
  if (activeStorage !== undefined) return activeStorage;
  if (typeof window === 'undefined') return null;
  try {
    const rawOwner = window.sessionStorage.getItem(DRAFT_DOCUMENT_OWNER_KEY);
    let previousOwnerState: DocumentOwnerState | null = null;
    if (rawOwner) {
      try {
        const parsed: unknown = JSON.parse(rawOwner);
        if (
          parsed &&
          typeof parsed === 'object' &&
          'current' in parsed &&
          typeof parsed.current === 'string' &&
          'previous' in parsed &&
          Array.isArray(parsed.previous) &&
          parsed.previous.every((value) => typeof value === 'string')
        ) {
          previousOwnerState = parsed as DocumentOwnerState;
        }
      } catch {
        previousOwnerState = null;
      }
    }
    const random = new Uint8Array(16);
    window.crypto.getRandomValues(random);
    const ownerId = Array.from(random, (byte) => byte.toString(16).padStart(2, '0')).join('');
    const previousOwnerIds = previousOwnerState
      ? [previousOwnerState.current, ...previousOwnerState.previous]
      : [];
    window.sessionStorage.setItem(
      DRAFT_DOCUMENT_OWNER_KEY,
      JSON.stringify({ current: ownerId, previous: previousOwnerIds }),
    );
    let retirePreviousOwners = false;
    try {
      const navigation = window.performance.getEntriesByType('navigation')[0] as
        PerformanceNavigationTiming | undefined;
      retirePreviousOwners = navigation?.type === 'reload';
    } catch {
      retirePreviousOwners = false;
    }
    activeStorage = createComposerDraftStorage(
      window.localStorage,
      ownerId,
      previousOwnerIds,
      retirePreviousOwners,
    );
    if (activeStorage.migrationComplete) {
      window.sessionStorage.setItem(
        DRAFT_DOCUMENT_OWNER_KEY,
        JSON.stringify({ current: ownerId, previous: [] }),
      );
    }
    return activeStorage;
  } catch {
    activeStorage = null;
    return null;
  }
}

export function readPersistedDraft(conversationId: string | null): string {
  return currentStorage()?.read(conversationId) ?? '';
}

export function writePersistedDraft(conversationId: string | null, text: string): boolean {
  return currentStorage()?.write(conversationId, text) ?? false;
}

/** The words of this browser when they were written over what the server still has; '' otherwise. */
export function readDraftAheadOfServer(conversationId: string, serverDraft: string): string {
  return currentStorage()?.readAheadOf(conversationId, serverDraft) ?? '';
}

export function noteDraftOnServer(conversationId: string, text: string): void {
  currentStorage()?.noteOnServer(conversationId, text);
}

export function noteDraftOnItsWay(conversationId: string, text: string): void {
  currentStorage()?.noteOnItsWay(conversationId, text);
}

export function readPersistedDraftAttachments(conversationId: string | null): string[] {
  return currentStorage()?.readAttachments(conversationId) ?? [];
}

export function writePersistedDraftAttachments(
  conversationId: string | null,
  attachments: readonly string[],
): boolean {
  return currentStorage()?.writeAttachments(conversationId, attachments) ?? false;
}

export function readPersistedQueue(conversationId: string | null): StoredQueuedMessage[] {
  return currentStorage()?.readQueued(conversationId) ?? [];
}

export function writePersistedQueue(
  conversationId: string | null,
  queued: readonly StoredQueuedMessage[],
): boolean {
  return currentStorage()?.writeQueued(conversationId, queued) ?? false;
}

export function readPersistedUnsent(conversationId: string | null): StoredUnsentQuestion[] {
  return currentStorage()?.readUnsent(conversationId) ?? [];
}

export function writePersistedUnsent(
  conversationId: string | null,
  unsent: readonly StoredUnsentQuestion[],
): boolean {
  return currentStorage()?.writeUnsent(conversationId, unsent) ?? false;
}

export function clearPersistedDraft(conversationId: string | null): void {
  currentStorage()?.clear(conversationId);
}

const adoptionListeners = new Set<() => void>();

function announceDrafts(): void {
  for (const listener of adoptionListeners) listener();
}

/** Called when a composer that has already read its draft should read it again. */
export function onKeptDraftsAdopted(listener: () => void): () => void {
  adoptionListeners.add(listener);
  return () => void adoptionListeners.delete(listener);
}

// Which saved words this page may show depends on the account, which is known after the page is.
onPageAccount(() => {
  try {
    currentStorage()?.signOwn();
  } catch {
    // Unsigned words are still this document's; they are only not kept when the session ends.
  }
  announceDrafts();
});

/**
 * Drafts kept through an ended session, from however many tabs, come back into the chats they were
 * written in, for every page of the account, with every waiting message held so that only the
 * person sends it. Records of any other account are left out.
 */
export function adoptKeptDrafts(
  accountId: string,
  entries: Readonly<Record<string, string>>,
): void {
  const storage = window.localStorage;
  const byScope = new Map<string, StoredDraftRecord[]>();
  for (const [key, raw] of Object.entries(entries)) {
    const record = JSON.parse(raw) as StoredDraftRecord | null;
    if (typeof record?.text !== 'string' || record.accountId !== accountId) continue;
    const scope = key.slice(key.lastIndexOf(':') + 1);
    byScope.set(scope, [...(byScope.get(scope) ?? []), record]);
  }
  for (const [scope, records] of byScope) {
    const key = returnedDraftKey(accountId, scope);
    const waiting = readRecord(storage, key, DRAFT_RECORD_VERSION);
    const parts = [...(waiting ? [waiting] : []), ...records]
      .sort((a, b) => (a.updatedAt ?? 0) - (b.updatedAt ?? 0))
      .map(contentOf);
    const queued = new Map(
      parts.flatMap((part) =>
        part.queued.map((message) => [message.id, { ...message, held: true }] as const),
      ),
    );
    const content: StoredDraftContent = {
      text: joinTexts(parts.map((part) => part.text)),
      attachments: [...new Set(parts.flatMap((part) => part.attachments))],
      queued: [...queued.values()],
      unsent: byId(parts.flatMap((part) => part.unsent)),
    };
    if (!writeRecord(storage, key, content, { accountId, id: returnedId(content) })) {
      throw new Error('kept drafts did not fit in the browser storage');
    }
  }
  if (byScope.size > 0) announceDrafts();
}

/** The same words that come back twice, because a page went away in between, are one draft. */
function returnedId(content: StoredDraftContent): string {
  return computeDerivedArtifactId('returned-draft', JSON.stringify(content), 0);
}

export function __resetComposerDraftStorageForTests(): void {
  activeStorage = undefined;
}
