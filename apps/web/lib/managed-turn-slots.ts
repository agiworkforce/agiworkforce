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

type TurnReadingMark = 'read' | 'left';

function readingKey(mark: TurnReadingMark, userId: string, turnKey: string): string {
  return `agi-turn-${mark}:${userId}:${turnKey}`;
}

async function noteReading(mark: TurnReadingMark, userId: string, turnKey: string): Promise<void> {
  try {
    await getKeyValueStore()?.set(readingKey(mark, userId, turnKey), Date.now(), {
      ttlSeconds: MANAGED_TURN_SLOT_TTL_SECONDS,
    });
  } catch (error) {
    logger.warn({ error, userId }, 'Whether an answer is still being read could not be noted');
  }
}

/** Notes that a page which follows the turn asked for more of it. */
export function noteTurnRead(userId: string, turnKey: string): Promise<void> {
  return noteReading('read', userId, turnKey);
}

/** Notes that the request which carried the turn's stream was given up by its reader. */
export function noteTurnReaderLeft(userId: string, turnKey: string): Promise<void> {
  return noteReading('left', userId, turnKey);
}

/**
 * When the turn was last read, or null while somebody reads it, and also when nothing is known: a
 * turn is taken for unread only once its reader was seen to leave. A page that follows it can put
 * that off, and says nothing about the reader of the stream itself.
 */
export async function turnUnreadSince(
  userId: string,
  turnKeys: readonly string[],
): Promise<number | null> {
  const store = getKeyValueStore();
  if (!store) return null;
  const lastAt = async (mark: TurnReadingMark): Promise<number> => {
    const noted = await Promise.all(
      turnKeys.map((turnKey) => store.get<number | string>(readingKey(mark, userId, turnKey))),
    );
    return Math.max(0, ...noted.map(Number).filter(Number.isFinite));
  };
  const leftAt = await lastAt('left');
  if (leftAt === 0 || (await slotsHeldFor(userId, turnKeys)).length > 0) return null;
  return Math.max(leftAt, await lastAt('read'));
}
