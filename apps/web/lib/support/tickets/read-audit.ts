import 'server-only';

/**
 * The desk's lists poll, and recording every poll as a read would bury the audit trail
 * in identical rows. A list read is recorded the first time a staff member opens it and
 * again once this long has passed, decided here on the server. `query` holds the filters
 * and the cursor, so a page or a search that shows other customers is a read of its own.
 * Reads of one case, and of the lists that are not polled, are recorded each time.
 *
 * A list counts as recorded once `record` resolved. When it throws, the caller answers no
 * customer text and the next poll tries again.
 */
export const LIST_READ_AUDIT_INTERVAL_MS = 5 * 60_000;
const MAX_TRACKED = 2_000;

const lastRecorded = new Map<string, number>();

export async function recordListRead(
  read: { userId: string; list: string; query?: Record<string, unknown> },
  record: () => Promise<void>,
): Promise<void> {
  const key = [read.userId, read.list, JSON.stringify(read.query ?? {})].join('\u0000');
  const now = Date.now();
  const previous = lastRecorded.get(key);
  if (previous !== undefined && now - previous < LIST_READ_AUDIT_INTERVAL_MS) return;
  await record();
  if (lastRecorded.size >= MAX_TRACKED) lastRecorded.clear();
  lastRecorded.set(key, now);
}
