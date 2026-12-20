import { describe, expect, it, vi } from 'vitest';

import { encodeKeysetCursor } from '@/lib/identity/pagination';

import { decodeListCursor, listSortKey } from '../list-cursor';

vi.mock('server-only', () => ({}));

const ID = '7d3c1f9e-2b4a-4c8e-9f1d-5a6b7c8d9e0f';
const encode = (sortValue: string, id: string) => encodeKeysetCursor({ sortValue, id });

describe('support list cursor', () => {
  it('reads back the timestamp at the precision the database wrote it', () => {
    const sortValue = '2026-12-20T09:15:02.123456Z';
    expect(decodeListCursor(encode(sortValue, ID))).toEqual({ sortValue, id: ID });
  });

  it.each([
    ['a cursor cut to milliseconds', encode('2026-12-20T09:15:02.123Z', ID)],
    ['a timestamp with no fraction', encode('2026-12-20T09:15:02Z', ID)],
    ['a month that does not exist', encode('2026-13-45T99:99:99.999999Z', ID)],
    ['a day that month does not have', encode('2026-02-30T00:00:00.000000Z', ID)],
    ['the year zero', encode('0000-01-01T00:00:00.000000Z', ID)],
    ['an id that is not a uuid', encode('2026-12-20T09:15:02.123456Z', 'user_alice')],
    ['text that is not a cursor', 'not-a-cursor'],
  ])('refuses %s as an invalid page link', (_name, raw) => {
    expect(() => decodeListCursor(raw)).toThrowError(
      expect.objectContaining({ reason: 'invalid_cursor' }),
    );
  });

  it.each(['2024-02-29T23:59:59.999999Z', '0001-01-01T00:00:00.000000Z'])(
    'reads %s, a time PostgreSQL also reads',
    (sortValue) => {
      expect(decodeListCursor(encode(sortValue, ID)).sortValue).toBe(sortValue);
    },
  );

  it('formats the sort column in UTC with microseconds', () => {
    expect(listSortKey('r.created_at')).toBe(
      `to_char(r.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    );
  });
});
