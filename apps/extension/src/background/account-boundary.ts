import {
  normalizeManagedCloudOwner,
  sameManagedCloudOwner,
  type ManagedCloudOwner,
} from '../features/cloud-bridge/managedCloudAuthority';

export const LAST_ACCOUNT_KEY = 'agi_last_account_v1';

export interface AccountBoundaryDependencies {
  /** Nothing already running for this session may finish. Called before anything is removed. */
  retire: (owner: ManagedCloudOwner) => void;
  isRetired: (owner: ManagedCloudOwner) => boolean;
  /**
   * What belongs to the account on this computer, by name. Each step runs whatever the others do,
   * and none may read the account: that read would wait for this.
   */
  steps: Record<string, (owner: ManagedCloudOwner) => Promise<unknown>>;
  /** The account was left without a page having said so. */
  onLeftUnannounced: (owner: ManagedCloudOwner) => void;
}

export interface AccountBoundary {
  /**
   * Called with every account the worker reads, `null` when nobody is signed in. Returns once
   * nothing of an earlier account is left, and rejects while something could not be removed.
   */
  enter: (owner: ManagedCloudOwner | null, isCurrent: () => boolean) => Promise<void>;
  /** A page saw this session end. Resolves with the names of the steps that failed. */
  leave: (owner: ManagedCloudOwner) => Promise<string[]>;
  hasAccount: () => Promise<boolean>;
}

/**
 * One account at a time owns what the extension keeps for it. The account is on record while it is
 * signed in, so a change is noticed whichever way it happened and also when no page of the
 * extension was open or the worker was not running.
 */
export function createAccountBoundary(deps: AccountBoundaryDependencies): AccountBoundary {
  let queue: Promise<unknown> = Promise.resolve();

  function inTurn<T>(task: () => Promise<T>): Promise<T> {
    const turn = queue.then(task);
    queue = turn.catch(() => undefined);
    return turn;
  }

  async function readLast(): Promise<ManagedCloudOwner | null> {
    const stored = await chrome.storage.local.get(LAST_ACCOUNT_KEY);
    return normalizeManagedCloudOwner(stored[LAST_ACCOUNT_KEY]);
  }

  const record = (owner: ManagedCloudOwner): Promise<void> =>
    chrome.storage.local.set({ [LAST_ACCOUNT_KEY]: owner });

  async function clear(owner: ManagedCloudOwner): Promise<string[]> {
    const names = Object.keys(deps.steps);
    const results = await Promise.allSettled(
      Object.values(deps.steps).map(async (step) => step(owner)),
    );
    const failed = names.filter((_name, index) => results[index]?.status === 'rejected');
    if (failed.length === 0) await chrome.storage.local.remove(LAST_ACCOUNT_KEY);
    return failed;
  }

  return {
    enter: (owner, isCurrent) =>
      inTurn(async () => {
        if (!isCurrent() || (owner && deps.isRetired(owner))) return;
        const last = await readLast();
        if (last && last.accountId !== owner?.accountId) {
          deps.retire(last);
          const failed = await clear(last);
          deps.onLeftUnannounced(last);
          if (failed.length > 0)
            throw new Error(`The earlier account could not be left: ${failed.join(', ')}`);
        }
        if (owner && !sameManagedCloudOwner(last, owner)) await record(owner);
      }),
    leave: (owner) => {
      const alreadyLeft = deps.isRetired(owner);
      deps.retire(owner);
      return inTurn(async () => {
        const last = await readLast();
        // Somebody signed in after this session: what is here now is theirs.
        if (last ? !sameManagedCloudOwner(last, owner) : alreadyLeft) return [];
        // On record until everything is gone, so that a worker stopped half way does the rest.
        if (!last) await record(owner);
        return clear(owner);
      });
    },
    hasAccount: () => inTurn(async () => (await readLast()) !== null),
  };
}
