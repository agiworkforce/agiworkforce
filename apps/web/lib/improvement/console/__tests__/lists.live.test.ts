// @vitest-environment node
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { listApprovals } from '../approvals';
import { IssueListQuerySchema, ReportListQuerySchema, TaskListQuerySchema } from '../contract';
import { readIssueDetail } from '../issue-detail';
import { ISSUE_PAGE_SIZE, listIssues } from '../issues';
import { REPORT_PAGE_SIZE, listReports } from '../reports';
import { InvalidConsoleCursorError } from '../shared';
import { listTasks } from '../tasks';
import {
  CEO,
  addApproval,
  addDeployment,
  addFeedback,
  addFix,
  addIssue,
  addProfile,
  addRelease,
  addReport,
  addTask,
  addTicket,
  inRolledBackTransaction,
  openLiveDatabase,
  sha,
  uniqueWord,
  viewerWith,
} from './live-fixtures';

vi.mock('server-only', () => ({}));

/** The console's lists against PostgreSQL: paging, searching, counting and who sees what. */
const database = openLiveDatabase();
const live = (run: (tx: DatabaseAdapter) => Promise<void>) => () =>
  inRolledBackTransaction(database!, run);

const issues = (input: Record<string, string> = {}) => IssueListQuerySchema.parse(input);
const reports = (input: Record<string, string> = {}) => ReportListQuerySchema.parse(input);

afterAll(async () => {
  await database?.dispose();
});

// llm-guardrail-allow: needs AGI_LIVE_DATABASE_URL at a disposable Postgres holding the migration chain through 0490; every write runs in a transaction that is rolled back.
describe.skipIf(!database)('the list of problems (live database)', () => {
  it(
    'puts the worst first, then the latest, and pages without losing or repeating a row',
    live(async (tx) => {
      const word = uniqueWord();
      const total = ISSUE_PAGE_SIZE + 5;
      const at = '2026-12-01T10:00:00.123456Z';
      for (let index = 0; index < total; index += 1) {
        // Every row but the last has the same severity and the same moment, so only the id
        // tells them apart.
        await addIssue(tx, {
          title: `A ${word} problem`,
          severity: index === total - 1 ? 'critical' : 'medium',
          updatedAt: at,
        });
      }
      const first = await listIssues(tx, issues({ q: word }), CEO);
      expect(first.issues).toHaveLength(ISSUE_PAGE_SIZE);
      expect(first.issues[0]?.severity).toBe('critical');
      expect(first.nextCursor).not.toBeNull();
      const second = await listIssues(tx, issues({ q: word, cursor: first.nextCursor! }), CEO);
      expect(second.issues).toHaveLength(5);
      expect(second.nextCursor).toBeNull();
      const ids = [...first.issues, ...second.issues].map((issue) => issue.id);
      expect(new Set(ids).size).toBe(total);
      expect(first.counts.open).toBe(total);
    }),
  );

  it(
    'counts each group under the search, whichever group is open',
    live(async (tx) => {
      const word = uniqueWord();
      await addIssue(tx, { title: `${word} one`, status: 'investigating' });
      await addIssue(tx, { title: `${word} two`, status: 'in_progress' });
      await addIssue(tx, { title: `${word} three`, status: 'monitoring' });
      await addIssue(tx, { title: `${word} four`, status: 'not_planned' });
      const page = await listIssues(tx, issues({ q: word, group: 'finished' }), CEO);
      expect(page.issues.map((issue) => issue.status)).toEqual(['not_planned']);
      expect(page.counts).toEqual({
        open: 3,
        looking: 1,
        fixing: 1,
        releasing: 1,
        finished: 1,
        all: 4,
      });
    }),
  );

  it(
    'finds a problem by its number however it is written, and by the words of its cause',
    live(async (tx) => {
      const word = uniqueWord();
      const issue = await addIssue(tx, {
        title: 'The route stays',
        status: 'resolved',
        resolvedAt: '2026-12-01T00:00:00Z',
      });
      await tx.execute('update public.improvement_issues set root_cause = $2 where id = $1::uuid', [
        issue.id,
        `The ${word} cache is never cleared.`,
      ]);
      for (const q of [
        `AGI-${issue.number}`,
        `agi-${issue.number}`,
        `#${issue.number}`,
        String(issue.number),
      ]) {
        const page = await listIssues(tx, issues({ q, group: 'all' }), CEO);
        expect(
          page.issues.map((entry) => entry.id),
          q,
        ).toEqual([issue.id]);
      }
      const byCause = await listIssues(tx, issues({ q: word, group: 'all' }), CEO);
      expect(byCause.issues.map((entry) => entry.id)).toEqual([issue.id]);
    }),
  );

  it(
    'reads a hostile search as words and refuses a cursor it did not make',
    live(async (tx) => {
      for (const q of [
        `'; drop table improvement_issues; --`,
        '"unclosed',
        'a & | ! (',
        '\\',
        '%_%',
      ]) {
        await expect(listIssues(tx, issues({ q }), CEO), q).resolves.toBeDefined();
      }
      const forged = Buffer.from(JSON.stringify(['x', 'not-an-id'])).toString('base64url');
      await expect(listIssues(tx, issues({ cursor: forged }), CEO)).rejects.toBeInstanceOf(
        InvalidConsoleCursorError,
      );
    }),
  );

  it(
    'counts reports and accounts, and names the person it is with to the CEO alone',
    live(async (tx) => {
      const word = uniqueWord();
      const issue = await addIssue(tx, { title: word });
      const person = await addProfile(tx, 'engineer@example.test');
      const reporter = await addProfile(tx);
      await tx.execute(
        'update public.improvement_issues set assignee_user_id = $2 where id = $1::uuid',
        [issue.id, person],
      );
      for (const userId of [reporter, reporter, undefined]) {
        const feedbackId = await addFeedback(tx, userId ? { userId } : {});
        await addReport(tx, { feedbackId, issueId: issue.id });
      }
      const [seen] = (await listIssues(tx, issues({ q: word }), CEO)).issues;
      expect(seen).toMatchObject({
        ref: `AGI-${issue.number}`,
        reportCount: 3,
        accountCount: 1,
        assigneeName: 'engineer@example.test',
      });
      const staff = viewerWith(['improvement.read']);
      const [narrow] = (await listIssues(tx, issues({ q: word }), staff)).issues;
      expect(narrow?.assigneeName).toBe('Staff');
    }),
  );
});

