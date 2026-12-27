import 'server-only';

import {
  MICROSECOND_SORT_KEY_FORMAT,
  decodeKeysetCursor,
  isTimestampUuidCursor,
  type KeysetCursor,
} from '@/lib/identity/pagination';

import { SupportConversationError } from './errors';

/**
 * A support list pages on a timestamp and the row id. The timestamp travels in
 * the cursor as text at the database's precision: PostgreSQL keeps microseconds
 * and a JavaScript date keeps milliseconds, so a cursor cut through one sorts
 * before the row it came from and every row sharing that row's timestamp is
 * left off the next page.
 */
export function listSortKey(column: string): string {
  return `to_char(${column} at time zone 'UTC', ${MICROSECOND_SORT_KEY_FORMAT})`;
}

/**
 * The lists cast the cursor to timestamptz, and the shape check alone passes
 * text PostgreSQL cannot read as a time (month 13, 30 February, year 0000),
 * which would reach the caller as a database error instead of an invalid link.
 */
function isRealInstant(sortValue: string): boolean {
  const toMillisecond = sortValue.slice(0, 23);
  const instant = new Date(`${toMillisecond}Z`);
  return (
    !sortValue.startsWith('0000') &&
    !Number.isNaN(instant.getTime()) &&
    instant.toISOString().slice(0, 23) === toMillisecond
  );
}

/** A cursor a list keyed on a timestamp and an id could have issued, or null. */
export function readInstantCursor(raw: string): KeysetCursor | null {
  const cursor = decodeKeysetCursor(raw);
  return cursor && isTimestampUuidCursor(cursor) && isRealInstant(cursor.sortValue) ? cursor : null;
}

/** The cursor a support list issued; any other value is a validation error. */
export function decodeListCursor(raw: string): KeysetCursor {
  const cursor = readInstantCursor(raw);
  if (cursor) return cursor;
  throw new SupportConversationError('invalid_cursor', 'That page link is not valid.');
}
