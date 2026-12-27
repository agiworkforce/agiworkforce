import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { MANAGED_CLOUD_SCHEDULE_MAX_CREDIT_CAP } from '@agiworkforce/cloud-contracts';
import {
  formatCredits,
  getModelsForTierAndSurface,
  BILLING_PLAN_PRODUCT_LIMITS,
  getPlanMaxScheduledTasks,
  microusdFromCredits,
} from '@agiworkforce/types';

type ClaimedUserScopeDbModule = typeof import('@/lib/server/claimed-user-scope-db');
type ScheduleRunChatModule = typeof import('./schedule-run-chat');

vi.mock('@/lib/server/claimed-user-scope-db', async (importOriginal) => ({
  ...(await importOriginal<ClaimedUserScopeDbModule>()),
  createClaimedUserScopedDb: vi.fn((db: DatabaseAdapter) => db),
}));
vi.mock('./schedule-run-chat', async (importOriginal) => ({
  ...(await importOriginal<ScheduleRunChatModule>()),
  writeScheduleRunIntoChat: vi.fn(async () => null),
}));

import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { ACCOUNT_STATUSES, accountAccessDecision } from '@/lib/auth/account-status';
import { UNATTENDED_RUN_DENIED_STATUSES } from '@/lib/auth/account-lifecycle';

import {
  ScheduleConflictError,
  ScheduleLimitError,
  ScheduleNotFoundError,
  ScheduleValidationError,
  claimDueScheduleRuns,
  claimScheduleRunApproval,
  assertScheduleQuota,
  countSchedules,
  createSchedule as createScheduleWithPlan,
  createManualScheduleRun,
  deleteSchedule,
  finalizeScheduleRun,
  getSchedule,
  lockScheduleAllowance,
  MAX_STORED_SCHEDULES_PER_USER,
  listRecentScheduleRuns,
  listSchedules,
  listScheduleRuns,
  mapScheduleTask,
  mapScheduleRun,
  processClaimedScheduleRun,
  processDueScheduleRuns,
  setScheduleEnabled,
  updateSchedule as updateScheduleWithPlan,
  type ClaimedScheduleRun,
  type ScheduleInput,
  type ScheduledExecutionResult,
  type ScheduledTaskExecutor,
} from './schedule-service';
import { scheduleHoldsPlanPlaceSql } from './schedule-service-plan-allowance';
import { MEMBERSHIP_STATUSES_THAT_MAY_ACT } from '@/lib/server/workspace-scope';

/** A plan with a published schedule allowance, and the contract plan that has none. */
const CEILINGED_PLAN = 'premium';
const UNCEILINGED_PLAN = 'enterprise';

function createSchedule(
  db: DatabaseAdapter,
  userId: string,
  input: ScheduleInput,
  options: { now?: Date } = {},
) {
  return createScheduleWithPlan(db, userId, input, { planTier: 'max', ...options });
}

function updateSchedule(
  db: DatabaseAdapter,
  userId: string,
  taskId: string,
  patch: Partial<ScheduleInput>,
  options: { now?: Date } = {},
) {
  return updateScheduleWithPlan(db, userId, taskId, patch, { planTier: 'max', ...options });
}

const CREDITS_USED_READ = 'and scheduled_task_id = $2';

type QueryFn = (sql: string, params?: unknown[]) => unknown;

function database(
  query: QueryFn,
  execute: ReturnType<typeof vi.fn> = vi.fn(),
  creditsUsed: QueryFn = vi.fn(async () => [{ used: 0 }]),
): DatabaseAdapter {
  return {
    query: (sql: string, params?: unknown[]) =>
      sql.includes(CREDITS_USED_READ) ? creditsUsed(sql, params) : query(sql, params),
    execute,
    transaction: vi.fn(async (callback: (db: DatabaseAdapter) => Promise<unknown>) =>
      callback(database(query, execute, creditsUsed)),
    ),
    withUser: vi.fn(),
    dispose: vi.fn(),
  } as unknown as DatabaseAdapter;
}

const claim: ClaimedScheduleRun = {
  runId: 'run-1',
  scheduledFor: '2026-07-15T12:00:00.000Z',
  scope: {
    userId: 'user-1',
    organizationId: '11111111-1111-4111-8111-111111111111',
  },
  task: {
    id: 'task-1',
    userId: 'user-1',
    name: 'Daily briefing',
    description: null,
    scheduleType: 'cron',
    cronExpression: '0 12 * * *',
    executeAt: null,
    intervalMs: null,
    timezone: 'UTC',
    isEnabled: true,
    expiresAt: null,
    maxExecutions: null,
    executionCount: 1,
    actionType: 'agent',
    actionConfig: null,
    prompt: 'Brief me',
    model: 'auto-balanced',
    status: 'active',
    lastExecutedAt: '2026-07-15T12:00:00.000Z',
    nextExecutionAt: null,
    lastError: null,
    metadata: null,
    createdAt: '2026-07-01T00:00:00.000Z',
    updatedAt: '2026-07-15T12:00:00.000Z',
  },
};

const freeScheduleModelIds = new Set(
  getModelsForTierAndSurface('free', 'web/cloud-chat', {
    modelTypes: ['chat', 'code', 'reasoning', 'multimodal'],
  }).map((model) => model.id),
);
const maxOnlyScheduleModel = getModelsForTierAndSurface('max', 'web/cloud-chat', {
  modelTypes: ['chat', 'code', 'reasoning', 'multimodal'],
}).find((model) => !freeScheduleModelIds.has(model.id));

const taskRow = {
  id: 'task-1',
  user_id: 'user-1',
  organization_id: '11111111-1111-4111-8111-111111111111',
  project_id: null,
  name: 'Daily briefing',
  description: null,
  schedule_type: 'cron',
  cron_expression: '0 12 * * *',
  execute_at: null,
  interval_ms: null,
  timezone: 'UTC',
  is_enabled: true,
  expires_at: null,
  max_executions: null,
  execution_count: 1,
  action_type: 'agent',
  action_config: null,
  prompt: 'Brief me',
  model: 'auto-balanced',
  status: 'active',
  last_executed_at: '2026-07-15T12:00:00.000Z',
  next_execution_at: null,
  last_error: null,
  metadata: null,
  created_at: '2026-07-01T00:00:00.000Z',
  updated_at: '2026-07-15T12:00:00.000Z',
};

function runRow(status: 'success' | 'failed' | 'timeout' | 'cancelled', error: string = status) {
  return {
    id: 'run-1',
    task_id: 'task-1',
    status,
    trigger_source: 'schedule',
    scheduled_for: '2026-07-15T12:00:00.000Z',
    started_at: '2026-07-15T12:00:00.000Z',
    completed_at: '2026-07-15T12:00:02.000Z',
    duration_ms: 2000,
    result: status === 'success' ? { text: 'Done' } : null,
    error: status === 'success' ? null : error,
    idempotency_key: 'schedule:2026-07-15T12:00:00.000Z',
    lease_expires_at: null,
    attempt_count: 1,
  };
}

afterEach(() => vi.useRealTimers());

