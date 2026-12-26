// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
type ModuleLibServerNeonDb = typeof import('@/lib/server/neon-db');
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import { supportLiveDatabaseUrl } from '@/lib/support/__tests__/live-database';

import { FeedbackInboxQuerySchema, type FeedbackInboxPage } from '../lib/feedback-inbox';

/**
 * The feedback inbox and a report's case against PostgreSQL: paging, counts, one case
 * per report under two presses at once, and the report's status following its case.
 * Run with AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL set to a local disposable
 * database whose name ends in _test and holds the migration chain through 0489.
 */
const connectionString = supportLiveDatabaseUrl();

let db: DatabaseAdapter;

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerNeonDb>()),
  getNeonDb: () => db,
  getNeonChatDb: () => db,
}));

const RUN = Date.now().toString(36);
const CUSTOMER = `feedback_live_customer_${RUN}`;
const STAFF = `feedback_live_staff_${RUN}`;

async function inbox(filters: Record<string, unknown> = {}): Promise<FeedbackInboxPage> {
  const { readFeedbackInbox } = await import('./feedback-inbox');
  return readFeedbackInbox(FeedbackInboxQuerySchema.parse(filters));
}

async function report(
  metadata: Record<string, unknown>,
  { message = 'The export button does nothing.', subject = 'Export', at = 'now()' } = {},
): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    `insert into public.feedback (user_id, subject, message, metadata, created_at)
     values ($1, $2, $3, $4::jsonb, ${at}) returning id`,
    [CUSTOMER, subject, message, JSON.stringify(metadata)],
  );
  return row!.id;
}

