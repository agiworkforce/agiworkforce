import { useCallback, useState, useSyncExternalStore } from 'react';
import type { FeedbackReportType } from '@agiworkforce/cloud-contracts';
import { storage } from '@/lib/mmkv';
import { clearFeedbackQueue } from '@/services/feedbackQueue';
import {
  captureCloudAccountEpoch,
  subscribeCloudAccountEpochChange,
} from '@/src/features/auth/services/cloudAccountSession';

export interface FeedbackDraft {
  type: FeedbackReportType;
  message: string;
}

const DRAFT_KEY = 'feedback-draft:v1';
const EMPTY_DRAFT: FeedbackDraft = { type: 'general', message: '' };
const TYPES: readonly unknown[] = ['bug', 'feature', 'general'] satisfies FeedbackReportType[];

interface StoredDraft extends FeedbackDraft {
  /** The account that wrote it, or null for words written while no account was in use. */
  ownerId: string | null;
}

function readStoredDraft(): StoredDraft | null {
  const raw = storage.getString(DRAFT_KEY);
  if (!raw) return null;
  try {
    const stored = JSON.parse(raw) as Partial<StoredDraft> | null;
    if (typeof stored?.message !== 'string' || !TYPES.includes(stored.type)) return null;
    return {
      ownerId: typeof stored.ownerId === 'string' ? stored.ownerId : null,
      type: stored.type as FeedbackReportType,
      message: stored.message,
    };
  } catch {
    return null;
  }
}

function readDraft(ownerId: string | null): FeedbackDraft {
  const stored = readStoredDraft();
  return stored && stored.ownerId === ownerId
    ? { type: stored.type, message: stored.message }
    : EMPTY_DRAFT;
}

function writeDraft(ownerId: string | null, draft: FeedbackDraft): void {
  try {
    if (draft.message) storage.set(DRAFT_KEY, JSON.stringify({ ownerId, ...draft }));
    else storage.delete(DRAFT_KEY);
  } catch (error) {
    console.warn('[feedback] The draft was not saved:', error);
  }
}

/** Erases the draft and the unsent reports of one account, or of everyone. */
export function clearUnsentFeedback(ownerId?: string): void {
  clearFeedbackQueue(ownerId);
  if (!ownerId || readStoredDraft()?.ownerId === ownerId) storage.delete(DRAFT_KEY);
}

export function useFeedbackOwnerId(): string | null {
  return useSyncExternalStore(
    subscribeCloudAccountEpochChange,
    () => captureCloudAccountEpoch()?.ownerId ?? null,
  );
}

/**
 * The words on the screen, kept on the device while the person is away and
 * never shown to another account. An objection to one refused answer is not
 * `kept`: it belongs to that answer, so it lives only as long as the form.
 */
export function useFeedbackDraft(
  ownerId: string | null,
  kept: boolean,
): [draft: FeedbackDraft, change: (next: Partial<FeedbackDraft>) => void, clear: () => void] {
  const [draft, setDraft] = useState(() => (kept ? readDraft(ownerId) : EMPTY_DRAFT));
  const save = useCallback(
    (next: FeedbackDraft) => {
      setDraft(next);
      if (kept) writeDraft(ownerId, next);
    },
    [kept, ownerId],
  );
  const change = useCallback(
    (next: Partial<FeedbackDraft>) => save({ ...draft, ...next }),
    [draft, save],
  );
  const clear = useCallback(() => save(EMPTY_DRAFT), [save]);
  return [draft, change, clear];
}
