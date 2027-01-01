import 'server-only';

import { createHash } from 'node:crypto';
import type { KeyValueStore } from '@agiworkforce/key-value';
import { classifyError, type ClassifiedError } from '@agiworkforce/provider-runtime';

import { logger } from '@/lib/logger';
import { getKeyValueStore } from '@/lib/server/key-value';
import {
  getPlanWeeklyUsageBudgetMicrousd,
  type PlanAllowanceSubject,
} from '@/lib/server/managed-usage-policy';

/**
 * An account's uncharged turns have a daily allowance. A turn that gave the
 * person nothing is not charged while what the account was not charged for that
 * UTC day, before this turn, is under the allowance; after that it is charged
 * like any other. The first such turn of a day is therefore always free.
 *
 * Every turn is counted once: its own key is written in the transaction that
 * adds its cost, so a settlement or a workflow step that runs again reads the
 * answer it got the first time.
 */

const KEY_PREFIX = 'uncharged-day:';
/** Two days, so a key outlives its UTC day; the day is in the key. */
const TTL_SECONDS = 2 * 24 * 60 * 60;
/** The day's allowance is this part of the plan's weekly one. */
const DAY_ALLOWANCES_IN_A_WEEKLY_ONE = 20;

export type UnchargedDayStore = Pick<KeyValueStore, 'batch' | 'increment' | 'set'>;

/** A plan without a weekly allowance, which bought credits pay for, has the Free plan's share. */
export function unchargedDayMicrousd(plan: PlanAllowanceSubject): number {
  return Math.floor(
    Math.max(getPlanWeeklyUsageBudgetMicrousd(plan), getPlanWeeklyUsageBudgetMicrousd('free')) /
      DAY_ALLOWANCES_IN_A_WEEKLY_ONE,
  );
}

export interface UnchargedTurn {
  userId: string;
  /** What names the turn's hold and no other, so an idempotency key used again is a turn of its own. */
  turnId: string;
  costMicrousd: number;
  allowanceMicrousd: number;
  /** The provider or the platform failed by itself: counted in the day, and never charged for it. */
  neverCharged?: boolean | undefined;
}

interface CountedTurn {
  day: string;
  costMicrousd: number;
  uncharged?: boolean;
}

/**
 * Counts a turn and says whether it stays uncharged. Without an answer from the
 * store the turn is charged, as billing here fails closed.
 */
export async function staysUncharged(
  turn: UnchargedTurn,
  options: { store?: UnchargedDayStore | null; now?: Date } = {},
): Promise<boolean> {
  const costMicrousd = Number.isFinite(turn.costMicrousd)
    ? Math.max(0, Math.ceil(turn.costMicrousd))
    : 0;
  if (costMicrousd === 0) return true;
  const neverCharged = turn.neverCharged === true;
  const store = options.store === undefined ? getKeyValueStore() : options.store;
  if (!store) return neverCharged;
  const day = (options.now ?? new Date()).toISOString().slice(0, 10);
  const totalKey = `${KEY_PREFIX}total:${day}:${turn.userId}`;
  const turnKey = `${KEY_PREFIX}turn:${turn.userId}:${createHash('sha256').update(turn.turnId).digest('hex')}`;
  try {
    const counted: CountedTurn = { day, costMicrousd };
    const [total, , added, earlier] = await store
      .batch({ atomic: true })
      .increment(totalKey, costMicrousd)
      .expire(totalKey, TTL_SECONDS)
      .set(turnKey, counted, { ttlSeconds: TTL_SECONDS, onlyIfAbsent: true })
      .get(turnKey)
      .exec();
    const totalMicrousd = Number(total);
    const first = earlier as CountedTurn | null;
    if (!Number.isFinite(totalMicrousd) || !first) {
      throw new Error('The uncharged total of the day could not be read');
    }
    if (!added) {
      const without = await store.increment(totalKey, -costMicrousd);
      return (
        neverCharged ||
        (first.uncharged ??
          (first.day === day && without - first.costMicrousd < turn.allowanceMicrousd))
      );
    }
    const uncharged = neverCharged || totalMicrousd - costMicrousd < turn.allowanceMicrousd;
    await store
      .set(turnKey, { ...counted, uncharged }, { ttlSeconds: TTL_SECONDS })
      .catch((error: unknown) => {
        logger.warn({ error }, '[uncharged-day] an answer could not be kept for a repeat');
      });
    return uncharged;
  } catch (error) {
    logger.warn(
      { error, userId: turn.userId },
      '[uncharged-day] the day could not be counted; the turn is charged',
    );
    return neverCharged;
  }
}

/** A gateway that gave up waiting: how long an answer takes depends on the request. */
const WAITED_TOO_LONG_STATUSES: ReadonlySet<number> = new Set([504, 524]);
/** Our account with the provider: its key, its balance or its rate. */
const OWN_ACCOUNT_STATUSES: ReadonlySet<number> = new Set([401, 402, 429]);

/**
 * The provider, or our account with it, failed the call whatever the request
 * said. Read from the status the provider answered our server with, or from its
 * own overload event in a stream: no field of a request and no text of a model
 * sets either. A rejected request, a timeout, a dropped connection and a stream
 * that ended without an answer all depend on what was asked, so none is one.
 */
export function providerFailedByItself(
  failure: Pick<ClassifiedError, 'category' | 'status'>,
): boolean {
  const { status } = failure;
  if (status === undefined) return failure.category === 'server_overload';
  return (
    OWN_ACCOUNT_STATUSES.has(status) || (status >= 500 && !WAITED_TOO_LONG_STATUSES.has(status))
  );
}

export function errorIsProviderFailure(error: unknown): boolean {
  return providerFailedByItself(classifyError(error));
}
