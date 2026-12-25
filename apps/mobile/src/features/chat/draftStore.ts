import { mmkvStorage, storage } from '@/lib/mmkv';
import { captureCloudAccountEpoch } from '@/src/features/auth/services/cloudAccountSession';
import type { Attachment } from './components/AttachmentPreview';
import { stagedComposerAttachmentUris } from './composerHandoff';

const PREFIX = 'composer-draft:';
const DRAFT_RECORD_VERSION = 1;

export const NEW_CHAT_DRAFT_KEY = 'new-chat';

export type DraftProvenance = { scope: 'local' } | { scope: 'cloud'; ownerId: string };

export type DraftAttachment = Omit<Attachment, 'sendFailed' | 'unavailable'>;

interface StoredDraftRecord {
  version: typeof DRAFT_RECORD_VERSION;
  text: string;
  provenance: DraftProvenance;
  attachments?: DraftAttachment[];
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function storedAttachment(value: unknown, provenance: DraftProvenance): DraftAttachment | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  const { id, uri, mimeType, fileName } = item;
  if (
    typeof id !== 'string' ||
    typeof uri !== 'string' ||
    typeof mimeType !== 'string' ||
    typeof fileName !== 'string'
  ) {
    return null;
  }
  const assetId = optionalString(item.assetId);
  if (assetId !== undefined && provenance.scope !== 'cloud') return null;
  const attachment: DraftAttachment = { id, uri, mimeType, fileName };
  const width = optionalNumber(item.width);
  const height = optionalNumber(item.height);
  const fileSize = optionalNumber(item.fileSize);
  const pastedText = optionalString(item.pastedText);
  if (width !== undefined) attachment.width = width;
  if (height !== undefined) attachment.height = height;
  if (fileSize !== undefined) attachment.fileSize = fileSize;
  if (assetId !== undefined) attachment.assetId = assetId;
  if (pastedText !== undefined) attachment.pastedText = pastedText;
  return attachment;
}

function storedAttachments(value: unknown, provenance: DraftProvenance): DraftAttachment[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const attachment = storedAttachment(item, provenance);
    return attachment ? [attachment] : [];
  });
}

function normalizedOwnerId(ownerId: unknown): string | null {
  return typeof ownerId === 'string' && ownerId.trim().length > 0 ? ownerId.trim() : null;
}

function normalizedProvenance(value: unknown): DraftProvenance | null {
  if (!value || typeof value !== 'object') return null;
  const provenance = value as Record<string, unknown>;
  if (provenance.scope === 'local') return { scope: 'local' };
  const ownerId = normalizedOwnerId(provenance.ownerId);
  return provenance.scope === 'cloud' && ownerId ? { scope: 'cloud', ownerId } : null;
}

function hasSameProvenance(left: DraftProvenance, right: DraftProvenance): boolean {
  if (left.scope !== right.scope) return false;
  if (left.scope === 'local') return true;
  return left.ownerId === (right as { scope: 'cloud'; ownerId: string }).ownerId;
}

function scopedStorageKey(key: string, provenance: DraftProvenance): string {
  const scopeKey =
    provenance.scope === 'local' ? 'local' : `cloud:${encodeURIComponent(provenance.ownerId)}`;
  return `${PREFIX}v${DRAFT_RECORD_VERSION}:${scopeKey}:${encodeURIComponent(key)}`;
}

function parseStoredDraft(raw: string): StoredDraftRecord | null {
  try {
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== 'object') return null;
    const record = value as Record<string, unknown>;
    const provenance = normalizedProvenance(record.provenance);
    if (record.version !== DRAFT_RECORD_VERSION || typeof record.text !== 'string' || !provenance) {
      return null;
    }
    const attachments = storedAttachments(record.attachments, provenance);
    return {
      version: DRAFT_RECORD_VERSION,
      text: record.text,
      provenance,
      ...(attachments.length > 0 ? { attachments } : {}),
    };
  } catch {
    return null;
  }
}

