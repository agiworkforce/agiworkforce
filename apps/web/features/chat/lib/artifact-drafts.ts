import { computeDerivedArtifactId } from '@agiworkforce/artifacts';
import { pageAuthorId, pageReaderId } from '@shared/stores/page-account';
import { isOnlyAccountSince } from '@shared/stores/session-note';

/** `agi.` matches APP_STORAGE_KEY_PATTERNS in authentication-store.ts, so signing out removes it. */
const draftKey = (id: string) => `agi.artifact-draft:${id}`;
const DRAFT_PREFIX = draftKey('');
const DRAFT_FORMAT = 'agi-artifact-draft/1';

interface ArtifactDraft {
  format: typeof DRAFT_FORMAT;
  accountId: string | null;
  text: string;
  /** Fingerprint of the saved text the draft was started from. */
  base: string;
}

function textFingerprint(content: string): string {
  return computeDerivedArtifactId('draft', content, 0);
}

function readDraft(id: string): ArtifactDraft | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(draftKey(id));
  } catch {
    return null;
  }
  if (raw === null) return null;
  const reader = pageReaderId();
  try {
    const draft = JSON.parse(raw) as Partial<ArtifactDraft> | null;
    if (draft?.format === DRAFT_FORMAT && typeof draft.text === 'string') {
      return (draft.accountId ?? null) === reader ? (draft as ArtifactDraft) : null;
    }
  } catch {
    // The release before this one stored the bare text.
  }
  // It does not say whose it is, so it shows only where nobody else can have written it.
  const draft: ArtifactDraft = { format: DRAFT_FORMAT, accountId: reader, text: raw, base: '' };
  if (reader === null) return draft;
  if (!isOnlyAccountSince(reader)) return null;
  // Unsent work is kept for a person only where it names them.
  storeDraft(id, draft);
  return draft;
}

function storeDraft(id: string, draft: ArtifactDraft): boolean {
  try {
    window.localStorage.setItem(draftKey(id), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function readArtifactDraft(id: string): string | null {
  return readDraft(id)?.text ?? null;
}

/** Keeps the unsaved text, with whose it is and the saved text it was started from. */
export function writeArtifactDraft(id: string, text: string, startedFrom: string): boolean {
  return storeDraft(id, {
    format: DRAFT_FORMAT,
    accountId: pageAuthorId(),
    text,
    base: readDraft(id)?.base || textFingerprint(startedFrom),
  });
}

export function removeArtifactDraft(id: string): void {
  try {
    window.localStorage.removeItem(draftKey(id));
  } catch {
    return;
  }
}

/** True when `saved` is not the text the draft was started from, so saving would go over it. */
export function draftIsBehind(id: string, saved: string): boolean {
  const base = readDraft(id)?.base;
  return Boolean(base) && base !== textFingerprint(saved);
}

export function artifactIdsWithDrafts(): string[] {
  try {
    return Array.from({ length: window.localStorage.length }, (_, index) =>
      window.localStorage.key(index),
    )
      .filter((key): key is string => key?.startsWith(DRAFT_PREFIX) ?? false)
      .map((key) => key.slice(DRAFT_PREFIX.length))
      .filter((id) => readDraft(id) !== null);
  } catch {
    return [];
  }
}
