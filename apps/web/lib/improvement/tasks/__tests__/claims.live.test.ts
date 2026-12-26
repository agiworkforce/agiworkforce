// @vitest-environment node
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  IMPROVEMENT_AUTONOMY_KEY,
  IMPROVEMENT_OPEN_TASKS_KEY,
  IMPROVEMENT_TASK_BUDGET_KEY,
} from '@/features/admin/lib/settings-definitions';

import { updateAgent } from '../../agents';
import { committedTodayMicrousd } from '../../agents/spend';
import { applyObservations, decideApproval, listWatchedFixes, pauseArea } from '../../delivery';
import { ENGINE_ACTOR } from '../../issue-service';
import {
  TaskNotPossibleError,
  cancelRunningTasks,
  cancelTask,
  finishTask,
  heartbeatTask,
  planTasks,
  reapExpiredTasks,
} from '../index';

import {
  CEO,
  ENGINEER,
  NOBODY,
  engineForEachTest,
  eventKinds,
  fixResult,
  issueStatus,
  seedIssue,
  seen,
  setLever,
  setSetting,
  taskRow,
} from './engine-fixtures';
import { engineDatabaseUrl } from './private-database';
import { OTHER, RUNNER, investigation, taskHelpers } from './task-helpers';

vi.mock('server-only', () => ({}));

