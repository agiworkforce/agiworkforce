// @vitest-environment node
import type { ImprovementIssueChange } from '@agiworkforce/cloud-contracts/improvement';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

type StaffAccessModule = typeof import('@/lib/server/staff-access');

const staff = vi.hoisted(() => ({ resolve: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<StaffAccessModule>()),
  resolveStaffContext: staff.resolve,
}));

import {
  InvalidIssueTransitionError,
  IssueHasFixError,
  StaleIssueVersionError,
} from '@/lib/improvement/issue-service';

import { ImprovementCapabilityError } from '../../capability';
import {
  IssueAssigneeError,
  StatusNotSetByHandError,
  assertMayBeAssigned,
  changeIssue,
} from '../issue-changes';
import { readApprovalForDecision } from '../approvals';
import { readIssueDetail } from '../issue-detail';
import { ImprovementReportNotFoundError, changeReport } from '../report-changes';
import {
  CEO,
  addApproval,
  addFix,
  addIssue,
  addReport,
  addTask,
  inRolledBackTransaction,
  openLiveDatabase,
  sha,
  viewerWith,
} from './live-fixtures';

/** What a person changes by hand, against PostgreSQL and the real issue and task services. */
const database = openLiveDatabase();
const live = (run: (tx: DatabaseAdapter) => Promise<void>) => () =>
  inRolledBackTransaction(database!, run);

const ACTOR = 'user_console_changes_test';
const TRIAGE = viewerWith(['improvement.read', 'improvement.triage']);

const change = (tx: DatabaseAdapter, issueId: string, body: ImprovementIssueChange, viewer = CEO) =>
  changeIssue(tx, { issueId, change: body, actorUserId: ACTOR, holds: viewer.holds });

afterAll(async () => {
  await database?.dispose();
});
beforeEach(() => {
  staff.resolve.mockReset();
});