async function setCaseStatus(ticketId: string, status: 'resolved' | 'open'): Promise<void> {
  const { updateCase } = await import('@/lib/support/tickets/case-service');
  const [row] = await db.query<{ version: number }>(
    'select version from public.support_tickets where id = $1',
    [ticketId],
  );
  await db.transaction((tx) =>
    updateCase(tx, {
      ticketId,
      staffUserId: STAFF,
      patch: { expectedVersion: row!.version, status },
    }),
  );
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0489.
describe.skipIf(!connectionString)('feedback inbox against PostgreSQL', () => {
  beforeAll(async () => {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
    });
    await db.execute(
      `insert into public.profiles (id, email, display_name) values ($1, $2, 'Ada')`,
      [CUSTOMER, `${CUSTOMER}@example.test`],
    );
  });

  afterAll(async () => {
    await db.execute('delete from public.feedback where user_id = $1', [CUSTOMER]);
    await db.execute('delete from public.support_tickets where user_id = $1', [CUSTOMER]);
    await db.execute('delete from public.support_handoff_sessions where owner_user_id = $1', [
      CUSTOMER,
    ]);
    await db.execute('delete from public.profiles where id = $1', [CUSTOMER]);
  });

  it('keeps a report in sight behind any number of ratings, with counts over every row', async () => {
    const before = await inbox();
    const ratingsBefore = await inbox({ list: 'ratings', status: 'all' });
    const old = await report(
      { source: 'desktop', type: 'bug' },
      { at: `now() - interval '2 days'` },
    );
    await db.execute(
      `insert into public.feedback (user_id, subject, message, metadata)
       select $1, 'Response rating', 'An answer.',
              '{"source":"web","feedback_context":"response_rating","rating":"up"}'::jsonb
         from generate_series(1, 150)`,
      [CUSTOMER],
    );

    const reports = await inbox();
    expect(reports.feedback.map((row) => row.id)).toContain(old);
    expect(reports.feedback.every((row) => row.context.rating === undefined)).toBe(true);
    expect(reports.counts.new).toBe(before.counts.new + 1);
    expect(reports.totals.reports).toBe(before.totals.reports + 1);
    expect(reports.totals.ratings).toBe(before.totals.ratings + 150);
    const { readOperatorOverview } = await import('./operator-metrics');
    expect((await readOperatorOverview(db)).feedback.total).toBe(reports.totals.reports);

    const seen = new Set<string>();
    let cursor: string | undefined;
    do {
      const page = await inbox({ list: 'ratings', status: 'all', cursor });
      expect(page.counts.all).toBe(ratingsBefore.counts.all + 150);
      page.feedback.forEach((row) => seen.add(row.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    // The 150 share one insert time, so only the id keeps the pages apart.
    expect(seen.size).toBe(ratingsBefore.counts.all + 150);
  });

  it('puts a report that waited in the app at its arrival, with the time it was written', async () => {
    const waited = await report({ source: 'cli', type: 'bug' });
    await db.execute(
      `update public.feedback set written_at = created_at - interval '3 days' where id = $1`,
      [waited],
    );
    const [first] = (await inbox({ source: 'cli' })).feedback;
    expect(first?.id).toBe(waited);
    expect(Date.parse(first!.createdAt) - Date.parse(first!.writtenAt!)).toBe(3 * 86_400_000);
  });

  it('filters by kind and source on the server, and finds one report by id', async () => {
    const idea = await report({ source: 'chrome', type: 'feature' });
    const page = await inbox({ kind: 'feature', source: 'chrome' });
    expect(page.feedback.map((row) => row.id)).toContain(idea);
    expect(page.feedback.every((row) => row.context.type === 'feature')).toBe(true);
    expect(page.counts.all).toBe(page.feedback.length);
    // A rating has no kind, so choosing one leaves the ratings count as it was.
    const [rating] = await db.query<{ n: string }>(
      `select count(*) as n from public.feedback
        where metadata->>'rating' is not null and metadata->>'source' = 'web'`,
    );
    const bugs = await inbox({ kind: 'bug', source: 'web' });
    expect(Number(rating!.n)).toBeGreaterThanOrEqual(150);
    expect(bugs.totals.ratings).toBe(Number(rating!.n));
    const ratings = await inbox({ list: 'ratings', status: 'all', kind: 'bug', source: 'web' });
    expect(ratings.feedback.length).toBeGreaterThan(0);
    expect(ratings.counts.all).toBe(Number(rating!.n));
    const one = await inbox({ id: idea });
    expect(one.feedback.map((row) => row.id)).toEqual([idea]);
  });

  it('opens one case per report under concurrent presses, and follows the case from then on', async () => {
    const { openTicketFromFeedback, setFeedbackTriageStatus } = await import('./founder-feedback');
    const diagnostics = {
      collectedAt: '2026-12-04T10:00:00.000Z',
      surface: 'mobile',
      appVersion: '1.4.0',
      appBuild: '88',
      releaseSha: null,
      deployEnv: null,
      platform: 'android 15',
      locale: 'en-US',
      timeZone: 'UTC',
      viewport: null,
      online: true,
      pagePath: null,
      conversationId: null,
      recentEvents: [],
    };
    const id = await report(
      {
        source: 'mobile',
        type: 'bug',
        client: { platform: 'android', appVersion: '1.4.0', appBuild: '88', osVersion: '15' },
        diagnostics,
        screenshot_key: 'feedback/live/shot.png',
      },
      { subject: 'bug' },
    );

    const opened = await Promise.all([
      openTicketFromFeedback(id, STAFF),
      openTicketFromFeedback(id, STAFF),
      openTicketFromFeedback(id, STAFF),
    ]);
    expect(new Set(opened.map((result) => result.ticketId)).size).toBe(1);
    expect(opened.filter((result) => result.created)).toHaveLength(1);
    const ticketId = opened[0].ticketId;

    const cases = await db.query<Record<string, unknown>>(
      `select id, category, product_surface, subject, diagnostics from public.support_tickets
        where user_id = $1`,
      [CUSTOMER],
    );
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({
      category: 'feedback',
      product_surface: 'android',
      subject: 'Feedback: The export button does nothing.',
      diagnostics: expect.objectContaining({ appBuild: '88' }),
    });

    const { readCaseReport } = await import('@/lib/support/tickets/case-report');
    expect(await readCaseReport(db, ticketId)).toMatchObject({
      feedbackId: id,
      screenshotKey: 'feedback/live/shot.png',
      writtenAt: null,
      context: { type: 'bug', platform: 'Android', os_version: '15', version: '1.4.0' },
    });

    const statusOf = async () => (await inbox({ id })).feedback[0]?.triageStatus;
    expect(await statusOf()).toBe('read');
    await expect(setFeedbackTriageStatus(id, 'new', STAFF)).rejects.toMatchObject({
      statusCode: 409,
    });

    await setCaseStatus(ticketId, 'resolved');
    expect(await statusOf()).toBe('resolved');
    expect((await inbox({ status: 'resolved' })).feedback.map((row) => row.id)).toContain(id);
    await setCaseStatus(ticketId, 'open');
    expect(await statusOf()).toBe('read');
  });

  it.each([
    ['its title', 109],
    ['its text', 7_999],
  ])('opens a case from a report with an emoji across the end of %s', async (_what, before) => {
    const { openTicketFromFeedback } = await import('./founder-feedback');
    const message = `${'a'.repeat(before)}${'\u{1F600}'.repeat(10)}`;
    const id = await report({ source: 'web', type: 'bug' }, { message });
    const { ticketId } = await openTicketFromFeedback(id, STAFF);
    const [row] = await db.query<{ subject: string; body: string }>(
      `select t.subject, m.body from public.support_tickets t
         join public.support_handoff_messages m on m.session_id = t.handoff_session_id and m.seq = 1
        where t.id = $1`,
      [ticketId],
    );
    for (const text of [row!.subject, row!.body]) {
      expect(text).toContain('aaa');
      expect(text).not.toContain('\uFFFD');
    }
    expect(row!.subject).toBe(`Feedback: ${'a'.repeat(Math.min(before, 110))}… [truncated]`);
  });
});
