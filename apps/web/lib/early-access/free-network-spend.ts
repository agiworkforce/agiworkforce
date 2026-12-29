import 'server-only';

import { randomUUID } from 'node:crypto';
import type { KeyValueStore } from '@agiworkforce/key-value';
import { logger } from '@/lib/logger';
import { hashIpAddress } from '@/lib/server/ip-hash';

/**
 * What the Free accounts of one network use of a UTC day together, held against
 * `free_usage_controls.provisional_ip_daily_microusd` (0515). It bounds one
 * person with many accounts, whom no per-account limit sees.
 *
 * Two short-lived counters a network and day, keyed by a pseudonym of the
 * address: `total` counts open holds and spending, `spent` spending alone. A
 * hold is many times what a turn costs, so a network whose holds fill the cap
 * is busy, and only one that has spent it is out until the day ends.
 *
 * Every open hold is also listed under the time its lease ends, in the same
 * transaction that counts it. When the store fails before a hold is given back,
 * or no settlement ever comes, the hold stays counted, which errs towards
 * refusing, until `recoverFreeNetworkHolds` closes it with what the reservation
 * was booked at in the database.
 */

const KEY_PREFIX = 'free-usage:network:';
const HASH_DOMAIN = 'free-usage-network/v1';
/** Two days, so a key outlives its UTC day; the day is in the key. */
const TTL_SECONDS = 2 * 24 * 60 * 60;
/** Open holds by the time their lease ends, in epoch milliseconds. */
const OPEN_HOLDS_KEY = `${KEY_PREFIX}open`;
/** Long enough to outlive one settlement, short enough that a failed one is retried by the next sweep. */
const CLOSING_SECONDS = 60;

export type FreeNetworkSpendStore = Pick<KeyValueStore, 'get' | 'set' | 'batch'>;

export interface FreeNetworkRequest {
  userId: string;
  requestId: string;
}

interface FreeNetworkHold extends FreeNetworkRequest {
  /** This hold and no other: a refused request may come again under its own id. */
  holdId: string;
  network: string;
  heldMicrousd: number;
}

export type FreeNetworkVerdict =
  | { ok: true }
  | { ok: false; reason: 'network_limit'; resetAt: string }
  | { ok: false; reason: 'capacity_busy' | 'controls_unavailable'; resetAt: null };

const totalKey = (network: string) => `${KEY_PREFIX}total:${network}`;
const spentKey = (network: string) => `${KEY_PREFIX}spent:${network}`;
const holdKey = (request: FreeNetworkRequest) =>
  `${KEY_PREFIX}hold:${request.userId}:${request.requestId}`;
const wholeMicrousd = (value: number) =>
  Number.isFinite(value) ? Math.max(0, Math.ceil(value)) : 0;

/** Counts a hold, writes it and lists it as open, in one transaction. Resolves the network's total. */
async function openHold(
  store: FreeNetworkSpendStore,
  request: FreeNetworkRequest,
  input: { network: string; heldMicrousd: number; leaseSeconds: number; now: Date },
): Promise<{ hold: FreeNetworkHold; totalMicrousd: number }> {
  const { network, heldMicrousd } = input;
  const { userId, requestId } = request;
  const hold: FreeNetworkHold = {
    userId,
    requestId,
    holdId: randomUUID(),
    network,
    heldMicrousd,
  };
  const key = holdKey(request);
  const [left, total] = await store
    .batch({ atomic: true })
    .get(key)
    .increment(totalKey(network), heldMicrousd)
    .expire(totalKey(network), TTL_SECONDS)
    .set(key, hold, { ttlSeconds: TTL_SECONDS })
    .sortedAdd(OPEN_HOLDS_KEY, {
      score: input.now.getTime() + input.leaseSeconds * 1_000,
      member: key,
    })
    .expire(OPEN_HOLDS_KEY, TTL_SECONDS)
    .exec();
  let totalMicrousd = Number(total);
  if (!Number.isFinite(totalMicrousd)) throw new Error('The network total could not be read');
  // The same request was refused before and its hold could not be given back.
  const earlier = left as FreeNetworkHold | null;
  if (earlier) {
    await store
      .batch({ atomic: true })
      .increment(totalKey(earlier.network), -earlier.heldMicrousd)
      .expire(totalKey(earlier.network), TTL_SECONDS)
      .exec();
    if (earlier.network === network) totalMicrousd -= earlier.heldMicrousd;
  }
  return { hold, totalMicrousd };
}

/** Turns a hold into what it used, in one transaction: a failure leaves it whole and listed. */
async function closeHold(
  store: FreeNetworkSpendStore,
  hold: FreeNetworkHold,
  usedMicrousd: number,
): Promise<void> {
  const used = wholeMicrousd(usedMicrousd);
  const batch = store
    .batch({ atomic: true })
    .delete(holdKey(hold))
    .sortedRemove(OPEN_HOLDS_KEY, holdKey(hold))
    .increment(totalKey(hold.network), used - hold.heldMicrousd)
    .expire(totalKey(hold.network), TTL_SECONDS);
  if (used > 0) {
    batch.increment(spentKey(hold.network), used).expire(spentKey(hold.network), TTL_SECONDS);
  }
  await batch.exec();
}

