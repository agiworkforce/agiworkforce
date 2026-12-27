// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { analystSpentTodayMicrousd, chargeAbandonedReadings } from '../budget';
import { findCandidates, findUnseenIssues } from '../candidates';
import {
  enqueueAnalysis,
  queueReportAnalysis,
  sweepUnanalysedReports,
  unreadReportsBefore,
} from '../queue-report';
import { IntakeFixture, LIVE_DATABASE_URL } from './live-intake';

/** Which stored rows become reports, and how a report finds what is known, on PostgreSQL. */

const engine = vi.hoisted(() => ({
  on: true,
  policy: { enabled: true, modelTier: 'fast', instructions: '', dailyBudgetMicrousd: 1e12 },
}));

vi.mock('server-only', () => ({}));
type SettingsModule = typeof import('../../settings');
vi.mock('../../settings', async (importOriginal) => ({
  ...(await importOriginal<SettingsModule>()),
  improvementEngineOn: async () => engine.on,
}));
type AgentsModule = typeof import('../../agents');
vi.mock('../../agents', async (importOriginal) => ({
  ...(await importOriginal<AgentsModule>()),
  readAgentPolicy: async () => engine.policy,
}));

let fixture: IntakeFixture;

beforeAll(async () => {
  if (LIVE_DATABASE_URL) fixture = await IntakeFixture.create(LIVE_DATABASE_URL);
}, 60_000);
afterAll(async () => fixture?.close());
beforeEach(() => {
  engine.on = true;
  engine.policy = { ...engine.policy, enabled: true, dailyBudgetMicrousd: 1e12 };
});

async function reportOf(column: 'feedback_id' | 'ticket_id', id: string) {
  const [row] = await fixture.db.query<Record<string, unknown> & { id: string }>(
    `select * from public.improvement_reports where ${column} = $1::uuid`,
    [id],
  );
  return row;
}

