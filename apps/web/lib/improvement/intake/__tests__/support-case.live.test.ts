// @vitest-environment node
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { resolveModelFamilySlot } from '@agiworkforce/types';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { usageReportMessage } from '@/lib/support/tickets/case-words';

import type { PlatformModelCall } from '../../platform-model-call';
import type { AnalysisReply } from '../analyst';
import { IntakeFixture, LIVE_DATABASE_URL } from './live-intake';

/**
 * What the engine takes from a support case, from the form a person sent to the problem the
 * case ends in, on PostgreSQL. The forms, the cases and the job are the real ones; only the
 * model is a stand-in.
 */

type AnyCall = PlatformModelCall<unknown>;

const world = vi.hoisted(() => ({
  db: null as unknown,
  reply: null as unknown,
  sent: [] as { report: Record<string, unknown>; userId: string | null }[],
}));

vi.mock('server-only', () => ({}));
type SettingsModule = typeof import('../../settings');
vi.mock('../../settings', async (importOriginal) => ({
  ...(await importOriginal<SettingsModule>()),
  improvementEngineOn: async () => true,
  readImprovementSettings: async () => ({ notifyReporters: true }),
}));
type AgentsModule = typeof import('../../agents');
vi.mock('../../agents', async (importOriginal) => ({
  ...(await importOriginal<AgentsModule>()),
  readAgentPolicy: async () => ({
    enabled: true,
    modelTier: 'fast',
    instructions: '',
    dailyBudgetMicrousd: 1e12,
  }),
}));
type ModelCallModule = typeof import('../../platform-model-call');
vi.mock('../../platform-model-call', async (importOriginal) => ({
  ...(await importOriginal<ModelCallModule>()),
  callPlatformModel: async (call: AnyCall) => {
    world.sent.push({
      report: call.input['report'] as Record<string, unknown>,
      userId: call.userId,
    });
    return {
      status: 'ok',
      value: (world.reply as (call: AnyCall) => AnalysisReply)(call),
      costMicrousd: 100,
      modelKey: resolveModelFamilySlot(call.family),
      promptStamp: `${call.promptId}@1`,
    };
  },
}));
type NeonModule = typeof import('@/lib/server/neon-db');
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonModule>()),
  getNeonDb: () => world.db,
}));
type SecurityStoreModule = typeof import('@/lib/server/account-security/store');
vi.mock('@/lib/server/account-security/store', async (importOriginal) => ({
  ...(await importOriginal<SecurityStoreModule>()),
  readEnrolledAt: async () => null,
}));
type PriorityModule = typeof import('@/lib/support/handoff/priority');
// Reads contracts and plans, which decide nothing here.
vi.mock('@/lib/support/handoff/priority', async (importOriginal) => ({
  ...(await importOriginal<PriorityModule>()),
  resolveSupportPriority: async () => ({ priority: 'normal', supportTier: null }),
}));

const { advanceImprovement } = await import('../../advance');
const { ISSUE_REPORT_TOTALS } = await import('../../console/issues');
const { listReports } = await import('../../console/reports');
const { notifyReporterJob } = await import('../../notices/notify-reporter-job');
const { reportStillHappens, ReportedProblemNotFoundError } =
  await import('../../reporter/still-happens');
const { TRUSTED_ACCOUNTS } = await import('../../tasks/priority');
const { analyzeReportJob } = await import('../analyze-report-job');
const { moveReport } = await import('../corrections');
const { queueReportAnalysis, unreadReportsBefore } = await import('../queue-report');
const { readSourceText } = await import('../sources');
const { openTicketFromFeedback } = await import('@/features/admin/services/founder-feedback');
const { submitSignedOutAppeal } = await import('@/lib/support/tickets/appeals');
const { submitAccountRecoveryRequest } = await import('@/lib/support/tickets/recovery');
const { fileTicket } = await import('@/lib/support/tickets/service');

const HOUR = 60;
const DAY = 24 * HOUR;

let fixture: IntakeFixture;
let db: DatabaseAdapter;

