// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type NextServerModule = typeof import('next/server');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type ObjectStorageModule = typeof import('@/lib/server/object-storage');
type EscalationEmailModule = typeof import('@/lib/support/handoff/escalation-email');

/**
 * Both report routes against PostgreSQL. A signed-in report is written as the row-security role,
 * which is where a repeat has to be recognised and the first row found again.
 */
const connectionString = process.env['AGI_LIVE_DATABASE_URL'];

const state = vi.hoisted(() => ({
  db: null as DatabaseAdapter | null,
  userId: null as string | null,
  stored: new Set<string>(),
  afterResponse: [] as Array<() => unknown>,
}));
const spies = vi.hoisted(() => ({
  notifyTeamOfBugReport: vi.fn(async (..._args: unknown[]) => true),
  queueReportAnalysis: vi.fn(async (..._args: unknown[]) => undefined),
}));

vi.mock('server-only', () => ({}));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: (task: () => unknown) => void state.afterResponse.push(task),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => state.db,
}));
vi.mock('@/lib/api-auth', () => ({
  getOptionalAuthUser: async () => (state.userId ? { userId: state.userId } : null),
  getClerkAuthUser: vi.fn(),
}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: async () => null }));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: async () => null,
  checkRateLimit: async () => ({ success: true, countedBySharedStore: true }),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<ObjectStorageModule>()),
  isPrivateObjectStorageConfigured: () => true,
  putPrivateObject: async ({ key }: { key: string }) => void state.stored.add(key),
  deletePrivateObject: async (key: string) => void state.stored.delete(key),
}));
vi.mock('@/lib/support/handoff/escalation-email', async (importOriginal) => ({
  ...(await importOriginal<EscalationEmailModule>()),
  notifyTeamOfBugReport: spies.notifyTeamOfBugReport,
}));
vi.mock('@/lib/improvement/intake', () => ({ queueReportAnalysis: spies.queueReportAnalysis }));

const { DELETE, POST } = await import('./route');
const { POST: postFromMobile } = await import('../mobile/feedback/route');

const PNG = `data:image/png;base64,${Buffer.from('fixture-png').toString('base64')}`;
const users: string[] = [];
const reportIds: string[] = [];

function newUser(): string {
  const userId = `qa-feedback-${randomUUID()}`;
  users.push(userId);
  return userId;
}

function newReportId(): string {
  const reportId = randomUUID();
  reportIds.push(reportId);
  return reportId;
}

interface Receipt {
  success: boolean;
  id: string;
  screenshot_stored?: boolean;
}

