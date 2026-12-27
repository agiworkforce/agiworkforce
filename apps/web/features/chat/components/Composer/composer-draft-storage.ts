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
  /** Since when a draft waits here, by the server's clock. Absent for a message, which its id finds. */
  since?: number;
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
  /** When the text last changed here, by this device's clock. */
  writtenAt?: number;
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
  const { id, text, since } = value as Record<string, unknown>;
  return (
    typeof id === 'string' &&
    typeof text === 'string' &&
    (since === undefined || typeof since === 'number')
  );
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
    ...writtenAtOf(record?.writtenAt ?? record?.updatedAt),
  };
}

function writtenAtOf(time: unknown): Pick<DraftOrigin, 'writtenAt'> {
  return typeof time === 'number' ? { writtenAt: time } : {};
}

/** Held by a page for as long as it is open, so the others can tell its record from a closed one's. */
function openPageLock(ownerId: string): string {
  return `${DRAFT_STORAGE_PREFIX}:open:${ownerId}`;
}

export interface NewerDraft {
  /** The draft that was written last. */
  draft: string;
  /** The other one, when the person has not seen it leave; '' otherwise. */
  other: string;
  /** How long ago the other one was written, by the clock that dated it; null when that is unknown. */
  otherAgeMs: number | null;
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
  updatedAt = Date.now(),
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
        updatedAt,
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

function pageLocks(): LockManager | undefined {
  return typeof navigator === 'undefined' ? undefined : navigator.locks;
}

export function createComposerDraftStorage(
  storage: Storage,
  ownerId: string,
  previousOwnerIds: readonly string[],
  retirePreviousOwners = false,
  identity: DraftIdentity = PAGE_IDENTITY,
  locks: LockManager | undefined = pageLocks(),
) {
  const untilPageCloses = new Promise<never>(() => undefined);
  locks?.request(openPageLock(ownerId), () => untilPageCloses).catch(() => undefined);
  const isShownHere = (record: StoredDraftRecord): boolean =>
    record.accountId === undefined || record.accountId === identity.reader();
  const authored = (origin: DraftOrigin = {}): DraftOrigin => {
    const accountId = identity.author();
    return {
      ...(accountId === null ? {} : { accountId }),
      ...(origin.tookIn ? { tookIn: origin.tookIn } : {}),
      ...(origin.over ? { over: origin.over } : {}),
      ...writtenAtOf(origin.writtenAt),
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
        // Words that wait in a saved chat are shown once, by the original for as long as it is
        // open. Those of a new chat are claimed by no page, so they are copied.
        const isNewChat = previousKey === draftStorageKey(previousOwnerId, null);
        const unsent = retirePreviousOwners || isNewChat || !locks ? content.unsent : [];
        if (!writeRecord(storage, currentKey, { ...content, queued, unsent }, originOf(record))) {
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
      const origin = { ...originOf(returned), id: returned.id };
      writeRecord(storage, key, content, origin, returned.updatedAt);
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
    else writeRecord(storage, key, content, originOf(record), record?.updatedAt);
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
        ...(content.text === contentOf(current).text ? {} : { writtenAt: Date.now() }),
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

  /**
   * Takes the words that wait in one chat of a page that is closed. The claim on them is held until
   * this page closes, because another page can see this storage a moment later than the lock.
   */
  const claimUnsentAt = async (
    held: LockManager,
    conversationId: string,
    key: string,
    writer: string,
  ): Promise<boolean> => {
    const page = openPageLock(writer);
    const isClosed = await held.request(
      page,
      { mode: 'shared', ifAvailable: true },
      (lock) => lock !== null,
    );
    if (!isClosed) return false;
    return new Promise((answered) => {
      held
        .request(`${page}:${draftScope(conversationId)}`, { ifAvailable: true }, (lock) => {
          const record = lock ? recordAt(key) : null;
          const theirs = contentOf(record);
          if (theirs.unsent.length === 0) return answered(false);
          const unsent = byId([...readUnsent(conversationId), ...theirs.unsent]);
          if (!writeUnsent(conversationId, unsent)) return answered(false);
          const rest = { ...theirs, unsent: [] };
          if (isEmptyContent(rest)) removeKey(storage, key);
          else writeRecord(storage, key, rest, originOf(record), record?.updatedAt);
          answered(true);
          return untilPageCloses;
        })
        .catch(() => answered(false));
    });
  };

  /**
   * The words that waited in this chat on pages of the same account that are closed now. True when
   * there were any, which are then this page's.
   */
  const claimUnsentOfClosedPages = async (conversationId: string): Promise<boolean> => {
    const reader = identity.reader();
    if (!locks || reader === null) return false;
    const prefix = `${DRAFT_STORAGE_PREFIX}:v${DRAFT_RECORD_VERSION}:`;
    const suffix = `:${draftScope(conversationId)}`;
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
    let claimed = false;
    for (const key of keys) {
      if (!key?.startsWith(prefix) || !key.endsWith(suffix)) continue;
      const writer = key.slice(prefix.length, -suffix.length);
      if (writer === ownerId || writer.startsWith('returned-')) continue;
      const record = readRecord(storage, key, DRAFT_RECORD_VERSION);
      if (record?.accountId !== reader || contentOf(record).unsent.length === 0) continue;
      claimed = (await claimUnsentAt(locks, conversationId, key, writer)) || claimed;
    }
    return claimed;
  };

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
    /** Whether the server's copy is one this page neither read before nor saved. */
    isNewsOnServer: (conversationId: string, serverDraft: string): boolean =>
      !serverCopies.get(conversationId)?.includes(textFingerprint(serverDraft.trim())),
    /** The server's copy of this draft was read into the box or saved from it. */
    noteOnServer: (conversationId: string, text: string): void =>
      noteServerCopies(conversationId, [textFingerprint(text.trim())]),
    /** A save that is never answered may have arrived or not, so the copy before it counts too. */
    noteOnItsWay: (conversationId: string, text: string): void =>
      noteServerCopies(conversationId, [
        ...(serverCopies.get(conversationId) ?? []).slice(0, 1),
        textFingerprint(text.trim()),
      ]),
    /**
     * Which of the two drafts was written last. While the server says what it said when the words
     * here were written, they are the newer ones. Otherwise each draft's age decides, each taken
     * from the clock that dated it, so that two clocks are never compared with each other.
     */
    newerOf: (
      conversationId: string,
      serverDraft: string,
      serverDraftAgeMs: number | null,
    ): NewerDraft => {
      const record = currentRecord(conversationId);
      const here = contentOf(record).text;
      const theirs = serverDraft.trim();
      const over = record?.over;
      const only = (draft: string): NewerDraft => ({ draft, other: '', otherAgeMs: null });
      if (!here.trim()) return only(serverDraft);
      if (here.trim() === theirs || over?.includes(textFingerprint(theirs))) return only(here);
      // The server held exactly these words, and what replaced them was written over them.
      const wasReplaced = over?.length === 1 && over[0] === textFingerprint(here.trim());
      if (wasReplaced) return only(serverDraft);
      const { writtenAt } = originOf(record);
      const ageHere = writtenAt === undefined ? null : Date.now() - writtenAt;
      const isNewer = ageHere !== null && serverDraftAgeMs !== null && ageHere < serverDraftAgeMs;
      const [draft, other, otherAgeMs] = isNewer
        ? [here, serverDraft, serverDraftAgeMs]
        : [serverDraft, here, ageHere];
      return draft.includes(other.trim()) ? only(draft) : { draft, other, otherAgeMs };
    },
    readAttachments,
    writeAttachments,
    readQueued,
    writeQueued,
    readUnsent,
    writeUnsent,
    claimUnsentOfClosedPages,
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

/** `serverDraftAgeMs` is how long ago the server's draft was saved, by the server's own clock. */
export function readNewerDraft(
  conversationId: string,
  serverDraft: string,
  serverDraftAgeMs: number | null,
): NewerDraft {
  return (
    currentStorage()?.newerOf(conversationId, serverDraft, serverDraftAgeMs) ?? {
      draft: serverDraft,
      other: '',
      otherAgeMs: null,
    }
  );
}

/** Whether another tab or device wrote the server's draft since this page last knew it. */
export function isNewsOnServer(conversationId: string, serverDraft: string): boolean {
  return currentStorage()?.isNewsOnServer(conversationId, serverDraft) ?? false;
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

export async function claimUnsentOfClosedPages(conversationId: string): Promise<boolean> {
  return (await currentStorage()?.claimUnsentOfClosedPages(conversationId)) ?? false;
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