// llm-guardrail-allow: needs AGI_LIVE_DATABASE_URL, as above; rolled back.
describe.skipIf(!database)('the list of reports (live database)', () => {
  it(
    'pages through reports that arrived in the same moment',
    live(async (tx) => {
      const issue = await addIssue(tx);
      const total = REPORT_PAGE_SIZE + 3;
      for (let index = 0; index < total; index += 1) {
        await addReport(tx, { issueId: issue.id, createdAt: '2026-12-01T10:00:00.654321Z' });
      }
      const first = await listReports(tx, reports({ issueId: issue.id }), CEO);
      const second = await listReports(
        tx,
        reports({ issueId: issue.id, cursor: first.nextCursor! }),
        CEO,
      );
      const ids = [...first.reports, ...second.reports].map((report) => report.id);
      expect(ids).toHaveLength(total);
      expect(new Set(ids).size).toBe(total);
      expect(first.counts.all).toBe(total);
    }),
  );

  it(
    'puts what the analyst could not place under “needs a person”',
    live(async (tx) => {
      const issue = await addIssue(tx);
      const before = await listReports(tx, reports(), CEO);
      await addReport(tx, { issueId: issue.id });
      const failed = await addReport(tx, { state: 'failed' });
      const unclear = await addReport(tx, { verdict: 'unclassified' });
      const thin = await addReport(tx, { state: 'needs_information', verdict: 'unclassified' });
      await addReport(tx, { state: 'pending' });
      const page = await listReports(tx, reports({ group: 'needs_person' }), CEO);
      expect(page.reports.map((report) => report.id)).toEqual(
        expect.arrayContaining([failed, unclear, thin]),
      );
      expect(page.counts.needs_person - before.counts.needs_person).toBe(3);
      expect(page.counts.waiting - before.counts.waiting).toBe(1);
      expect(page.counts.sorted - before.counts.sorted).toBe(1);
    }),
  );

  it(
    'shows the person’s own words only to a reader who holds that inbox',
    live(async (tx) => {
      const issue = await addIssue(tx);
      const feedbackId = await addFeedback(tx, { message: 'My own words.' });
      const ticket = await addTicket(tx, { message: 'My case, in my words.' });
      await addReport(tx, { feedbackId, issueId: issue.id });
      await addReport(tx, { ticketId: ticket.id, issueId: issue.id });
      const read = async (viewer: Parameters<typeof listReports>[2]) => {
        const page = await listReports(tx, reports({ issueId: issue.id }), viewer);
        return Object.fromEntries(
          page.reports.map((report) => [report.origin, report.source?.message ?? null]),
        );
      };
      expect(await read(CEO)).toEqual({
        feedback: 'My own words.',
        support_case: 'My case, in my words.',
      });
      expect(await read(viewerWith(['feedback.read']))).toEqual({
        feedback: 'My own words.',
        support_case: null,
      });
      expect(await read(viewerWith(['improvement.read']))).toEqual({
        feedback: null,
        support_case: null,
      });
    }),
  );

  it(
    'clears a row stored before reports were cleared of secrets as it shows it',
    live(async (tx) => {
      const issue = await addIssue(tx);
      const message = 'My key AKIAABCDEFGHIJ123456 fails.';
      await addReport(tx, { feedbackId: await addFeedback(tx, { message }), issueId: issue.id });
      const ticket = await addTicket(tx, { message });
      await addReport(tx, { ticketId: ticket.id, issueId: issue.id });
      const page = await listReports(tx, reports({ issueId: issue.id }), CEO);
      expect(page.reports).toHaveLength(2);
      for (const report of page.reports) {
        expect(report.source?.message).toMatch(/^My key .+ fails\.$/);
        expect(report.source?.message).not.toContain('AKIA');
      }
    }),
  );

  it(
    'counts stored reports the analyst has not taken, and never a bare rating',
    live(async (tx) => {
      const before = (await listReports(tx, reports(), CEO)).notTaken;
      await addFeedback(tx);
      await addFeedback(tx, {
        metadata: { source: 'web', feedback_context: 'response_rating', rating: 'up' },
      });
      await addReport(tx, { state: 'pending' });
      expect((await listReports(tx, reports(), CEO)).notTaken - before).toBe(1);
      expect((await listReports(tx, reports({ surface: 'web' }), CEO)).notTaken).toBe(0);
    }),
  );

  it.each(['2026-02-31T10:00:00.000000Z', '2026-99-01T10:00:00.000000Z', 'yesterday'])(
    'refuses the cursor time %s instead of failing in the database',
    async (sortValue) => {
      const cursor = Buffer.from(
        JSON.stringify([sortValue, '7c4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c57']),
      ).toString('base64url');
      await expect(listReports(database!, reports({ cursor }), CEO)).rejects.toBeInstanceOf(
        InvalidConsoleCursorError,
      );
    },
  );
});

