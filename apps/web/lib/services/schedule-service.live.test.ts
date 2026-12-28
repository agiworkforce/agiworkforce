import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

type SecurityAuditModule = typeof import('@/lib/security-audit');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
}));

import { retireOwnedProjectInTransaction } from '@/lib/server/project-deletion';
import {
  ScheduleConflictError,
  claimDueScheduleRuns,
  claimScheduleRunApproval,
  createEventTriggeredScheduleRun,
  createManualScheduleRun,
  processClaimedScheduleRun,
  setScheduleEnabled,
  updateSchedule,
  type ClaimedScheduleRun,
  type ScheduledTaskExecutor,
} from './schedule-service';
import { SCHEDULE_PROJECT_DELETED_MESSAGE, isProjectDeleted } from './schedule-project-release';
import { loadSchedulePreferences } from './schedule-notification-service';

// The claim, run-now and event statements, executed by Postgres over real rows.
// Runs only against a loopback AGI_LIVE_DATABASE_URL at a migrated database
// (CI's test job sets one); every case rolls its transaction back, but for the one that needs
// two connections, which deletes its rows.

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live = isLoopbackDatabase(liveDatabaseUrl);
const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

class RollBack extends Error {}

// The adapter refuses a nested transaction; the service's own runs inside the one rolled back.
function joinTransaction(db: DatabaseAdapter): DatabaseAdapter {
  return {
    query: (sql, params) => db.query(sql, params),
    execute: (sql, params) => db.execute(sql, params),
    transaction: (work) => work(db),
    withUser: () => db,
    withOrg: () => db,
    dispose: async () => undefined,
  };
}

