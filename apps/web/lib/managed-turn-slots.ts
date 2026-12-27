import { logger } from '@/lib/logger';
import { getKeyValueStore } from '@/lib/server/key-value';

/**
 * The age-out for a slot whose owner never released it.
 *
 * This is a backstop, not a budget: the slot is normally released by the stream
 * pipe's `finally`. What runs no `finally` is the platform killing the function
 * at its `maxDuration`, an OOM, or an instance eviction, and at the previous
 * fifteen minutes, a free user (`maxConcurrentTurns: 1`) whose tab closed
 * mid-stream was refused a brand-new conversation for fifteen minutes, with
 * retrying making it worse and only waiting making it better.
 *
 * Sized just above the chat route's own `maxDuration` of 300s, which is the
 * longest a slot's holder can legally live: nothing can still be running at
 * 360s, so ageing out then cannot release a slot that is genuinely in use.
 */
export const MANAGED_TURN_SLOT_TTL_SECONDS = 360;

const MILLISECONDS_PER_SECOND = 1_000;
const MEMBER_SEPARATOR = '#';

export function managedTurnSlotKey(userId: string): string {
  return `agi-turns:${userId}`;
}

/**
 * The name a slot is held under. It begins with what the turn is known by later, its request id or
 * its run id, so the slot can be found when the run is cancelled. Two requests of one turn hold two.
 */
export function managedTurnSlotMember(turnKey?: string): string {
  return turnKey ? `${turnKey}${MEMBER_SEPARATOR}${crypto.randomUUID()}` : crypto.randomUUID();
}

async function slotsHeldFor(userId: string, turnKeys: readonly string[]): Promise<string[]> {
  const store = getKeyValueStore();
  if (!store) return [];
  const [members] = await store
    .batch()
    .sortedRangeByScore(
      managedTurnSlotKey(userId),
      Date.now() - MANAGED_TURN_SLOT_TTL_SECONDS * MILLISECONDS_PER_SECOND,
      Number.POSITIVE_INFINITY,
    )
    .exec();
  if (!Array.isArray(members)) return [];
  return members.filter(
    (member): member is string =>
      typeof member === 'string' &&
      turnKeys.some((key) => member.startsWith(`${key}${MEMBER_SEPARATOR}`)),
  );
}

/**
 * Gives back the plan's places of a turn that was cancelled. The request that holds one lets go only
 * when its stream has closed, which is seconds after the person was told that the answer stopped.
 */
export async function releaseManagedTurnSlotsOf(
  userId: string,
  turnKeys: readonly string[],
): Promise<void> {
  try {
    const store = getKeyValueStore();
    if (!store) return;
    const held = await slotsHeldFor(userId, turnKeys);
    await Promise.all(held.map((member) => store.sortedRemove(managedTurnSlotKey(userId), member)));
  } catch (error) {
    logger.warn(
      { error, userId },
      'The place of a cancelled turn could not be given back; it goes when its stream closes',
    );
  }
}

function lastReadKey(userId: string, turnKey: string): string {
  return `agi-turn-read:${userId}:${turnKey}`;
}

/** Notes that the turn was being read until now: its reader left, or a page that follows it asked. */
export async function noteTurnRead(userId: string, turnKey: string): Promise<void> {
  try {
    await getKeyValueStore()?.set(lastReadKey(userId, turnKey), Date.now(), {
      ttlSeconds: MANAGED_TURN_SLOT_TTL_SECONDS,
    });
  } catch (error) {
    logger.warn({ error, userId }, 'Whether an answer is still being read could not be noted');
  }
}

/**
 * When the turn was last read, or null while somebody reads it, and also when nothing is known: a
 * turn is taken for unread only once its reader was seen to leave.
 */
export async function turnUnreadSince(
  userId: string,
  turnKeys: readonly string[],
): Promise<number | null> {
  const store = getKeyValueStore();
  if (!store) return null;
  const reads = await Promise.all(
    turnKeys.map((turnKey) => store.get<number | string>(lastReadKey(userId, turnKey))),
  );
  const readAt = Math.max(0, ...reads.map(Number).filter(Number.isFinite));
  if (readAt === 0) return null;
  return (await slotsHeldFor(userId, turnKeys)).length > 0 ? null : readAt;
}
