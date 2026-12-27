import { clerkSessionEnded, clerkSessionSubject, clerkSignInMark } from '@/lib/clerk-session';

/** Null for a visitor, undefined while this browser holds a session without a readable token. */
export type BrowserAccount = string | null | undefined;

/** Whom the server takes this browser for: read from the cookie, which another tab may change. */
export function browserAccount(): BrowserAccount {
  return clerkSessionEnded() ? null : (clerkSessionSubject() ?? undefined);
}

/** Who asked for something or wrote it. */
export interface Asker {
  account: BrowserAccount;
  /** The sign-in it came from, all that is known of an account whose token cannot be read. */
  signIn: string | null;
}

export function currentAsker(): Asker {
  return { account: browserAccount(), signIn: clerkSignInMark() };
}

/**
 * `asker` with the account that `now` names, if both come from one sign-in. An asker that nothing
 * names stays unknown, and is neither a visitor nor the account that comes next.
 */
export function namedAsker(asker: Asker, now: Asker): Asker {
  const nowKnown =
    asker.account === undefined &&
    typeof now.account === 'string' &&
    asker.signIn !== null &&
    asker.signIn === now.signIn;
  return nowKnown ? now : asker;
}
