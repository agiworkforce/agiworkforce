import { currentAsker, isOf, namedAsker, type Asker } from './browser-account';

const DRAFT_PREFIX = 'agi.support.draft.';
const PENDING_CREATE_KEY = 'agi.support.pending-conversation.v1';

interface Draft {
  by: Asker;
  text: string;
}

function storedDraft(name: string): Draft | null {
  try {
    const draft = JSON.parse(window.sessionStorage.getItem(name) ?? 'null') as Draft | null;
    return typeof draft?.text === 'string' && typeof draft.by?.signIn !== 'undefined'
      ? draft
      : null;
  } catch {
    return null;
  }
}

function store(name: string, draft: Draft): void {
  try {
    window.sessionStorage.setItem(name, JSON.stringify(draft));
  } catch {
    // An unsaved draft is lost on reload; sending still works.
  }
}

function remove(name: string): void {
  try {
    window.sessionStorage.removeItem(name);
  } catch {
    // Storage can be blocked, and then nothing was kept.
  }
}

function draftNames(): string[] {
  try {
    return Object.keys(window.sessionStorage).filter((name) => name.startsWith(DRAFT_PREFIX));
  } catch {
    return [];
  }
}

/** The entries that hold what whoever has the browser `now` left half written. */
export function draftsOf(now: Asker): string[] {
  return draftNames().filter((name) => {
    const draft = storedDraft(name);
    return draft !== null && isOf(draft.by, now);
  });
}

/** What whoever has the browser left half written there. Nothing of anybody else's. */
export function readDraft(key: string): string {
  const draft = storedDraft(DRAFT_PREFIX + key);
  return draft && isOf(draft.by, currentAsker()) ? draft.text : '';
}

export function writeDraft(key: string, text: string): void {
  if (text) store(DRAFT_PREFIX + key, { by: currentAsker(), text });
  else remove(DRAFT_PREFIX + key);
}

/**
 * Drops what is not of whoever has the browser `now`, or of which nobody can tell. A visitor who
 * signs in takes theirs along: from then on it is that account's and goes with it.
 */
export function keepDraftsOf(now: Asker): void {
  for (const name of draftNames()) {
    const draft = storedDraft(name);
    if (draft && isOf(draft.by, now)) {
      const { account, signIn } = draft.by.account === null ? now : namedAsker(draft.by, now);
      if (account !== draft.by.account) store(name, { ...draft, by: { account, signIn } });
    } else if (!draft || now.account !== undefined) remove(name);
  }
}

/** The name a new conversation is asked for with, so that asking twice starts one. */
export function pendingConversationId(create: () => string): string {
  try {
    const existing = window.sessionStorage.getItem(PENDING_CREATE_KEY);
    if (existing) return existing;
    const created = create();
    window.sessionStorage.setItem(PENDING_CREATE_KEY, created);
    return created;
  } catch {
    return create();
  }
}

export function clearPendingConversationId(): void {
  remove(PENDING_CREATE_KEY);
}

/** Everything the person who leaves wrote and did not send. */
export function forgetWhatWasWritten(): void {
  for (const name of draftNames()) remove(name);
  clearPendingConversationId();
}
