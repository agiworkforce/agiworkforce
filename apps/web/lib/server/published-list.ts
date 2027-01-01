import 'server-only';

import { randomUUID } from 'node:crypto';

import { logger } from '@/lib/logger';
import { readRedisWithinBudget, wasRedisReadAbandoned } from '@/lib/server/bounded-redis-read';
import { deploymentId } from '@/lib/server/hosting';
import { getKeyValueStore } from '@/lib/server/key-value';
import { cachedRenderInput } from '@/lib/server/render-cache';

/**
 * Lists that are the same for every visitor and that crawlers ask for all day.
 * A page answers from the last reading, which is kept under the list's edition:
 * a mark in the key-value store that every change replaces. Nobody has to drop a
 * cache, which Next only queues and never reports, and a page that read the list
 * before a change can only store it under the edition that change ended.
 */
export const PUBLISHED_LISTS = {
  connectorDirectory: 'connector-directory',
  pluginDirectory: 'plugin-directory',
  pluginRegistry: 'plugin-registry',
} as const;

export type PublishedList = (typeof PUBLISHED_LISTS)[keyof typeof PUBLISHED_LISTS];

const EDITION_KEY_PREFIX = 'agi-published-list:';
const CHANGING = 'changing';
/**
 * Longer than any change takes. A change that died leaves no edition once this
 * has passed, and the next page starts a new one from a fresh reading.
 */
const CHANGING_TTL_SECONDS = 15 * 60;

/** No reading outlives its clock hour. The health probe takes the new one while the database is up. */
const KEPT_SECONDS = 60 * 60;
/** While a change is under way, or the store that knows the edition cannot be read. */
const KEPT_WITHOUT_EDITION_SECONDS = 5 * 60;
const NO_EDITION = 'none';
const MS_PER_SECOND = 1_000;

function editionKey(list: PublishedList): string {
  return `${EDITION_KEY_PREFIX}${list}`;
}

function newEdition(): string {
  return `edition-${randomUUID()}`;
}

async function readEdition(list: PublishedList): Promise<string | null> {
  try {
    const store = getKeyValueStore();
    if (!store) return null;
    const stored = await readRedisWithinBudget(store.get<string>(editionKey(list)));
    if (wasRedisReadAbandoned(stored) || stored === CHANGING) return null;
    if (stored) return stored;
    const first = newEdition();
    const mine = await store.set(editionKey(list), first, { onlyIfAbsent: true });
    return mine ? first : null;
  } catch (error) {
    logger.warn({ error, list }, 'The edition of a published list could not be read');
    return null;
  }
}

/** A reading of a published list that visits share. A failed reading is thrown and never kept. */
export function publishedReading<TResult>(
  list: PublishedList,
  part: string,
  read: () => Promise<TResult>,
): () => Promise<TResult> {
  const keptFor = (seconds: number) => {
    const kept = cachedRenderInput(async (_edition: string, _period: number) => read(), {
      keyParts: ['published-list', list, part, deploymentId() ?? 'local'],
      tags: [list],
      revalidate: seconds,
    });
    return (edition: string) => kept(edition, Math.floor(Date.now() / (seconds * MS_PER_SECOND)));
  };
  const withEdition = keptFor(KEPT_SECONDS);
  const withoutEdition = keptFor(KEPT_WITHOUT_EDITION_SECONDS);
  return async () => {
    const edition = await readEdition(list);
    return edition === null ? withoutEdition(NO_EDITION) : withEdition(edition);
  };
}

/** The change stands and the public pages could not be told. */
export class PublishedListNotUpdatedError extends Error {
  /** How long a page may still show the list as it was. */
  readonly staleForSeconds: number;

  constructor(list: PublishedList, announced: boolean, cause: unknown) {
    super(`The public pages could not be told that ${list} changed`, { cause });
    this.name = 'PublishedListNotUpdatedError';
    this.staleForSeconds = announced ? KEPT_WITHOUT_EDITION_SECONDS : KEPT_SECONDS;
  }
}

async function writeEdition(
  list: PublishedList,
  edition: string,
  ttlSeconds?: number,
): Promise<void> {
  const store = getKeyValueStore();
  if (!store) return;
  const written = await store.set(
    editionKey(list),
    edition,
    ttlSeconds === undefined ? undefined : { ttlSeconds },
  );
  if (!written) throw new Error('The key-value store did not take the edition');
}

/**
 * Runs a change of a published list and gives the list a new edition after it.
 * The change is announced first, so that a store lost in between leaves the pages
 * on short readings. It goes ahead when it cannot be announced: stopping a bad
 * release must not wait for a cache. Throws when the new edition could not be
 * written, and the change stands then.
 */
export async function changePublishedList<TResult>(
  list: PublishedList,
  change: () => Promise<TResult>,
): Promise<TResult> {
  let announced = true;
  try {
    await writeEdition(list, CHANGING, CHANGING_TTL_SECONDS);
  } catch (error) {
    announced = false;
    logger.error({ error, list }, 'A change of a published list could not be announced');
  }

  let result: TResult;
  try {
    result = await change();
  } catch (changeError) {
    // It may be several writes, of which the first already stand.
    await writeEdition(list, newEdition()).catch((error: unknown) => {
      logger.error({ error, list }, 'A failed change of a published list got no new edition');
    });
    throw changeError;
  }

  try {
    await writeEdition(list, newEdition());
  } catch (error) {
    logger.error({ error, list, announced }, 'The public pages could not be told of a change');
    throw new PublishedListNotUpdatedError(list, announced, error);
  }
  return result;
}
