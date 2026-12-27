import { beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLibServerNeonDb = typeof import('@/lib/server/neon-db');

vi.mock('server-only', () => ({}));

const db = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerNeonDb>()),
  getNeonDb: () => db,
}));

import { encodeKeysetCursor } from '@/lib/identity/pagination';

import { FeedbackInboxQuerySchema } from '../lib/feedback-inbox';
import { readFeedbackInbox } from './feedback-inbox';

const row = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `7c9e6679-7425-40de-944b-e07fc1f90a0${n}`,
  user_id: 'user-1',
  email: 'reporter@example.com',
  subject: 'Export',
  message: 'It does nothing.',
  created_at: `2026-12-0${n}T10:00:00.000Z`,
  metadata: { source: 'web', type: 'bug', page_path: '/chat', screenshot_key: 'feedback/a.png' },
  status: 'new',
  ticket_id: null,
  ticket_status: null,
  ticket_reference: null,
  sort_key: `2026-12-0${n}T10:00:00.000000Z`,
  ...extra,
});

const COUNTS = [
  { is_rating: false, status: 'new', n: '1' },
  { is_rating: false, status: 'resolved', n: '4' },
  { is_rating: true, status: 'new', n: '150' },
];

function answer(rows: unknown[], counts: unknown[] = COUNTS) {
  db.query.mockImplementation(async (sql: string) => (sql.includes('group by') ? counts : rows));
}

const read = (filters: Record<string, unknown> = {}) =>
  readFeedbackInbox(FeedbackInboxQuerySchema.parse(filters));
const listCall = () =>
  db.query.mock.calls.find(([sql]) => !String(sql).includes('group by')) as [string, unknown[]];

beforeEach(() => {
  vi.clearAllMocks();
  answer([row(1)]);
});

describe('readFeedbackInbox', () => {
  it('counts the whole inbox, ratings apart from reports, not the rows on the page', async () => {
    const page = await read();
    expect(page.counts).toEqual({ new: 1, read: 0, resolved: 4, all: 5 });
    expect(page.totals).toEqual({ reports: 5, ratings: 150 });
    expect((await read({ list: 'ratings', status: 'all' })).counts).toMatchObject({ all: 150 });
  });

  it('gives a cursor only when more rows follow, and reads on from it', async () => {
    answer([row(3), row(2), row(1)]);
    const first = await read({ limit: 2 });
    expect(first.feedback).toHaveLength(2);
    expect(listCall()[1]).toContain(3);

    db.query.mockClear();
    answer([row(1)]);
    const second = await read({ limit: 2, cursor: first.nextCursor });
    expect(listCall()[1]).toEqual(expect.arrayContaining([row(2).sort_key, row(2).id]));
    expect(second.nextCursor).toBeNull();
  });

  it.each([
    ['that is no cursor', 'bm90LWEtY3Vyc29y'],
    ['whose time is not one', encodeKeysetCursor({ sortValue: 'abc', id: row(1).id })],
    [
      'in month 13',
      encodeKeysetCursor({ sortValue: '2026-13-01T00:00:00.000000Z', id: row(1).id }),
    ],
  ])('refuses a page link %s', async (_what, cursor) => {
    await expect(read({ cursor })).rejects.toMatchObject({ statusCode: 400 });
    expect(db.query).not.toHaveBeenCalled();
  });

  it('hides a secret in a report stored before it was redacted on arrival', async () => {
    answer([
      row(1, {
        subject: 'Key AKIAABCDEFGHIJ123456',
        message: `My key sk-proj-${'a1'.repeat(20)} fails`,
      }),
    ]);
    const [item] = (await read()).feedback;
    expect(item?.subject).toMatch(/^Key \S+$/);
    expect(item?.subject).not.toContain('AKIA');
    expect(item?.message).toMatch(/^My key .+ fails$/);
    expect(item?.message).not.toContain('sk-proj-');
  });

  it('gives a report its page, screenshot, diagnostics and case', async () => {
    answer([
      row(1, {
        status: 'resolved',
        ticket_id: 'ticket-1',
        ticket_status: 'closed',
        ticket_reference: 'AGI-20261213-ABCDEF12',
      }),
    ]);
    const [item] = (await read({ status: 'all' })).feedback;
    expect(item).toMatchObject({
      pagePath: '/chat',
      screenshotKey: 'feedback/a.png',
      diagnostics: null,
      triageStatus: 'resolved',
      supportCase: {
        ticketId: 'ticket-1',
        reference: 'AGI-20261213-ABCDEF12',
        status: 'closed',
      },
    });
  });
});
