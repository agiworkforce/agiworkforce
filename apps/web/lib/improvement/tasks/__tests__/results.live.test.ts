// @vitest-environment node
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  IMPROVEMENT_AUTONOMY_KEY,
  IMPROVEMENT_OPEN_TASKS_KEY,
  IMPROVEMENT_TASK_ATTEMPTS_KEY,
} from '@/features/admin/lib/settings-definitions';

import {
  TaskNotPossibleError,
  cancelTask,
  finishTask,
  planTasks,
  queueTask,
  recordTaskStep,
  retryTask,
} from '../index';

import {
  ENGINEER,
  NOBODY,
  engineForEachTest,
  fixResult,
  issueStatus,
  seedIssue,
  setSetting,
  taskRow,
} from './engine-fixtures';
import { engineDatabaseUrl } from './private-database';
import { investigation, taskHelpers } from './task-helpers';

vi.mock('server-only', () => ({}));

const sourceUrl = engineDatabaseUrl();

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets; row locks, leases and constraints are the behaviour under test and a fake adapter has none.
describe.skipIf(!sourceUrl)(
  'results and planning of engineering tasks on PostgreSQL',
  { timeout: 60_000 },
  () => {
    const engine = engineForEachTest(sourceUrl);
    const { claim, queue, claimed } = taskHelpers(engine);
    let db: DatabaseAdapter;
    beforeEach(() => {
      db = engine.db;
    });

    describe('results', () => {
      it('takes a cause to engineering with the risk of the files it names', async () => {
        const { issueId, task } = await claimed();
        await finishTask(db, task.id, {
          outcome: 'investigated',
          leaseToken: task.leaseToken,
          spentMicrousd: 40_000,
          result: { ...investigation, files: ['apps/web/lib/billing/invoice.ts'] },
        });
        const [issue] = await db.query<{
          risk_class: string;
          root_cause: string;
          assigned_agent: null;
        }>(
          'select risk_class, root_cause, assigned_agent from public.improvement_issues where id = $1::uuid',
          [issueId],
        );
        expect(issue).toMatchObject({ risk_class: 'high', assigned_agent: null });
        expect(issue!.root_cause).toContain('before the picker stores');
      });

      it('leaves a change in files no agent may edit to a person', async () => {
        const { issueId, task } = await claimed();
        await finishTask(db, task.id, {
          outcome: 'investigated',
          leaseToken: task.leaseToken,
          spentMicrousd: 1,
          result: { ...investigation, files: ['.github/workflows/ci.yml'] },
        });
        expect(await issueStatus(db, issueId)).toBe('confirmed');
        await setSetting(db, IMPROVEMENT_AUTONOMY_KEY, 'fix');
        expect(await planTasks(db)).toEqual({ queued: 0 });
      });

      it.each(['cannot_reproduce', 'not_a_defect', 'already_fixed'] as const)(
        'never closes a problem because the investigator says %s',
        async (outcome) => {
          const { issueId, task } = await claimed();
          await finishTask(db, task.id, {
            outcome: 'investigated',
            leaseToken: task.leaseToken,
            spentMicrousd: 1,
            result: { ...investigation, outcome, proposedChange: null, files: [] },
          });
          expect(await issueStatus(db, issueId)).toBe('awaiting_reproduction');
        },
      );

      it('blocks a change to a forbidden file whatever the runner says about it', async () => {
        const { issueId, task } = await claimed('fix');
        const outcome = await finishTask(db, task.id, {
          outcome: 'fixed',
          leaseToken: task.leaseToken,
          spentMicrousd: 10,
          result: fixResult(task.branch, {
            changedFiles: ['apps/web/app/page.tsx', 'packages/x/../../.claude/settings.json'].map(
              (file) => file.replace('packages/x/../../', './'),
            ),
          }),
        });
        expect(outcome).toEqual({ accepted: true, state: 'blocked' });
        expect((await taskRow(db, task.id)).failure_reason).toContain('.claude/settings.json');
        expect(await db.query('select 1 from public.improvement_fixes')).toHaveLength(0);
        expect(await issueStatus(db, issueId)).toBe('ready_for_engineering');
        // A policy stop is a person's to look at, not a try to repeat.
        await setSetting(db, IMPROVEMENT_AUTONOMY_KEY, 'fix');
        expect(await planTasks(db)).toEqual({ queued: 0 });
      });

      it('blocks a change on another branch than the task was given', async () => {
        const { task } = await claimed('fix');
        const outcome = await finishTask(db, task.id, {
          outcome: 'fixed',
          leaseToken: task.leaseToken,
          spentMicrousd: 10,
          result: fixResult('main'),
        });
        expect(outcome.state).toBe('blocked');
      });

      it('refuses the result of another kind of task', async () => {
        const { task } = await claimed();
        const outcome = await finishTask(db, task.id, {
          outcome: 'fixed',
          leaseToken: task.leaseToken,
          spentMicrousd: 10,
          result: fixResult(task.branch),
        });
        expect(outcome.state).toBe('failed');
        expect(await db.query('select 1 from public.improvement_fixes')).toHaveLength(0);
      });

      it('stores a step once, without its secrets or control characters', async () => {
        const { task } = await claimed('fix');
        const step = {
          leaseToken: task.leaseToken,
          step: 'tests' as const,
          state: 'failed' as const,
          summary: 'Failed for ada@example.com',
          command: 'vitest run',
          exitCode: 1,
          durationMs: 1_200,
          costMicrousd: 0,
          outputTail: `\u001b[31mAssertionError\u001b[0m\u0000 Authorization: Bearer abcdefghijklmnop1234 ${'😀'.repeat(1_990)}\ud83d`,
        };
        expect(await recordTaskStep(db, task.id, step)).toMatchObject({
          recorded: true,
          stop: false,
        });
        await recordTaskStep(db, task.id, step);
        const rows = await db.query<{ summary: string; output_tail: string }>(
          'select summary, output_tail from public.improvement_task_steps where task_id = $1::uuid',
          [task.id],
        );
        expect(rows).toHaveLength(1);
        expect(rows[0]!.summary).not.toContain('ada@example.com');
        for (const gone of ['abcdefghijklmnop1234', '\u0000', '\u001b']) {
          expect(rows[0]!.output_tail).not.toContain(gone);
        }
        expect(await recordTaskStep(db, task.id, { ...step, leaseToken: NOBODY })).toMatchObject({
          recorded: false,
          stop: true,
        });
      });

      it('tells the next attempt what the last one found and what a person said', async () => {
        const { issueId, task } = await claimed('fix');
        await finishTask(db, task.id, {
          outcome: 'failed',
          leaseToken: task.leaseToken,
          spentMicrousd: 10,
          reason: 'The new test passes without the change.',
        });
        const { taskId } = await db.transaction((tx) =>
          retryTask(tx, { taskId: task.id, actor: ENGINEER }),
        );
        const again = (await claim())!;
        expect(again.id).toBe(taskId);
        expect(again.attempt).toBe(2);
        expect(again.history[0]).toContain('The new test passes without the change.');
        await expect(
          db.transaction((tx) => queueTask(tx, { issueId, kind: 'fix', actor: ENGINEER })),
        ).rejects.toBeInstanceOf(TaskNotPossibleError);
      });
    });

    describe('planning', () => {
      it('does nothing by itself while the autonomy is triage', async () => {
        await seedIssue(db);
        expect(await planTasks(db)).toEqual({ queued: 0 });
      });

      it('starts only on what a signed-in person reported and nobody made up', async () => {
        await setSetting(db, IMPROVEMENT_AUTONOMY_KEY, 'fix');
        await setSetting(db, IMPROVEMENT_OPEN_TASKS_KEY, 5);
        await seedIssue(db, { reporters: [null, null] });
        await seedIssue(db, { suspicious: true });
        await seedIssue(db, { reporters: [] });
        await seedIssue(db, { kind: 'feature_request' });
        await seedIssue(db, { kind: 'unclear' });
        const real = await seedIssue(db);
        const fixable = await seedIssue(db, { status: 'ready_for_engineering' });
        expect(await planTasks(db)).toEqual({ queued: 2 });
        expect(await planTasks(db)).toEqual({ queued: 0 });
        const rows = await db.query<{ issue_id: string; kind: string }>(
          'select issue_id, kind from public.improvement_tasks order by kind',
        );
        expect(rows).toEqual([
          { issue_id: fixable, kind: 'fix' },
          { issue_id: real, kind: 'investigate' },
        ]);
      });

      it('stops after the allowed attempts and starts again when the problem comes back', async () => {
        await setSetting(db, IMPROVEMENT_AUTONOMY_KEY, 'investigate');
        await setSetting(db, IMPROVEMENT_TASK_ATTEMPTS_KEY, 2);
        const issueId = await seedIssue(db);
        for (let attempt = 1; attempt <= 2; attempt += 1) {
          expect(await planTasks(db)).toEqual({ queued: 1 });
          const task = (await claim())!;
          await finishTask(db, task.id, {
            outcome: 'failed',
            leaseToken: task.leaseToken,
            spentMicrousd: 1,
            reason: 'Nothing found.',
          });
        }
        expect(await planTasks(db)).toEqual({ queued: 0 });
        await db.execute(
          `insert into public.improvement_issue_events (issue_id, kind, actor_kind, from_status, to_status)
         values ($1::uuid, 'status_changed', 'engine', 'resolved', 'reopened')`,
          [issueId],
        );
        await db.execute(
          `update public.improvement_issues set status = 'reopened' where id = $1::uuid`,
          [issueId],
        );
        expect(await planTasks(db)).toEqual({ queued: 1 });
        expect(await issueStatus(db, issueId)).toBe('awaiting_investigation');
      });

      it('does not start again what a person cancelled', async () => {
        await setSetting(db, IMPROVEMENT_AUTONOMY_KEY, 'investigate');
        const issueId = await seedIssue(db);
        const taskId = await queue(issueId, 'investigate');
        await db.transaction((tx) => cancelTask(tx, { taskId, actor: ENGINEER }));
        expect(await planTasks(db)).toEqual({ queued: 0 });
      });

      it('keeps the queue short and lets a slow approval hold up nothing else', async () => {
        await setSetting(db, IMPROVEMENT_AUTONOMY_KEY, 'fix');
        await setSetting(db, IMPROVEMENT_OPEN_TASKS_KEY, 1);
        for (let index = 0; index < 4; index += 1) {
          await seedIssue(db, {
            kind: 'security',
            severity: 'critical',
            status: 'ready_for_engineering',
          });
        }
        const plain = await seedIssue(db, { severity: 'low' });
        expect(await planTasks(db)).toEqual({ queued: 3 });
        expect(await planTasks(db)).toEqual({ queued: 2 });
        const task = (await claim())!;
        expect(task.kind).toBe('investigate');
        expect(await issueStatus(db, plain)).toBe('investigating');
      });

      it('ends a queued fix whose problem got its pull request another way, and plans the next', async () => {
        await setSetting(db, IMPROVEMENT_AUTONOMY_KEY, 'fix');
        await setSetting(db, IMPROVEMENT_OPEN_TASKS_KEY, 1);
        const waiting: string[] = [];
        for (let index = 0; index < 3; index += 1) {
          const issueId = await seedIssue(db, { status: 'ready_for_engineering' });
          waiting.push(await queue(issueId, 'fix'));
        }
        await db.execute(`update public.improvement_issues set status = 'awaiting_deployment'`);
        const fresh = await seedIssue(db, {
          status: 'ready_for_engineering',
          severity: 'critical',
        });
        expect(await planTasks(db)).toEqual({ queued: 1 });
        for (const taskId of waiting) {
          expect(await taskRow(db, taskId)).toMatchObject({
            state: 'cancelled',
            failure_reason: 'The problem moved on before the task started.',
          });
        }
        expect(await claim()).not.toBeNull();
        expect(await issueStatus(db, fresh)).toBe('in_progress');
      });

      it('withdraws the question to start a fix that can no longer start, and keeps one that can', async () => {
        const [stuck, kept] = [
          await seedIssue(db, { kind: 'account_billing', status: 'ready_for_engineering' }),
          await seedIssue(db, { kind: 'account_billing', status: 'ready_for_engineering' }),
        ];
        const tasks = [await queue(stuck, 'fix'), await queue(kept, 'fix')];
        await db.execute(
          `update public.improvement_issues set status = 'awaiting_deployment' where id = $1::uuid`,
          [stuck],
        );
        await planTasks(db);
        const approvals = await db.query<{ issue_id: string }>(
          `select issue_id from public.improvement_approvals where state = 'pending'`,
        );
        expect(approvals).toEqual([{ issue_id: kept }]);
        expect((await taskRow(db, tasks[0]!)).state).toBe('cancelled');
        expect((await taskRow(db, tasks[1]!)).state).toBe('queued');
        expect(await issueStatus(db, stuck)).toBe('awaiting_deployment');
      });

      it('does not let problems a person has to read first hide the others', async () => {
        await setSetting(db, IMPROVEMENT_AUTONOMY_KEY, 'investigate');
        await setSetting(db, IMPROVEMENT_OPEN_TASKS_KEY, 1);
        for (let index = 0; index < 16; index += 1) await seedIssue(db, { severity: 'critical' });
        await db.execute('update public.improvement_issues set agents_wait_for_person = true');
        await seedIssue(db, { severity: 'low' });
        expect(await planTasks(db)).toEqual({ queued: 1 });
      });

      it('leaves alone what a person has to read first, whoever asks, until they did', async () => {
        await setSetting(db, IMPROVEMENT_AUTONOMY_KEY, 'fix');
        await setSetting(db, IMPROVEMENT_OPEN_TASKS_KEY, 1);
        const queued = await seedIssue(db);
        await queue(queued, 'investigate');
        const issueId = await seedIssue(db);
        const mark = (wait: boolean) =>
          db.execute('update public.improvement_issues set agents_wait_for_person = $1', [wait]);
        await mark(true);
        expect(await planTasks(db)).toEqual({ queued: 0 });
        expect(await claim()).toBeNull();
        await expect(queue(issueId, 'investigate')).rejects.toThrow(/clear the mark/);
        await mark(false);
        expect(await planTasks(db)).toEqual({ queued: 1 });
        expect(await claim()).not.toBeNull();
      });

      it('ends queued work on a problem that was closed while it waited', async () => {
        const issueId = await seedIssue(db);
        const taskId = await queue(issueId, 'investigate');
        await db.execute(
          `update public.improvement_issues set status = 'not_planned' where id = $1::uuid`,
          [issueId],
        );
        expect(await claim()).toBeNull();
        await planTasks(db);
        expect((await taskRow(db, taskId)).state).toBe('cancelled');
      });
    });
  },
);
