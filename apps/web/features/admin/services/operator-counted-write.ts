import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type { StaffLimitedAction } from '@/features/admin/lib/staff-limit-definitions';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  checkLimit,
  releaseLimit,
  type LimitDecision,
  type LimitedActor,
} from '@/lib/server/staff-limits';

/** What `work` reports: its answer, and whether it changed anything the limit should count. */
export interface CountedWork<T> {
  value: T;
  changed: boolean;
}

export interface CountedResult<T> {
  value: T;
  /** The limit this write was counted against, or null when it was not limited or changed nothing. */
  limit: Extract<LimitDecision, { limited: true }> | null;
}

class NothingChanged<T> extends Error {
  constructor(readonly value: T) {
    super('The write changed nothing, so its count is rolled back.');
  }
}

/**
 * Runs `work` and counts it against the actor's per-day limit in one
 * transaction. The count is reserved first, so a write that would pass the
 * limit is refused before it runs; a write that reports `changed: false` (no
 * credit period to reset, a reset the account refused) rolls the reservation
 * back, so a refused or empty outcome never spends a slot. A platform admin is
 * not limited and takes no slot.
 *
 * `work` also receives the reservation, so the audit record it writes on `tx` can name
 * the limit; a record written there rolls back with the write when nothing changed.
 *
 * `quantity` is reserved all at once: N slots of a count, or the amount of a
 * money action in micro-dollars, so a request for more than remains is refused
 * whole and a refusal leaves nothing counted.
 */
export async function runCountedWrite<T>(
  input: { actor: LimitedActor; action: StaffLimitedAction; quantity?: number },
  work: (
    tx: DatabaseAdapter,
    limit: Extract<LimitDecision, { limited: true }> | null,
  ) => Promise<CountedWork<T>>,
  db: DatabaseAdapter = getNeonDb(),
): Promise<CountedResult<T>> {
  try {
    return await db.transaction(async (tx) => {
      const decision = await checkLimit(input, tx);
      const limit = decision.limited ? decision : null;
      const result = await work(tx, limit);
      if (!result.changed) throw new NothingChanged(result.value);
      return { value: result.value, limit };
    });
  } catch (error) {
    if (error instanceof NothingChanged) return { value: error.value as T, limit: null };
    throw error;
  }
}

/** `work` on one transaction handle, for a write the console must commit or lose whole. */
export function inTransaction<T>(
  work: (tx: DatabaseAdapter) => Promise<T>,
  db: DatabaseAdapter = getNeonDb(),
): Promise<T> {
  return db.transaction(work);
}

/**
 * A handle that runs a nested `transaction` call inside the one already open,
 * for a service that opens its own transaction and has to join the caller's so
 * the limit's count and the write commit or roll back together.
 */
export function joinTransaction(tx: DatabaseAdapter): DatabaseAdapter {
  const joined: DatabaseAdapter = new Proxy(tx, {
    get(target, property) {
      if (property === 'transaction') {
        return <R>(fn: (inner: DatabaseAdapter) => Promise<R>): Promise<R> => fn(joined);
      }
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return joined;
}

/**
 * For a write that cannot join a transaction because it calls a provider (a
 * refund) or a service that opens its own: the limit is reserved first and
 * committed, `work` runs, and a failure gives the reservation back before the
 * error continues. A crash between the two leaves the amount counted, which errs
 * toward refusing a later write, never toward allowing one.
 */
export async function runReservedWrite<T>(
  input: { actor: LimitedActor; action: StaffLimitedAction; quantity?: number },
  work: () => Promise<T>,
  db: DatabaseAdapter = getNeonDb(),
): Promise<{ value: T; limit: Extract<LimitDecision, { limited: true }> | null }> {
  const decision = await checkLimit(input, db);
  try {
    const value = await work();
    return { value, limit: decision.limited ? decision : null };
  } catch (error) {
    try {
      await releaseLimit(input.actor, decision, db);
    } catch (releaseError) {
      logger.error({ error: releaseError }, 'A failed staff write could not give its limit back');
    }
    throw error;
  }
}
