// @vitest-environment node
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type PlatformLeversModule = typeof import('@/lib/feature-flags/platform-levers');

const scope = vi.hoisted(() => ({ db: null as unknown, engine: 'on' as 'on' | 'off' }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => scope.db,
}));
vi.mock('@/lib/feature-flags/platform-levers', async (importOriginal) => ({
  ...(await importOriginal<PlatformLeversModule>()),
  readPlatformLever: async () => ({
    effective: scope.engine,
    pinnedByEnv: false,
    source: 'runtime',
  }),
}));

import { changeIssue } from '../issue-changes';
import { readOverview } from '../overview';
import {
  CEO,
  addApproval,
  addDeployment,
  addFeedback,
  addFix,
  addIssue,
  addProfile,
  addReport,
  addTask,
  addTicket,
  inRolledBackTransaction,
  openLiveDatabase,
  sha,
  viewerWith,
} from './live-fixtures';

/** What needs the founder, the last day and the money, against PostgreSQL. */
const database = openLiveDatabase();
const live = (run: (tx: DatabaseAdapter) => Promise<void>) => () =>
  inRolledBackTransaction(database!, async (tx) => {
    scope.db = tx;
    scope.engine = 'on';
    await run(tx);
  });

const HOUR = 60 * 60 * 1000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString();

type Overview = Awaited<ReturnType<typeof readOverview>>;
const attention = (overview: Overview, kind: string) =>
  overview.attention.filter((item) => item.kind === kind);
const countOf = (overview: Overview, kind: string, words: RegExp) =>
  attention(overview, kind).find((item) => words.test(item.title))?.count ?? 0;

afterAll(async () => {
  await database?.dispose();
});

