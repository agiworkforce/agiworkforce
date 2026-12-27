import { clerkSessionEnded, clerkSessionSubject } from '@/lib/clerk-session';

/** Null for a visitor, undefined while this browser holds a session without a readable token. */
export type BrowserAccount = string | null | undefined;

/** Whom the server takes this browser for: read from the cookie, which another tab may change. */
export function browserAccount(): BrowserAccount {
  return clerkSessionEnded() ? null : (clerkSessionSubject() ?? undefined);
}
