import 'server-only';

import { bigintGreater } from '@agiworkforce/sync';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';

/**
 * The streams migration 0512 numbers. A writer takes the lock of its stream and owner before it
 * draws its number and holds it until it commits.
 */
export type CommitOrderStream = 'cloud_sync' | 'enterprise_audit';

/**
 * The highest number of the stream that is certainly committed for this owner, or null when one of
 * their writes stayed open the whole time.
 *
 * Await it before the first read of the rows, in a statement of its own: a snapshot taken earlier
 * can miss a row the answer counts as committed. Rows above the answer may be used, but a cursor
 * that passes it can skip a row whose number was drawn earlier and which commits later.
 */
export async function commitOrderCeiling(
  db: Pick<DatabaseAdapter, 'query'>,
  stream: CommitOrderStream,
  ownerId: string,
): Promise<string | null> {
  const [row] = await db.query<{ ceiling: string | null }>(
    'select public.commit_order_ceiling($1, $2)::text as ceiling',
    [stream, ownerId],
  );
  const ceiling = row?.ceiling ?? null;
  if (ceiling === null) {
    logger.warn({ stream }, 'A write stayed open during a read; the cursor is not moved');
  }
  return ceiling;
}

/**
 * Where a cursor may move: to `next`, but not past the ceiling, and never backwards. The rows
 * between are delivered again by the next read, which every reader applies by id.
 */
export function settledCursor(since: string, next: string, ceiling: string | null): string {
  if (ceiling === null) return since;
  const reached = bigintGreater(next, ceiling) ? ceiling : next;
  return bigintGreater(reached, since) ? reached : since;
}