// llm-guardrail-allow: needs AGI_LIVE_DATABASE_URL at a disposable Postgres holding the migration chain through 0490; every write runs in a transaction that is rolled back.
describe.skipIf(!database)('changes to a problem (live database)', () => {
  it.each<ImprovementIssueChange>([
    { action: 'edit', expectedVersion: 7, title: 'Another title' },
    { action: 'assign', expectedVersion: 7, assigneeUserId: null },
    { action: 'note', expectedVersion: 7, note: 'Seen.' },
    { action: 'start_task', expectedVersion: 7, task: 'investigate' },
    { action: 'set_status', expectedVersion: 7, status: 'confirmed', note: 'Seen by me.' },
    {
      action: 'merge_into',
      expectedVersion: 7,
      targetIssueId: '00000000-0000-4000-8000-000000000000',
    },
  ])('refuses $action made from an old page and writes nothing', async (body) => {
    await inRolledBackTransaction(database!, async (tx) => {
      const issue = await addIssue(tx);
      const target = await addIssue(tx);
      const made = body.action === 'merge_into' ? { ...body, targetIssueId: target.id } : body;
      await expect(change(tx, issue.id, made)).rejects.toBeInstanceOf(StaleIssueVersionError);
      const detail = await readIssueDetail(tx, issue.id, CEO);
      expect(detail).toMatchObject({ version: 1, status: 'new', events: [], tasks: [] });
    });
  });

  it(
    'keeps what an edit replaced, and an edit that changes nothing leaves the version alone',
    live(async (tx) => {
      const issue = await addIssue(tx, { components: ['composer'] });
      const outcome = await change(tx, issue.id, {
        action: 'edit',
        expectedVersion: 1,
        severity: 'high',
        components: ['composer', 'router', 'router'],
      });
      expect(outcome).toEqual({
        before: { severity: 'medium', components: ['composer'] },
        after: { severity: 'high', components: ['composer', 'router', 'router'] },
      });
      const detail = await readIssueDetail(tx, issue.id, CEO);
      expect(detail).toMatchObject({
        version: 2,
        severity: 'high',
        components: ['composer', 'router'],
      });
      await change(tx, issue.id, { action: 'edit', expectedVersion: 2, severity: 'high' });
      expect((await readIssueDetail(tx, issue.id, CEO))?.version).toBe(2);
    }),
  );

  it(
    'lets only the CEO take a problem out of security or billing, which lowers who must approve its fix',
    live(async (tx) => {
      const issue = await addIssue(tx, { kind: 'security' });
      const toBug = { action: 'edit', expectedVersion: 1, kind: 'bug' } as const;
      await expect(change(tx, issue.id, toBug, TRIAGE)).rejects.toMatchObject({
        name: ImprovementCapabilityError.name,
        capability: 'improvement.approve_high',
      });
      await change(tx, issue.id, { ...toBug, kind: 'account_billing' }, TRIAGE);
      await change(tx, issue.id, { ...toBug, expectedVersion: 2 });
      expect((await readIssueDetail(tx, issue.id, CEO))?.kind).toBe('bug');
    }),
  );

  const refusedToSupport = {
    name: 'ImprovementCapabilityError',
    capability: 'improvement.approve_high',
  };

  it.each(['security', 'account_billing'])(
    'lets only the CEO close a %s problem or join it into an ordinary one',
    async (kind) => {
      await inRolledBackTransaction(database!, async (tx) => {
        const issue = await addIssue(tx, { kind });
        const bug = await addIssue(tx);
        const close = {
          action: 'set_status',
          expectedVersion: 1,
          status: 'not_planned',
          note: 'It is nothing.',
        } as const;
        const join = {
          action: 'merge_into',
          expectedVersion: 1,
          targetIssueId: bug.id,
        } as const;
        for (const body of [close, { ...close, status: 'already_resolved' as const }, join]) {
          await expect(change(tx, issue.id, body, TRIAGE)).rejects.toMatchObject(refusedToSupport);
        }
        // The console offers what the server takes, and nothing else.
        const support = await readIssueDetail(tx, issue.id, TRIAGE);
        expect(support?.allowedStatuses).not.toContain('not_planned');
        expect(support?.allowedStatuses).not.toContain('already_resolved');
        expect(support?.allowedStatuses).toContain('confirmed');
        expect((await readIssueDetail(tx, issue.id, CEO))?.allowedStatuses).toContain(
          'not_planned',
        );

        // Joined into another one the CEO decides about, nothing leaves their hands.
        const other = await addIssue(tx, { kind: 'security' });
        await change(tx, issue.id, { ...join, targetIssueId: other.id }, TRIAGE);
        expect((await readIssueDetail(tx, issue.id, CEO))?.status).toBe('duplicate');
        await change(tx, other.id, close);
        expect((await readIssueDetail(tx, other.id, CEO))?.status).toBe('not_planned');
      });
    },
  );

  it(
    'ends what was asked or approved about a fix when its problem turns out to be a security one',
    live(async (tx) => {
      const issue = await addIssue(tx, { status: 'awaiting_approval' });
      const fixId = await addFix(tx, issue.id, {});
      const asked = await addApproval(tx, {
        action: 'merge',
        issueId: issue.id,
        fixId,
        head: sha('1'),
      });
      expect(await readApprovalForDecision(tx, asked)).toMatchObject({ riskClass: 'low' });
      await change(tx, issue.id, { action: 'edit', expectedVersion: 1, kind: 'security' }, TRIAGE);
      const detail = await readIssueDetail(tx, issue.id, CEO);
      expect(detail?.approvals).toMatchObject([{ state: 'superseded', riskClass: 'high' }]);
      expect(detail).toMatchObject({ riskClass: 'high', fixes: [{ riskClass: 'high' }] });
      expect(await readApprovalForDecision(tx, asked)).toMatchObject({
        riskClass: 'high',
        state: 'superseded',
      });
    }),
  );

  it(
    'lets only the CEO take a part off a problem while agents are stopped there',
    live(async (tx) => {
      const issue = await addIssue(tx, { components: ['composer', 'router', 'zq_paused_part'] });
      await tx.execute(
        `insert into public.improvement_area_pauses (area, reason) values ('zq_paused_part', 'x')`,
      );
      expect((await readIssueDetail(tx, issue.id, TRIAGE))?.pausedComponents).toEqual([
        'zq_paused_part',
      ]);
      const parts = (expectedVersion: number, components: string[]) =>
        ({ action: 'edit', expectedVersion, components }) as const;
      await expect(change(tx, issue.id, parts(1, []), TRIAGE)).rejects.toMatchObject({
        capability: 'improvement.configure',
        areas: ['zq_paused_part'],
      });
      // Another part may go, and more may be added.
      await change(tx, issue.id, parts(1, ['composer', 'zq_paused_part', 'chat']), TRIAGE);
      await change(tx, issue.id, parts(2, ['composer']));
      expect((await readIssueDetail(tx, issue.id, CEO))?.components).toEqual(['composer']);
    }),
  );

  it(
    'lets agents at a problem once a person has read it, and records who did',
    live(async (tx) => {
      const issue = await addIssue(tx);
      const allow = (expectedVersion: number) =>
        change(tx, issue.id, { action: 'let_agents_work', expectedVersion }, TRIAGE);
      expect(await allow(1)).toEqual({ before: {}, after: {} });
      await tx.execute(
        'update public.improvement_issues set agents_wait_for_person = true where id = $1::uuid',
        [issue.id],
      );
      expect(await readIssueDetail(tx, issue.id, CEO)).toMatchObject({
        agentsWaitForPerson: true,
        version: 1,
      });
      expect(await allow(1)).toEqual({
        before: { agentsWaitForPerson: true },
        after: { agentsWaitForPerson: false },
      });
      expect(await readIssueDetail(tx, issue.id, CEO)).toMatchObject({
        agentsWaitForPerson: false,
        version: 2,
        events: [{ kind: 'agents_allowed', actorId: ACTOR }],
      });
    }),
  );

  it(
    'refuses a status that says what the work did, and one the problem cannot reach',
    live(async (tx) => {
      const issue = await addIssue(tx);
      const set = (status: 'merged' | 'resolved' | 'reopened') =>
        change(tx, issue.id, { action: 'set_status', expectedVersion: 1, status, note: 'By hand' });
      await expect(set('merged')).rejects.toBeInstanceOf(StatusNotSetByHandError);
      await expect(set('resolved')).rejects.toBeInstanceOf(StatusNotSetByHandError);
      await expect(set('reopened')).rejects.toBeInstanceOf(InvalidIssueTransitionError);
    }),
  );

  it(
    'stops the work on a problem that is closed, and tells a running task to stop',
    live(async (tx) => {
      const waiting = await addIssue(tx, { status: 'awaiting_investigation' });
      const queued = await addTask(tx, waiting.id, { state: 'queued' });
      const busy = await addIssue(tx, { status: 'in_progress' });
      const running = await addTask(tx, busy.id, { state: 'running', kind: 'fix' });
      for (const issue of [waiting, busy]) {
        await change(tx, issue.id, {
          action: 'set_status',
          expectedVersion: 1,
          status: 'not_planned',
          note: 'We remove this screen.',
        });
        expect((await readIssueDetail(tx, issue.id, CEO))?.status).toBe('not_planned');
      }
      const tasks = await tx.query<{ id: string; state: string; asked: string | null }>(
        `select id, state, cancel_requested_by as asked from public.improvement_tasks
          where id = any($1::uuid[])`,
        [[queued, running]],
      );
      expect(tasks.find((task) => task.id === queued)).toMatchObject({
        state: 'cancelled',
        asked: ACTOR,
      });
      expect(tasks.find((task) => task.id === running)).toMatchObject({
        state: 'running',
        asked: ACTOR,
      });
    }),
  );

  it(
    'takes back the question about a fix when its problem is closed',
    live(async (tx) => {
      const issue = await addIssue(tx, { status: 'awaiting_approval' });
      const fixId = await addFix(tx, issue.id, {});
      const approvalId = await addApproval(tx, {
        action: 'merge',
        issueId: issue.id,
        fixId,
        head: sha('1'),
      });
      await change(tx, issue.id, {
        action: 'set_status',
        expectedVersion: 1,
        status: 'not_planned',
        note: 'We remove this screen.',
      });
      const [approval] = await tx.query<{ state: string }>(
        'select state from public.improvement_approvals where id = $1::uuid',
        [approvalId],
      );
      expect(approval?.state).toBe('superseded');
    }),
  );

  it.each(['open', 'merged'] as const)(
    'does not join a problem with an %s fix into another',
    async (state) => {
      await inRolledBackTransaction(database!, async (tx) => {
        const target = await addIssue(tx);
        const issue = await addIssue(tx, { status: 'pull_request_open' });
        await addFix(tx, issue.id, { state });
        const join = change(tx, issue.id, {
          action: 'merge_into',
          expectedVersion: 1,
          targetIssueId: target.id,
        });
        await expect(join).rejects.toBeInstanceOf(IssueHasFixError);
      });
    },
  );

  it(
    'joins one problem into another: the reports move and its work stops',
    live(async (tx) => {
      const target = await addIssue(tx, { title: 'The one that stays' });
      const issue = await addIssue(tx, { status: 'awaiting_investigation', surfaces: ['mobile'] });
      const taskId = await addTask(tx, issue.id, { state: 'queued' });
      await addReport(tx, { issueId: issue.id });
      await change(tx, issue.id, {
        action: 'merge_into',
        expectedVersion: 1,
        targetIssueId: target.id,
      });
      const [task] = await tx.query<{ state: string }>(
        'select state from public.improvement_tasks where id = $1::uuid',
        [taskId],
      );
      expect(task?.state).toBe('cancelled');
      expect(await readIssueDetail(tx, issue.id, CEO)).toMatchObject({
        status: 'duplicate',
        duplicateOf: { id: target.id },
        reportCount: 0,
      });
      expect(await readIssueDetail(tx, target.id, CEO)).toMatchObject({
        reportCount: 1,
        surfaces: expect.arrayContaining(['web', 'mobile']),
        duplicates: [{ id: issue.id }],
      });
    }),
  );

  it(
    'starts work for engineering only, and once',
    live(async (tx) => {
      const issue = await addIssue(tx);
      const start = { action: 'start_task', expectedVersion: 1, task: 'investigate' } as const;
      await expect(change(tx, issue.id, start, TRIAGE)).rejects.toBeInstanceOf(
        ImprovementCapabilityError,
      );
      await change(tx, issue.id, start);
      const detail = await readIssueDetail(tx, issue.id, CEO);
      expect(detail?.tasks).toMatchObject([{ kind: 'investigate', state: 'queued' }]);
      await expect(
        change(tx, issue.id, { ...start, expectedVersion: detail!.version }),
      ).rejects.toMatchObject({ name: 'TaskNotPossibleError' });
    }),
  );

  it(
    'gives a problem to a person and takes it back, saying who had it',
    live(async (tx) => {
      const issue = await addIssue(tx);
      await change(tx, issue.id, {
        action: 'assign',
        expectedVersion: 1,
        assigneeUserId: 'user_someone',
      });
      const outcome = await change(tx, issue.id, {
        action: 'assign',
        expectedVersion: 2,
        assigneeUserId: null,
      });
      expect(outcome).toEqual({ before: { assignee: 'user_someone' }, after: { assignee: null } });
    }),
  );

  it('accepts as the person in charge only somebody who can open problems', async () => {
    staff.resolve.mockResolvedValueOnce({ kind: 'staff', role: 'engineering', email: 'a@b.test' });
    await expect(assertMayBeAssigned('user_engineer')).resolves.toBeUndefined();
    staff.resolve.mockResolvedValueOnce({ kind: 'staff', role: 'finance', email: 'a@b.test' });
    await expect(assertMayBeAssigned('user_finance')).rejects.toBeInstanceOf(IssueAssigneeError);
    staff.resolve.mockResolvedValueOnce(null);
    await expect(assertMayBeAssigned('user_customer')).rejects.toBeInstanceOf(IssueAssigneeError);
  });
});