// llm-guardrail-allow: needs AGI_LIVE_DATABASE_URL, as above; rolled back.
describe.skipIf(!database)('work, decisions and one problem (live database)', () => {
  it(
    'shows what a runner ran only to those who do the engineering',
    live(async (tx) => {
      const issue = await addIssue(tx);
      const taskId = await addTask(tx, issue.id, { state: 'failed', kind: 'fix' });
      await tx.execute(
        `insert into public.improvement_task_steps (task_id, step, state, summary, command, exit_code, output_tail)
         values ($1::uuid, 'lint', 'passed', 'No problems.', 'pnpm lint', 0, 'ok'),
                ($1::uuid, 'tests', 'failed', 'One test failed.', 'pnpm test', 1, 'expected 2, got 3')`,
        [taskId],
      );
      const query = TaskListQuerySchema.parse({ group: 'stopped' });
      const find = async (viewer: Parameters<typeof listTasks>[2]) =>
        (await listTasks(tx, query, viewer)).tasks.find((task) => task.id === taskId)?.steps;
      expect(await find(CEO)).toMatchObject([
        { step: 'lint', command: 'pnpm lint', outputTail: null },
        { step: 'tests', command: 'pnpm test', exitCode: 1, outputTail: 'expected 2, got 3' },
      ]);
      expect(await find(viewerWith(['improvement.read']))).toMatchObject([
        { step: 'lint', state: 'passed', command: null, exitCode: null, outputTail: null },
        { step: 'tests', state: 'failed', command: null, exitCode: null, outputTail: null },
      ]);
      const detail = await readIssueDetail(tx, issue.id, CEO);
      expect(detail?.tasks[0]?.steps[0]?.outputTail).toBe('ok');
    }),
  );

  it(
    'gives a release approval the change, the problem and the pull request behind its commit',
    live(async (tx) => {
      const issue = await addIssue(tx, { title: 'Live soon', status: 'awaiting_deployment' });
      const earlier = await addIssue(tx, { status: 'awaiting_deployment' });
      const alreadyLive = await addIssue(tx, { status: 'monitoring' });
      const liveFix = await addFix(tx, alreadyLive.id, {
        state: 'merged',
        merge: sha('a'),
        mergedAt: '2026-12-01T08:00:00Z',
      });
      await addRelease(tx, liveFix, 'web', 'released', '2026-12-01T09:00:00Z');
      const earlierFix = await addFix(tx, earlier.id, {
        state: 'merged',
        merge: sha('b'),
        mergedAt: '2026-12-02T08:00:00Z',
      });
      await addRelease(tx, earlierFix, 'web', 'waiting');
      const fixId = await addFix(tx, issue.id, {
        state: 'merged',
        merge: sha('c'),
        mergedAt: '2026-12-03T08:00:00Z',
      });
      await addRelease(tx, fixId, 'web', 'waiting');
      const deploymentId = await addDeployment(tx, {
        commit: sha('c'),
        state: 'awaiting_approval',
      });
      const approvalId = await addApproval(tx, {
        action: 'deploy',
        issueId: issue.id,
        deploymentId,
        head: sha('c'),
      });
      const page = await listApprovals(tx, CEO);
      const approval = page.pending.find((entry) => entry.id === approvalId);
      expect(approval).toMatchObject({
        action: 'deploy',
        issueRef: `AGI-${issue.number}`,
        headSha: sha('c'),
        fix: { id: fixId, changedFiles: ['apps/web/a.tsx', 'apps/web/__tests__/a.test.tsx'] },
      });
      const deployment = page.deployments.find((entry) => entry.id === deploymentId);
      // Both fixes waiting for the web go live with this commit; the one already live does not.
      expect(deployment?.issueRefs).toEqual([`AGI-${issue.number}`, `AGI-${earlier.number}`]);
    }),
  );

  it(
    'tells one problem’s whole story, and offers only statuses a person may set',
    live(async (tx) => {
      const issue = await addIssue(tx, { status: 'pull_request_open' });
      const joined = await addIssue(tx, { status: 'duplicate' });
      await tx.execute(
        'update public.improvement_issues set duplicate_of = $2::uuid where id = $1::uuid',
        [joined.id, issue.id],
      );
      const fixId = await addFix(tx, issue.id);
      await addApproval(tx, { action: 'merge', issueId: issue.id, fixId, head: sha('1') });
      await tx.execute(
        `insert into public.improvement_history (kind, ref, title, state) values ('known_flaw', $1, 'A stale route', 'open')`,
        [`FLAW-${issue.number}`],
      );
      await tx.execute(
        `insert into public.improvement_issue_events (issue_id, kind, actor_kind, detail)
         values ($1::uuid, 'history_matched', 'engine', $2::jsonb)`,
        [issue.id, JSON.stringify({ recordKind: 'known_flaw', recordRef: `FLAW-${issue.number}` })],
      );
      const detail = await readIssueDetail(tx, issue.id, CEO);
      expect(detail).toMatchObject({
        duplicates: [{ id: joined.id, ref: `AGI-${joined.number}` }],
        relatedRecords: [{ kind: 'known_flaw', title: 'A stale route' }],
        fixes: [{ id: fixId, checks: 'passing', testsFailWithoutFix: true }],
        approvals: [{ action: 'merge', state: 'pending', fix: { id: fixId } }],
        // Merged is where the pull request goes, not something a person sets.
        allowedStatuses: ['ready_for_engineering', 'not_planned'],
      });
      expect(await readIssueDetail(tx, '7c4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c57', CEO)).toBeNull();
    }),
  );
});
