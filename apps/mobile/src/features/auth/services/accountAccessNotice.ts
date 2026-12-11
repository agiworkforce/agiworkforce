import { create } from 'zustand';
import type { AccountUnavailableRefusal } from '@agiworkforce/cloud-contracts';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
  subscribeCloudAccountEpochChange,
  type CloudAccountEpoch,
} from './cloudAccountSession';

interface AccountAccessNoticeState {
  denial: AccountUnavailableRefusal | null;
  account: CloudAccountEpoch | null;
  refusedPaths: readonly string[];
  raisedAt: number;
}

const EMPTY: AccountAccessNoticeState = {
  denial: null,
  account: null,
  refusedPaths: [],
  raisedAt: 0,
};

export const useAccountAccessNoticeStore = create<AccountAccessNoticeState>(() => EMPTY);

let sequence = 0;
let stopWatchingAccount: (() => void) | null = null;

function pathnameOf(path: string): string {
  return path.split(/[?#]/, 1)[0] ?? path;
}

/**
 * Taken before a request goes out. A call that started before the notice was
 * raised proves nothing about the account's standing now, so it cannot clear it.
 */
export function accountRequestSequence(): number {
  return sequence;
}

export function clearAccountAccessNotice(): void {
  stopWatchingAccount?.();
  stopWatchingAccount = null;
  useAccountAccessNoticeStore.setState(EMPTY);
}

/**
 * The server refused an account that may not be used. The session stays: a
 * suspended person signs in to read the notice and appeal. The notice goes when
 * the signed-in account changes (sign-out, a new sign-in, a hand-over).
 */
export function raiseAccountAccessNotice(
  refusal: AccountUnavailableRefusal,
  path: string | null,
): void {
  sequence += 1;
  const { account: shown, refusedPaths } = useAccountAccessNoticeStore.getState();
  const refused = path === null ? null : pathnameOf(path);
  useAccountAccessNoticeStore.setState({
    denial: refusal,
    account: shown ?? captureCloudAccountEpoch(),
    refusedPaths:
      refused !== null && !refusedPaths.includes(refused)
        ? [...refusedPaths, refused]
        : refusedPaths,
    raisedAt: sequence,
  });
  stopWatchingAccount ??= subscribeCloudAccountEpochChange(() => {
    const { denial, account } = useAccountAccessNoticeStore.getState();
    if (denial && (account === null || !isCloudAccountEpochCurrent(account))) {
      clearAccountAccessNotice();
    }
  });
}

/**
 * A signed-in call to a route the server refused has now been answered, so the
 * account is usable again. Only a route that was refused counts: a public route
 * answers a suspended account too and would clear the notice for nothing.
 */
export function noteAccountReachable(path: string, startedAt: number): void {
  const { denial, refusedPaths, raisedAt } = useAccountAccessNoticeStore.getState();
  if (!denial || startedAt < raisedAt || !refusedPaths.includes(pathnameOf(path))) return;
  clearAccountAccessNotice();
}