describe('schedule service persistence', () => {
  it('returns string timestamps when the database driver returns Date objects', () => {
    const instant = '2026-07-15T12:00:00.000Z';
    const date = new Date(instant);
    const task = mapScheduleTask({
      ...taskRow,
      execute_at: date,
      expires_at: date,
      last_executed_at: date,
      next_execution_at: date,
      created_at: date,
      updated_at: date,
    });
    for (const field of [
      'executeAt',
      'expiresAt',
      'lastExecutedAt',
      'nextExecutionAt',
      'createdAt',
      'updatedAt',
    ] as const)
      expect(task[field]).toBe(instant);
    const run = mapScheduleRun({
      ...runRow('success'),
      scheduled_for: date,
      started_at: date,
      completed_at: date,
      lease_expires_at: date,
    });
    for (const field of ['scheduledFor', 'startedAt', 'completedAt', 'leaseExpiresAt'] as const)
      expect(run[field]).toBe(instant);
  });

  it('shows a run stored with the model reasoning as its answer alone', () => {
    const run = mapScheduleRun({
      ...runRow('success'),
      result: {
        text: '<thinking>**Creating a haiku** I need to write a haiku.</thinking>\n\nPetals on the wind',
        toolsUsed: [],
      },
    });

    expect(run.output).toBe('Petals on the wind');
    expect(run.result).toEqual({ text: 'Petals on the wind', toolsUsed: [] });
  });

  it('edits one-time schedule preferences without replacing driver Date timestamps', async () => {
    const stored = {
      ...taskRow,
      schedule_type: 'once',
      cron_expression: null,
      execute_at: new Date('2026-07-15T12:00:00.000Z'),
      expires_at: new Date('2026-07-16T12:00:00.000Z'),
      next_execution_at: new Date('2026-07-15T12:00:00.000Z'),
      metadata: { productRecurrence: 'once' },
    };
    const query = vi.fn().mockResolvedValueOnce([stored]).mockResolvedValueOnce([stored]);
    const result = await updateSchedule(
      database(query),
      'user-1',
      'task-1',
      {
        notificationSettings: {
          onSuccess: false,
          onFailure: false,
          onApproval: false,
          push: false,
          email: false,
        },
      },
      { now: new Date('2026-07-15T11:00:00.000Z') },
    );
    expect(result.executeAt).toBe('2026-07-15T12:00:00.000Z');
    expect(result.nextExecutionAt).toBe('2026-07-15T12:00:00.000Z');
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('persists strict per-routine settings in existing metadata and exposes them on read', async () => {
    const notificationSettings = {
      onSuccess: false,
      onFailure: true,
      onApproval: true,
      push: false,
      email: true,
    };
    const query = vi.fn().mockResolvedValue([{ ...taskRow, metadata: { notificationSettings } }]);
    const created = await createSchedule(
      database(query),
      'user-1',
      {
        name: 'Daily briefing',
        prompt: 'Brief me',
        recurrence: 'daily',
        timeOfDay: '12:00',
        timezone: 'UTC',
        notificationSettings,
      },
      { now: new Date('2026-07-15T11:00:00.000Z') },
    );
    expect(created.notificationSettings).toEqual(notificationSettings);
    const params = query.mock.calls[0]?.[1] as unknown[];
    const metadata = params
      .map((value) => {
        if (typeof value !== 'string' || !value.startsWith('{')) return null;
        try {
          return JSON.parse(value);
        } catch {
          return null;
        }
      })
      .find((value) => value?.notificationSettings);
    expect(metadata.notificationSettings).toEqual(notificationSettings);
  });

  it.each([{ push: 'yes' }, { slack: true }, { email: 1 }])(
    'rejects malformed or unsupported routine notification channels before persistence: %j',
    async (notificationSettings) => {
      const query = vi.fn();
      await expect(
        createSchedule(
          database(query),
          'user-1',
          {
            name: 'Daily briefing',
            prompt: 'Brief me',
            recurrence: 'daily',
            timeOfDay: '12:00',
            timezone: 'UTC',
            notificationSettings,
          },
          { now: new Date('2026-07-15T11:00:00.000Z') },
        ),
      ).rejects.toBeInstanceOf(ScheduleValidationError);
      expect(query).not.toHaveBeenCalled();
    },
  );

  it('counts an account quota across workspaces with an explicit owner predicate', async () => {
    const query = vi.fn().mockResolvedValue([{ count: '7' }]);

    await expect(countSchedules(database(query), 'user-1')).resolves.toBe(7);

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('where user_id = $1');
    expect(sql).not.toContain('organization_id');
    expect(params).toEqual(['user-1', null]);
  });

  // WEB-INACTIVE-SCHEDULES-COUNT-TOWARD-CAP-01: only schedules that will run
  // hold a place in the plan, by the predicate the run-time check shares.
  it('counts only the schedules that will run toward the plan', async () => {
    const query = vi.fn().mockResolvedValue([{ count: '2' }]);

    await countSchedules(database(query), 'user-1');

    const sql = String(query.mock.calls[0]?.[0]).replace(/\s+/g, ' ');
    expect(scheduleHoldsPlanPlaceSql()).toBe(
      "(status = 'active' or (status = 'paused' and paused_reason = 'approval_required'))",
    );
    expect(sql).toContain(`count(*) filter (where ${scheduleHoldsPlanPlaceSql()})::text as count`);
  });

  it('leaves completed and expired schedules out of the plan count', async () => {
    const query = vi.fn().mockResolvedValue([{ count: '0' }]);

    await countSchedules(database(query), 'user-1');

    const [sql] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/status not in \('completed', 'expired'\)/);
  });

  it('lists only the owner schedules with bounded pagination', async () => {
    const query = vi.fn().mockResolvedValue([taskRow]);

    const schedules = await listSchedules(database(query), 'user-1', { limit: 500, offset: -2 });

    expect(schedules).toHaveLength(1);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/where user_id = \$1/i);
    expect(params).toEqual(['user-1', 100, 0]);
  });

  it('filters the owner schedule list to one project when scoped', async () => {
    const query = vi.fn().mockResolvedValue([{ ...taskRow, project_id: 'project-1' }]);

    const schedules = await listSchedules(database(query), 'user-1', {
      limit: 50,
      offset: 0,
      projectId: 'project-1',
    });

    expect(schedules).toEqual([expect.objectContaining({ projectId: 'project-1' })]);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/where user_id = \$1 and project_id = \$2/i);
    expect(params).toEqual(['user-1', 'project-1', 50, 0]);
  });

  it('filters the owner schedule list to one agent for its Upcoming tab', async () => {
    const agentId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const query = vi.fn().mockResolvedValue([{ ...taskRow, agent_id: agentId }]);

    const schedules = await listSchedules(database(query), 'user-1', {
      limit: 50,
      offset: 0,
      agentId,
    });

    expect(schedules).toEqual([expect.objectContaining({ agentId })]);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/where user_id = \$1 and agent_id = \$2/i);
    expect(params).toEqual(['user-1', agentId, 50, 0]);
  });

  it('filters by project and agent together', async () => {
    const query = vi.fn().mockResolvedValue([]);

    await listSchedules(database(query), 'user-1', {
      limit: 50,
      offset: 0,
      projectId: 'project-1',
      agentId: 'agent-1',
    });

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/project_id = \$2 and agent_id = \$3/i);
    expect(params).toEqual(['user-1', 'project-1', 'agent-1', 50, 0]);
  });

  it('gets a schedule through an object-level owner predicate', async () => {
    const query = vi.fn().mockResolvedValue([taskRow]);

    await expect(getSchedule(database(query), 'user-1', 'task-1')).resolves.toMatchObject({
      id: 'task-1',
      userId: 'user-1',
    });
    expect(query.mock.calls[0]?.[1]).toEqual(['task-1', 'user-1']);
  });

  it('creates against the canonical 0009 columns and computes next_execution_at', async () => {
    const query = vi.fn().mockResolvedValue([taskRow]);

    await createSchedule(
      database(query),
      'user-1',
      {
        name: 'Daily briefing',
        prompt: 'Brief me',
        model: 'auto-balanced',
        recurrence: 'daily',
        timeOfDay: '12:00',
        timezone: 'UTC',
        isActive: true,
      },
      { now: new Date('2026-07-15T11:00:00.000Z') },
    );

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/schedule_type/i);
    expect(sql).toMatch(/next_execution_at/i);
    expect(sql).not.toMatch(/\brecurrence\b|time_of_day|is_active|next_run_at/i);
    expect(params).toContain('0 12 * * *');
    expect(params).toContain('2026-07-15T12:00:00.000Z');
  });

  it('rejects a manual model that managed scheduling cannot run for the current plan', async () => {
    expect(maxOnlyScheduleModel).toBeDefined();
    const query = vi.fn();

    await expect(
      createScheduleWithPlan(
        database(query),
        'user-1',
        {
          name: 'Daily briefing',
          prompt: 'Brief me',
          model: maxOnlyScheduleModel!.id,
          recurrence: 'daily',
          timeOfDay: '12:00',
          timezone: 'UTC',
        },
        { planTier: 'free', now: new Date('2026-07-15T11:00:00.000Z') },
      ),
    ).rejects.toThrow(/not available for Managed Cloud schedules on the current plan/);
    expect(query).not.toHaveBeenCalled();
  });

  it('verifies project ownership before persisting a project-scoped schedule', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'project-1' }])
      .mockResolvedValueOnce([{ ...taskRow, project_id: 'project-1' }]);

    const schedule = await createSchedule(
      database(query),
      'user-1',
      {
        name: 'Daily briefing',
        prompt: 'Brief me',
        model: 'auto-balanced',
        recurrence: 'daily',
        timeOfDay: '12:00',
        timezone: 'UTC',
        isActive: true,
        projectId: 'project-1',
      },
      { now: new Date('2026-07-15T11:00:00.000Z') },
    );

    expect(schedule.projectId).toBe('project-1');
    const [ownershipSql, ownershipParams] = query.mock.calls[0] as [string, unknown[]];
    expect(ownershipSql).toMatch(/user_projects/i);
    expect(ownershipParams).toEqual(['project-1', 'user-1']);
    const [insertSql, insertParams] = query.mock.calls[1] as [string, unknown[]];
    expect(insertSql).toMatch(/project_id/i);
    expect(insertParams).toContain('project-1');
  });

  it('rejects a schedule scoped to a project the account does not own', async () => {
    const query = vi.fn().mockResolvedValueOnce([]);

    await expect(
      createSchedule(database(query), 'user-1', {
        name: 'Daily briefing',
        prompt: 'Brief me',
        model: 'auto-balanced',
        recurrence: 'daily',
        timeOfDay: '12:00',
        timezone: 'UTC',
        isActive: true,
        projectId: 'someone-elses-project',
      }),
    ).rejects.toBeInstanceOf(ScheduleValidationError);
    expect(query).toHaveBeenCalledOnce();
  });

  it('rejects invalid timezone and cron input before persistence', async () => {
    const query = vi.fn();
    const db = database(query);
    await expect(
      createSchedule(db, 'user-1', {
        name: 'Bad cron',
        prompt: 'Brief me',
        model: 'auto-balanced',
        recurrence: 'custom',
        cronExpression: '60 * * * *',
        timezone: 'America/Not_Real',
        isActive: true,
      }),
    ).rejects.toBeInstanceOf(ScheduleValidationError);
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects unknown request fields instead of silently accepting a typo', async () => {
    const query = vi.fn();
    await expect(
      createSchedule(database(query), 'user-1', {
        name: 'Typo',
        prompt: 'Do it',
        recurrence: 'daily',
        timeOfDay: '12:00',
        timezone: 'UTC',
        is_active: true,
      } as unknown as Parameters<typeof createSchedule>[2]),
    ).rejects.toThrow(/unknown.*is_active/i);
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects unknown recurrence values and non-string timestamps explicitly', async () => {
    const query = vi.fn();
    const base = {
      name: 'Invalid schedule',
      prompt: 'Do it',
      timezone: 'UTC',
    };

    await expect(
      createSchedule(database(query), 'user-1', {
        ...base,
        recurrence: 'fortnightly',
      } as unknown as Parameters<typeof createSchedule>[2]),
    ).rejects.toThrow(/recurrence/i);
    await expect(
      createSchedule(database(query), 'user-1', {
        ...base,
        recurrence: 'once',
        scheduledAt: 1_784_120_400_000,
      } as unknown as Parameters<typeof createSchedule>[2]),
    ).rejects.toThrow(/scheduledAt.*string/i);
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects a disabled one-time schedule in the past before persistence', async () => {
    const query = vi.fn();

    await expect(
      createSchedule(
        database(query),
        'user-1',
        {
          name: 'Past task',
          prompt: 'Do it',
          model: 'auto-balanced',
          recurrence: 'once',
          scheduledAt: '2026-07-15T10:00:00.000Z',
          timezone: 'UTC',
          isActive: false,
        },
        { now: new Date('2026-07-15T11:00:00.000Z') },
      ),
    ).rejects.toThrow(/future/i);
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects invalid booleans and a schedule that expires before its first occurrence', async () => {
    const query = vi.fn();
    const db = database(query);

    await expect(
      createSchedule(
        db,
        'user-1',
        {
          name: 'Bad boolean',
          prompt: 'Do it',
          recurrence: 'daily',
          timeOfDay: '12:00',
          timezone: 'UTC',
          isActive: 'yes',
        } as unknown as Parameters<typeof createSchedule>[2],
        { now: new Date('2026-07-15T11:00:00.000Z') },
      ),
    ).rejects.toThrow(/isActive.*boolean/i);

    await expect(
      createSchedule(
        db,
        'user-1',
        {
          name: 'Expires first',
          prompt: 'Do it',
          recurrence: 'daily',
          timeOfDay: '12:00',
          timezone: 'UTC',
          expiresAt: '2026-07-15T11:30:00.000Z',
        },
        { now: new Date('2026-07-15T11:00:00.000Z') },
      ),
    ).rejects.toThrow(/expiration.*first occurrence/i);
    expect(query).not.toHaveBeenCalled();
  });

  it('locks the account schedule allowance with a per-user transaction lock', async () => {
    const execute = vi.fn();
    await lockScheduleAllowance(database(vi.fn(), execute), 'user-1');
    expect(execute).toHaveBeenCalledWith('select pg_advisory_xact_lock(hashtext($1))', [
      'scheduled_tasks:user-1',
    ]);
  });

  // Paused schedules hold no place in the plan, so a ceiling on the ones not
  // finished keeps an account from storing paused rows without end.
  describe('stored schedule ceiling', () => {
    const counts = (active: number, stored: number) => [
      { count: String(active), stored: String(stored) },
    ];

    it('counts every schedule that is not finished toward the ceiling', async () => {
      const query = vi.fn().mockResolvedValue(counts(0, 0));
      await assertScheduleQuota(database(query), 'user-1', CEILINGED_PLAN);
      const sql = String(query.mock.calls[0]?.[0]).replace(/\s+/g, ' ');
      expect(sql).toContain("count(*) filter (where status not in ('completed', 'expired'))");
    });

    it('refuses to add a schedule once the ceiling is reached, without offering an upgrade', async () => {
      const adding = assertScheduleQuota(
        database(vi.fn().mockResolvedValueOnce(counts(1, MAX_STORED_SCHEDULES_PER_USER))),
        'user-1',
        CEILINGED_PLAN,
      );
      await expect(adding).rejects.toBeInstanceOf(ScheduleConflictError);
      await expect(adding).rejects.toThrow(
        `You have ${MAX_STORED_SCHEDULES_PER_USER} saved schedules, the most one account can keep. Delete one you no longer need to add another.`,
      );
    });

    it('holds a plan with no schedule allowance to the ceiling too', async () => {
      await expect(
        assertScheduleQuota(
          database(vi.fn().mockResolvedValueOnce(counts(0, MAX_STORED_SCHEDULES_PER_USER))),
          'user-1',
          UNCEILINGED_PLAN,
        ),
      ).rejects.toBeInstanceOf(ScheduleConflictError);
      await expect(
        assertScheduleQuota(
          database(vi.fn().mockResolvedValueOnce(counts(0, MAX_STORED_SCHEDULES_PER_USER - 1))),
          'user-1',
          UNCEILINGED_PLAN,
        ),
      ).resolves.toBeUndefined();
    });

    it('stays above every published plan allowance', () => {
      for (const tier of Object.keys(BILLING_PLAN_PRODUCT_LIMITS)) {
        const limit = getPlanMaxScheduledTasks(tier);
        if (limit !== null) expect(MAX_STORED_SCHEDULES_PER_USER).toBeGreaterThan(limit);
      }
    });
  });

  // WEB-SCHEDULE-RESUME-PLAN-QUOTA-01: turning a paused schedule back on asks
  // the plan, as adding one does.
  describe('resuming within the plan', () => {
    const paused = { ...taskRow, is_enabled: false, status: 'paused' };
    const ceiling = getPlanMaxScheduledTasks(CEILINGED_PLAN)!;
    it('reads the plans the cases below assume', () => {
      expect(ceiling).toBeGreaterThan(0);
      expect(getPlanMaxScheduledTasks(UNCEILINGED_PLAN)).toBeNull();
      expect(getPlanMaxScheduledTasks('free')).toBe(0);
    });
    const countRows = (count: number) => [{ count: String(count) }];

    it('refuses to resume a schedule on a plan with no scheduled tasks', async () => {
      const query = vi.fn().mockResolvedValueOnce([paused]);
      await expect(
        setScheduleEnabled(database(query), 'user-1', 'task-1', true, {
          planTier: 'free',
          now: new Date('2026-07-15T13:00:00.000Z'),
        }),
      ).rejects.toMatchObject({ name: 'ScheduleLimitError', limit: 0 });
      expect(query).toHaveBeenCalledOnce();
    });

    it('refuses to resume after a move to a plan that allows fewer schedules than are stored', async () => {
      const query = vi
        .fn()
        .mockResolvedValueOnce([paused])
        .mockResolvedValueOnce(countRows(ceiling + 2));
      const resuming = setScheduleEnabled(database(query), 'user-1', 'task-1', true, {
        planTier: CEILINGED_PLAN,
        now: new Date('2026-07-15T13:00:00.000Z'),
      });
      await expect(resuming).rejects.toBeInstanceOf(ScheduleLimitError);
      await expect(resuming).rejects.toThrow(
        /Pause or delete 3, or upgrade to turn this one back on/,
      );
      expect(query).toHaveBeenCalledTimes(2);
    });

    it('lets an account whose finished schedules exceed the plan add another', async () => {
      const query = vi.fn().mockResolvedValueOnce(countRows(ceiling - 1));
      await expect(
        assertScheduleQuota(database(query), 'user-1', CEILINGED_PLAN),
      ).resolves.toBeUndefined();
      await expect(
        assertScheduleQuota(
          database(vi.fn().mockResolvedValueOnce(countRows(ceiling))),
          'user-1',
          CEILINGED_PLAN,
        ),
      ).rejects.toThrow(/Pause or delete one, or upgrade to add another/);
    });

    it('refuses to resume when the active schedules already fill the plan', async () => {
      const query = vi
        .fn()
        .mockResolvedValueOnce([paused])
        .mockResolvedValueOnce(countRows(ceiling));
      await expect(
        setScheduleEnabled(database(query), 'user-1', 'task-1', true, {
          planTier: CEILINGED_PLAN,
          now: new Date('2026-07-15T13:00:00.000Z'),
        }),
      ).rejects.toThrow(/Pause or delete one, or upgrade to turn this one back on/);
    });

    it('leaves the schedule being resumed out of the count, so one paused for approval keeps its place', async () => {
      const awaitingApproval = { ...paused, paused_reason: 'approval_required' };
      const query = vi
        .fn()
        .mockResolvedValueOnce([awaitingApproval])
        .mockResolvedValueOnce(countRows(ceiling - 1))
        .mockResolvedValueOnce([{ ...taskRow, next_execution_at: '2026-07-16T12:00:00.000Z' }]);
      await setScheduleEnabled(database(query), 'user-1', 'task-1', true, {
        planTier: CEILINGED_PLAN,
        now: new Date('2026-07-15T13:00:00.000Z'),
      });
      const [sql, params] = query.mock.calls[1] as [string, unknown[]];
      expect(sql).toContain('id <> $2::uuid');
      expect(params).toEqual(['user-1', 'task-1']);
    });

    it('resumes a schedule while the active ones leave room in the plan', async () => {
      const query = vi
        .fn()
        .mockResolvedValueOnce([paused])
        .mockResolvedValueOnce(countRows(ceiling - 1))
        .mockResolvedValueOnce([{ ...taskRow, next_execution_at: '2026-07-16T12:00:00.000Z' }]);
      await setScheduleEnabled(database(query), 'user-1', 'task-1', true, {
        planTier: CEILINGED_PLAN,
        now: new Date('2026-07-15T13:00:00.000Z'),
      });
      expect(String(query.mock.calls[2]?.[0])).toContain('update scheduled_tasks');
    });

    it('refuses to turn a paused schedule back on through an edit on a plan with no schedules', async () => {
      const query = vi.fn().mockResolvedValueOnce([paused]);
      await expect(
        updateScheduleWithPlan(
          database(query),
          'user-1',
          'task-1',
          { isActive: true },
          { planTier: 'free', now: new Date('2026-07-15T13:00:00.000Z') },
        ),
      ).rejects.toBeInstanceOf(ScheduleLimitError);
      expect(query).toHaveBeenCalledOnce();
    });

    describe('a one-time task paused because it was missed', () => {
      const missed = {
        ...paused,
        schedule_type: 'once',
        cron_expression: null,
        execute_at: '2026-06-25T09:00:00.000Z',
        metadata: { productRecurrence: 'once' },
      };
      const newTime = '2026-07-20T09:00:00.000Z';
      const now = new Date('2026-07-15T13:00:00.000Z');
      const save = (query: QueryFn) =>
        updateScheduleWithPlan(
          database(query),
          'user-1',
          'task-1',
          { scheduledAt: newTime, isActive: true },
          { planTier: CEILINGED_PLAN, now },
        );

      it('comes due at its new time when the edit turns it back on', async () => {
        const query = vi
          .fn()
          .mockResolvedValueOnce([missed])
          .mockResolvedValueOnce(countRows(ceiling - 1))
          .mockResolvedValueOnce([missed]);
        await save(query);
        const [sql, params] = query.mock.calls[2] as [string, unknown[]];
        expect(sql).toContain('is_enabled = $10');
        expect(sql).toContain('next_execution_at = $16');
        expect(params[9]).toBe(true);
        expect(params[15]).toBe(newTime);
      });

      it('comes due at its new time when it is resumed after the edit', async () => {
        const query = vi
          .fn()
          .mockResolvedValueOnce([{ ...missed, execute_at: newTime }])
          .mockResolvedValueOnce(countRows(ceiling - 1))
          .mockResolvedValueOnce([missed]);
        await setScheduleEnabled(database(query), 'user-1', 'task-1', true, {
          planTier: CEILINGED_PLAN,
          now,
        });
        expect(query.mock.calls[2]?.[1]).toEqual(['task-1', 'user-1', true, 'active', newTime]);
      });

      it('is refused, as a resume is, when its runs are used up and it would never come due', async () => {
        const query = vi
          .fn()
          .mockResolvedValueOnce([{ ...missed, max_executions: 1, execution_count: 1 }])
          .mockResolvedValueOnce(countRows(ceiling - 1))
          .mockResolvedValueOnce([missed]);
        await expect(save(query)).rejects.toThrow('Schedule has reached its execution limit');
      });
    });

    it('pauses a schedule without asking the plan', async () => {
      const query = vi.fn().mockResolvedValueOnce([taskRow]).mockResolvedValueOnce([paused]);
      await setScheduleEnabled(database(query), 'user-1', 'task-1', false, { planTier: 'free' });
      expect(query).toHaveBeenCalledTimes(2);
    });

    // Two resumes, or a resume and an add, must not both read room for one more.
    const ADVISORY_LOCK = 'pg_advisory_xact_lock';
    function lockedBeforeRowRead(
      query: ReturnType<typeof vi.fn>,
      execute: ReturnType<typeof vi.fn>,
    ) {
      const lockCall = execute.mock.calls.findIndex(([sql]) => String(sql).includes(ADVISORY_LOCK));
      expect(lockCall).toBeGreaterThanOrEqual(0);
      expect(execute.mock.calls[lockCall]?.[1]).toEqual(['scheduled_tasks:user-1']);
      expect(execute.mock.invocationCallOrder[lockCall]).toBeLessThan(
        query.mock.invocationCallOrder[0]!,
      );
    }

    it('takes the account schedule lock before reading the row it resumes', async () => {
      const query = vi
        .fn()
        .mockResolvedValueOnce([paused])
        .mockResolvedValueOnce(countRows(ceiling - 1))
        .mockResolvedValueOnce([{ ...taskRow, next_execution_at: '2026-07-16T12:00:00.000Z' }]);
      const execute = vi.fn();
      await setScheduleEnabled(database(query, execute), 'user-1', 'task-1', true, {
        planTier: CEILINGED_PLAN,
        now: new Date('2026-07-15T13:00:00.000Z'),
      });
      lockedBeforeRowRead(query, execute);
    });

    it('takes the account schedule lock before an edit that turns a schedule back on', async () => {
      const query = vi
        .fn()
        .mockResolvedValueOnce([paused])
        .mockResolvedValueOnce(countRows(ceiling));
      const execute = vi.fn();
      await expect(
        updateScheduleWithPlan(
          database(query, execute),
          'user-1',
          'task-1',
          { isActive: true },
          { planTier: CEILINGED_PLAN, now: new Date('2026-07-15T13:00:00.000Z') },
        ),
      ).rejects.toBeInstanceOf(ScheduleLimitError);
      lockedBeforeRowRead(query, execute);
    });

    it('takes the account schedule lock for an edit whose isActive is present but undefined', async () => {
      const query = vi
        .fn()
        .mockResolvedValueOnce([paused])
        .mockResolvedValueOnce(countRows(ceiling));
      const execute = vi.fn();
      await expect(
        updateScheduleWithPlan(
          database(query, execute),
          'user-1',
          'task-1',
          { isActive: undefined },
          { planTier: CEILINGED_PLAN, now: new Date('2026-07-15T13:00:00.000Z') },
        ),
      ).rejects.toBeInstanceOf(ScheduleLimitError);
      lockedBeforeRowRead(query, execute);
    });

    it('pauses without taking the account schedule lock', async () => {
      const query = vi.fn().mockResolvedValueOnce([taskRow]).mockResolvedValueOnce([paused]);
      const execute = vi.fn();
      await setScheduleEnabled(database(query, execute), 'user-1', 'task-1', false, {
        planTier: CEILINGED_PLAN,
      });
      expect(execute).not.toHaveBeenCalled();
    });
  });

  it('recomputes the next occurrence when enabling an owned paused schedule', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([{ ...taskRow, is_enabled: false, status: 'paused' }])
      .mockResolvedValueOnce([{ ...taskRow, next_execution_at: '2026-07-16T12:00:00.000Z' }]);

    await setScheduleEnabled(database(query), 'user-1', 'task-1', true, {
      planTier: UNCEILINGED_PLAN,
      now: new Date('2026-07-15T13:00:00.000Z'),
    });

    expect(query.mock.calls[1]?.[1]).toContain('2026-07-16T12:00:00.000Z');
  });

  it('does not enable a schedule whose next occurrence is at or after expiration', async () => {
    const query = vi.fn().mockResolvedValueOnce([
      {
        ...taskRow,
        is_enabled: false,
        status: 'paused',
        expires_at: '2026-07-15T11:30:00.000Z',
      },
    ]);

    await expect(
      setScheduleEnabled(database(query), 'user-1', 'task-1', true, {
        planTier: UNCEILINGED_PLAN,
        now: new Date('2026-07-15T11:00:00.000Z'),
      }),
    ).rejects.toBeInstanceOf(ScheduleConflictError);
    expect(query).toHaveBeenCalledOnce();
  });

  it('keeps routine preferences when an older client edits an unrelated field', async () => {
    const notificationSettings = {
      onSuccess: false,
      onFailure: true,
      onApproval: true,
      push: false,
      email: true,
    };
    const stored = { ...taskRow, metadata: { notificationSettings } };
    const query = vi
      .fn()
      .mockResolvedValueOnce([stored])
      .mockResolvedValueOnce([{ ...stored, name: 'Renamed' }]);
    await updateSchedule(
      database(query),
      'user-1',
      'task-1',
      { name: 'Renamed' },
      { now: new Date('2026-07-15T11:00:00.000Z') },
    );
    const params = query.mock.calls[1]?.[1] as unknown[];
    expect(JSON.parse(params[16] as string).notificationSettings).toEqual(notificationSettings);
  });

  it('updates canonical fields under the owner predicate', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([taskRow])
      .mockResolvedValueOnce([{ ...taskRow, name: 'Updated' }]);

    await updateSchedule(
      database(query),
      'user-1',
      'task-1',
      { name: 'Updated' },
      {
        now: new Date('2026-07-15T11:00:00.000Z'),
      },
    );

    const [sql, params] = query.mock.calls[1] as [string, unknown[]];
    expect(query.mock.calls[0]?.[0]).toMatch(/for update/i);
    expect(sql).toMatch(/where id = \$1 and user_id = \$2/i);
    expect(params.slice(0, 2)).toEqual(['task-1', 'user-1']);
  });

  it('keeps an unchanged legacy model during an unrelated edit but rejects selecting it anew', async () => {
    expect(maxOnlyScheduleModel).toBeDefined();
    const legacyTask = { ...taskRow, model: maxOnlyScheduleModel!.id };
    const legacyQuery = vi
      .fn()
      .mockResolvedValueOnce([legacyTask])
      .mockResolvedValueOnce([{ ...legacyTask, name: 'Updated' }]);

    await expect(
      updateScheduleWithPlan(
        database(legacyQuery),
        'user-1',
        'task-1',
        { name: 'Updated' },
        { planTier: 'free', now: new Date('2026-07-15T11:00:00.000Z') },
      ),
    ).resolves.toMatchObject({ model: maxOnlyScheduleModel!.id, name: 'Updated' });

    const currentQuery = vi.fn().mockResolvedValueOnce([taskRow]);
    await expect(
      updateScheduleWithPlan(
        database(currentQuery),
        'user-1',
        'task-1',
        { model: maxOnlyScheduleModel!.id },
        { planTier: 'free', now: new Date('2026-07-15T11:00:00.000Z') },
      ),
    ).rejects.toThrow(/not available for Managed Cloud schedules on the current plan/);
    expect(currentQuery).toHaveBeenCalledTimes(1);
  });

  it('re-verifies project ownership when moving a schedule to a different project', async () => {
    const query = vi.fn().mockResolvedValueOnce([taskRow]).mockResolvedValueOnce([]);

    await expect(
      updateSchedule(
        database(query),
        'user-1',
        'task-1',
        { projectId: 'someone-elses-project' },
        { now: new Date('2026-07-15T11:00:00.000Z') },
      ),
    ).rejects.toBeInstanceOf(ScheduleValidationError);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('preserves an interval anchor when editing non-scheduling fields', async () => {
    const intervalTask = {
      ...taskRow,
      schedule_type: 'interval',
      cron_expression: null,
      interval_ms: 300_000,
      next_execution_at: '2026-07-15T12:05:00.000Z',
      metadata: { productRecurrence: 'interval' },
    };
    const query = vi
      .fn()
      .mockResolvedValueOnce([intervalTask])
      .mockResolvedValueOnce([{ ...intervalTask, name: 'Renamed' }]);

    await updateSchedule(
      database(query),
      'user-1',
      'task-1',
      {
        name: 'Renamed',
        description: null,
        prompt: 'Brief me',
        model: 'auto-balanced',
        recurrence: 'interval',
        cronExpression: null,
        scheduledAt: null,
        intervalMs: 300_000,
        timeOfDay: '09:00',
        daysOfWeek: [],
        dayOfMonth: null,
        timezone: 'UTC',
        isActive: true,
        expiresAt: null,
        maxExecutions: null,
      },
      {
        now: new Date('2026-07-15T12:01:00.000Z'),
      },
    );

    expect(query.mock.calls[1]?.[1]).toContain('2026-07-15T12:05:00.000Z');
  });

  it('reports deletion of a missing or cross-user task as not found', async () => {
    const query = vi.fn().mockResolvedValue([]);
    const execute = vi.fn().mockResolvedValue(0);
    await expect(
      deleteSchedule(database(query, execute), 'other-user', 'task-1'),
    ).rejects.toBeInstanceOf(ScheduleNotFoundError);
  });

  it("revokes the schedule's share before deleting it", async () => {
    const query = vi.fn().mockResolvedValueOnce([taskRow]).mockResolvedValueOnce([]);
    const execute = vi.fn().mockResolvedValue(1);

    await deleteSchedule(database(query, execute), 'user-1', 'task-1');

    const [revokeSql, revokeParams] = execute.mock.calls[0] as [string, unknown[]];
    const [deleteSql] = execute.mock.calls[1] as [string];
    expect(revokeSql).toContain('update scheduled_task_shares');
    expect(revokeSql).toContain('revoked_at = now()');
    expect(revokeSql).toContain('revoked_at is null');
    expect(revokeParams).toEqual(['task-1', 'user-1']);
    expect(deleteSql).toContain('delete from scheduled_tasks');
  });

  it('does not delete a task while one of its runs is still executing', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([taskRow])
      .mockResolvedValueOnce([{ id: 'run-1' }]);
    const execute = vi.fn();

    await expect(
      deleteSchedule(database(query, execute), 'user-1', 'task-1'),
    ).rejects.toBeInstanceOf(ScheduleConflictError);
    expect(execute).not.toHaveBeenCalled();
  });

  it('claims due work atomically with row locking and occurrence idempotency', async () => {
    const query = vi.fn().mockResolvedValue([
      {
        ...taskRow,
        run_id: 'run-1',
        run_started_at: new Date('2026-07-15T12:00:00.000Z'),
        scheduled_for: new Date('2026-07-15T12:00:00.000Z'),
        trigger_source: 'schedule',
      },
    ]);

    const claims = await claimDueScheduleRuns(database(query), { limit: 7, leaseSeconds: 45 });

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/for update skip locked/i);
    expect(sql).toMatch(/scheduled_task_runs/i);
    expect(sql).toMatch(/on conflict \(task_id, idempotency_key\) do nothing/i);
    expect(sql).toMatch(/update scheduled_tasks[\s\S]*status = 'expired'/i);
    expect(sql).toMatch(/expired_candidates[\s\S]*for update skip locked[\s\S]*limit \$1/i);
    expect(sql).toMatch(/is_enabled = true/i);
    expect(sql).toMatch(/status = 'active'/i);
    expect(params).toEqual([
      7,
      45,
      UNATTENDED_RUN_DENIED_STATUSES,
      MEMBERSHIP_STATUSES_THAT_MAY_ACT,
    ]);
    expect(sql).toMatch(/organization_members member/i);
    expect(claims[0]?.scheduledFor).toBe('2026-07-15T12:00:00.000Z');
    expect(claims[0]?.startedAt).toBe('2026-07-15T12:00:00.000Z');
    expect(claims[0]?.scope).toEqual({
      userId: 'user-1',
      organizationId: '11111111-1111-4111-8111-111111111111',
    });
  });

  /**
   * A scheduled run is unattended, so the sign-in page that would turn a closed
   * account away never gets a chance to. The claim refuses instead.
   */
  it('refuses to claim for an owner the product would not let sign in', async () => {
    const query = vi.fn().mockResolvedValue([]);

    await claimDueScheduleRuns(database(query), { limit: 7 });

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/profile\.account_status = any\(\$3::text\[\]\)/i);
    expect(sql).toMatch(/erasure_tombstones/i);
    const denied = params[2] as string[];
    for (const status of ACCOUNT_STATUSES) {
      const refused = !accountAccessDecision(status).allowed;
      expect(denied.includes(status)).toBe(refused);
    }
    expect(denied).toContain('suspended');
    expect(denied).toContain('banned');
    expect(denied).not.toContain('active');
  });

  it('uses the canonical task_id schema and owner join for paginated run history', async () => {
    const query = vi.fn().mockResolvedValue([{ owner_task_id: 'task-1', id: null }]);

    await listScheduleRuns(database(query), 'user-1', 'task-1', { limit: 500, offset: -5 });

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/from scheduled_task_runs/i);
    expect(sql).toMatch(/scheduled_tasks/i);
    expect(sql).toMatch(/task_id/i);
    expect(sql).not.toMatch(/schedule_runs|schedule_id/i);
    expect(params).toEqual(['task-1', 'user-1', 100, 0]);
  });

  it('pages recent runs across schedules by started time and id, not by offset', async () => {
    const rows = ['run-3', 'run-2', 'run-1'].map((id, index) => ({
      ...runRow('success'),
      id,
      task_name: 'Morning briefing',
      page_sort_key: `2026-07-15T12:00:0${3 - index}.000000Z`,
    }));
    const query = vi.fn().mockResolvedValue(rows);

    const first = await listRecentScheduleRuns(database(query), 'user-1', {
      limit: 2,
      cursor: null,
    });

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/where task\.user_id = \$1/);
    expect(sql).toMatch(/order by page_sort_key desc, id desc/);
    expect(sql).not.toMatch(/offset/i);
    expect(params).toEqual(['user-1', 3]);
    expect(first.runs.map((run) => [run.id, run.taskName])).toEqual([
      ['run-3', 'Morning briefing'],
      ['run-2', 'Morning briefing'],
    ]);
    expect(first.nextCursor).toEqual(expect.any(String));

    query.mockResolvedValueOnce([rows[2]]);
    const second = await listRecentScheduleRuns(database(query), 'user-1', {
      limit: 2,
      cursor: { sortValue: '2026-07-15T12:00:02.000000Z', id: 'run-2' },
    });

    const [nextSql, nextParams] = query.mock.calls[1] as [string, unknown[]];
    expect(nextSql).toMatch(/where \(page_sort_key, id\) < \(\$3, \$4\)/);
    expect(nextParams).toEqual(['user-1', 3, '2026-07-15T12:00:02.000000Z', 'run-2']);
    expect(second.runs.map((run) => run.id)).toEqual(['run-1']);
    expect(second.nextCursor).toBeNull();
  });

  it('refuses a manual run for another user or a deleted task', async () => {
    const query = vi.fn().mockResolvedValue([]);

    await expect(
      createManualScheduleRun(database(query), {
        userId: 'attacker',
        taskId: 'task-1',
        idempotencyKey: 'manual-request-123',
        leaseSeconds: 45,
      }),
    ).rejects.toBeInstanceOf(ScheduleNotFoundError);
  });

  it('rejects a malformed manual idempotency key as caller validation', async () => {
    const query = vi.fn();
    await expect(
      createManualScheduleRun(database(query), {
        userId: 'user-1',
        taskId: 'task-1',
        idempotencyKey: 'bad key',
      }),
    ).rejects.toBeInstanceOf(ScheduleValidationError);
    expect(query).not.toHaveBeenCalled();
  });

  it('does not create a manual run for a disabled task', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([
        {
          ...taskRow,
          is_enabled: false,
          status: 'paused',
        },
      ])
      .mockResolvedValueOnce([]);

    await expect(
      createManualScheduleRun(database(query), {
        userId: 'user-1',
        taskId: 'task-1',
        idempotencyKey: 'manual-request-123',
        leaseSeconds: 45,
      }),
    ).rejects.toThrow(/disabled|paused/i);
  });

  it('replays an existing manual result even if the task was disabled afterward', async () => {
    const existing = {
      ...runRow('success'),
      trigger_source: 'manual',
      idempotency_key: 'manual:manual-request-123',
    };
    const query = vi
      .fn()
      .mockResolvedValueOnce([{ ...taskRow, is_enabled: false, status: 'paused' }])
      .mockResolvedValueOnce([existing]);

    await expect(
      createManualScheduleRun(database(query), {
        userId: 'user-1',
        taskId: 'task-1',
        idempotencyKey: 'manual-request-123',
        leaseSeconds: 45,
      }),
    ).resolves.toMatchObject({ replay: true, run: { status: 'success' } });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('creates a new manual run once and increments execution count in the same transaction', async () => {
    const running = {
      ...runRow('success'),
      status: 'running',
      trigger_source: 'manual',
      completed_at: null,
      duration_ms: null,
      result: null,
      idempotency_key: 'manual:manual-request-123',
      lease_expires_at: '2026-07-15T12:00:45.000Z',
    };
    const query = vi
      .fn()
      .mockResolvedValueOnce([taskRow])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([running]);
    const execute = vi.fn().mockResolvedValue(1);

    await expect(
      createManualScheduleRun(database(query, execute), {
        userId: 'user-1',
        taskId: 'task-1',
        idempotencyKey: 'manual-request-123',
      }),
    ).resolves.toMatchObject({ replay: false, run: { status: 'running' } });
    expect(query.mock.calls[3]?.[0]).toMatch(/insert into scheduled_task_runs/i);
    expect(execute).toHaveBeenCalledOnce();
  });

  it('finalizes a run only from running and advances the canonical task fields', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([taskRow])
      .mockResolvedValueOnce([runRow('success')])
      .mockResolvedValueOnce([{ id: 'task-1' }]);

    await finalizeScheduleRun(database(query), claim, {
      status: 'success',
      result: { text: 'Done' },
      completedAt: new Date('2026-07-15T12:00:02.000Z'),
    });

    const [runSql] = query.mock.calls[1] as [string, unknown[]];
    const [taskSql, taskParams] = query.mock.calls[2] as [string, unknown[]];
    expect(runSql).toMatch(/scheduled_task_runs/i);
    expect(runSql).toMatch(/status = 'running'/i);
    expect(taskSql).toMatch(/last_executed_at/i);
    expect(taskSql).toMatch(/next_execution_at/i);
    expect(taskSql).not.toMatch(/last_run_at|last_run_status/i);
    expect(taskParams).toContain('2026-07-16T12:00:00.000Z');
  });

  it('locks and uses the current task definition instead of a stale claimed recurrence', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([
        {
          ...taskRow,
          cron_expression: '0 18 * * *',
          updated_at: '2026-07-15T12:00:01.000Z',
        },
      ])
      .mockResolvedValueOnce([runRow('success')])
      .mockResolvedValueOnce([{ id: 'task-1' }]);

    await finalizeScheduleRun(database(query), claim, {
      status: 'success',
      result: { text: 'Done' },
      completedAt: new Date('2026-07-15T12:00:02.000Z'),
    });

    expect(query.mock.calls[0]?.[0]).toMatch(/scheduled_tasks[\s\S]*for update/i);
    expect(query.mock.calls[2]?.[1]).toContain('2026-07-15T18:00:00.000Z');
  });

  it('returns an already-terminal run without advancing its task twice', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([taskRow])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([runRow('success')]);

    await expect(
      finalizeScheduleRun(database(query), claim, {
        status: 'success',
        result: { text: 'duplicate callback' },
        completedAt: new Date('2026-07-15T12:00:03.000Z'),
      }),
    ).resolves.toMatchObject({ status: 'success' });
    expect(query).toHaveBeenCalledTimes(3);
  });

  it('completes an active manual schedule when the run reaches maxExecutions', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([
        {
          ...taskRow,
          max_executions: 1,
          execution_count: 1,
          next_execution_at: '2026-07-16T12:00:00.000Z',
        },
      ])
      .mockResolvedValueOnce([runRow('success')])
      .mockResolvedValueOnce([{ id: 'task-1' }]);

    await finalizeScheduleRun(
      database(query),
      {
        ...claim,
        triggerSource: 'manual',
        task: {
          ...claim.task,
          maxExecutions: 1,
          executionCount: 1,
          nextExecutionAt: '2026-07-16T12:00:00.000Z',
        },
      },
      {
        status: 'success',
        result: { text: 'Done' },
        completedAt: new Date('2026-07-15T12:00:02.000Z'),
      },
    );

    const [, params] = query.mock.calls[2] as [string, unknown[]];
    expect(params.slice(3, 6)).toEqual([null, 'completed', false]);
  });
});

