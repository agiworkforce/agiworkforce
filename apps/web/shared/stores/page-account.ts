import { clerkSessionEnded, clerkSessionSubject } from '@/lib/clerk-session';

/** Names, for one tab, the documents whose composer drafts it follows on. */
export const DRAFT_DOCUMENT_OWNER_KEY = 'agi-composer-draft:document-owner';

/**
 * Whose words are being typed on this page. A tab can be behind: another one may have signed in as
 * somebody else, so what this page writes carries the account this page is showing, never the one
 * the browser's cookies or storage name at that moment.
 */
let shown: string | null = null;
let lastShown: string | null = null;
const listeners = new Set<() => void>();

/** Called by the account store on every change of the account it shows; null for none. */
export function notePageAccount(accountId: string | null): void {
  if (accountId === shown) return;
  shown = accountId;
  if (accountId !== null) lastShown = accountId;
  for (const listener of listeners) listener();
}

export function onPageAccount(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const loggedOutListeners = new Set<(redirectUrl?: string) => void>();

/**
 * The person logged out here and their session is over. The page can stand for a while before
 * the next one is there, and nothing on it is anybody else's to read, nor what was typed on it and not
 * sent. Never for a session that ended by itself: those words are kept for its account.
 */
export function notePageLoggedOut(redirectUrl?: string): void {
  for (const listener of loggedOutListeners) listener(redirectUrl);
}

export function onPageLoggedOut(listener: (redirectUrl?: string) => void): () => void {
  loggedOutListeners.add(listener);
  return () => void loggedOutListeners.delete(listener);
}

/**
 * The account to put on something written now. A page whose session has ended still shows that
 * account's words, so they stay that account's until the page is loaded again.
 */
export function pageAuthorId(): string | null {
  return shown ?? lastShown;
}

/** Whether this browser holds a session that is, as far as it says, of the account on this page. */
export function pageAccountIsHeld(): boolean {
  if (clerkSessionEnded()) return false;
  const held = clerkSessionSubject();
  const author = pageAuthorId();
  return held === null || author === null || held === author;
}

/** Whose saved words this page may show: until the account is resolved, whoever the session names. */
export function pageReaderId(): string | null {
  return pageAuthorId() ?? clerkSessionSubject();
}

export function __resetPageAccountForTests(): void {
  shown = null;
  lastShown = null;
}