async function inRolledBackTransaction(work: (db: DatabaseAdapter) => Promise<void>) {
  await database!
    .transaction(async (db) => {
      await work(joinTransaction(db));
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

// Older than anything another suite leaves due, so those rows never fill the claim.
const DUE_AT = '2001-01-01T09:00:00.000Z';

async function insertAccount(db: DatabaseAdapter): Promise<string> {
  const userId = `live-schedule-${randomUUID()}`;
  await db.execute(`insert into public.profiles (id, email) values ($1, $2)`, [
    userId,
    `${userId}@example.test`,
  ]);
  return userId;
}

async function insertSchedule(
  db: DatabaseAdapter,
  userId: string,
  overrides: {
    id?: string;
    scheduleType?: 'cron' | 'event' | 'once';
    status?: 'active' | 'paused';
    pausedReason?: string | null;
    projectId?: string;
    executeAt?: string;
  } = {},
): Promise<string> {
  const id = overrides.id ?? randomUUID();
  const status = overrides.status ?? 'active';
  const type = overrides.scheduleType ?? 'cron';
  await db.execute(
    `insert into public.scheduled_tasks
       (id, user_id, name, schedule_type, cron_expression, timezone, action_type, prompt, status,
        paused_reason, is_enabled, next_execution_at, project_id, execute_at)
     values ($1, $2, 'live', $3, $4, 'UTC', 'agent', 'Brief me', $5, $6, $7, $8, $9, $10)`,
    [
      id,
      userId,
      type,
      type === 'cron' ? '0 9 * * *' : null,
      status,
      overrides.pausedReason ?? null,
      status === 'active',
      type === 'event' || status !== 'active' ? null : DUE_AT,
      overrides.projectId ?? null,
      overrides.executeAt ?? null,
    ],
  );
  return id;
}

async function insertRun(
  db: DatabaseAdapter,
  taskId: string,
  run: { status: 'running' | 'awaiting_approval'; secondsLeft: number; source?: string },
): Promise<void> {
  const waiting = run.status === 'awaiting_approval';
  await db.execute(
    `insert into public.scheduled_task_runs
       (task_id, status, trigger_source, scheduled_for, idempotency_key, attempt_count,
        lease_expires_at, approval_checkpoint, approval_request, approval_requested_at,
        approval_expires_at)
     values ($1, $2, $3, now(), $4, 1,
        case when $5 then null else now() + make_interval(secs => $6) end,
        case when $5 then '{}'::jsonb end, case when $5 then '{}'::jsonb end,
        case when $5 then now() end,
        case when $5 then now() + make_interval(secs => $6) end)`,
    [taskId, run.status, run.source ?? 'webhook', `live:${randomUUID()}`, waiting, run.secondsLeft],
  );
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres; every case runs in a transaction it rolls back.
const APPROVAL = {
  checkpoint: {
    sessionId: 'session-1',
    turnId: 'turn-1',
    nextEventSequence: 3,
    completedSteps: 1,
    messages: [{ role: 'system', content: 'Never mention Sam' }],
    pendingToolCalls: [{ id: 'call-1', qualifiedName: 'send_email', args: {}, approvalScopes: [] }],
    route: { provider: 'p', providerModelId: 'm', modelKey: 'k', routeId: 'r' },
    sensitiveContextPresent: false,
  },
  toolCalls: [{ id: 'call-1', name: 'send_email', summary: 'Write to Sam', input: null }],
} as unknown as NonNullable<Awaited<ReturnType<ScheduledTaskExecutor>>['approval']>;

async function insertProject(db: DatabaseAdapter, userId: string) {
  const [project] = await db.query<{ id: string }>(
    `insert into public.user_projects (user_id, name) values ($1, 'live') returning id`,
    [userId],
  );
  const projectId = project!.id;
  return {
    projectId,
    remove: () => retireOwnedProjectInTransaction(db, { projectId, userId, organizationId: null }),
  };
}

async function claimRunOf(db: DatabaseAdapter, taskId: string): Promise<ClaimedScheduleRun> {
  const claims = await claimDueScheduleRuns(db, { limit: 10 });
  return claims.find(({ task }) => task.id === taskId)!;
}

async function askForApproval(
  db: DatabaseAdapter,
  claim: ClaimedScheduleRun,
  meanwhile: () => Promise<unknown> = async () => undefined,
  resume?: Awaited<ReturnType<typeof claimScheduleRunApproval>>['resume'],
) {
  return processClaimedScheduleRun(
    db,
    claim,
    async () => {
      await meanwhile();
      return { text: 'Shall I?', model: 'auto-balanced', approval: APPROVAL };
    },
    { timeoutMs: 5_000, ...(resume ? { resume } : {}) },
  );
}

function approveRun(db: DatabaseAdapter, claim: ClaimedScheduleRun) {
  return claimScheduleRunApproval(db, {
    userId: claim.task.userId,
    taskId: claim.task.id,
    runId: claim.runId,
    approval: { decision: 'approved', toolCallIds: ['call-1'] },
  });
}

async function readRun(db: DatabaseAdapter, runId: string) {
  const [run] = await db.query<{ status: string; error: string | null; saved: boolean }>(
    `select status, error, approval_checkpoint is not null as saved
       from public.scheduled_task_runs where id = $1`,
    [runId],
  );
  return run;
}

async function readTask(db: DatabaseAdapter, taskId: string) {
  const [task] = await db.query(
    `select project_id, status, paused_reason from public.scheduled_tasks where id = $1`,
    [taskId],
  );
  return task;
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; no case leaves a row behind.
describe.skipIf(!live)('schedule statements in Postgres', () => {
  it('gives every person a turn before one person takes the rest of the sweep', async () => {
    await inRolledBackTransaction(async (db) => {
      const busy = await insertAccount(db);
      const other = await insertAccount(db);
      for (let index = 0; index < 50; index += 1) {
        await insertSchedule(db, busy, {
          id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
        });
      }
      const waiting = await insertSchedule(db, other, {
        id: 'ffffffff-ffff-4fff-bfff-ffffffffffff',
      });

      const claims = await claimDueScheduleRuns(db, { limit: 10 });

      expect(claims).toHaveLength(10);
      expect(claims.map((claim) => claim.task.id)).toContain(waiting);
      expect(claims.filter((claim) => claim.task.userId === busy)).toHaveLength(9);
    });
  });

  it('refuses a second run of the same schedule by hand while one is running', async () => {
    await inRolledBackTransaction(async (db) => {
      const userId = await insertAccount(db);
      const taskId = await insertSchedule(db, userId);
      const start = (idempotencyKey: string) =>
        createManualScheduleRun(db, { userId, taskId, idempotencyKey });

      const first = await start('live-first-tap');
      await expect(start('live-second-tap')).rejects.toBeInstanceOf(ScheduleConflictError);
      await expect(start('live-first-tap')).resolves.toMatchObject({
        replay: true,
        run: { id: first.run.id },
      });

      await db.execute(
        `update public.scheduled_task_runs set lease_expires_at = now() - interval '1 second'
          where id = $1`,
        [first.run.id],
      );
      await expect(start('live-third-tap')).resolves.toMatchObject({ replay: false });
    });
  });

  it('starts one run for one event, however often its job is tried', async () => {
    await inRolledBackTransaction(async (db) => {
      const userId = await insertAccount(db);
      const taskId = await insertSchedule(db, userId, { scheduleType: 'event' });
      const eventId = randomUUID();

      const first = await createEventTriggeredScheduleRun(db, { userId, taskId, eventId });
      const again = await createEventTriggeredScheduleRun(db, { userId, taskId, eventId });
      const next = await createEventTriggeredScheduleRun(db, {
        userId,
        taskId,
        eventId: randomUUID(),
      });

      expect(again).toMatchObject({ replay: true, run: { id: first.run.id } });
      expect(next.replay).toBe(false);
    });
  });

  it('keeps starting runs for new events while an earlier run waits for approval', async () => {
    await inRolledBackTransaction(async (db) => {
      const userId = await insertAccount(db);
      const taskId = await insertSchedule(db, userId, {
        scheduleType: 'event',
        status: 'paused',
        pausedReason: 'approval_required',
      });
      await insertRun(db, taskId, { status: 'awaiting_approval', secondsLeft: 3_600 });

      await expect(
        createEventTriggeredScheduleRun(db, { userId, taskId, eventId: randomUUID() }),
      ).resolves.toMatchObject({ replay: false, run: { status: 'running' } });
      await expect(
        createManualScheduleRun(db, { userId, taskId, idempotencyKey: 'live-by-hand' }),
      ).rejects.toBeInstanceOf(ScheduleConflictError);
    });
  });

  it.each([
    ['the person paused it', null, 3_600],
    ['its credit cap paused it', 'credit_cap_reached', 3_600],
    ['the approval ran out unanswered', 'approval_required', -1],
  ])('refuses an event when %s', async (_case, pausedReason, secondsLeft) => {
    await inRolledBackTransaction(async (db) => {
      const userId = await insertAccount(db);
      const taskId = await insertSchedule(db, userId, {
        scheduleType: 'event',
        status: 'paused',
        pausedReason,
      });
      await insertRun(db, taskId, { status: 'awaiting_approval', secondsLeft });

      await expect(
        createEventTriggeredScheduleRun(db, { userId, taskId, eventId: randomUUID() }),
      ).rejects.toBeInstanceOf(ScheduleConflictError);
    });
  });

  it.each([
    ['deleted', 'deleted_at = now()'],
    ['archived', 'archived = true'],
  ])(
    'refuses an event once its chat is %s, even while a run waits for approval',
    async (_case, removal) => {
      await inRolledBackTransaction(async (db) => {
        const userId = await insertAccount(db);
        const [chat] = await db.query<{ id: string }>(
          `insert into public.web_conversations (user_id, title, activated_at)
           values ($1, 'live', now()) returning id`,
          [userId],
        );
        const taskId = await insertSchedule(db, userId, {
          scheduleType: 'event',
          status: 'paused',
          pausedReason: 'approval_required',
        });
        await db.execute(
          `update public.scheduled_tasks set answer_conversation_id = $2 where id = $1`,
          [taskId, chat!.id],
        );
        await insertRun(db, taskId, { status: 'awaiting_approval', secondsLeft: 3_600 });

        await db.execute(`update public.web_conversations set ${removal} where id = $1`, [
          chat!.id,
        ]);

        await expect(
          createEventTriggeredScheduleRun(db, { userId, taskId, eventId: randomUUID() }),
        ).rejects.toBeInstanceOf(ScheduleConflictError);
        const [task] = await db.query(
          `select status, is_enabled, paused_reason from public.scheduled_tasks where id = $1`,
          [taskId],
        );
        expect(task).toEqual({
          status: 'paused',
          is_enabled: false,
          paused_reason: 'chat_removed',
        });
      });
    },
  );

  it('tells the approval notice that events start runs only while a trigger is on', async () => {
    await inRolledBackTransaction(async (db) => {
      const userId = await insertAccount(db);
      const taskId = await insertSchedule(db, userId);
      const read = async () =>
        (await loadSchedulePreferences(db, userId, { taskId, status: 'awaiting_approval' }))
          .startsOnEvents;

      expect(await read()).toBe(false);
      await db.execute(
        `insert into public.event_triggers (user_id, task_id, name, source, event_types)
         values ($1, $2, 'live', 'google_calendar', array['event.created'])`,
        [userId, taskId],
      );
      expect(await read()).toBe(true);
      await db.execute(`update public.event_triggers set is_enabled = false where task_id = $1`, [
        taskId,
      ]);
      expect(await read()).toBe(false);
    });
  });

  it('refuses one event past the plan allowance, tells once, and stops the rest', async () => {
    await inRolledBackTransaction(async (db) => {
      const userId = await insertAccount(db);
      const taskId = await insertSchedule(db, userId, {
        scheduleType: 'event',
        status: 'paused',
        pausedReason: 'approval_required',
      });
      await insertRun(db, taskId, { status: 'awaiting_approval', secondsLeft: 3_600 });
      const start = () =>
        createEventTriggeredScheduleRun(db, { userId, taskId, eventId: randomUUID() });

      const { claim } = await start();
      const run = await processClaimedScheduleRun(
        db,
        claim,
        async () => ({
          text: 'Skipped',
          model: 'auto',
          cancellation: {
            reason: 'plan_schedule_limit',
            code: 'schedule_limit_reached',
            message: 'Past the plan allowance',
          },
        }),
        { timeoutMs: 5_000 },
      );

      expect(run.status).toBe('cancelled');
      await expect(start()).rejects.toBeInstanceOf(ScheduleConflictError);
      await expect(
        db.query(`select id from public.background_jobs where user_id = $1`, [userId]),
      ).resolves.toHaveLength(1);
    });
  });

  it('ends the run of a task whose project was deleted before it calls a model, and pauses the task', async () => {
    await inRolledBackTransaction(async (db) => {
      const userId = await insertAccount(db);
      const [project] = await db.query<{ id: string }>(
        `insert into public.user_projects (user_id, name, deleted_at)
         values ($1, 'live', now()) returning id`,
        [userId],
      );
      const taskId = await insertSchedule(db, userId, { projectId: project!.id });
      const claims = await claimDueScheduleRuns(db, { limit: 10 });
      const claim = claims.find(({ task }) => task.id === taskId)!;
      const execute = vi.fn();

      const run = await processClaimedScheduleRun(db, claim, execute, { timeoutMs: 5_000 });

      expect(execute).not.toHaveBeenCalled();
      expect(run).toMatchObject({ status: 'cancelled', error: SCHEDULE_PROJECT_DELETED_MESSAGE });
      const [task] = await db.query(
        `select project_id, status, is_enabled, next_execution_at, execution_count
           from public.scheduled_tasks where id = $1`,
        [taskId],
      );
      expect(task).toEqual({
        project_id: null,
        status: 'paused',
        is_enabled: false,
        next_execution_at: null,
        execution_count: 0,
      });
    });
  });

  it.each([
    ['is deleted while the run waits', false],
    ['was deleted before the run began to wait', true],
  ])('ends a run that asks for approval when its project %s', async (_case, before) => {
    await inRolledBackTransaction(async (db) => {
      const userId = await insertAccount(db);
      const project = await insertProject(db, userId);
      const taskId = await insertSchedule(db, userId, { projectId: project.projectId });
      const claims = await claimDueScheduleRuns(db, { limit: 10 });
      const claim = claims.find(({ task }) => task.id === taskId)!;

      await processClaimedScheduleRun(
        db,
        claim,
        async () => {
          if (before) await project.remove();
          return { text: 'Shall I?', model: 'auto-balanced', approval: APPROVAL };
        },
        { timeoutMs: 5_000 },
      );
      if (!before) await project.remove();

      const [run] = await db.query(
        `select status, error, completed_at is not null as ended, approval_checkpoint,
                approval_request, approval_requested_at, approval_expires_at, lease_expires_at
           from public.scheduled_task_runs where id = $1`,
        [claim.runId],
      );
      expect(run).toEqual({
        status: 'cancelled',
        error: SCHEDULE_PROJECT_DELETED_MESSAGE,
        ended: true,
        approval_checkpoint: null,
        approval_request: null,
        approval_requested_at: null,
        approval_expires_at: null,
        lease_expires_at: null,
      });
      const [task] = await db.query(
        `select project_id, status, paused_reason, is_enabled, next_execution_at
           from public.scheduled_tasks where id = $1`,
        [taskId],
      );
      expect(task).toEqual({
        project_id: null,
        status: 'paused',
        paused_reason: null,
        is_enabled: false,
        next_execution_at: null,
      });
      await expect(
        claimScheduleRunApproval(db, {
          userId,
          taskId,
          runId: claim.runId,
          approval: { decision: 'approved', toolCallIds: ['call-1'] },
        }),
      ).rejects.toThrow(new ScheduleConflictError(SCHEDULE_PROJECT_DELETED_MESSAGE));
    });
  });

  it('leaves a run waiting when another project of the account is deleted', async () => {
    await inRolledBackTransaction(async (db) => {
      const userId = await insertAccount(db);
      const [kept, deleted] = [await insertProject(db, userId), await insertProject(db, userId)];
      const taskId = await insertSchedule(db, userId, { projectId: kept.projectId });
      const claims = await claimDueScheduleRuns(db, { limit: 10 });
      const claim = claims.find(({ task }) => task.id === taskId)!;
      await processClaimedScheduleRun(
        db,
        claim,
        async () => ({ text: 'Shall I?', model: 'auto-balanced', approval: APPROVAL }),
        { timeoutMs: 5_000 },
      );
      await deleted.remove();

      await expect(
        claimScheduleRunApproval(db, {
          userId,
          taskId,
          runId: claim.runId,
          approval: { decision: 'approved', toolCallIds: ['call-1'] },
        }),
      ).resolves.toMatchObject({ claim: { task: { projectId: kept.projectId } } });
    });
  });

  describe('when the task was moved off the project its run started in', () => {
    interface Moved {
      db: DatabaseAdapter;
      claim: ClaimedScheduleRun;
      move: () => Promise<unknown>;
      remove: () => Promise<unknown>;
    }

    const PAUSED_BY_THE_WAIT =
      'The project this run started in was deleted, so the run ended. The task is paused. Resume it to run it again.';

    it.each<[string, boolean, (moved: Moved) => Promise<unknown>]>([
      [
        'to no project while the run waits',
        false,
        async ({ db, claim, move, remove }) => {
          await askForApproval(db, claim);
          await move();
          await remove();
        },
      ],
      [
        'to another project while the run waits',
        true,
        async ({ db, claim, move, remove }) => {
          await askForApproval(db, claim);
          await move();
          await remove();
        },
      ],
      [
        'before the run asks',
        true,
        async ({ db, claim, move, remove }) => {
          await askForApproval(db, claim, move);
          await remove();
        },
      ],
      [
        'before the run asks a second time',
        true,
        async ({ db, claim, move, remove }) => {
          await askForApproval(db, claim);
          await move();
          const approved = await approveRun(db, claim);
          await askForApproval(db, approved.claim, undefined, approved.resume);
          await remove();
        },
      ],
    ])('ends the run with that project: %s', async (_case, toAnother, order) => {
      await inRolledBackTransaction(async (db) => {
        const userId = await insertAccount(db);
        const project = await insertProject(db, userId);
        const target = toAnother ? (await insertProject(db, userId)).projectId : null;
        const taskId = await insertSchedule(db, userId, { projectId: project.projectId });
        const claim = await claimRunOf(db, taskId);

        await order({
          db,
          claim,
          move: () =>
            updateSchedule(db, userId, taskId, { projectId: target }, { planTier: 'max' }),
          remove: project.remove,
        });

        expect(await readRun(db, claim.runId)).toEqual({
          status: 'cancelled',
          error: PAUSED_BY_THE_WAIT,
          saved: false,
        });
        expect(await readTask(db, taskId)).toEqual({
          project_id: target,
          status: 'paused',
          paused_reason: null,
        });
        await expect(approveRun(db, claim)).rejects.toThrow(
          new ScheduleConflictError(PAUSED_BY_THE_WAIT),
        );
      });
    });

    it.each([
      ['its first question', false],
      ['a later question', true],
    ])(
      'ends a run that comes to %s after the deletion, and leaves its task on',
      async (_case, later) => {
        await inRolledBackTransaction(async (db) => {
          const userId = await insertAccount(db);
          const [project, other] = [
            await insertProject(db, userId),
            await insertProject(db, userId),
          ];
          const taskId = await insertSchedule(db, userId, { projectId: project.projectId });
          const claim = await claimRunOf(db, taskId);
          const move = () =>
            updateSchedule(db, userId, taskId, { projectId: other.projectId }, { planTier: 'max' });

          if (later) {
            await askForApproval(db, claim);
            await move();
            const approved = await approveRun(db, claim);
            await askForApproval(db, approved.claim, project.remove, approved.resume);
          } else {
            await askForApproval(db, claim, async () => {
              await move();
              await project.remove();
            });
          }

          expect(await readRun(db, claim.runId)).toEqual({
            status: 'cancelled',
            error: 'The project this run started in was deleted, so the run ended.',
            saved: false,
          });
          expect(await readTask(db, taskId)).toEqual({
            project_id: other.projectId,
            status: 'active',
            paused_reason: null,
          });
        });
      },
    );

    it('ends an approved run whose project was deleted before it went on', async () => {
      await inRolledBackTransaction(async (db) => {
        const userId = await insertAccount(db);
        const project = await insertProject(db, userId);
        const taskId = await insertSchedule(db, userId, { projectId: project.projectId });
        const claim = await claimRunOf(db, taskId);
        await askForApproval(db, claim);
        await updateSchedule(db, userId, taskId, { projectId: null }, { planTier: 'max' });
        const approved = await approveRun(db, claim);
        await project.remove();
        const execute = vi.fn();

        const run = await processClaimedScheduleRun(db, approved.claim, execute, {
          timeoutMs: 5_000,
          resume: approved.resume,
        });

        expect(execute).not.toHaveBeenCalled();
        expect(run.status).toBe('cancelled');
      });
    });

    it('lets the run go on when the project the task moved to is the one deleted', async () => {
      await inRolledBackTransaction(async (db) => {
        const userId = await insertAccount(db);
        const [started, later] = [await insertProject(db, userId), await insertProject(db, userId)];
        const taskId = await insertSchedule(db, userId, { projectId: started.projectId });
        const claim = await claimRunOf(db, taskId);
        await askForApproval(db, claim);
        await updateSchedule(
          db,
          userId,
          taskId,
          { projectId: later.projectId },
          { planTier: 'max' },
        );
        await later.remove();

        expect(await readRun(db, claim.runId)).toMatchObject({
          status: 'awaiting_approval',
          saved: true,
        });
        const approved = await approveRun(db, claim);
        const run = await processClaimedScheduleRun(
          db,
          approved.claim,
          async () => ({ text: 'Done', model: 'auto-balanced' }),
          { timeoutMs: 5_000, resume: approved.resume },
        );
        expect(run.status).toBe('success');
      });
    });
  });

  it('tells a run that its project is gone when the project was removed for good', async () => {
    await inRolledBackTransaction(async (db) => {
      const userId = await insertAccount(db);
      const { projectId } = await insertProject(db, userId);
      const project = { projectId, userId, organizationId: null };
      expect(await isProjectDeleted(db, project)).toBe(false);

      await db.execute(`delete from public.user_projects where id = $1`, [projectId]);

      expect(await isProjectDeleted(db, project)).toBe(true);
    });
  });

  it('waits for a deletion that is under way before a run is told its project is there', async () => {
    const userId = await insertAccount(database!);
    try {
      const { projectId } = await insertProject(database!, userId);
      const { deleted, answeredEarly } = await database!.transaction(async (db) => {
        await retireOwnedProjectInTransaction(db, { projectId, userId, organizationId: null });
        const asked = isProjectDeleted(database!, { projectId, userId, organizationId: null });
        const early = await Promise.race([
          asked.then(() => true),
          new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 200)),
        ]);
        return { deleted: { asked }, answeredEarly: early };
      });
      expect(answeredEarly).toBe(false);
      await expect(deleted.asked).resolves.toBe(true);
    } finally {
      await database!.execute(`delete from public.user_projects where user_id = $1`, [userId]);
      await database!.execute(`delete from public.profiles where id = $1`, [userId]);
    }
  });

  it('ends a waiting run saved before runs kept their project by the project of its task', async () => {
    await inRolledBackTransaction(async (db) => {
      const userId = await insertAccount(db);
      const project = await insertProject(db, userId);
      const taskId = await insertSchedule(db, userId, { projectId: project.projectId });
      const claim = await claimRunOf(db, taskId);
      await askForApproval(db, claim);
      await db.execute(
        `update public.scheduled_task_runs
            set approval_checkpoint = approval_checkpoint - 'startedInProjectId' where id = $1`,
        [claim.runId],
      );
      await project.remove();

      expect(await readRun(db, claim.runId)).toEqual({
        status: 'cancelled',
        error: SCHEDULE_PROJECT_DELETED_MESSAGE,
        saved: false,
      });
    });
  });

  it('tells the owner of a one-time task what turns it back on once its time has passed', async () => {
    await inRolledBackTransaction(async (db) => {
      const userId = await insertAccount(db);
      const project = await insertProject(db, userId);
      const taskId = await insertSchedule(db, userId, {
        scheduleType: 'once',
        executeAt: DUE_AT,
        projectId: project.projectId,
      });
      const claim = await claimRunOf(db, taskId);
      await askForApproval(db, { ...claim, dueAt: new Date().toISOString() });
      await project.remove();

      expect(await readRun(db, claim.runId)).toMatchObject({
        status: 'cancelled',
        error:
          'The project of this task was deleted, so the task is paused. If its time has passed, edit it to give it a new time. Then resume it to run it without the project.',
      });
      const resume = () => setScheduleEnabled(db, userId, taskId, true, { planTier: 'max' });
      await expect(resume()).rejects.toThrow('One-time schedule must be in the future');
      await expect(
        createManualScheduleRun(db, { userId, taskId, idempotencyKey: 'live-run-now' }),
      ).rejects.toThrow('Schedule is disabled or paused');
      const inAnHour = new Date(Date.now() + 3_600_000).toISOString();
      await updateSchedule(db, userId, taskId, { scheduledAt: inAnHour }, { planTier: 'max' });
      await expect(resume()).resolves.toMatchObject({
        status: 'active',
        projectId: null,
        nextExecutionAt: inAnHour,
      });
    });
  });
});