describe('schedule run lifecycle', () => {
  it('records a successful terminal result', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([taskRow])
      .mockResolvedValueOnce([runRow('success')])
      .mockResolvedValueOnce([{ id: 'task-1' }]);
    const execute = vi.fn().mockResolvedValue({ text: 'Finished', model: 'model-1' });
    const scopedDb = database(query);

    const result = await processClaimedScheduleRun(scopedDb, claim, execute, {
      timeoutMs: 1000,
      now: () => new Date('2026-07-15T12:00:02.000Z'),
    });

    expect(result.status).toBe('success');
    expect(execute).toHaveBeenCalledWith(claim.task, expect.any(AbortSignal), 'run-1', {
      ...claim.scope,
      db: scopedDb,
    });
  });

  // WEB-SCHEDULE-RESUME-PLAN-QUOTA-01: a schedule past a downgraded plan's
  // allowance stops coming due instead of running again at the next occurrence.
  it('pauses a schedule the executor refused as past the plan allowance', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([taskRow])
      .mockResolvedValueOnce([runRow('cancelled', 'Past the plan allowance.')])
      .mockResolvedValueOnce([{ id: 'task-1' }]);
    const execute = vi.fn().mockResolvedValue({
      text: 'Scheduled execution skipped: Past the plan allowance.',
      model: 'auto',
      billingStatus: 'schedule_limit_reached',
      cancellation: {
        reason: 'plan_schedule_limit',
        code: 'schedule_limit_reached',
        message: 'Past the plan allowance.',
      },
    });
    const writes = vi.fn();

    const result = await processClaimedScheduleRun(database(query, writes), claim, execute, {
      timeoutMs: 1000,
      now: () => new Date('2026-07-15T12:00:02.000Z'),
    });

    expect(result.status).toBe('cancelled');
    const pause = writes.mock.calls.find(([sql]) => String(sql).includes("status = 'paused'"));
    expect(pause?.[0]).toContain('paused_reason = null');
    expect(pause?.[1]).toEqual(['task-1', 'user-1']);
    expect(
      writes.mock.calls.some(([sql]) => String(sql).includes('execution_count = greatest')),
    ).toBe(true);
  });

  it('leaves a schedule active after any other refusal', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([taskRow])
      .mockResolvedValueOnce([runRow('cancelled', 'Not allowed.')])
      .mockResolvedValueOnce([{ id: 'task-1' }]);
    const execute = vi.fn().mockResolvedValue({
      text: 'Scheduled execution skipped: Not allowed.',
      model: 'auto',
      cancellation: {
        reason: 'managed_compute_access_denied',
        code: 'subscription_inactive',
        message: 'Not allowed.',
      },
    });
    const writes = vi.fn();

    await processClaimedScheduleRun(database(query, writes), claim, execute, {
      timeoutMs: 1000,
      now: () => new Date('2026-07-15T12:00:02.000Z'),
    });

    expect(writes.mock.calls.some(([sql]) => String(sql).includes("status = 'paused'"))).toBe(
      false,
    );
  });

  it('records executor failures and still advances a recurring task', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([taskRow])
      .mockResolvedValueOnce([runRow('failed', 'provider unavailable')])
      .mockResolvedValueOnce([{ id: 'task-1' }]);

    const result = await processClaimedScheduleRun(
      database(query),
      claim,
      vi.fn().mockRejectedValue(new Error('provider unavailable')),
      {
        timeoutMs: 1000,
        now: () => new Date('2026-07-15T12:00:02.000Z'),
      },
    );

    expect(result).toMatchObject({ status: 'failed', error: 'provider unavailable' });
    expect(query.mock.calls[2]?.[1]).toContain('2026-07-16T12:00:00.000Z');
  });

  it('records timeout as a terminal state', async () => {
    vi.useFakeTimers();
    const query = vi
      .fn()
      .mockResolvedValueOnce([taskRow])
      .mockResolvedValueOnce([runRow('timeout')])
      .mockResolvedValueOnce([{ id: 'task-1' }]);
    const execute = vi.fn(
      (_task, signal: AbortSignal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        }),
    );

    const pending = processClaimedScheduleRun(
      database(query),
      claim,
      execute as ScheduledTaskExecutor,
      {
        timeoutMs: 50,
        now: () => new Date('2026-07-15T12:00:02.000Z'),
      },
    );
    await vi.advanceTimersByTimeAsync(50);

    await expect(pending).resolves.toMatchObject({ status: 'timeout' });
  });

  it('enforces timeout even when an executor ignores cancellation', async () => {
    vi.useFakeTimers();
    const query = vi
      .fn()
      .mockResolvedValueOnce([taskRow])
      .mockResolvedValueOnce([runRow('timeout')])
      .mockResolvedValueOnce([{ id: 'task-1' }]);
    const execute = vi.fn(() => new Promise<ScheduledExecutionResult>(() => {}));

    const pending = processClaimedScheduleRun(database(query), claim, execute, {
      timeoutMs: 50,
      now: () => new Date('2026-07-15T12:00:02.000Z'),
    });
    await vi.advanceTimersByTimeAsync(50);

    await expect(pending).resolves.toMatchObject({ status: 'timeout' });
  });

  it('records caller cancellation separately from timeout', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([taskRow])
      .mockResolvedValueOnce([runRow('cancelled')])
      .mockResolvedValueOnce([{ id: 'task-1' }]);
    const controller = new AbortController();
    const execute = vi.fn(
      (_task, signal: AbortSignal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        }),
    );

    const pending = processClaimedScheduleRun(
      database(query),
      claim,
      execute as ScheduledTaskExecutor,
      {
        timeoutMs: 1000,
        signal: controller.signal,
        now: () => new Date('2026-07-15T12:00:02.000Z'),
      },
    );
    controller.abort(new DOMException('client disconnected', 'AbortError'));

    await expect(pending).resolves.toMatchObject({ status: 'cancelled' });
  });
});