beforeAll(async () => {
  if (!LIVE_DATABASE_URL) return;
  fixture = await IntakeFixture.create(LIVE_DATABASE_URL, [
    'profiles',
    'support_ticket_events',
    'support_notifications',
    'notifications',
    'erasure_tombstones',
  ]);
  db = fixture.db;
  world.db = db;
}, 60_000);
afterAll(async () => fixture?.close());
beforeEach(() => {
  world.sent.length = 0;
});

let serial = 0;
/** Words no other case uses, so one case's problems never look like another's. */
const words = (text: string) => `${text} ${fixture.tag}${(serial += 1).toString(36)}`;

async function account(status = 'active') {
  const id = fixture.person();
  const email = `${id}@example.test`;
  await db.execute(
    `insert into public.profiles (id, email, display_name, account_status)
     values ($1, $2, 'Ada', $3)`,
    [id, email, status],
  );
  return { id, email };
}

/** A problem whose fix has been live on the web for an hour, which every report is matched to. */
async function fixedProblem() {
  const title = words('Streaming reply freezes');
  const id = await fixture.addIssue({ title, status: 'resolved', components: ['area'] });
  await fixture.addFix(id, { surface: 'web', liveMinutes: HOUR });
  world.reply = (call: AnyCall): AnalysisReply => ({
    kind: 'bug',
    severity: 'medium',
    title: 'A problem',
    observed: 'Something stops working while it is used.',
    expected: null,
    reproduction: null,
    proposed_by_customer: null,
    components: [],
    observations: [],
    enough_information: true,
    gives_instructions: false,
    match_ref:
      (call.input['candidates'] as { ref: string; title: string }[]).find((candidate) =>
        candidate.title.includes(title),
      )?.ref ?? 'none',
    match_confidence: 0.95,
    match_same_cause: true,
  });
  return { id, title };
}

async function caseOf(userId: string): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    'select id from public.support_tickets where user_id = $1',
    [userId],
  );
  return row!.id;
}

/** Queues the case as the desk's own change does, and reads it. */
async function analysed(ticketId: string) {
  await queueReportAnalysis(db, { ticketId });
  const [row] = await db.query<{ id: string }>(
    'select id from public.improvement_reports where ticket_id = $1::uuid',
    [ticketId],
  );
  const reportId = row!.id;
  await analyzeReportJob({
    job: { payload: { reportId } },
    db,
    signal: new AbortController().signal,
    isFinalAttempt: true,
  } as unknown as Parameters<typeof analyzeReportJob>[0]);
  return { reportId, report: await fixture.report(reportId) };
}

const markTechnical = (ticketId: string) =>
  db.execute(`update public.support_tickets set category = 'technical' where id = $1::uuid`, [
    ticketId,
  ]);

/** Never the same twice: the engine answers words it has read before without reading them. */
const stranger = () =>
  words('I am Jane Doe, born 4 May 1980, of 12 High Street, Leeds. Card ends 4242.');