function provenanceIsReadable(provenance: DraftProvenance): boolean {
  if (provenance.scope === 'local') return true;
  return captureCloudAccountEpoch()?.ownerId === provenance.ownerId;
}

function readDraftRecord(
  key: string | undefined,
  provenance: DraftProvenance | undefined,
): StoredDraftRecord | null {
  if (!key) return null;
  try {
    const safeProvenance = normalizedProvenance(provenance);
    if (!safeProvenance || !provenanceIsReadable(safeProvenance)) {
      mmkvStorage.removeItem(PREFIX + key);
      return null;
    }
    const storageKey = scopedStorageKey(key, safeProvenance);
    const raw = mmkvStorage.getItem(storageKey) as string | null;
    if (!raw) return null;
    const record = parseStoredDraft(raw);
    if (!record || !hasSameProvenance(record.provenance, safeProvenance)) {
      mmkvStorage.removeItem(storageKey);
      return null;
    }
    return record;
  } catch {
    return null;
  }
}

export function getDraft(key: string | undefined, provenance?: DraftProvenance): string {
  return readDraftRecord(key, provenance)?.text ?? '';
}

export function getDraftAttachments(
  key: string | undefined,
  provenance?: DraftProvenance,
): DraftAttachment[] {
  return readDraftRecord(key, provenance)?.attachments ?? [];
}

export function setDraft(
  key: string | undefined,
  text: string,
  provenance?: DraftProvenance,
  attachments: readonly Attachment[] = [],
): void {
  if (!key) return;
  try {
    const safeProvenance = normalizedProvenance(provenance);
    if (!safeProvenance) {
      mmkvStorage.removeItem(PREFIX + key);
      return;
    }
    const storageKey = scopedStorageKey(key, safeProvenance);
    if (safeProvenance.scope === 'cloud') {
      const currentAccount = captureCloudAccountEpoch();
      if (!currentAccount) return;
      if (currentAccount.ownerId !== safeProvenance.ownerId) return;
    }
    const keptAttachments = storedAttachments(
      attachments.map(({ sendFailed: _sendFailed, unavailable: _unavailable, ...rest }) => rest),
      safeProvenance,
    );
    if (text.trim().length === 0 && keptAttachments.length === 0) {
      mmkvStorage.removeItem(storageKey);
      return;
    }

    mmkvStorage.removeItem(PREFIX + key);
    const record: StoredDraftRecord = {
      version: DRAFT_RECORD_VERSION,
      text,
      provenance: safeProvenance,
      ...(keptAttachments.length > 0 ? { attachments: keptAttachments } : {}),
    };
    mmkvStorage.setItem(storageKey, JSON.stringify(record));
  } catch {
    // Persisting a draft must never throw into the render path.
  }
}

export function clearDraft(key: string | undefined, provenance?: DraftProvenance): void {
  if (!key) return;
  try {
    const safeProvenance = normalizedProvenance(provenance);
    if (safeProvenance) {
      mmkvStorage.removeItem(scopedStorageKey(key, safeProvenance));
    }
    mmkvStorage.removeItem(PREFIX + key);
  } catch {
    // non-fatal
  }
}

interface AwaitedDraftOwner {
  ownerId: string;
  chatsOnlyOnThisPhone: ReadonlySet<string>;
}

let awaitedOwner: AwaitedDraftOwner | null = null;

function storedCloudDraftKeys(ownerId: string): string[] {
  const prefix = scopedStorageKey('', { scope: 'cloud', ownerId });
  return (storage.getAllKeys?.() ?? [])
    .filter((storageKey) => storageKey.startsWith(prefix))
    .map((storageKey) => decodeURIComponent(storageKey.slice(prefix.length)));
}

/**
 * Keeps the drafts of an account whose session ended without the person asking.
 * A chat that never reached the server is gone when they sign in again, so the
 * words written for it move to the new-chat composer.
 */