describe('due-schedule batch isolation', () => {
  it('keeps sweeping after one claim fails to finalize', async () => {
    vi.mocked(createClaimedUserScopedDb).mockClear();
    const claimRow = (runId: string) => ({
      ...taskRow,
      run_id: runId,
      run_started_at: claim.scheduledFor,
      scheduled_for: claim.scheduledFor,
      trigger_source: 'schedule',
    });

    const query = vi.fn(async (sql: string) => {
      if (sql.includes('lease_expires_at < now()')) return [];
      if (sql.includes('expired_candidates')) return [claimRow('run-1'), claimRow('run-2')];
      return [];
    });

    const db = database(query);
    let finalizeCalls = 0;
    vi.spyOn(db, 'transaction').mockImplementation(async () => {
      finalizeCalls += 1;
      if (finalizeCalls <= 2) throw new Error('stored timing is unparseable');
      return { run: { id: 'run-2', status: 'success' }, retryQueued: false } as never;
    });

    const executor = vi.fn().mockResolvedValue({ text: 'ok', model: 'model-1' });

    const summary = await processDueScheduleRuns({
      limit: 2,
      concurrency: 1,
      timeoutMs: 1000,
      db,
      executor: executor as unknown as ScheduledTaskExecutor,
    });

    expect(finalizeCalls).toBe(3);
    expect(executor).toHaveBeenCalledTimes(2);
    expect(createClaimedUserScopedDb).toHaveBeenNthCalledWith(1, db, claim.scope);
    expect(createClaimedUserScopedDb).toHaveBeenNthCalledWith(2, db, claim.scope);
    expect(summary.claimed).toBe(2);
  });

  describe('expired-lease recovery', () => {
    const expiredClaimRow = {
      ...taskRow,
      run_id: 'run-1',
      run_started_at: claim.scheduledFor,
      scheduled_for: claim.scheduledFor,
      trigger_source: 'schedule',
      run_attempt_count: 1,
    };

    function sweep(query: QueryFn, execute: ReturnType<typeof vi.fn>) {
      return processDueScheduleRuns({
        limit: 2,
        concurrency: 1,
        timeoutMs: 1000,
        db: database(query, execute),
        executor: vi.fn() as unknown as ScheduledTaskExecutor,
      });
    }

    it('finalizes only a lease that is still expired when the write lands', async () => {
      const query = vi.fn(async (sql: string, _params?: unknown[]) => {
        if (sql.includes('lease_expires_at < now()')) return [expiredClaimRow];
        if (sql.includes('for update of task')) return [taskRow];
        if (sql.includes('update scheduled_task_runs')) return [runRow('timeout')];
        return [];
      });

      await sweep(query, vi.fn());

      const finalize = query.mock.calls.find(([sql]) =>
        String(sql).includes('update scheduled_task_runs'),
      );
      expect(finalize?.[0]).toContain('now() > lease_expires_at');
      expect(finalize?.[1]?.at(-1)).toBe(true);
    });

    it('does not require an expired lease for a worker finishing its own run', async () => {
      const query = vi
        .fn()
        .mockResolvedValueOnce([taskRow])
        .mockResolvedValueOnce([runRow('success')])
        .mockResolvedValueOnce([{ id: 'task-1' }]);

      await finalizeScheduleRun(database(query), claim, {
        status: 'success',
        completedAt: new Date('2026-07-15T12:00:02.000Z'),
      });

      expect((query.mock.calls[1] as [string, unknown[]])[1].at(-1)).toBe(false);
    });

    it('ends a run whose owner lost the schedule and keeps claiming other work', async () => {
      const execute = vi.fn().mockResolvedValue(1);
      const query = vi.fn(async (sql: string) => {
        if (sql.includes('lease_expires_at < now()')) return [expiredClaimRow];
        return [];
      });

      await expect(sweep(query, execute)).resolves.toMatchObject({ claimed: 0 });

      expect(execute).toHaveBeenCalledTimes(1);
      const [sql, params] = execute.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain("status = 'timeout'");
      expect(sql).toContain('now() > lease_expires_at');
      expect(params.slice(0, 2)).toEqual(['run-1', 'task-1']);
      expect(query.mock.calls.some(([sql]) => String(sql).includes('expired_candidates'))).toBe(
        true,
      );
    });

    it('isolates a recovery failure so the sweep still claims fresh work', async () => {
      const execute = vi.fn();
      const query = vi.fn(async (sql: string) => {
        if (sql.includes('lease_expires_at < now()')) return [expiredClaimRow];
        if (sql.includes('for update of task')) throw new Error('connection reset');
        return [];
      });

      await expect(sweep(query, execute)).resolves.toMatchObject({ claimed: 0 });

      expect(execute).not.toHaveBeenCalled();
      expect(query.mock.calls.some(([sql]) => String(sql).includes('expired_candidates'))).toBe(
        true,
      );
    });
  });

  it('reads an expired claim with its attempt count, so its retry key moves on', async () => {
    // A retry's idempotency key is built from the attempt it is on. Read as
    // attempt 1 every time, a second lapsed lease re-queued the same key, the
    // claim then inserted no run, and the task was left with no next execution.
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('lease_expires_at < now()')) return [];
      return [];
    });

    await processDueScheduleRuns({
      limit: 2,
      concurrency: 1,
      timeoutMs: 1000,
      db: database(query),
      executor: vi.fn() as unknown as ScheduledTaskExecutor,
    });

    const expiredRead = query.mock.calls.find(([sql]) =>
      String(sql).includes('lease_expires_at < now()'),
    );
    expect(String(expiredRead?.[0])).toContain('run.attempt_count as run_attempt_count');
  });
});