// llm-guardrail-allow: needs AGI_LIVE_DATABASE_URL, as above; rolled back.
describe.skipIf(!database)('corrections of a report (live database)', () => {
  it(
    'says where a moved report was and where it is',
    live(async (tx) => {
      const from = await addIssue(tx);
      const to = await addIssue(tx);
      const reportId = await addReport(tx, { issueId: from.id });
      const outcome = await changeReport(tx, {
        reportId,
        change: { action: 'move', issueId: to.id },
        actorUserId: ACTOR,
        holds: CEO.holds,
      });
      expect(outcome).toEqual({
        before: { state: 'analyzed', issueId: from.id },
        after: { state: 'analyzed', issueId: to.id },
      });
      const skipped = await changeReport(tx, {
        reportId,
        change: { action: 'skip' },
        actorUserId: ACTOR,
        holds: CEO.holds,
      });
      expect(skipped.after).toEqual({ state: 'skipped', issueId: null });
    }),
  );

  it(
    'finds no report under an id nobody has',
    live(async (tx) => {
      await expect(
        changeReport(tx, {
          reportId: '7c4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c57',
          change: { action: 'retry' },
          actorUserId: ACTOR,
          holds: CEO.holds,
        }),
      ).rejects.toBeInstanceOf(ImprovementReportNotFoundError);
    }),
  );
});
