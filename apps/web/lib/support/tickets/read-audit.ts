import 'server-only';

/**
 * The desk's lists poll, and recording every poll as a read would bury the audit trail
 * in identical rows. A list read is recorded the first time a staff member opens it and
 * again once this long has passed, decided here on the server. `query` holds the filters
 * and the cursor, so a page or a search that shows other customers is a read of its own.
 * Reads of one case, and of the lists that are not polled, are recorded each time.
 */
export const LIST_READ_AUDIT_INTERVAL_MS = 5 * 60_000;
const MAX_TRACKED = 2_000;

const lastRecorded = new Map<string, number>();

export function shouldRecordListRead(
  userId: string,
  list: string,
  query: Record<string, unknown> = {},
  now = Date.now(),
): boolean {
  const key = [userId, list, JSON.stringify(query)].join('\u0000');
  const previous = lastRecorded.get(key);
  if (previous !== undefined && now - previous < LIST_READ_AUDIT_INTERVAL_MS) return false;
  if (lastRecorded.size >= MAX_TRACKED) lastRecorded.clear();
  lastRecorded.set(key, now);
  return true;
}
