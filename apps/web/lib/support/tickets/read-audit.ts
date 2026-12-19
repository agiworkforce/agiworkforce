import 'server-only';

/**
 * The desk's lists poll, and recording every poll as a read would bury the audit trail
 * in identical rows. A list read is recorded the first time a staff member opens it and
 * again once this long has passed, decided here on the server rather than by anything
 * the caller sends. Reads of one case are recorded in full each time (see the case
 * route); this applies only to lists of cases.
 */
export const LIST_READ_AUDIT_INTERVAL_MS = 5 * 60_000;
const MAX_TRACKED = 2_000;

const lastRecorded = new Map<string, number>();

export function shouldRecordListRead(userId: string, list: string, now = Date.now()): boolean {
  const key = `${userId}\u0000${list}`;
  const previous = lastRecorded.get(key);
  if (previous !== undefined && now - previous < LIST_READ_AUDIT_INTERVAL_MS) return false;
  if (lastRecorded.size >= MAX_TRACKED) lastRecorded.clear();
  lastRecorded.set(key, now);
  return true;
}
