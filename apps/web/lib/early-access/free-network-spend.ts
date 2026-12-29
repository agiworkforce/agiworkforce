import 'server-only';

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
 * is busy, and only one that has spent it is out until the day ends. Settlement
 * finds the hold by its request; a hold whose settlement never comes stays
 * counted until the lease sweep books it, which errs towards refusing.
 */

const KEY_PREFIX = 'free-usage:network:';
const HASH_DOMAIN = 'free-usage-network/v1';
/** Two days, so a key outlives its UTC day; the day is in the key. */
const TTL_SECONDS = 2 * 24 * 60 * 60;

export interface FreeNetworkSpendStore {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, options?: { ttlSeconds?: number }): Promise<boolean>;
  delete(...keys: string[]): Promise<number>;
  increment(key: string, amount?: number): Promise<number>;
  expire(key: string, ttlSeconds: number): Promise<void>;
}

export interface FreeNetworkRequest {
  userId: string;
  requestId: string;
}

interface FreeNetworkHold {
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

async function add(store: FreeNetworkSpendStore, key: string, amount: number): Promise<number> {
  const value = await store.increment(key, amount);
  await store.expire(key, TTL_SECONDS);
  return value;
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
    now?: Date;
  },
): Promise<FreeNetworkVerdict> {
  const unavailable = { ok: false, reason: 'controls_unavailable', resetAt: null } as const;
  const { store } = input;
  if (!store) return unavailable;
  const day = (input.now ?? new Date()).toISOString().slice(0, 10);
  const network = `${day}:${hashIpAddress(input.networkId, HASH_DOMAIN)}`;
  const amount = wholeMicrousd(input.amountMicrousd);
  try {
    if ((await add(store, totalKey(network), amount)) <= input.capMicrousd) {
      await store.set(holdKey(input), { network, heldMicrousd: amount } satisfies FreeNetworkHold, {
        ttlSeconds: TTL_SECONDS,
      });
      return { ok: true };
    }
    await add(store, totalKey(network), -amount);
    const spent = Number((await store.get<number | string>(spentKey(network))) ?? 0);
    return spent + amount > input.capMicrousd
      ? { ok: false, reason: 'network_limit', resetAt: nextUtcDay(day) }
      : { ok: false, reason: 'capacity_busy', resetAt: null };
  } catch (error) {
    logger.warn({ error }, '[free-usage] network spend could not be counted; refusing');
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
    await store.delete(holdKey(input));
    const used = wholeMicrousd(input.usedMicrousd);
    if (used > 0) await add(store, spentKey(hold.network), used);
    await add(store, totalKey(hold.network), used - hold.heldMicrousd);
  } catch (error) {
    logger.warn({ error }, '[free-usage] a network hold could not be settled; it stays counted');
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
}): Promise<void> {
  const { store } = input;
  if (!store) return;
  try {
    const hold = await store.get<FreeNetworkHold>(holdKey(input.parent));
    if (!hold) return;
    const heldMicrousd = wholeMicrousd(input.amountMicrousd);
    await add(store, totalKey(hold.network), heldMicrousd);
    await store.set(
      holdKey(input.child),
      { network: hold.network, heldMicrousd } satisfies FreeNetworkHold,
      { ttlSeconds: TTL_SECONDS },
    );
  } catch (error) {
    logger.warn({ error }, '[free-usage] a sandbox could not be counted against its network');
  }
}