// llm-guardrail-allow: needs AGI_LIVE_DATABASE_URL at a disposable Postgres holding the migration chain through 0490; every write runs in a transaction that is rolled back.
describe.skipIf(!database)('the improvement overview (live database)', () => {
  it(
    'counts what support left undone: overdue, unassigned, unsent mail and failures of the assistant',
    live(async (tx) => {
      const before = await readOverview(tx, CEO);
      const assignee = await addProfile(tx);
      await addTicket(tx, { dueAt: ago(2), assignee });
      await addTicket(tx, { dueAt: ago(-5) });
      // Overdue and unassigned at once is one entry, the worse one.
      const both = await addTicket(tx, { dueAt: ago(1) });
      await addTicket(tx, { dueAt: ago(9), status: 'resolved' });
      const notify = (status: string, attempts: number, key: string) =>
        tx.execute(
          `insert into public.support_notifications
             (session_id, ticket_id, channel, event_type, dedupe_key, status, attempts)
           values ($1::uuid, $2::uuid, 'email', 'staff_reply', $3, $4, $5)`,
          [both.sessionId, both.id, `${key}-${both.id}`, status, attempts],
        );
      await notify('failed', 5, 'gave-up');
      await notify('failed', 2, 'still-trying');
      await notify('blocked', 1, 'cannot-send');
      await tx.execute(
        `insert into public.support_review_items (session_id, kind, reason)
         values ($1::uuid, 'tool_failure', 'account_check'), ($1::uuid, 'negative_feedback', 'not_helpful')`,
        [both.sessionId],
      );

      const after = await readOverview(tx, CEO);
      const change = (words: RegExp) =>
        countOf(after, 'support', words) - countOf(before, 'support', words);
      expect(change(/past the reply deadline/)).toBe(2);
      expect(change(/nobody assigned/)).toBe(1);
      expect(change(/never delivered/)).toBe(2);
      expect(change(/could not help/)).toBe(1);
      expect(after.attention[0]?.level).toBe('critical');

      const engineer = await readOverview(
        tx,
        viewerWith(['improvement.read', 'improvement.engineer']),
      );
      expect(attention(engineer, 'support')).toEqual([]);
    }),
  );

  it(
    'shows each person the decisions that are theirs',
    live(async (tx) => {
      const before = await readOverview(tx, CEO);
      const low = await addIssue(tx, { status: 'awaiting_approval' });
      const lowFix = await addFix(tx, low.id);
      await addApproval(tx, { action: 'merge', issueId: low.id, fixId: lowFix, head: sha('1') });
      const high = await addIssue(tx, { status: 'awaiting_approval' });
      await addApproval(tx, { action: 'start_fix', issueId: high.id, risk: 'high' });

      const waits = /your decision/;
      const mineBefore = countOf(before, 'approval', waits);
      const ceo = await readOverview(tx, CEO);
      expect(countOf(ceo, 'approval', waits) - mineBefore).toBe(2);
      const engineering = viewerWith(['improvement.read', 'improvement.approve']);
      const [mine] = attention(await readOverview(tx, engineering), 'approval');
      expect(mine?.detail).toContain(`AGI-${low.number} to merge`);
      expect(mine?.detail).not.toContain(`AGI-${high.number}`);
      const support = await readOverview(tx, viewerWith(['improvement.read']));
      expect(attention(support, 'approval')).toEqual([]);
    }),
  );

  it(
    'says when work stopped, came back or waits with no runner, and is quiet about runners while off',
    live(async (tx) => {
      const before = await readOverview(tx, CEO);
      const stuck = await addIssue(tx, { status: 'ready_for_engineering' });
      await addTask(tx, stuck.id, { state: 'failed', createdAt: ago(3) });
      // A later attempt is under way, so the earlier failure needs nobody.
      const moving = await addIssue(tx, { status: 'in_progress' });
      await addTask(tx, moving.id, { state: 'failed', createdAt: ago(3) });
      await addTask(tx, moving.id, { state: 'queued', createdAt: ago(1) });
      await addIssue(tx, { status: 'reopened' });
      await addIssue(tx, { status: 'confirmed', severity: 'critical' });
      await addIssue(tx, { status: 'in_progress', severity: 'critical' });
      await tx.execute(
        `insert into public.improvement_area_pauses (area, reason) values ($1, 'A fix came back')`,
        [`area-${stuck.id}`],
      );
      await tx.execute('delete from public.improvement_runners');

      const after = await readOverview(tx, CEO);
      const change = (kind: string, words: RegExp) =>
        countOf(after, kind, words) - countOf(before, kind, words);
      expect(change('task', /Work stopped/)).toBe(1);
      expect(change('issue', /came back/)).toBe(1);
      expect(change('issue', /critical/)).toBe(1);
      expect(change('paused', /Agents are stopped/)).toBe(1);
      expect(attention(after, 'runner')).toHaveLength(1);
      expect(after.engine.pausedAreas.map((pause) => pause.area)).toContain(`area-${stuck.id}`);

      await tx.execute(
        `insert into public.improvement_runners (runner_id, engine) values ('test-runner', 'test')`,
      );
      expect(attention(await readOverview(tx, CEO), 'runner')).toEqual([]);
      await tx.execute('delete from public.improvement_runners');
      scope.engine = 'off';
      const off = await readOverview(tx, CEO);
      expect(off.engine.enabled).toBe(false);
      expect(attention(off, 'runner')).toEqual([]);
    }),
  );

  it(
    'names each kind of work that waits for a person without having failed',
    live(async (tx) => {
      const engineer = viewerWith(['improvement.read', 'improvement.engineer']);
      const before = await readOverview(tx, engineer);

      const failing = await addIssue(tx, { status: 'pull_request_open' });
      await addFix(tx, failing.id, { checks: 'failing' });
      const stuck = await addIssue(tx, { status: 'pull_request_open' });
      const stuckFix = await addFix(tx, stuck.id);
      await tx.execute(
        'update public.improvement_fixes set merge_stuck_at = now() where id = $1::uuid',
        [stuckFix],
      );
      const changed = await addIssue(tx, { status: 'pull_request_open' });
      const changedFix = await addFix(tx, changed.id);
      await tx.execute(
        `update public.improvement_fixes set not_as_recorded = 'its files are not the ones its task handed in'
          where id = $1::uuid`,
        [changedFix],
      );
      const passing = await addIssue(tx, { status: 'pull_request_open' });
      await addFix(tx, passing.id);

      const closed = await addIssue(tx, { status: 'ready_for_engineering' });
      await addTask(tx, closed.id, { kind: 'fix', createdAt: ago(2) });
      await addFix(tx, closed.id, { state: 'closed' });
      // The same, with another fix on its way.
      const again = await addIssue(tx, { status: 'ready_for_engineering' });
      await addFix(tx, again.id, { state: 'closed' });
      await addTask(tx, again.id, { kind: 'fix', state: 'queued' });

      const refused = await addIssue(tx, { status: 'ready_for_engineering' });
      await addTask(tx, refused.id, { kind: 'fix', state: 'cancelled', createdAt: ago(2) });
      const approval = await addApproval(tx, { action: 'start_fix', issueId: refused.id });
      await tx.execute(
        `update public.improvement_approvals
            set state = 'rejected', decided_by = 'user_ceo', decided_at = now() where id = $1::uuid`,
        [approval],
      );

      const byHand = await addIssue(tx, { status: 'confirmed' });
      await addTask(tx, byHand.id, { createdAt: ago(2) });
      const closedFiles = await addIssue(tx, { status: 'ready_for_engineering' });
      await tx.execute(
        `update public.improvement_issues set likely_files = array['AGENTS.md'] where id = $1::uuid`,
        [closedFiles.id],
      );
      // Somebody took it, and the other was confirmed by hand for an agent to look into.
      const taken = await addIssue(tx, { status: 'confirmed' });
      await addTask(tx, taken.id, { createdAt: ago(2) });
      await tx.execute(
        `update public.improvement_issues set assignee_user_id = 'user_someone' where id = $1::uuid`,
        [taken.id],
      );
      await addIssue(tx, { status: 'confirmed' });

      const after = await readOverview(tx, engineer);
      const change = (words: RegExp) =>
        countOf(after, 'task', words) - countOf(before, 'task', words);
      expect(change(/required check/)).toBe(1);
      expect(change(/did not happen/)).toBe(1);
      expect(change(/not what the agent handed in/)).toBe(1);
      expect(change(/closed and the problem is still open/)).toBe(1);
      expect(change(/refused/)).toBe(1);
      expect(change(/no agent makes/)).toBe(2);
      const failed = attention(after, 'task').find((item) => /required check/.test(item.title));
      expect(failed?.detail).toContain(`AGI-${failing.number}`);

      const support = await readOverview(
        tx,
        viewerWith(['improvement.read', 'improvement.triage']),
      );
      expect(attention(support, 'task')).toEqual([]);
    }),
  );

  it(
    'asks a person what a report may not decide, until it is decided on the problem',
    live(async (tx) => {
      const triage = viewerWith(['improvement.read', 'improvement.triage']);
      const before = await readOverview(tx, triage);
      const back = await addIssue(tx, { status: 'resolved', resolvedAt: ago(5) });
      await addReport(tx, { issueId: back.id, verdict: 'regression', waitsForPerson: true });
      const weakness = await addIssue(tx, { status: 'confirmed' });
      await addReport(tx, {
        issueId: weakness.id,
        verdict: 'duplicate_open',
        kind: 'security',
        waitsForPerson: true,
      });
      const unread = await addIssue(tx);
      await tx.execute(
        'update public.improvement_issues set agents_wait_for_person = true where id = $1::uuid',
        [unread.id],
      );

      const after = await readOverview(tx, triage);
      const change = (overview: Overview, kind: string, words: RegExp) =>
        countOf(overview, kind, words) - countOf(before, kind, words);
      expect(change(after, 'report', /may have come back/)).toBe(1);
      expect(change(after, 'report', /security or money/)).toBe(1);
      expect(change(after, 'issue', /until you have read/)).toBe(1);

      await changeIssue(tx, {
        issueId: weakness.id,
        change: { action: 'edit', expectedVersion: 1, kind: 'security' },
        actorUserId: 'user_support',
        holds: triage.holds,
      });
      await changeIssue(tx, {
        issueId: back.id,
        change: { action: 'set_status', expectedVersion: 1, status: 'reopened', note: 'It is.' },
        actorUserId: 'user_support',
        holds: triage.holds,
      });
      const answered = await readOverview(tx, triage);
      expect(change(answered, 'report', /may have come back/)).toBe(0);
      expect(change(answered, 'report', /security or money/)).toBe(0);
      const [open] = await tx.query<{ waiting: number }>(
        `select count(*)::int as waiting from public.improvement_reports
          where waits_for_person and issue_id = any($1::uuid[])`,
        [[back.id, weakness.id]],
      );
      expect(open?.waiting).toBe(0);
    }),
  );

  it(
    'names a deployment that could not be undone first, until a later one is verified',
    live(async (tx) => {
      await addDeployment(tx, {
        commit: sha('d'),
        state: 'rollback_failed',
        evidence: 'Production still answers with the new commit.',
      });
      const broken = await readOverview(tx, CEO);
      expect(attention(broken, 'production')).toMatchObject([
        { level: 'critical', detail: 'Production still answers with the new commit.' },
      ]);
      expect(broken.attention[0]?.kind).toBe('production');
      await tx.execute(
        `insert into public.improvement_deployments (commit_sha, state, finished_at)
         values ($1, 'verified', now() + interval '1 hour')`,
        [sha('e')],
      );
      expect(attention(await readOverview(tx, CEO), 'production')).toEqual([]);
    }),
  );

  it(
    'adds up the last day and leaves out the day before',
    live(async (tx) => {
      const before = (await readOverview(tx, CEO)).day;
      const issue = await addIssue(tx);
      await addReport(tx, { issueId: issue.id, cost: 1_000 });
      await addReport(tx, { issueId: issue.id, cost: 2_000, verdict: 'duplicate_open' });
      await addReport(tx, {
        issueId: issue.id,
        cost: 9_000,
        createdAt: ago(30),
        analyzedAt: ago(29),
      });
      await addReport(tx, { state: 'pending' });
      await addTask(tx, issue.id, { spent: 50_000 });
      await addTask(tx, issue.id, { state: 'blocked', spent: 7_000 });
      await addTask(tx, issue.id, { spent: 90_000, createdAt: ago(40), finishedAt: ago(39) });
      await tx.execute(
        `insert into public.improvement_issue_events (issue_id, kind, actor_kind, to_status)
         values ($1::uuid, 'status_changed', 'engine', 'reopened'),
                ($1::uuid, 'status_changed', 'engine', 'reopened')`,
        [issue.id],
      );
      const day = (await readOverview(tx, CEO)).day;
      const change = Object.fromEntries(
        Object.entries(day).map(([key, value]) => [
          key,
          value - before[key as keyof typeof before],
        ]),
      );
      expect(change).toEqual({
        reports: 3,
        analyzed: 2,
        newIssues: 1,
        duplicates: 1,
        regressions: 1,
        tasksSucceeded: 1,
        tasksFailed: 1,
        fixesMerged: 0,
        issuesResolved: 0,
        spentMicrousd: 60_000,
      });
    }),
  );

  it(
    'counts money spent on a report that is gone',
    live(async (tx) => {
      const before = await readOverview(tx, CEO);
      const feedbackId = await addFeedback(tx);
      await addReport(tx, { feedbackId, cost: 7_000 });
      await tx.execute('delete from public.feedback where id = $1::uuid', [feedbackId]);
      const after = await readOverview(tx, CEO);
      expect(after.day.spentMicrousd - before.day.spentMicrousd).toBe(7_000);
      expect(after.economics.triageMicrousd - before.economics.triageMicrousd).toBe(7_000);
    }),
  );

  it(
    'charges a solved problem everything ever spent on it',
    live(async (tx) => {
      const before = (await readOverview(tx, CEO)).economics;
      const [earlier] = await tx.query<{ solved: number }>(
        `select count(*)::int as solved from public.improvement_issues
          where resolved_at > now() - interval '30 days'`,
      );
      const solved = await addIssue(tx, { status: 'resolved', resolvedAt: ago(1) });
      await addReport(tx, {
        issueId: solved.id,
        cost: 4_000,
        createdAt: ago(24 * 60),
        analyzedAt: ago(24 * 60),
      });
      await addTask(tx, solved.id, {
        kind: 'fix',
        state: 'failed',
        spent: 1_000_000,
        createdAt: ago(24 * 50),
        finishedAt: ago(24 * 50),
      });
      await addTask(tx, solved.id, { kind: 'fix', spent: 900_000 });
      // What was spent on a problem that turned out to be the same one was spent on it too.
      const same = await addIssue(tx, { status: 'duplicate' });
      await tx.execute(
        'update public.improvement_issues set duplicate_of = $2::uuid where id = $1::uuid',
        [same.id, solved.id],
      );
      await addTask(tx, same.id, { spent: 96_000 });
      const after = (await readOverview(tx, CEO)).economics;
      // Work from before the window is in no total of the window.
      expect(after.engineeringMicrousd - before.engineeringMicrousd).toBe(996_000);
      expect(after.triageMicrousd).toBe(before.triageMicrousd);
      const spentEarlier = (before.costPerResolvedIssueMicrousd ?? 0) * earlier!.solved;
      const expected = (spentEarlier + 2_000_000) / (earlier!.solved + 1);
      expect(Math.abs(after.costPerResolvedIssueMicrousd! - expected)).toBeLessThanOrEqual(1);
    }),
  );

  it(
    'counts what people report by app, and thumbs apart from reports',
    live(async (tx) => {
      const before = await readOverview(tx, CEO);
      const reportsOf = (overview: Overview) =>
        overview.trends.surfaces.find((row) => row.surface === 'mobile') ?? { reports: 0, open: 0 };
      const issue = await addIssue(tx, { surfaces: ['mobile', 'web'] });
      await addIssue(tx, { surfaces: ['mobile'], status: 'not_planned' });
      await addReport(tx, { surface: 'mobile', issueId: issue.id, kind: 'performance' });
      await addFeedback(tx, {
        metadata: { source: 'mobile', feedback_context: 'response_rating', rating: 'down' },
      });
      const after = await readOverview(tx, CEO);
      expect(reportsOf(after).reports - reportsOf(before).reports).toBe(1);
      expect(reportsOf(after).open - reportsOf(before).open).toBe(1);
      expect(after.answers.unhelpful - before.answers.unhelpful).toBe(1);
      expect(after.trends.kinds.map((row) => row.kind)).toContain('performance');
    }),
  );
});