/** Other tests may leave rows in the same database, so the sweep runs until it has nothing left. */
async function sweepAll() {
  for (let pass = 0; pass < 20; pass += 1) {
    if ((await sweepUnanalysedReports(fixture.db)).queued === 0) return;
  }
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets; the rules under test are SQL predicates, unique indexes and text search a fake adapter never runs.
describe.skipIf(!LIVE_DATABASE_URL)('queueing reports on PostgreSQL', () => {
  it('takes what a person wrote about the product and nothing else', async () => {
    const rating = { feedback_context: 'response_rating', source: 'web', message_id: 'm1' };
    const counted = await Promise.all(
      [
        { source: 'web', type: 'bug' },
        { source: 'web', type: 'feature' },
        { source: 'desktop' },
        { source: 'web', feedback_context: 'task_feedback', run_id: 'r1' },
        { source: 'mobile', type: 'general', feedback_context: 'safety_refusal' },
        { ...rating, rating: 'down', message_source: 'comment' },
      ].map((metadata) => fixture.addFeedback({ message: 'It stops after a while.', metadata })),
    );
    const ignored = await Promise.all(
      [
        { ...rating, rating: 'down', message_source: 'note' },
        // From before a rating said whose words it holds: this can be the assistant's answer.
        { ...rating, rating: 'down', source: 'desktop' },
        { ...rating, rating: 'up', message_source: 'comment' },
        { source: 'web', feedback_context: 'article_feedback', rating: 'down' },
        { source: 'web', type: 'something_else' },
      ].map((metadata) => fixture.addFeedback({ message: 'Some text.', metadata })),
    );
    const old = await fixture.addFeedback({ message: 'Old news.', ageMinutes: 15 * 24 * 60 });
    const technical = await fixture.addTicket('technical', 'The app closes.', 'ios');
    const billing = await fixture.addTicket('billing', 'I was charged twice.');
    const [origin] = counted;
    const fromFeedback = await fixture.addTicket('technical', 'It stops after a while.');
    await fixture.db.execute(
      'update public.feedback set support_ticket_id = $2::uuid where id = $1::uuid',
      [origin, fromFeedback],
    );

    // Staff opened this one from a rating the engine never reads, so the case is the report.
    const fromRating = await fixture.addTicket('technical', 'The answer cuts off.');
    await fixture.db.execute(
      'update public.feedback set support_ticket_id = $2::uuid where id = $1::uuid',
      [ignored[0], fromRating],
    );

    const escalated = await fixture.addTicket('billing', 'The invoice page stops.');
    await fixture.addEscalation(escalated, { resolved: false });
    const answered = await fixture.addTicket('billing', 'The invoice page stopped.');
    await fixture.addEscalation(answered, { resolved: true });

    await sweepAll();

    for (const id of counted) {
      const report = await reportOf('feedback_id', id);
      expect(report).toMatchObject({ state: 'pending', origin: 'feedback' });
      const jobs = await fixture.jobsOf(report!.id);
      expect(jobs).toHaveLength(1);
      expect(JSON.stringify(jobs[0]!['payload'])).not.toContain('stops');
    }
    for (const id of [...ignored, old]) expect(await reportOf('feedback_id', id)).toBeUndefined();
    expect(await reportOf('ticket_id', technical)).toMatchObject({
      origin: 'support_case',
      surface: 'mobile',
    });
    expect(await reportOf('ticket_id', billing)).toBeUndefined();
    expect(await reportOf('ticket_id', escalated)).toMatchObject({ origin: 'support_case' });
    expect(await reportOf('ticket_id', answered)).toBeUndefined();
    expect(await reportOf('ticket_id', fromFeedback)).toBeUndefined();
    expect(await reportOf('ticket_id', fromRating)).toMatchObject({ origin: 'support_case' });
  });

  it('gives a report one row and one job, however many ask at once', async () => {
    const feedbackId = await fixture.addFeedback({ message: 'The list is empty.' });
    await Promise.all([
      ...Array.from({ length: 4 }, () => queueReportAnalysis(fixture.db, { feedbackId })),
      ...Array.from({ length: 4 }, () => sweepUnanalysedReports(fixture.db)),
    ]);
    const report = await reportOf('feedback_id', feedbackId);
    expect(await fixture.jobsOf(report!.id)).toHaveLength(1);
  });

  it('keeps the facts of the app, from both routes, and drops what is not one', async () => {
    const mobile = await fixture.addFeedback({
      message: 'x y',
      metadata: { source: 'mobile', type: 'bug', client: { appVersion: ' 1.8.2 ', os: 'ios' } },
    });
    const web = await fixture.addFeedback({
      message: 'x y',
      metadata: {
        source: 'web',
        type: 'bug',
        version: 'unknown',
        server_release: 'ABCDEF1234567',
        client: 'not an object',
      },
    });
    const odd = await fixture.addFeedback({
      message: 'x y',
      metadata: { source: 'toaster', version: 'v'.repeat(500), server_release: 'main' },
    });
    for (const feedbackId of [mobile, web, odd]) {
      await queueReportAnalysis(fixture.db, { feedbackId });
    }
    expect(await reportOf('feedback_id', mobile)).toMatchObject({
      surface: 'mobile',
      app_version: '1.8.2',
      release_sha: null,
    });
    expect(await reportOf('feedback_id', web)).toMatchObject({
      surface: 'web',
      app_version: null,
      release_sha: 'abcdef1234567',
    });
    expect(await reportOf('feedback_id', odd)).toMatchObject({
      surface: 'other',
      app_version: 'v'.repeat(100),
      release_sha: null,
    });
  });

  it('queues nothing while the engine or the analyst is off, or the day’s money is spent', async () => {
    const feedbackId = await fixture.addFeedback({ message: 'It is off.' });
    engine.on = false;
    await queueReportAnalysis(fixture.db, { feedbackId });
    expect(await sweepUnanalysedReports(fixture.db)).toEqual({ queued: 0 });
    engine.on = true;
    engine.policy = { ...engine.policy, enabled: false };
    expect(await sweepUnanalysedReports(fixture.db)).toEqual({ queued: 0 });
    engine.policy = {
      ...engine.policy,
      enabled: true,
      dailyBudgetMicrousd: await analystSpentTodayMicrousd(fixture.db),
    };
    expect(await sweepUnanalysedReports(fixture.db)).toEqual({ queued: 0 });
    expect(await reportOf('feedback_id', feedbackId)).toBeUndefined();
  });

  it('queues a stranded report again once an hour, and leaves one that has a job', async () => {
    await sweepAll();
    const stranded = await fixture.addReport({ message: 'Waited all night.', idleMinutes: 30 });
    const inLine = await fixture.addReport({ message: 'Still in line.', idleMinutes: 30 });
    await enqueueAnalysis(fixture.db, { reportId: inLine });
    const justStored = await fixture.addReport({ message: 'Only now.' });
    await Promise.all(Array.from({ length: 4 }, () => sweepUnanalysedReports(fixture.db)));
    expect(await fixture.jobsOf(stranded)).toHaveLength(1);
    expect(await fixture.jobsOf(inLine)).toHaveLength(1);
    expect(await fixture.jobsOf(justStored)).toHaveLength(0);

    // Its job ends with the report still waiting, as when the budget is spent.
    await fixture.db.execute(
      `update public.background_jobs set status = 'succeeded', completed_at = now()
        where payload->>'reportId' = $1`,
      [stranded],
    );
    await sweepUnanalysedReports(fixture.db);
    expect(await fixture.jobsOf(stranded)).toHaveLength(1);
  });

  it('counts what a dead reading had set aside as spent', async () => {
    const reportId = await fixture.addReport({ message: 'It killed the worker.' });
    await fixture.db.execute(
      `insert into public.improvement_reports (origin, feedback_id, reserved_microusd, updated_at)
       select 'feedback', $1::uuid, 700, now() - interval '10 minutes'`,
      [await fixture.addFeedback({ message: 'Dead.' })],
    );
    const before = await analystSpentTodayMicrousd(fixture.db);
    expect(await chargeAbandonedReadings(fixture.db)).toBeGreaterThanOrEqual(1);
    expect(await analystSpentTodayMicrousd(fixture.db)).toBeGreaterThanOrEqual(before);
    expect(Number((await fixture.report(reportId))['cost_microusd'])).toBe(0);
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets; which rows count is decided in SQL.
describe.skipIf(!LIVE_DATABASE_URL)('whether anybody wrote something nobody has read', () => {
  const HOUR = 60 * 60 * 1000;
  const inAnHour = () => new Date(Date.now() + HOUR);

  /** Reads all there is, and gives a problem whose fix was merged a day ago. */
  async function watchedProblem(): Promise<string> {
    await sweepAll();
    await fixture.db.execute(
      `update public.improvement_reports set state = 'skipped' where state = 'pending'`,
    );
    const issueId = await fixture.addIssue({ title: 'Watched', status: 'monitoring' });
    await fixture.addFix(issueId, { surface: 'web', liveMinutes: 60 });
    return issueId;
  }
  const unread = (issueId: string, until = inAnHour()) =>
    unreadReportsBefore(fixture.db, issueId, until);

  it('finds feedback and cases with no report yet, and ones still in line', async () => {
    const issueId = await watchedProblem();
    expect(await unread(issueId)).toBe(false);

    const feedbackId = await fixture.addFeedback({ message: 'It is back.' });
    expect(await unread(issueId)).toBe(true);
    await queueReportAnalysis(fixture.db, { feedbackId });
    expect(await reportOf('feedback_id', feedbackId)).toMatchObject({ state: 'pending' });
    expect(await unread(issueId)).toBe(true);
    await fixture.db.execute(
      `update public.improvement_reports set state = 'failed', failure_reason = 'x' where feedback_id = $1::uuid`,
      [feedbackId],
    );
    expect(await unread(issueId)).toBe(false);

    await fixture.addTicket('technical', 'It is back for me too.', 'web');
    expect(await unread(issueId)).toBe(true);
  });

  it('leaves out what does not count, what came later and what is older than the fix', async () => {
    const issueId = await watchedProblem();
    const vote = { feedback_context: 'article_feedback', source: 'web' };
    await fixture.addFeedback({ message: 'This article helped', metadata: vote });
    await fixture.addTicket('billing', 'Where is my invoice?');
    // From before the fix was merged, so it cannot say that the fix did not hold.
    await fixture.addFeedback({ message: 'It is broken.', ageMinutes: 2 * 24 * 60 });
    expect(await unread(issueId)).toBe(false);

    await fixture.addFeedback({ message: 'It is back.', ageMinutes: 10 });
    expect(await unread(issueId, new Date(Date.now() - HOUR))).toBe(false);
    expect(await unread(issueId)).toBe(true);
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets; ranking and query parsing are PostgreSQL's own.
describe.skipIf(!LIVE_DATABASE_URL)('finding what a report may be about', () => {
  it('puts the same problem first and leaves out what no longer counts', async () => {
    const { tag } = fixture;
    const same = await fixture.addIssue({
      title: `Voice dictation ${tag} stops after ten seconds`,
      problem: 'Dictation ends by itself while the person is still speaking.',
    });
    const duplicate = await fixture.addIssue({
      title: `Voice dictation ${tag} stops early`,
      status: 'duplicate',
    });
    const longGone = await fixture.addIssue({
      title: `Voice dictation ${tag} stops at once`,
      status: 'resolved',
      changedDaysAgo: 400,
    });
    const recent = await fixture.addIssue({
      title: `Voice dictation ${tag} has no sound`,
      status: 'resolved',
      changedDaysAgo: 20,
    });
    const flaw = await fixture.addHistory({ title: `Dictation ${tag} ends on a pause` });

    const { candidates } = await findCandidates(
      fixture.db,
      `voice dictation ${tag} keeps stopping after about ten seconds while I speak`,
    );
    const ids = candidates.map((candidate) =>
      candidate.type === 'issue' ? candidate.id : candidate.recordRef,
    );
    expect(ids[0]).toBe(same);
    expect(ids).toContain(recent);
    expect(ids).toContain(flaw);
    expect(ids).not.toContain(duplicate);
    expect(ids).not.toContain(longGone);
    expect(candidates.filter((candidate) => candidate.type === 'issue').length).toBeLessThanOrEqual(
      8,
    );
    expect(
      candidates.filter((candidate) => candidate.type === 'history').length,
    ).toBeLessThanOrEqual(6);
  });

  it.each([
    ['operators', `'); drop table improvement_issues; -- a & b | !c <-> "d":* (e`],
    ['a path', `C:\\Users\\x\\y & \\\\server\\share 'quoted' :* !`],
    ['another script', 'आवाज़ बंद हो जाती है 音声入力が止まる'],
    ['only common words', 'it is not the and of'],
    ['an emoji', '😀'],
    ['a long word', 'a'.repeat(900)],
    ['many words', 'chat model reply '.repeat(50)],
  ])('reads %s as words', async (_name, text) => {
    await expect(findCandidates(fixture.db, text)).resolves.toMatchObject({
      candidates: expect.any(Array),
    });
  });

  it('finds an issue the first search did not offer by the analyst’s own words', async () => {
    const { tag } = fixture;
    const missed = await fixture.addIssue({
      title: `Exported ${tag} spreadsheet opens empty`,
      problem: 'The exported spreadsheet has no rows.',
    });
    const look = (over: { seenIssueIds?: string[]; title?: string } = {}) =>
      findUnseenIssues(fixture.db, {
        title: over.title ?? `Exported ${tag} spreadsheet is empty`,
        observed: 'The spreadsheet that is exported has no rows in it.',
        seenIssueIds: over.seenIssueIds ?? [],
        newerFrom: new Date(),
        limit: 3,
      });
    expect((await look()).map((found) => found.id)).toContain(missed);
    expect((await look({ seenIssueIds: [missed] })).map((found) => found.id)).not.toContain(missed);
  });
});
