import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type { Capability } from '@/features/admin/lib/staff-capabilities';
import {
  MICROSECOND_SORT_KEY_FORMAT,
  decodeKeysetCursor,
  isTimestampUuidCursor,
  type KeysetCursor,
} from '@/lib/identity/pagination';
import type { AuditViewer } from '@/lib/server/audit-last-change';

export type Db = DatabaseAdapter;

/** Who is reading: it narrows what a list holds, after the route admitted them. */
export interface ConsoleViewer extends AuditViewer {
  readonly holds: (capability: Capability) => boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const SORT_VALUE_MAX = 60;

export class InvalidConsoleCursorError extends Error {
  constructor() {
    super('The page link is not valid');
    this.name = 'InvalidConsoleCursorError';
  }
}

/** The last row of the page before, or a refusal of anything the server did not issue. */
export function consoleCursor(cursor: string | undefined): KeysetCursor | null {
  if (!cursor) return null;
  const decoded = decodeKeysetCursor(cursor);
  if (!decoded || !UUID.test(decoded.id) || decoded.sortValue.length > SORT_VALUE_MAX) {
    throw new InvalidConsoleCursorError();
  }
  return decoded;
}

const MILLISECONDS_END = 23;

/** The same for a list ordered by time, whose key the statement casts: no such date is refused here. */
export function timeCursor(cursor: string | undefined): KeysetCursor | null {
  const decoded = consoleCursor(cursor);
  if (!decoded) return null;
  const at = new Date(decoded.sortValue);
  const real =
    isTimestampUuidCursor(decoded) &&
    !Number.isNaN(at.getTime()) &&
    at.toISOString().slice(0, MILLISECONDS_END) === decoded.sortValue.slice(0, MILLISECONDS_END);
  if (!real) throw new InvalidConsoleCursorError();
  return decoded;
}

/** A timestamp as fixed-width UTC text, so comparing the text compares the moment. */
export function sortableTime(column: string): string {
  return `to_char(${column} at time zone 'UTC', ${MICROSECOND_SORT_KEY_FORMAT})`;
}

export function iso(value: Date | string): string {
  return new Date(value).toISOString();
}

export function isoOrNull(value: Date | string | null): string | null {
  return value === null ? null : iso(value);
}

/** Collects bind parameters while a statement is assembled. */
export class Binds {
  readonly values: unknown[] = [];

  add(value: unknown): string {
    this.values.push(value);
    return `$${this.values.length}`;
  }
}

export function asCounts<Key extends string>(
  keys: readonly Key[],
  row: Record<string, string | number> | undefined,
): Record<Key, number> {
  return Object.fromEntries(keys.map((key) => [key, Number(row?.[key] ?? 0)])) as Record<
    Key,
    number
  >;
}