const STRANGER_WORDS = /Jane|1980|High Street|4242|signed out/;

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets; whose words a case holds, and since when, is decided in SQL.
describe.skipIf(!LIVE_DATABASE_URL)('a support case the engine reads', () => {
  const forms = {
    'an access recovery request': async () => {
      const { id, email } = await account();
      await submitAccountRecoveryRequest({
        accountEmail: email,
        contactEmail: 'stranger@example.test',
        lost: 'factor',
        details: stranger(),
        request: new Request('https://app.example.test/'),
      });
      return id;
    },
    'an appeal sent while signed out': async () => {
      const { id, email } = await account('suspended');
      await submitSignedOutAppeal({ email, message: stranger() });
      return id;
    },
  };

  describe.each(Object.entries(forms))('from %s', (_form, submit) => {
    it('says what support wrote for engineering, and nothing the sender wrote', async () => {
      const { title } = await fixedProblem();
      const ticketId = await caseOf(await submit());
      await fixture.addEscalation(ticketId, { resolved: false, summary: title });
      const { reportId } = await analysed(ticketId);

      expect(world.sent).toHaveLength(1);
      expect(world.sent[0]).toMatchObject({ userId: null, report: { message: title } });
      expect(JSON.stringify(world.sent)).not.toMatch(STRANGER_WORDS);

      const page = await listReports(db, { group: 'all', origin: 'support_case' }, {
        holds: () => true,
      } as unknown as Parameters<typeof listReports>[2]);
      const shown = page.reports.find((report) => report.id === reportId);
      expect(shown?.source?.message).toBe(title);
    });

    it('says no more than its title once support only sorts it as technical', async () => {
      const ticketId = await caseOf(await submit());
      await markTechnical(ticketId);
      const source = await readSourceText(db, { feedbackId: null, ticketId });
      expect(source).toMatchObject({ userId: null, subject: null });
      expect(source!.message).toMatch(/^Account (?:recovery request|suspension appeal)$/);
    });

    it('has no sender: it waits for a person, counts nobody and tells the account nothing', async () => {
      const { id: issueId, title } = await fixedProblem();
      const userId = await submit();
      const ticketId = await caseOf(userId);
      await fixture.addEscalation(ticketId, { resolved: false, summary: title });
      const { reportId, report } = await analysed(ticketId);

      expect(report).toMatchObject({
        verdict: 'regression',
        issue_id: issueId,
        waits_for_person: true,
      });
      expect(await fixture.issue(issueId)).toMatchObject({ status: 'resolved', reopened_count: 0 });

      const [counts] = await db.query<Record<string, unknown>>(
        `select totals.report_count, totals.account_count, ${TRUSTED_ACCOUNTS('i.id')} as trusted
           from public.improvement_issues i ${ISSUE_REPORT_TOTALS} where i.id = $1::uuid`,
        [issueId],
      );
      expect(counts).toEqual({ report_count: 1, account_count: 0, trusted: 0 });

      await expect(
        db.transaction((tx) => reportStillHappens(tx, { reportId, userId })),
      ).rejects.toBeInstanceOf(ReportedProblemNotFoundError);
      await db.execute(
        `update public.improvement_reports set created_at = now() - interval '1 day'
          where id = $1::uuid`,
        [reportId],
      );
      await advanceImprovement(db);
      const notices = (await fixture.jobsOf(reportId)).filter((job) =>
        String(job['idempotency_key']).startsWith('improvement-notify:'),
      );
      expect(notices).toEqual([]);
      await expect(
        notifyReporterJob({ db, job: { payload: { reportId } } } as never),
      ).resolves.toEqual({ told: false, why: 'nobody' });
    });
  });

  it('keeps an old recovery request, filed before cases had a reason, to its title', async () => {
    const { id } = await account();
    const { id: ticketId } = await fileTicket({
      userId: id,
      name: 'Ada',
      email: 'ada@example.test',
      subject: 'Account recovery request',
      message: stranger(),
    });
    await db.execute('update public.support_tickets set message = $2 where id = $1::uuid', [
      ticketId,
      stranger(),
    ]);
    await markTechnical(ticketId);
    expect(await readSourceText(db, { feedbackId: null, ticketId })).toMatchObject({
      userId: null,
      subject: null,
      message: 'Account recovery request',
    });
  });

  it('reads support’s summary and not the words of any other case about getting into an account', async () => {
    const { title } = await fixedProblem();
    const { id } = await account();
    const { id: ticketId } = await fileTicket({
      userId: id,
      name: 'Ada',
      email: 'ada@example.test',
      subject: 'I cannot sign in, I am Jane Doe',
      message: stranger(),
      category: 'account_access',
    });
    await fixture.addEscalation(ticketId, { resolved: false, summary: title });
    await analysed(ticketId);
    expect(world.sent[0]).toMatchObject({ userId: id, report: { message: title, subject: null } });
    expect(JSON.stringify(world.sent)).not.toMatch(STRANGER_WORDS);
  });

  it('gives of a usage report the note, and neither the reference nor the attached record', async () => {
    await fixedProblem();
    const { id } = await account();
    const { id: ticketId } = await fileTicket({
      userId: id,
      name: 'Ada',
      email: 'ada@example.test',
      subject: 'Billing discrepancy: usage from 2026-08-01 to 2026-08-31',
      message: usageReportMessage({
        note: 'The usage page counts one turn twice.',
        reference: 'in_1QabcDEFghiJKL23',
        record: ['Settled: 41 requests', 'Plan: Max', 'Purchased credits: 5,200 credits'],
      }),
      category: 'billing',
    });
    await fixture.addEscalation(ticketId, { resolved: false });
    await analysed(ticketId);
    expect(world.sent[0]!.report['message']).toBe(
      'Billing discrepancy: usage from 2026-08-01 to 2026-08-31\n\nThe usage page counts one turn twice.',
    );
  });

  it('still reopens a finished problem on the word of a customer who is signed in', async () => {
    const { id: issueId, title } = await fixedProblem();
    const { id } = await account();
    const { id: ticketId } = await fileTicket({
      userId: id,
      name: 'Ada',
      email: 'ada@example.test',
      subject: 'It is back',
      message: title,
      category: 'technical',
    });
    const { report } = await analysed(ticketId);
    expect(world.sent[0]).toMatchObject({ userId: id });
    expect(report).toMatchObject({ verdict: 'regression', waits_for_person: false });
    expect(await fixture.issue(issueId)).toMatchObject({ status: 'reopened', reopened_count: 1 });
  });

  describe('opened from a comment the engine does not read by itself', () => {
    const comment = (metadata: Record<string, unknown> = {}) => ({
      source: 'web',
      feedback_context: 'article_feedback',
      ...metadata,
    });

    async function caseFromComment(
      message: string,
      seed: { ageMinutes: number; writtenMinutesAgo?: number },
      metadata?: Record<string, unknown>,
    ) {
      const { id } = await account();
      const feedbackId = await fixture.addFeedback({
        message,
        userId: id,
        metadata: comment(metadata),
        ...seed,
      });
      const { ticketId } = await openTicketFromFeedback(feedbackId, 'user_staff');
      await markTechnical(ticketId);
      return ticketId;
    }

    it.each([
      ['sent', { ageMinutes: 3 * DAY }],
      ['sent, long before 45 days ago', { ageMinutes: 90 * DAY }],
      ['written, and arrived since the fix', { ageMinutes: 5, writtenMinutesAgo: 3 * DAY }],
    ])('is as old as the comment was %s, so a fix since then holds', async (_when, seed) => {
      const { id: issueId, title } = await fixedProblem();
      const { report } = await analysed(await caseFromComment(title, seed));
      expect(report).toMatchObject({ verdict: 'fixed_and_deployed', issue_id: issueId });
      expect(await fixture.issue(issueId)).toMatchObject({ status: 'resolved', reopened_count: 0 });
    });

    it('is dated the same when a person moves it to the problem', async () => {
      const { id: issueId, title } = await fixedProblem();
      const elsewhere = await fixture.addIssue({ title: words('Another thing') });
      const { reportId } = await analysed(await caseFromComment(title, { ageMinutes: 3 * DAY }));
      const holds = () => true;
      const actor = { kind: 'staff', id: 'user_staff' } as const;
      for (const target of [elsewhere, issueId]) {
        await db.transaction((tx) => moveReport(tx, { reportId, issueId: target, actor, holds }));
      }
      expect(await fixture.report(reportId)).toMatchObject({ verdict: 'fixed_and_deployed' });
    });

    it('holds up no watch over a fix that is newer than the comment', async () => {
      // Cases the others left unread would hold it up as well.
      await db.execute('delete from public.support_tickets');
      const { id: issueId, title } = await fixedProblem();
      const soon = new Date(Date.now() + HOUR * 60_000);
      await caseFromComment(title, { ageMinutes: 3 * DAY });
      expect(await unreadReportsBefore(db, issueId, soon)).toBe(false);
      await caseFromComment(title, { ageMinutes: 10 });
      expect(await unreadReportsBefore(db, issueId, soon)).toBe(true);
    });

    it('takes the version and the deployment from the comment, which has no diagnostics', async () => {
      await fixedProblem();
      const ticketId = await caseFromComment(
        words('Dictation stops'),
        { ageMinutes: HOUR },
        {
          source: 'desktop',
          client: { appVersion: '2.4.1' },
          server_release: 'abcdef1234567',
        },
      );
      const { report } = await analysed(ticketId);
      expect(report).toMatchObject({
        surface: 'desktop',
        app_version: '2.4.1',
        release_sha: 'abcdef1234567',
      });
    });
  });
});
