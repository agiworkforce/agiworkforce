import { create } from 'zustand';

let signInOwed = false;

/** Whether sign-in still has to say that the last session ended by itself. */
export const useEndedSessionNotice = create<{ due: boolean }>()(() => ({ due: false }));

export function oweSignInForEndedSession(): void {
  signInOwed = true;
  useEndedSessionNotice.setState({ due: true });
}

export function isSignInOwedForEndedSession(): boolean {
  return signInOwed;
}

export function settleSignInForEndedSession(): void {
  signInOwed = false;
}

export function clearEndedSessionNotice(): void {
  useEndedSessionNotice.setState({ due: false });
}