export function keepDraftsForReturningOwner(
  ownerId: string,
  chatsOnlyOnThisPhone: ReadonlySet<string>,
): void {
  const owner = normalizedOwnerId(ownerId);
  if (!owner) return;
  const chats = new Set([
    ...(awaitedOwner?.ownerId === owner ? awaitedOwner.chatsOnlyOnThisPhone : []),
    ...chatsOnlyOnThisPhone,
  ]);
  awaitedOwner = { ownerId: owner, chatsOnlyOnThisPhone: chats };
  const provenance: DraftProvenance = { scope: 'cloud', ownerId: owner };
  for (const key of storedCloudDraftKeys(owner)) {
    if (!chats.has(key)) continue;
    const storageKey = scopedStorageKey(key, provenance);
    const record = parseStoredDraft((mmkvStorage.getItem(storageKey) as string | null) ?? '');
    if (!record || addToDraft(key, record.text, provenance, record.attachments)) {
      mmkvStorage.removeItem(storageKey);
    }
  }
}

/**
 * Puts words that were not sent in front of what the draft already holds. It
 * also works for the account whose session just ended, which no composer may
 * write for, because the refusal of a send can arrive after the session ends.
 */
export function addToDraft(
  key: string | undefined,
  text: string,
  provenance: DraftProvenance | undefined,
  attachments: readonly DraftAttachment[] = [],
): boolean {
  const safeProvenance = normalizedProvenance(provenance);
  if (!key || !safeProvenance) return false;
  const awaited =
    safeProvenance.scope === 'cloud' &&
    captureCloudAccountEpoch() === null &&
    awaitedOwner?.ownerId === safeProvenance.ownerId
      ? awaitedOwner
      : null;
  if (!awaited && !provenanceIsReadable(safeProvenance)) return false;
  const target = awaited?.chatsOnlyOnThisPhone.has(key) ? NEW_CHAT_DRAFT_KEY : key;
  try {
    const storageKey = scopedStorageKey(target, safeProvenance);
    const kept = parseStoredDraft((mmkvStorage.getItem(storageKey) as string | null) ?? '');
    const joined = [text, kept?.text ?? ''].filter((part) => part.trim()).join('\n\n');
    const files = [...storedAttachments(attachments, safeProvenance), ...(kept?.attachments ?? [])];
    if (!joined && files.length === 0) return true;
    const record = JSON.stringify({
      version: DRAFT_RECORD_VERSION,
      text: joined,
      provenance: safeProvenance,
      ...(files.length > 0 ? { attachments: files } : {}),
    } satisfies StoredDraftRecord);
    mmkvStorage.setItem(storageKey, record);
    return mmkvStorage.getItem(storageKey) === record;
  } catch {
    return false;
  }
}

/** Without an owner every Cloud draft on the phone goes; with one, only that account's. */
export function clearAccountScopedDrafts(ownerId?: string): void {
  const owner = normalizedOwnerId(ownerId);
  if (!owner || awaitedOwner?.ownerId === owner) awaitedOwner = null;
  const keys = storage.getAllKeys?.() ?? [];
  for (const storageKey of keys) {
    if (!storageKey.startsWith(PREFIX)) continue;
    const raw = mmkvStorage.getItem(storageKey) as string | null;
    const provenance = raw ? parseStoredDraft(raw)?.provenance : undefined;
    if (provenance?.scope === 'local') continue;
    if (owner && provenance && provenance.ownerId !== owner) continue;
    mmkvStorage.removeItem(storageKey);
  }
}

/**
 * The files every stored draft, and every composer hand-off not yet taken,
 * still points at, whatever account wrote it, so a cache sweep run after the
 * drafts that leave with an account are cleared keeps the files of the drafts
 * that stay.
 */
export function listDraftAttachmentUris(): string[] {
  const uris: string[] = stagedComposerAttachmentUris();
  for (const storageKey of storage.getAllKeys?.() ?? []) {
    if (!storageKey.startsWith(PREFIX)) continue;
    const raw = mmkvStorage.getItem(storageKey) as string | null;
    const record = raw ? parseStoredDraft(raw) : null;
    for (const attachment of record?.attachments ?? []) uris.push(attachment.uri);
  }
  return uris;
}