function nextUtcDay(day: string): string {
  const next = new Date(`${day}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString();
}

/**
 * Counts a hold against its network's day. A store that cannot count refuses,
 * as the chat rate limit does, and says that Free is unavailable, not that a
 * limit was reached.
 */
export async function reserveFreeNetworkSpend(
  input: FreeNetworkRequest & {
    store: FreeNetworkSpendStore | null;
    networkId: string;
    amountMicrousd: number;
    capMicrousd: number;
    leaseSeconds: number;
    now?: Date;
  },
): Promise<FreeNetworkVerdict> {
  const unavailable = { ok: false, reason: 'controls_unavailable', resetAt: null } as const;
  const { store } = input;
  if (!store) return unavailable;
  const now = input.now ?? new Date();
  const day = now.toISOString().slice(0, 10);
  const network = `${day}:${hashIpAddress(input.networkId, HASH_DOMAIN)}`;
  const amount = wholeMicrousd(input.amountMicrousd);
  try {
    const { hold, totalMicrousd } = await openHold(store, input, {
      network,
      heldMicrousd: amount,
      leaseSeconds: input.leaseSeconds,
      now,
    });
    if (totalMicrousd <= input.capMicrousd) return { ok: true };
    await closeHold(store, hold, 0);
    const spent = Number((await store.get<number | string>(spentKey(network))) ?? 0);
    return spent + amount > input.capMicrousd
      ? { ok: false, reason: 'network_limit', resetAt: nextUtcDay(day) }
      : { ok: false, reason: 'capacity_busy', resetAt: null };
  } catch (error) {
    logger.warn({ error }, '[free-usage] network spend could not be counted; refusing');
    // The store may have counted the hold and failed after: give it back.
    await settleFreeNetworkSpend({ ...input, usedMicrousd: 0 });
    return unavailable;
  }
}

/**
 * Turns a request's network hold into what it used. The caller calls it once a
 * settled reservation; a request without a network hold is left alone.
 */
export async function settleFreeNetworkSpend(
  input: FreeNetworkRequest & { store: FreeNetworkSpendStore | null; usedMicrousd: number },
): Promise<void> {
  const { store } = input;
  if (!store) return;
  try {
    const hold = await store.get<FreeNetworkHold>(holdKey(input));
    if (!hold) return;
    // Two callers can read one hold (a settlement and the sweep): one closes it.
    const mine = await store.set(`${KEY_PREFIX}closing:${hold.holdId}`, 1, {
      ttlSeconds: CLOSING_SECONDS,
      onlyIfAbsent: true,
    });
    if (mine) await closeHold(store, hold, input.usedMicrousd);
  } catch (error) {
    logger.warn({ error }, '[free-usage] a network hold could not be settled; the sweep closes it');
  }
}

/**
 * Gives a request made inside a turn (a sandbox that outlives it) a hold of its
 * own on the turn's network. The turn's hold is left whole, so the part is
 * counted twice until the turn settles, which errs towards refusing.
 */
export async function shareFreeNetworkHold(input: {
  store: FreeNetworkSpendStore | null;
  parent: FreeNetworkRequest;
  child: FreeNetworkRequest;
  amountMicrousd: number;
  leaseSeconds: number;
}): Promise<void> {
  const { store } = input;
  if (!store) return;
  try {
    const hold = await store.get<FreeNetworkHold>(holdKey(input.parent));
    if (!hold) return;
    await openHold(store, input.child, {
      network: hold.network,
      heldMicrousd: wholeMicrousd(input.amountMicrousd),
      leaseSeconds: input.leaseSeconds,
      now: new Date(),
    });
  } catch (error) {
    logger.warn({ error }, '[free-usage] a sandbox could not be counted against its network');
  }
}

export interface FreeNetworkBooking extends FreeNetworkRequest {
  /** What the reservation was booked at, or null while it is still open. */
  bookedMicrousd: number | null;
}

/**
 * Closes the holds whose lease has ended with what their reservations were
 * booked at. A request without a reservation was refused, so it used nothing.
 */
export async function recoverFreeNetworkHolds(input: {
  store: FreeNetworkSpendStore | null;
  limit: number;
  readBookings: (requests: readonly FreeNetworkRequest[]) => Promise<FreeNetworkBooking[]>;
  now?: Date;
}): Promise<void> {
  const { store } = input;
  if (!store) return;
  const nowMs = (input.now ?? new Date()).getTime();
  try {
    const [due] = await store
      .batch()
      .sortedRangeByScore(OPEN_HOLDS_KEY, Number.NEGATIVE_INFINITY, nowMs)
      .exec();
    const keys = (Array.isArray(due) ? (due as string[]) : []).slice(0, input.limit);
    if (keys.length === 0) return;
    const reading = store.batch();
    for (const key of keys) reading.get(key);
    const holds = ((await reading.exec()) as Array<FreeNetworkHold | null>).filter(
      (hold): hold is FreeNetworkHold => Boolean(hold),
    );
    if (holds.length > 0) {
      const booked = new Map(
        (await input.readBookings(holds)).map((row) => [holdKey(row), row.bookedMicrousd]),
      );
      for (const hold of holds) {
        const usedMicrousd = booked.get(holdKey(hold));
        if (usedMicrousd === null) continue;
        await settleFreeNetworkSpend({ ...hold, store, usedMicrousd: usedMicrousd ?? 0 });
      }
    }
    // Entries whose hold has expired with its day.
    await store
      .batch()
      .sortedRemoveByScore(OPEN_HOLDS_KEY, Number.NEGATIVE_INFINITY, nowMs - TTL_SECONDS * 1_000)
      .exec();
  } catch (error) {
    logger.warn(
      { error },
      '[free-usage] open network holds could not be read; the next sweep will',
    );
  }
}