const sourceUrl = engineDatabaseUrl();

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets; row locks, leases and constraints are the behaviour under test and a fake adapter has none.
describe.skipIf(!sourceUrl)(
  'claiming and stopping engineering tasks on PostgreSQL',
  { timeout: 60_000 },
  () => {
    const engine = engineForEachTest(sourceUrl);
    const { claim, queue, claimed, stopped } = taskHelpers(engine);
    let db: DatabaseAdapter;
    beforeEach(() => {
      db = engine.db;
    });

    describe('claiming', () => {
      it('gives one task to one of two runners that ask at the same moment', async () => {
        const issueId = await seedIssue(db);
        await queue(issueId, 'investigate');
        const answers = await Promise.all([claim(), claim(OTHER), claim(), claim(OTHER)]);
        expect(answers.filter(Boolean)).toHaveLength(1);
        expect(await issueStatus(db, issueId)).toBe('investigating');
      });

      it('never runs more tasks at once than the founder allows, however many ask', async () => {
        await setSetting(db, IMPROVEMENT_OPEN_TASKS_KEY, 2);
        for (let index = 0; index < 5; index += 1) await queue(await seedIssue(db), 'investigate');
        const answers = await Promise.all(Array.from({ length: 6 }, () => claim()));
        expect(answers.filter(Boolean)).toHaveLength(2);
      });

      it('counts running tasks at their full budget against the day', async () => {
        await setSetting(db, IMPROVEMENT_OPEN_TASKS_KEY, 5);
        await setSetting(db, IMPROVEMENT_TASK_BUDGET_KEY, 5_000_000);
        await db.transaction((tx) =>
          updateAgent(tx, {
            key: 'issue_investigator',
            change: { expectedVersion: 0, dailyBudgetMicrousd: 12_000_000 },
            actorUserId: 'user_ceo',
          }),
        );
        for (let index = 0; index < 4; index += 1) await queue(await seedIssue(db), 'investigate');
        const answers = await Promise.all(Array.from({ length: 4 }, () => claim()));
        expect(answers.filter(Boolean)).toHaveLength(2);
      });

      it('takes the worst problem first, then the one most people have', async () => {
        const low = await seedIssue(db, { severity: 'low', reporters: ['a', 'b', 'c'] });
        const few = await seedIssue(db, { severity: 'high', reporters: ['a', 'a', 'a'] });
        const many = await seedIssue(db, { severity: 'high', reporters: ['a', 'b'] });
        for (const id of [low, few, many]) await queue(id, 'investigate');
        await setSetting(db, IMPROVEMENT_OPEN_TASKS_KEY, 3);
        const order: string[] = [];
        for (let index = 0; index < 3; index += 1) {
          const task = await claim();
          const [row] = await db.query<{ issue_id: string }>(
            'select issue_id from public.improvement_tasks where id = $1::uuid',
            [task!.id],
          );
          order.push(row!.issue_id);
        }
        expect(order).toEqual([many, few, low]);
      });

      it('passes over a problem somebody is changing instead of waiting for them', async () => {
        const held = await seedIssue(db, { severity: 'critical' });
        const free = await seedIssue(db, { severity: 'low' });
        await queue(held, 'investigate');
        await queue(free, 'investigate');
        await db.transaction(async (tx) => {
          await tx.query(
            'select id from public.improvement_issues where id = $1::uuid for update',
            [held],
          );
          expect(await claim()).not.toBeNull();
        });
        expect(await issueStatus(db, free)).toBe('investigating');
        expect(await issueStatus(db, held)).toBe('awaiting_investigation');
      });

      it('hands out nothing while the engine is off, and still notes the runner', async () => {
        await queue(await seedIssue(db), 'investigate');
        await setLever(db, 'off');
        expect(await claim()).toBeNull();
        const [runner] = await db.query<{ runner_id: string }>(
          'select runner_id from public.improvement_runners',
        );
        expect(runner?.runner_id).toBe(RUNNER.runnerId);
      });

      it('starts no fix while its employee or its reviewer is off, and none in a stopped area', async () => {
        const issueId = await seedIssue(db, { status: 'ready_for_engineering' });
        await queue(issueId, 'fix');
        const switchReviewer = (expectedVersion: number, enabled: boolean) =>
          db.transaction((tx) =>
            updateAgent(tx, {
              key: 'code_reviewer',
              change: { expectedVersion, enabled },
              actorUserId: 'user_ceo',
            }),
          );
        await switchReviewer(0, false);
        expect(await claim()).toBeNull();
        await switchReviewer(1, true);
        await db.transaction((tx) =>
          pauseArea(tx, { area: 'composer', reason: 'A fix came back', actor: ENGINE_ACTOR }),
        );
        expect(await claim()).toBeNull();
        await db.execute(
          `update public.improvement_area_pauses set closed_at = now(), closed_by = 'user_ceo'`,
        );
        expect((await claim())?.kind).toBe('fix');
      });

      it('sends the analyst’s description and never what a customer wrote', async () => {
        const { task } = await claimed();
        expect(task.issue.problem).toContain('The composer shows the new model');
        expect(JSON.stringify(task)).not.toContain('It is broken');
        expect(JSON.stringify(task)).not.toContain('user_reporter');
      });
    });

    describe('high-risk fixes', () => {
      it('waits for the CEO, and no runner gets it before', async () => {
        const issueId = await seedIssue(db, {
          kind: 'account_billing',
          status: 'ready_for_engineering',
          files: ['apps/web/lib/billing/invoice.ts'],
        });
        await queue(issueId, 'fix');
        expect(await issueStatus(db, issueId)).toBe('awaiting_approval');
        expect(await claim()).toBeNull();

        const [approval] = await db.query<{ id: string; risk_class: string }>(
          'select id, risk_class from public.improvement_approvals where issue_id = $1::uuid',
          [issueId],
        );
        expect(approval?.risk_class).toBe('high');
        const decide = (mayApproveHigh?: boolean) =>
          db.transaction((tx) =>
            decideApproval(tx, {
              approvalId: approval!.id,
              decision: 'approved',
              headSha: null,
              actor: CEO,
              ...(mayApproveHigh === undefined ? {} : { mayApproveHigh }),
            }),
          );
        await expect(decide()).rejects.toMatchObject({ name: 'ApprovalNeedsCeoError' });
        await expect(decide(false)).rejects.toMatchObject({ name: 'ApprovalNeedsCeoError' });
        await decide(true);
        expect((await claim())?.kind).toBe('fix');
        expect(await issueStatus(db, issueId)).toBe('in_progress');
      });

      it('asks again when a queued fix turns out to be about security', async () => {
        const issueId = await seedIssue(db, { status: 'ready_for_engineering' });
        await queue(issueId, 'fix');
        await db.execute(
          `update public.improvement_issues set kind = 'security' where id = $1::uuid`,
          [issueId],
        );
        expect(await claim()).toBeNull();
        expect(await issueStatus(db, issueId)).toBe('awaiting_approval');
      });

      it('ends the waiting task when the start is refused, and plans no other', async () => {
        await setSetting(db, IMPROVEMENT_AUTONOMY_KEY, 'fix');
        const issueId = await seedIssue(db, {
          kind: 'security',
          status: 'ready_for_engineering',
        });
        expect(await planTasks(db)).toEqual({ queued: 1 });
        const [approval] = await db.query<{ id: string }>(
          'select id from public.improvement_approvals',
        );
        await db.transaction((tx) =>
          decideApproval(tx, {
            approvalId: approval!.id,
            decision: 'rejected',
            headSha: null,
            note: 'We replace this page next week.',
            actor: CEO,
            mayApproveHigh: true,
          }),
        );
        expect(await issueStatus(db, issueId)).toBe('ready_for_engineering');
        expect(await claim()).toBeNull();
        expect(await planTasks(db)).toEqual({ queued: 0 });
      });
    });

    describe('leases', () => {
      it('refuses a finish that comes after the lease was lost', async () => {
        const { issueId, task } = await claimed();
        await db.execute(
          `update public.improvement_tasks set lease_expires_at = now() - interval '1 second'`,
        );
        expect(await reapExpiredTasks(db)).toEqual({ expired: 1 });
        expect(await issueStatus(db, issueId)).toBe('awaiting_investigation');

        const outcome = await finishTask(db, task.id, {
          outcome: 'investigated',
          leaseToken: task.leaseToken,
          spentMicrousd: 900,
          result: investigation,
        });
        expect(outcome).toEqual({ accepted: false, state: 'failed' });
        expect(await issueStatus(db, issueId)).toBe('awaiting_investigation');
        expect(await taskRow(db, task.id)).toMatchObject({
          result: null,
          spent_microusd: String(task.budgetMicrousd),
        });
        expect(
          await heartbeatTask(db, task.id, { leaseToken: task.leaseToken, spentMicrousd: 1 }),
        ).toMatchObject({ stop: true });
      });

      it('keeps the second runner’s work when the first comes back late', async () => {
        const { issueId, task: first } = await claimed();
        await db.execute(
          `update public.improvement_tasks set lease_expires_at = now() - interval '1 second'`,
        );
        await queue(await seedIssue(db, { severity: 'low' }), 'investigate');
        // The claim itself takes the lost task back before it counts what is running.
        const next = await claim(OTHER);
        expect(next).not.toBeNull();
        await queue(issueId, 'investigate');
        const second = (await claim(OTHER))!;
        expect(second.attempt).toBe(2);
        expect(second.branch).not.toBe(first.branch);
        const late = await finishTask(db, first.id, {
          outcome: 'failed',
          leaseToken: first.leaseToken,
          spentMicrousd: 0,
          reason: 'late',
        });
        expect(late.accepted).toBe(false);
        expect((await taskRow(db, second.id)).state).toBe('running');
        expect(await issueStatus(db, issueId)).toBe('investigating');
      });

      it('keeps the pull request of a task that was lost, once, and starts no second fix', async () => {
        await setSetting(db, IMPROVEMENT_AUTONOMY_KEY, 'fix');
        const { issueId, task } = await claimed('fix');
        await db.execute(
          `update public.improvement_tasks set lease_expires_at = now() - interval '1 second'`,
        );
        await reapExpiredTasks(db);
        expect((await taskRow(db, task.id)).failure_reason).toContain(task.branch);
        // The planner is quicker than the late answer.
        expect(await planTasks(db)).toEqual({ queued: 1 });
        const result = fixResult(task.branch);
        const late = (over = {}) =>
          finishTask(db, task.id, {
            outcome: 'fixed',
            leaseToken: task.leaseToken,
            spentMicrousd: 9_000_000,
            result,
            ...over,
          });
        // Nobody but the runner that had the task can say so.
        expect(await late({ leaseToken: NOBODY })).toEqual({ accepted: false, state: 'failed' });
        expect(await db.query('select 1 from public.improvement_fixes')).toHaveLength(0);
        expect(await late()).toEqual({ accepted: false, state: 'failed' });
        const once = await eventKinds(db, issueId);
        expect(await late()).toEqual({ accepted: false, state: 'failed' });
        expect(await eventKinds(db, issueId)).toEqual(once);

        const fixes = await db.query<{ pull_request_number: number; state: string }>(
          'select pull_request_number, state from public.improvement_fixes',
        );
        expect(fixes).toEqual([{ pull_request_number: result.pullRequest.number, state: 'open' }]);
        expect(await taskRow(db, task.id)).toMatchObject({
          state: 'failed',
          spent_microusd: '9000000',
        });
        expect(await claim()).toBeNull();
        expect(await planTasks(db)).toEqual({ queued: 0 });
      });

      it('says so when a late pull request may not be followed', async () => {
        const { task } = await claimed('fix');
        await db.execute(
          `update public.improvement_tasks set lease_expires_at = now() - interval '1 second'`,
        );
        await reapExpiredTasks(db);
        const body = {
          outcome: 'fixed' as const,
          leaseToken: task.leaseToken,
          spentMicrousd: 1,
          result: fixResult(task.branch, { changedFiles: ['.github/workflows/ci.yml'] }),
        };
        await finishTask(db, task.id, body);
        const told = (await taskRow(db, task.id)).failure_reason;
        expect(told).toContain(
          `pull request ${body.result.pullRequest.number}. It is not followed`,
        );
        await finishTask(db, task.id, body);
        expect((await taskRow(db, task.id)).failure_reason).toBe(told);
        expect(await db.query('select 1 from public.improvement_fixes')).toHaveLength(0);
      });

      it('takes a result once when the runner sends it twice', async () => {
        const { issueId, task } = await claimed();
        const body = {
          outcome: 'investigated' as const,
          leaseToken: task.leaseToken,
          spentMicrousd: 40_000,
          result: investigation,
        };
        const [first, second] = await Promise.all([
          finishTask(db, task.id, body),
          finishTask(db, task.id, body),
        ]);
        expect([first.accepted, second.accepted].sort()).toEqual([false, true]);
        const kinds = await eventKinds(db, issueId);
        expect(kinds.filter((kind) => kind === 'task_ended')).toHaveLength(1);
        expect(await issueStatus(db, issueId)).toBe('ready_for_engineering');
      });

      it('does not answer for a task that does not exist', async () => {
        await expect(
          heartbeatTask(db, NOBODY, { leaseToken: NOBODY, spentMicrousd: 0 }),
        ).rejects.toMatchObject({ name: 'ImprovementTaskNotFoundError' });
      });
    });

    describe('stopping', () => {
      it('stops a task at the first heartbeat past its budget, and keeps what it spent', async () => {
        await setSetting(db, IMPROVEMENT_TASK_BUDGET_KEY, 100_000);
        const { issueId, task } = await claimed();
        expect(task.budgetMicrousd).toBe(100_000);
        const beat = (spentMicrousd: number) =>
          heartbeatTask(db, task.id, { leaseToken: task.leaseToken, spentMicrousd });
        expect(await beat(100_000)).toEqual({ stop: false, reason: null });
        // A late, lower figure gives nothing back.
        expect(await beat(10)).toEqual({ stop: false, reason: null });
        expect((await taskRow(db, task.id)).spent_microusd).toBe('100000');
        expect(await beat(100_001)).toMatchObject({ stop: true });
        const told = 'The task spent more than its budget.';
        await stopped(task, { spentMicrousd: 160_000, reason: told });
        expect(await taskRow(db, task.id)).toMatchObject({
          state: 'failed',
          failure_reason: told,
          spent_microusd: '160000',
        });
        expect(await issueStatus(db, issueId)).toBe('awaiting_investigation');
      });

      it('tells a running task to stop once a person cancels it', async () => {
        const { issueId, task } = await claimed();
        await db.transaction((tx) => cancelTask(tx, { taskId: task.id, actor: ENGINEER }));
        expect((await taskRow(db, task.id)).state).toBe('running');
        expect(
          await heartbeatTask(db, task.id, { leaseToken: task.leaseToken, spentMicrousd: 5 }),
        ).toMatchObject({ stop: true });
        // The model was at work when it was told, and only the runner knows what that cost.
        expect((await taskRow(db, task.id)).state).toBe('running');
        await stopped(task, { spentMicrousd: 4_250_000 });
        expect(await taskRow(db, task.id)).toMatchObject({
          state: 'cancelled',
          cancel_requested_by: 'user_engineer',
          spent_microusd: '4250000',
        });
        expect(await issueStatus(db, issueId)).toBe('awaiting_investigation');
        await expect(
          db.transaction((tx) => cancelTask(tx, { taskId: task.id, actor: ENGINEER })),
        ).rejects.toBeInstanceOf(TaskNotPossibleError);
      });

      it('charges a task that died everything it was allowed, and a stopped one too', async () => {
        await setSetting(db, IMPROVEMENT_OPEN_TASKS_KEY, 2);
        const lost = await claimed();
        const cancelled = await claimed();
        await db.transaction((tx) =>
          cancelTask(tx, { taskId: cancelled.task.id, actor: ENGINEER }),
        );
        const { task } = cancelled;
        await heartbeatTask(db, task.id, { leaseToken: task.leaseToken, spentMicrousd: 7 });
        await db.execute(
          `update public.improvement_tasks set lease_expires_at = now() - interval '1 second'`,
        );
        expect(await reapExpiredTasks(db)).toEqual({ expired: 2 });
        for (const { task: ended } of [lost, cancelled]) {
          expect((await taskRow(db, ended.id)).spent_microusd).toBe(String(ended.budgetMicrousd));
        }
        expect(await committedTodayMicrousd(db, 'issue_investigator')).toBe(
          2 * lost.task.budgetMicrousd,
        );
      });

      it('does not renew the lease of a task it stopped', async () => {
        const { task } = await claimed();
        await db.transaction((tx) => cancelTask(tx, { taskId: task.id, actor: ENGINEER }));
        const lease = () =>
          db.query('select lease_expires_at from public.improvement_tasks where id = $1::uuid', [
            task.id,
          ]);
        const before = await lease();
        await heartbeatTask(db, task.id, { leaseToken: task.leaseToken, spentMicrousd: 0 });
        expect(await lease()).toEqual(before);
      });

      it('stops a fix whose problem turns out to be about security, and asks before the next', async () => {
        const { issueId, task } = await claimed('fix');
        const beat = () =>
          heartbeatTask(db, task.id, { leaseToken: task.leaseToken, spentMicrousd: 0 });
        expect(await beat()).toMatchObject({ stop: false });
        await db.execute(`update public.improvement_issues set kind = 'security'`);
        expect(await beat()).toMatchObject({ stop: true });
        await stopped(task);
        await queue(issueId, 'fix');
        expect(await issueStatus(db, issueId)).toBe('awaiting_approval');
      });

      it('keeps the pull request of a cancelled task on record, and leaves it to the CEO', async () => {
        const { issueId, task } = await claimed('fix');
        await db.transaction((tx) => cancelTask(tx, { taskId: task.id, actor: ENGINEER }));
        const result = fixResult(task.branch);
        const outcome = await finishTask(db, task.id, {
          outcome: 'fixed',
          leaseToken: task.leaseToken,
          spentMicrousd: 5,
          result,
        });
        expect(outcome).toEqual({ accepted: false, state: 'cancelled' });
        expect((await taskRow(db, task.id)).failure_reason).toContain(
          `pull request ${result.pullRequest.number}`,
        );
        expect(await issueStatus(db, issueId)).toBe('ready_for_engineering');
        const [fix] = await db.query<{ id: string; branch: string }>(
          'select id, branch from public.improvement_fixes where pull_request_number = $1',
          [result.pullRequest.number],
        );
        await listWatchedFixes(db);
        await applyObservations(db, {
          runnerId: RUNNER.runnerId,
          fixes: [seen({ ...fix!, files: result.changedFiles })],
          deployCandidate: null,
        });
        const approvals = await db.query<{ risk_class: string }>(
          `select risk_class from public.improvement_approvals where action = 'merge' and state = 'pending'`,
        );
        expect(approvals).toEqual([{ risk_class: 'high' }]);
      });

      it.each(['the engine', 'the employee', 'the area'])(
        'stops running work when %s is switched off, and leaves it to be planned again',
        async (what) => {
          await setSetting(db, IMPROVEMENT_AUTONOMY_KEY, 'investigate');
          const { task } = await claimed();
          if (what === 'the engine') {
            await setLever(db, 'off');
            expect(await cancelRunningTasks(db)).toEqual({ cancelled: 1 });
            expect(await cancelRunningTasks(db)).toEqual({ cancelled: 0 });
          } else if (what === 'the employee') {
            await db.transaction((tx) =>
              updateAgent(tx, {
                key: 'issue_investigator',
                change: { expectedVersion: 0, enabled: false },
                actorUserId: 'user_ceo',
              }),
            );
          } else {
            await db.transaction((tx) =>
              pauseArea(tx, { area: 'web', reason: 'Stopped', actor: CEO }),
            );
          }
          expect(
            await heartbeatTask(db, task.id, { leaseToken: task.leaseToken, spentMicrousd: 0 }),
          ).toMatchObject({ stop: true });
          await stopped(task);
          expect(await taskRow(db, task.id)).toMatchObject({
            state: 'cancelled',
            cancel_requested_by: 'engine',
          });
          expect(await planTasks(db)).toEqual({ queued: 0 });
          await setLever(db, 'on');
          await db.execute('delete from public.improvement_agents');
          await db.execute('delete from public.improvement_area_pauses');
          expect(await planTasks(db)).toEqual({ queued: 1 });
        },
      );

      it('stops work on a problem a person closed meanwhile', async () => {
        const { issueId, task } = await claimed();
        await db.execute(
          `update public.improvement_issues set status = 'not_planned' where id = $1::uuid`,
          [issueId],
        );
        expect(
          await heartbeatTask(db, task.id, { leaseToken: task.leaseToken, spentMicrousd: 0 }),
        ).toMatchObject({ stop: true });
        await stopped(task);
        expect((await taskRow(db, task.id)).state).toBe('cancelled');
        expect(await issueStatus(db, issueId)).toBe('not_planned');
      });
    });
  },
);
