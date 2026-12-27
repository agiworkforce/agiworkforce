import 'server-only';

import { sliceWholeCodePoints, storableText } from '@/lib/server/chat-file-preparation/text-stream';
import { redactReportText } from '@/lib/support/handoff/transcript';

/** Every text in a value as PostgreSQL holds it, which refuses a whole row for one bad character. */
export function storable<T>(value: T): T {
  if (typeof value === 'string') return storableText(value) as T;
  if (Array.isArray(value)) return value.map(storable) as T;
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, storable(entry)]),
  ) as T;
}

/** What a customer typed, cleared of secrets before it is cut, so none is stored in part. */
export function storedCustomerText(value: string, maxChars: number): string {
  return sliceWholeCodePoints(redactReportText(storableText(value)), maxChars);
}
