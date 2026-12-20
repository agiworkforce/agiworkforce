import { describe, expect, it, vi } from 'vitest';

import { decodeKeysetCursor, encodeKeysetCursor } from '@/lib/identity/pagination';

import { listReviewItems } from '../review';

vi.mock('server-only', () => ({}));

const SESSION = '7d3c1f9e-2b4a-4c8e-9f1d-5a6b7c8d9e0f';
// One assistant turn records its review items in one transaction, so they share a
// created_at to the microsecond; the driver hands that column back in milliseconds.
const STAMP = '2026-12-20T09:15:02.123456Z';
const PAGE = 50;

function itemId(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

function row(n: number) {
  return {
    id: itemId(n),
    session_id: SESSION,
    reference_id: 'AGI-20261220-ABCDEFGH',
    ticket_id: null,
    message_seq: 2,
    kind: 'tool_failure',
    reason: `probe_${n}`,
    question: 'How do I export a project as PDF?',
    created_at: new Date('2026-12-20T09:15:02.123Z'),
    sort_key: STAMP,
    reviewed_at: null,
    reviewed_by: null,
    reviewer_name: null,
    note: null,
  };
}

function fakeDb(rows: unknown[]) {
  const query = vi.fn(async (sql: string, _params?: unknown[]) =>
    sql.includes('count(*)') ? [] : rows,
  );
  return { db: { query } as never, query };
}

describe('review queue paging', () => {
  it("issues the next-page cursor from the last shown row's time at the database's precision", async () => {
    const rows = Array.from({ length: PAGE + 1 }, (_, i) => row(PAGE + 1 - i));
    const { db, query } = fakeDb(rows);

    const page = await listReviewItems(db, { status: 'open' });

    expect(page.items).toHaveLength(PAGE);
    expect(decodeKeysetCursor(page.nextCursor)).toEqual({
      sortValue: STAMP,
      id: rows[PAGE - 1]!.id,
    });
    expect(query.mock.calls[0]![0]).toContain(
      `to_char(r.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as sort_key`,
    );
  });

  it('ends the list when the page is not full', async () => {
    const { db } = fakeDb([row(2), row(1)]);
    expect((await listReviewItems(db, { status: 'open' })).nextCursor).toBeNull();
  });

  it('compares the cursor it was given, unrounded, with the id as tiebreaker', async () => {
    const { db, query } = fakeDb([]);
    const cursor = encodeKeysetCursor({ sortValue: STAMP, id: itemId(7) });

    await listReviewItems(db, { status: 'open', kind: 'tool_failure', cursor });

    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain('(r.created_at, r.id) < ($3::timestamptz, $4::uuid)');
    expect(sql).toContain('order by r.created_at desc, r.id desc');
    expect(params).toEqual([PAGE + 1, 'tool_failure', STAMP, itemId(7)]);
  });

  it('refuses a cursor cut to milliseconds before it reads anything', async () => {
    const { db, query } = fakeDb([]);
    const cursor = encodeKeysetCursor({ sortValue: '2026-12-20T09:15:02.123Z', id: itemId(7) });

    await expect(listReviewItems(db, { status: 'open', cursor })).rejects.toMatchObject({
      reason: 'invalid_cursor',
    });
    expect(query).not.toHaveBeenCalled();
  });
});