describe('routine credit caps', () => {
  const CAP_CREDITS = 50;
  const CAP_MICROUSD = microusdFromCredits(CAP_CREDITS);
  const cappedRow = { ...taskRow, credit_cap_microusd: String(CAP_MICROUSD) };

  it('states a routine cap and what it has spent in credits', async () => {
    const query = vi
      .fn()
      .mockResolvedValue([
        { ...cappedRow, credits_used_microusd: String(microusdFromCredits(12.5)) },
      ]);

    const [schedule] = await listSchedules(database(query), 'user-1', { limit: 10, offset: 0 });

    expect(schedule).toMatchObject({
      creditCap: CAP_CREDITS,
      creditsUsed: 12.5,
      pausedReason: null,
    });
    const [sql] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('charge.scheduled_task_id = task.id');
    expect(sql).toContain("charge.status = 'completed'");
    expect(sql).toContain('sum(charge.actual_cost_microusd)');
  });

  it('refuses a cap that is not a whole number of credits in range', async () => {
    const query = vi.fn();
    for (const creditCap of [0, -1, 1.5, MANAGED_CLOUD_SCHEDULE_MAX_CREDIT_CAP + 1]) {
      await expect(
        createSchedule(database(query), 'user-1', {
          name: 'Capped',
          prompt: 'Brief me',
          model: 'auto-balanced',
          recurrence: 'daily',
          timeOfDay: '12:00',
          timezone: 'UTC',
          creditCap,
        }),
      ).rejects.toBeInstanceOf(ScheduleValidationError);
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('stores the cap in microUSD when a routine is created', async () => {
    const query = vi.fn().mockResolvedValue([cappedRow]);

    await createSchedule(
      database(query),
      'user-1',
      {
        name: 'Capped',
        prompt: 'Brief me',
        model: 'auto-balanced',
        recurrence: 'daily',
        timeOfDay: '12:00',
        timezone: 'UTC',
        creditCap: CAP_CREDITS,
      },
      { now: new Date('2026-07-15T11:00:00.000Z') },
    );

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('credit_cap_microusd, agent_id');
    expect(sql).toContain('$24, $25');
    expect(params[23]).toBe(CAP_MICROUSD);
    expect(params.at(-1)).toBeNull();
  });

  it('reads what a routine spent in the same statement that locks it', async () => {
    const query = vi.fn().mockResolvedValueOnce([
      {
        ...cappedRow,
        is_enabled: false,
        status: 'paused',
        paused_reason: 'credit_cap_reached',
        credits_used_microusd: String(CAP_MICROUSD),
      },
    ]);
    const creditsUsed = vi.fn();

    await expect(
      setScheduleEnabled(database(query, vi.fn(), creditsUsed), 'user-1', 'task-1', true, {
        planTier: UNCEILINGED_PLAN,
      }),
    ).rejects.toBeInstanceOf(ScheduleConflictError);

    const [lockSql, lockParams] = query.mock.calls[0] as [string, unknown[]];
    expect(lockSql).toContain('credits_used_microusd');
    expect(lockSql).toContain('for update of task');
    expect(lockParams).toEqual(['task-1', 'user-1']);
    expect(creditsUsed).not.toHaveBeenCalled();
  });

  it('will not enable a routine that has spent its cap, and says so in credits', async () => {
    const query = vi.fn().mockResolvedValueOnce([
      {
        ...cappedRow,
        is_enabled: false,
        status: 'paused',
        paused_reason: 'credit_cap_reached',
        credits_used_microusd: String(CAP_MICROUSD),
      },
    ]);

    const enabling = setScheduleEnabled(database(query), 'user-1', 'task-1', true, {
      planTier: UNCEILINGED_PLAN,
      now: new Date('2026-07-15T13:00:00.000Z'),
    });

    await expect(enabling).rejects.toBeInstanceOf(ScheduleConflictError);
    await expect(enabling).rejects.toThrow(
      `This routine reached its ${formatCredits(CAP_CREDITS)} cap after using ${formatCredits(CAP_CREDITS)}. Raise the cap to run it again.`,
    );
    expect(query).toHaveBeenCalledOnce();
  });

  it('refuses a manual run of a routine that has spent its cap', async () => {
    const query = vi.fn().mockResolvedValueOnce([cappedRow]).mockResolvedValueOnce([]);
    const creditsUsed = vi.fn(async () => [{ used: String(CAP_MICROUSD + 1) }]);

    await expect(
      createManualScheduleRun(database(query, vi.fn(), creditsUsed), {
        userId: 'user-1',
        taskId: 'task-1',
        idempotencyKey: 'manual-capped',
      }),
    ).rejects.toBeInstanceOf(ScheduleConflictError);
    expect(creditsUsed).toHaveBeenCalledWith(expect.any(String), ['user-1', 'task-1']);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('pauses a routine whose run spent the rest of its cap, and keeps the result as the run wrote it', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([{ ...cappedRow, credits_used_microusd: String(CAP_MICROUSD) }])
      .mockResolvedValueOnce([runRow('success')])
      .mockResolvedValueOnce([{ id: 'task-1' }]);

    await finalizeScheduleRun(database(query), claim, {
      status: 'success',
      result: { text: 'Done' },
      completedAt: new Date('2026-07-15T12:00:02.000Z'),
    });

    const [, runParams] = query.mock.calls[1] as [string, unknown[]];
    expect(JSON.parse(String(runParams[3]))).toEqual({ text: 'Done' });
    const [taskSql, taskParams] = query.mock.calls[2] as [string, unknown[]];
    expect(taskSql).toContain("then 'credit_cap_reached'");
    expect(taskParams.at(-1)).toBe(true);
    expect(taskParams).toContain('paused');
  });

  it('keeps a routine under its cap running after a run', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([
        { ...cappedRow, credits_used_microusd: String(microusdFromCredits(10)) },
      ])
      .mockResolvedValueOnce([runRow('success')])
      .mockResolvedValueOnce([{ id: 'task-1' }]);

    await finalizeScheduleRun(database(query), claim, {
      status: 'success',
      result: { text: 'Done' },
      completedAt: new Date('2026-07-15T12:00:02.000Z'),
    });

    const [, taskParams] = query.mock.calls[2] as [string, unknown[]];
    expect(taskParams.at(-1)).toBe(false);
    expect(taskParams).not.toContain('paused');
  });

  it('shows each run what its linked charges cost, and no figure for a run with none', async () => {
    const query = vi.fn().mockResolvedValue([
      { owner_task_id: 'task-1', ...runRow('success'), credits_used_microusd: '6250' },
      { owner_task_id: 'task-1', ...runRow('failed'), id: 'run-2', credits_used_microusd: null },
    ]);

    const runs = await listScheduleRuns(database(query), 'user-1', 'task-1', {
      limit: 10,
      offset: 0,
    });

    expect(runs.map((run) => [run.id, run.creditsUsed])).toEqual([
      ['run-1', 1.25],
      ['run-2', null],
    ]);
    const [sql] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('charge.scheduled_task_run_id = paged_runs.id');
    // A run is priced in credits only where credits paid for it, never the plan.
    expect(sql).toContain('filter (where charge.is_overage)');
    expect(sql).toContain("charge.status = 'completed'");
  });
});

describe('schedule creation cancellation', () => {
  const input: ScheduleInput = {
    name: 'Daily briefing',
    prompt: 'Brief me',
    recurrence: 'daily',
    timeOfDay: '12:00',
    timezone: 'UTC',
  };

  it('does not insert after cancellation during project ownership lookup', async () => {
    const controller = new AbortController();
    const projectId = '11111111-1111-4111-8111-111111111111';
    const query = vi.fn(async () => {
      controller.abort();
      return [{ id: projectId }];
    });
    await expect(
      createScheduleWithPlan(
        database(query),
        'user-1',
        { ...input, projectId },
        {
          planTier: 'max',
          signal: controller.signal,
          now: new Date('2026-07-15T11:00:00.000Z'),
        },
      ),
    ).rejects.toBe(controller.signal.reason);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('keeps a successful insert receipt when cancellation arrives after dispatch', async () => {
    const controller = new AbortController();
    const query = vi.fn(async () => {
      controller.abort();
      return [taskRow];
    });
    await expect(
      createScheduleWithPlan(database(query), 'user-1', input, {
        planTier: 'max',
        signal: controller.signal,
        now: new Date('2026-07-15T11:00:00.000Z'),
      }),
    ).resolves.toMatchObject({ id: taskRow.id });
    expect(query).toHaveBeenCalledTimes(1);
  });
});

describe('editing a schedule that is waiting for approval', () => {
  const requestedAt = new Date('2026-07-15T12:00:05.000Z');
  const approval = {
    checkpoint: {
      sessionId: 'session-1',
      turnId: 'turn-1',
      nextEventSequence: 3,
      completedSteps: 1,
      messages: [],
      pendingToolCalls: [
        { id: 'call-1', qualifiedName: 'send_email', args: {}, approvalScopes: [] },
      ],
      route: {
        provider: 'provider',
        providerModelId: 'provider-model',
        modelKey: 'model-key',
        routeId: 'route-1',
      },
      sensitiveContextPresent: false,
    },
    toolCalls: [{ id: 'call-1', name: 'send_email', summary: 'Send the briefing', input: null }],
  } as unknown as NonNullable<ScheduledExecutionResult['approval']>;

  function approvalDatabase() {
    const task: Record<string, unknown> = { ...taskRow, next_execution_at: null };
    const run: Record<string, unknown> = { ...runRow('success'), status: 'running' };
    const query = async (sql: string, params: unknown[] = []) => {
      if (sql.includes('for update of task')) return [{ ...task, credits_used_microusd: '0' }];
      if (sql.includes('from scheduled_tasks where id = $1')) return [task];
      if (sql.includes('from scheduled_task_runs where id = $1')) return [run];
      if (sql.includes("set status = 'awaiting_approval'")) {
        Object.assign(run, {
          status: 'awaiting_approval',
          result: JSON.parse(params[2] as string),
          approval_checkpoint: JSON.parse(params[3] as string),
          approval_request: JSON.parse(params[4] as string),
          approval_requested_at: params[5],
          approval_expires_at: params[6],
          lease_expires_at: null,
        });
        return [run];
      }
      if (sql.includes("set status = 'running'")) {
        Object.assign(run, { status: 'running', approval_checkpoint: null });
        return [run];
      }
      if (sql.includes('update scheduled_tasks') && sql.includes('set name = $3')) {
        Object.assign(task, {
          name: params[2],
          is_enabled: params[9],
          status: params[14],
          paused_reason: params[27],
        });
        return [task];
      }
      if (sql.includes("set status = 'active', is_enabled = true")) {
        if (task['paused_reason'] !== 'approval_required') return [];
        Object.assign(task, { status: 'active', is_enabled: true, paused_reason: null });
        return [task];
      }
      return [];
    };
    const execute = vi.fn(async (sql: string) => {
      if (sql.includes("paused_reason = 'approval_required'")) {
        Object.assign(task, {
          status: 'paused',
          is_enabled: false,
          paused_reason: 'approval_required',
        });
      }
      return 1;
    });
    return { db: database(query, execute), task };
  }

  async function parkForApproval(db: DatabaseAdapter) {
    await processClaimedScheduleRun(
      db,
      claim,
      vi.fn(async () => ({ text: 'Waiting', model: 'auto-balanced', approval })),
      { timeoutMs: 1_000, now: () => requestedAt },
    );
  }

  it('keeps the schedule resumable when it is renamed while waiting for approval', async () => {
    const { db, task } = approvalDatabase();
    await parkForApproval(db);
    expect(task).toMatchObject({ status: 'paused', paused_reason: 'approval_required' });

    const renamed = await updateSchedule(
      db,
      'user-1',
      'task-1',
      { name: 'Weekly briefing' },
      { now: requestedAt },
    );
    expect(renamed).toMatchObject({
      name: 'Weekly briefing',
      status: 'paused',
      pausedReason: 'approval_required',
    });

    const resumed = await claimScheduleRunApproval(db, {
      userId: 'user-1',
      taskId: 'task-1',
      runId: 'run-1',
      approval: { decision: 'approved', toolCallIds: ['call-1'] },
      now: requestedAt,
    });

    expect(resumed.claim.task).toMatchObject({
      name: 'Weekly briefing',
      status: 'active',
      isEnabled: true,
      pausedReason: null,
    });
  });

  it('lifts the pause when the owner re-enables the schedule in the same edit', async () => {
    const { db } = approvalDatabase();
    await parkForApproval(db);

    const enabled = await updateSchedule(
      db,
      'user-1',
      'task-1',
      { isActive: true },
      { now: requestedAt },
    );

    expect(enabled).toMatchObject({ status: 'active', isEnabled: true, pausedReason: null });
  });
});