async function send(
  body: Record<string, unknown>,
  as: string | null,
  post: typeof POST = POST,
): Promise<{ status: number; receipt: Receipt }> {
  state.userId = as;
  const response = await post(
    new NextRequest('http://localhost/api/feedback', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, receipt: (await response.json()) as Receipt };
}

function report(reportId: string | null, extra: Record<string, unknown> = {}) {
  return {
    ...(reportId ? { report_id: reportId } : {}),
    subject: 'Something is broken · Web chat',
    message: 'The answer never finished.',
    metadata: {
      source: 'web',
      type: 'bug',
      platform: 'web',
      version: 'web-3e54a1b2c3d4',
      user_agent: 'test',
    },
    ...extra,
  };
}

async function runAfterResponse(): Promise<void> {
  for (const task of state.afterResponse.splice(0)) await task();
}

const rowsOf = (reportId: string) =>
  state.db!.query<{
    id: string;
    user_id: string | null;
    written_at: Date | null;
    metadata: Record<string, unknown>;
  }>(
    `select id, user_id, written_at, metadata from public.feedback
      where client_report_id = $1 order by created_at`,
    [reportId],
  );

const openCleanups = (userId: string) =>
  state.db!.query('select 1 from public.feedback_screenshot_cleanups where user_id = $1', [userId]);

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets.
describe.skipIf(!connectionString)('reports stored in PostgreSQL', () => {
  beforeAll(() => {
    state.db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 8,
    });
  });

  beforeEach(() => {
    state.stored.clear();
    state.afterResponse.splice(0);
    spies.notifyTeamOfBugReport.mockClear();
    spies.queueReportAnalysis.mockClear();
  });

  afterAll(async () => {
    const db = state.db;
    if (!db) return;
    await db.execute('delete from public.feedback where user_id = any($1::text[])', [users]);
    await db.execute('delete from public.feedback where client_report_id = any($1::text[])', [
      reportIds,
    ]);
    await db.execute(
      'delete from public.feedback_screenshot_cleanups where user_id = any($1::text[])',
      [users],
    );
    await db.dispose();
  });

  it('keeps one row, one picture and one mail of a report sent many times at once', async () => {
    const userId = newUser();
    const reportId = newReportId();
    const body = report(reportId, { screenshot: { data_url: PNG } });

    const answers = await Promise.all(Array.from({ length: 6 }, () => send(body, userId)));
    await runAfterResponse();

    expect(answers.map(({ status }) => status)).toEqual(Array(6).fill(200));
    const rows = await rowsOf(reportId);
    expect(rows).toHaveLength(1);
    expect(new Set(answers.map(({ receipt }) => receipt.id))).toEqual(new Set([rows[0]?.id]));
    expect(answers.every(({ receipt }) => receipt.screenshot_stored === true)).toBe(true);
    expect([...state.stored]).toEqual([rows[0]?.metadata['screenshot_key']]);
    expect(await openCleanups(userId)).toEqual([]);
    expect(spies.notifyTeamOfBugReport).toHaveBeenCalledTimes(1);
    expect(spies.queueReportAnalysis.mock.calls).toEqual([[state.db, { feedbackId: rows[0]?.id }]]);
  });

  it('writes the row as the row-security role, for the person who sent it', async () => {
    const userId = newUser();
    const other = newUser();
    const reportId = newReportId();
    await send(report(reportId), userId);

    const seenBy = (reader: string) =>
      state.db!.transaction(async (tx) => {
        await tx.execute('set local role app_rls');
        await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [reader]);
        return tx.query('select user_id from public.feedback where client_report_id = $1', [
          reportId,
        ]);
      });
    expect(await seenBy(userId)).toEqual([{ user_id: userId }]);
    expect(await seenBy(other)).toEqual([]);
  });

  it('never lets one person\u2019s id hide the report of another, or of a visitor', async () => {
    const [one, two] = [newUser(), newUser()];
    const reportId = newReportId();

    const first = await send(report(reportId), one);
    const second = await send(report(reportId), two);
    const visitor = await send(report(reportId), null);
    const visitorAgain = await send(report(reportId), null);

    const ids = [first, second, visitor].map(({ receipt }) => receipt.id);
    expect(new Set(ids).size).toBe(3);
    expect(visitorAgain.receipt.id).toBe(visitor.receipt.id);
    expect((await rowsOf(reportId)).map((row) => row.user_id)).toEqual([one, two, null]);
  });

  it('stores every report of a client that sends no id', async () => {
    const userId = newUser();
    const first = await send(report(null), userId);
    const second = await send(report(null), userId);
    expect(second.receipt.id).not.toBe(first.receipt.id);
  });

  it('keeps when the report was written, beside when it arrived', async () => {
    const userId = newUser();
    const reportId = newReportId();
    const writtenAt = new Date(Date.now() - 3 * 24 * 60 * 60_000);
    await send(report(reportId, { occurred_at: writtenAt.toISOString() }), userId);
    const [row] = await rowsOf(reportId);
    expect(row?.written_at?.getTime()).toBe(writtenAt.getTime());
  });

  it('stores a report with characters the database takes in no text', async () => {
    const userId = newUser();
    const reportId = newReportId();
    const base = report(reportId);
    const answered = await send(
      {
        ...base,
        message: 'It broke\0 here',
        metadata: { ...base.metadata, user_agent: `${'u'.repeat(499)}\u{1f600}` },
      },
      userId,
    );
    expect(answered.status).toBe(200);
    expect(await rowsOf(reportId)).toHaveLength(1);
  });

  it('recognises on one route what the other already stored', async () => {
    const userId = newUser();
    const reportId = newReportId();
    const mobile = { type: 'bug', message: 'It froze', report_id: reportId };

    const first = await send(mobile, userId, postFromMobile as typeof POST);
    const again = await send(report(reportId), userId);
    await runAfterResponse();

    expect(first.status).toBe(200);
    expect(again.receipt.id).toBe(first.receipt.id);
    expect(await rowsOf(reportId)).toHaveLength(1);
    expect(spies.notifyTeamOfBugReport).toHaveBeenCalledTimes(1);
  });

  it('replaces a rating in place and removes it, whatever report id it carries', async () => {
    const userId = newUser();
    const reportId = newReportId();
    await send(report(reportId), userId);
    const rating = (value: 'up' | 'down', extra: Record<string, unknown> = {}) => ({
      report_id: reportId,
      subject: `Response rated ${value}`,
      message: 'An answer in web chat. The answer text is not attached.',
      metadata: {
        source: 'desktop',
        platform: 'macos',
        version: '0.9.1',
        user_agent: 'test',
        feedback_context: 'response_rating',
        message_id: 'answer-1',
        rating: value,
        ...extra,
      },
    });

    expect((await send(rating('up'), userId)).status).toBe(200);
    expect((await send(rating('down', { comment: 'Wrong year.' }), userId)).status).toBe(200);

    const ratings = () =>
      state.db!.query<{ message: string; metadata: Record<string, unknown> }>(
        `select message, metadata from public.feedback
          where user_id = $1 and metadata->>'feedback_context' = 'response_rating'`,
        [userId],
      );
    expect(await ratings()).toMatchObject([
      { message: 'Wrong year.', metadata: { rating: 'down', message_source: 'comment' } },
    ]);

    state.userId = userId;
    const removed = await DELETE(
      new NextRequest('http://localhost/api/feedback?message_id=answer-1', { method: 'DELETE' }),
    );
    expect(removed.status).toBe(200);
    expect(await ratings()).toEqual([]);
    expect(await rowsOf(reportId)).toHaveLength(1);
  });
});
