import { storage } from '@/lib/mmkv';

/**
 * The last Terms and age answers the server confirmed for an account on this
 * phone. A cold start with no network (or a slow one) uses them, so a
 * signed-in account opens signed in, with Cloud waiting for the network,
 * instead of looking signed out until the checks come back. The server's
 * next answer always replaces them, and the server still enforces both.
 */
export type RememberedAnswer = 'terms' | 'adult';

function keyOf(kind: RememberedAnswer, userId: string): string {
  return `auth.confirmed-${kind}:${encodeURIComponent(userId)}`;
}

export function readRememberedAnswer(kind: RememberedAnswer, userId: string): string | null {
  try {
    return storage.getString(keyOf(kind, userId)) ?? null;
  } catch {
    return null;
  }
}

export function rememberAnswer(kind: RememberedAnswer, userId: string, value: string): void {
  try {
    storage.set(keyOf(kind, userId), value);
  } catch (error) {
    console.warn(`[auth] could not remember the ${kind} answer:`, error);
  }
}

export function forgetAnswer(kind: RememberedAnswer, userId: string): void {
  try {
    storage.delete(keyOf(kind, userId));
  } catch {
    // The server's next answer is asked for anyway.
  }
}
