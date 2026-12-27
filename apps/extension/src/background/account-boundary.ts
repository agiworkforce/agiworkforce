import {
  normalizeManagedCloudOwner,
  sameManagedCloudOwner,
  type ManagedCloudOwner,
} from '../features/cloud-bridge/managedCloudAuthority';

/**
 * The account that is signed in, or `null` once nothing of an earlier one is left. Absent when the
 * version that ran before this one kept no record, so whose the stored items are is not known.
 */
export const LAST_ACCOUNT_KEY = 'agi_last_account_v1';

/** On record while an account without a known name is being left. */
const UNNAMED = 'unnamed';

export interface AccountBoundaryDependencies {
  /** Nothing already running for this session may finish. Called before anything is removed. */
  retire: (owner: ManagedCloudOwner) => void;
  isRetired: (owner: ManagedCloudOwner) => boolean;
  /**
   * What belongs to the account on this computer, by name. Each step runs whatever the others do,
   * and none may read the account: that read would wait for this. `left` is `null` when it is not
   * known who left, and `next` is who is signed in now.
   */
  steps: Record<
    string,
    (left: ManagedCloudOwner | null, next: ManagedCloudOwner | null) => Promise<unknown>
  >;
  /** The accounts named by what is stored, for the one time that no account is on record. */
  namedAccounts: () => Promise<string[]>;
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
  /** False once it is known that nothing of any account is here. */
  mayHoldAccount: () => Promise<boolean>;
  /** The extension was just installed: what is made before the first sign-in is no earlier account's. */
  startEmpty: () => Promise<void>;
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

  async function readLast(): Promise<ManagedCloudOwner | typeof UNNAMED | null | undefined> {
    const stored: unknown = (await chrome.storage.local.get(LAST_ACCOUNT_KEY))[LAST_ACCOUNT_KEY];
    if (stored === undefined || stored === null) return stored;
    return normalizeManagedCloudOwner(stored) ?? UNNAMED;
  }

  const record = (owner: ManagedCloudOwner | typeof UNNAMED | null): Promise<void> =>
    chrome.storage.local.set({ [LAST_ACCOUNT_KEY]: owner });

  async function allBelongsTo(owner: ManagedCloudOwner | null): Promise<boolean> {
    if (!owner) return false;
    const named = await deps.namedAccounts();
    return named.length > 0 && named.every((accountId) => accountId === owner.accountId);
  }

  async function clear(
    left: ManagedCloudOwner | null,
    next: ManagedCloudOwner | null,
  ): Promise<string[]> {
    const names = Object.keys(deps.steps);
    const results = await Promise.allSettled(
      Object.values(deps.steps).map(async (step) => step(left, next)),
    );
    const failed = names.filter((_name, index) => results[index]?.status === 'rejected');
    if (failed.length === 0) await record(null);
    return failed;
  }

  return {
    enter: (owner, isCurrent) =>
      inTurn(async () => {
        if (!isCurrent() || (owner && deps.isRetired(owner))) return;
        let last = await readLast();
        if (last === undefined && !(await allBelongsTo(owner))) {
          last = UNNAMED;
          // On record first: what is removed next is also what the names were read from.
          await record(last);
        }
        const left = last === UNNAMED ? null : (last ?? null);
        if (last === UNNAMED || (left && left.accountId !== owner?.accountId)) {
          if (left) deps.retire(left);
          const failed = await clear(left, owner);
          if (left) deps.onLeftUnannounced(left);
          if (failed.length > 0)
            throw new Error(`The earlier account could not be left: ${failed.join(', ')}`);
        }
        if (owner && !sameManagedCloudOwner(left, owner)) await record(owner);
      }),
    leave: (owner) => {
      const alreadyLeft = deps.isRetired(owner);
      deps.retire(owner);
      return inTurn(async () => {
        const last = await readLast();
        if (last === UNNAMED) return clear(null, null);
        // Somebody signed in after this session: what is here now is theirs.
        if (last ? !sameManagedCloudOwner(last, owner) : alreadyLeft) return [];
        // On record until everything is gone, so that a worker stopped half way does the rest.
        if (!last) await record(owner);
        return clear(owner, null);
      });
    },
    mayHoldAccount: () => inTurn(async () => (await readLast()) !== null),
    startEmpty: () =>
      inTurn(async () => {
        if ((await readLast()) === undefined) await record(null);
      }),
  };
}
