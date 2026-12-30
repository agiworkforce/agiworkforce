import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

type ClaimedUserScopeDbModule = typeof import('@/lib/server/claimed-user-scope-db');
type ScheduleRunChatModule = typeof import('../schedule-run-chat');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  postAgentThreadCard: vi.fn(),
  enqueueJob: vi.fn(),
  evaluateScheduleCondition: vi.fn(),
  captureWorkerFailure: vi.fn(),
}));

vi.mock('@/lib/server/claimed-user-scope-db', async (importOriginal) => ({
  ...(await importOriginal<ClaimedUserScopeDbModule>()),
  createClaimedUserScopedDb: vi.fn((db: DatabaseAdapter) => db),
}));
vi.mock('../schedule-run-chat', async (importOriginal) => ({
  ...(await importOriginal<ScheduleRunChatModule>()),
  writeScheduleRunIntoChat: vi.fn(async () => null),
}));
vi.mock('@/lib/agents/agent-thread-cards', () => ({
  postAgentThreadCard: mocks.postAgentThreadCard,
}));
vi.mock('@/lib/jobs/job-service', async (importOriginal) => ({
  ...(await importOriginal<JobServiceModule>()),
  enqueueJob: mocks.enqueueJob,
}));
vi.mock('../schedule-condition-service', () => ({
  evaluateScheduleCondition: mocks.evaluateScheduleCondition,
}));
vi.mock('@/lib/observability/error-capture', async (importOriginal) => ({
  ...(await importOriginal<ErrorCaptureModule>()),
  captureWorkerFailure: mocks.captureWorkerFailure,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  finalizeScheduleRun,
  processClaimedScheduleRun,
  type ClaimedScheduleRun,
  type ScheduledTaskExecutor,
} from '../schedule-service';

type JobServiceModule = typeof import('@/lib/jobs/job-service');
type ErrorCaptureModule = typeof import('@/lib/observability/error-capture');
type LoggerModule = typeof import('@/lib/logger');

const USER = 'user-1';
const AGENT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const TASK = '11111111-1111-4111-8111-111111111111';
const RUN = '22222222-2222-4222-8222-222222222222';
const SCHEDULED_FOR = '2026-07-15T12:00:00.000Z';
const COMPLETED = new Date('2026-07-15T12:00:02.000Z');

const taskRow = {
  id: TASK,
  user_id: USER,
  organization_id: null,
  project_id: null,
  agent_id: AGENT,
  name: 'UTC clock',
  description: null,
  schedule_type: 'interval',
  cron_expression: null,
  execute_at: null,
  interval_ms: 900_000,
  timezone: 'UTC',
  is_enabled: true,
  expires_at: null,
  max_executions: null,
  execution_count: 1,
  action_type: 'agent',
  action_config: null,
  prompt: 'Post the UTC time',
  model: 'auto',
  status: 'active',
  last_executed_at: SCHEDULED_FOR,
  next_execution_at: null,
  last_error: null,
  metadata: null,
  created_at: '2026-07-01T00:00:00.000Z',
  updated_at: SCHEDULED_FOR,
  retry_max_attempts: 0,
  retry_backoff_seconds: 300,
  credits_used_microusd: '0',
};

function claimFor(overrides: Partial<ClaimedScheduleRun['task']> = {}): ClaimedScheduleRun {
  return {
    runId: RUN,
    scheduledFor: SCHEDULED_FOR,
    attemptCount: 1,
    scope: { userId: USER, organizationId: null },
    task: {
      id: TASK,
      userId: USER,
      name: 'UTC clock',
      description: null,
      scheduleType: 'interval',
      cronExpression: null,
      executeAt: null,
      intervalMs: 900_000,
      timezone: 'UTC',
      isEnabled: true,
      expiresAt: null,
      maxExecutions: null,
      executionCount: 1,
      actionType: 'agent',
      actionConfig: null,
      prompt: 'Post the UTC time',
      model: 'auto',
      status: 'active',
      lastExecutedAt: SCHEDULED_FOR,
      nextExecutionAt: null,
      lastError: null,
      metadata: null,
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: SCHEDULED_FOR,
      agentId: AGENT,
      ...overrides,
    } as ClaimedScheduleRun['task'],
  };
}

interface World {
  /** The task row exists. Postgres removes the run's row with it (on delete cascade). */
  taskExists: boolean;
  runStatus: 'running' | 'success' | 'failed' | 'timeout' | 'cancelled';
  agentId: string | null;
  retryMax: number;
  committed: boolean;
}

function runRowOf(world: World, status: string, result: unknown, error: string | null) {
  return {
    id: RUN,
    task_id: TASK,
    status,
    trigger_source: 'schedule',
    scheduled_for: SCHEDULED_FOR,
    started_at: SCHEDULED_FOR,
    completed_at: COMPLETED.toISOString(),
    duration_ms: 2000,
    result,
    error,
    idempotency_key: `schedule:${SCHEDULED_FOR}`,
    lease_expires_at: null,
    attempt_count: 1,
    agent: world.agentId,
  };
}

function worldDatabase(world: World) {
  const executes: string[] = [];
  const build = (): DatabaseAdapter =>
    ({
      query: async (sql: string, params: unknown[] = []) => {
        if (sql.includes('for update of task')) {
          return world.taskExists
            ? [{ ...taskRow, agent_id: world.agentId, retry_max_attempts: world.retryMax }]
            : [];
        }
        if (sql.includes('update scheduled_task_runs') && sql.includes('returning *')) {
          if (!world.taskExists || world.runStatus !== 'running') return [];
          world.runStatus = params[0] as World['runStatus'];
          return [
            runRowOf(
              world,
              params[0] as string,
              JSON.parse(params[3] as string),
              params[4] as string | null,
            ),
          ];
        }
        if (sql.includes('from scheduled_task_runs where id = $1')) {
          return world.taskExists
            ? [runRowOf(world, world.runStatus, { text: 'earlier answer' }, null)]
            : [];
        }
        if (sql.includes('update scheduled_tasks')) return [{ id: TASK }];
        return [];
      },
      execute: vi.fn(async (sql: string) => {
        executes.push(sql);
        return 1;
      }),
      transaction: async <T>(callback: (db: DatabaseAdapter) => Promise<T>): Promise<T> => {
        const result = await callback(build());
        world.committed = true;
        return result;
      },
    }) as unknown as DatabaseAdapter;
  return { db: build(), executes };
}

function freshWorld(overrides: Partial<World> = {}): World {
  return {
    taskExists: true,
    runStatus: 'running',
    agentId: AGENT,
    retryMax: 0,
    committed: false,
    ...overrides,
  };
}

const ANSWER = 'It is 12:15 UTC.';
const succeeds: ScheduledTaskExecutor = async () => ({ text: ANSWER, model: 'model-1' });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.postAgentThreadCard.mockResolvedValue({
    status: 'posted',
    conversationId: 'c',
    messageId: 'm',
  });
  mocks.enqueueJob.mockResolvedValue(undefined);
});

describe('an agent-bound run posts its result to the agent thread', () => {
  it('posts one update card, after the run is committed', async () => {
    const world = freshWorld();
    const { db } = worldDatabase(world);
    mocks.postAgentThreadCard.mockImplementation(async () => {
      expect(world.committed).toBe(true);
      return { status: 'posted', conversationId: 'c', messageId: 'm' };
    });

    const run = await processClaimedScheduleRun(db, claimFor(), succeeds, {
      timeoutMs: 1_000,
      now: () => COMPLETED,
    });

    expect(run.status).toBe('success');
    expect(mocks.postAgentThreadCard).toHaveBeenCalledTimes(1);
    expect(mocks.postAgentThreadCard).toHaveBeenCalledWith(expect.anything(), {
      agentId: AGENT,
      userId: USER,
      card: {
        kind: 'update',
        source: { type: 'schedule_run', scheduleRunId: RUN },
        title: 'UTC clock',
        summary: ANSWER,
        status: 'done',
        link: `/open/schedule/${TASK}`,
      },
    });
  });

  it('never posts a second card when the same run is finalized again', async () => {
    const world = freshWorld();
    const { db } = worldDatabase(world);
    const claim = claimFor();
    const outcome = {
      status: 'success' as const,
      result: { text: ANSWER },
      completedAt: COMPLETED,
    };

    await finalizeScheduleRun(db, claim, outcome);
    await finalizeScheduleRun(db, claim, outcome);

    expect(mocks.postAgentThreadCard).toHaveBeenCalledTimes(1);
  });

  it('keeps the summary within the card limit', async () => {
    const { db } = worldDatabase(freshWorld());
    await finalizeScheduleRun(db, claimFor(), {
      status: 'success',
      result: { text: 'x'.repeat(5_000) },
      completedAt: COMPLETED,
    });
    const card = mocks.postAgentThreadCard.mock.calls[0]?.[1].card;
    expect(card.summary.length).toBeLessThanOrEqual(1_000);
  });

  it('posts nothing for a schedule no agent owns', async () => {
    const { db } = worldDatabase(freshWorld({ agentId: null }));
    await finalizeScheduleRun(db, claimFor({ agentId: null }), {
      status: 'success',
      result: { text: ANSWER },
      completedAt: COMPLETED,
    });
    expect(mocks.postAgentThreadCard).not.toHaveBeenCalled();
  });

  it('posts a failed card for a run that failed with no retry left', async () => {
    const { db } = worldDatabase(freshWorld());
    await finalizeScheduleRun(db, claimFor(), {
      status: 'failed',
      error: 'provider unavailable',
      completedAt: COMPLETED,
    });
    expect(mocks.postAgentThreadCard).toHaveBeenCalledTimes(1);
    expect(mocks.postAgentThreadCard.mock.calls[0]?.[1].card).toMatchObject({
      kind: 'update',
      status: 'failed',
      summary: 'provider unavailable',
    });
  });

  it('posts nothing for a failed attempt that will be retried', async () => {
    const { db } = worldDatabase(freshWorld({ retryMax: 2 }));
    await finalizeScheduleRun(db, claimFor(), {
      status: 'failed',
      error: 'provider unavailable',
      completedAt: COMPLETED,
    });
    expect(mocks.postAgentThreadCard).not.toHaveBeenCalled();
  });

  it('posts nothing for a cancelled run', async () => {
    const { db } = worldDatabase(freshWorld());
    await finalizeScheduleRun(db, claimFor(), {
      status: 'cancelled',
      error: 'stopped',
      completedAt: COMPLETED,
    });
    expect(mocks.postAgentThreadCard).not.toHaveBeenCalled();
  });

  it('still finishes the run when the card cannot be posted', async () => {
    const { db } = worldDatabase(freshWorld());
    mocks.postAgentThreadCard.mockRejectedValue(new Error('thread unavailable'));
    const run = await processClaimedScheduleRun(db, claimFor(), succeeds, {
      timeoutMs: 1_000,
      now: () => COMPLETED,
    });
    expect(run.status).toBe('success');
  });
});

describe('a run whose schedule was deleted while it ran', () => {
  const gone = () => freshWorld({ taskExists: false });

  it('ends as cancelled, with no error, no card and no notice, after the agent was deleted', async () => {
    const { db } = worldDatabase(gone());
    const run = await processClaimedScheduleRun(db, claimFor(), succeeds, {
      timeoutMs: 1_000,
      now: () => COMPLETED,
    });
    expect(run).toMatchObject({ id: RUN, taskId: TASK, status: 'cancelled' });
    expect(mocks.postAgentThreadCard).not.toHaveBeenCalled();
    expect(mocks.enqueueJob).not.toHaveBeenCalled();
    expect(mocks.captureWorkerFailure).not.toHaveBeenCalled();
  });

  it('ends as cancelled, not failed, when the executor failed because the agent is gone', async () => {
    const { db } = worldDatabase(gone());
    const run = await processClaimedScheduleRun(
      db,
      claimFor(),
      async () => {
        throw new Error(
          'This agent was deleted or is no longer shared with you. Start a new chat to continue.',
        );
      },
      { timeoutMs: 1_000, now: () => COMPLETED },
    );
    expect(run.status).toBe('cancelled');
    expect(mocks.postAgentThreadCard).not.toHaveBeenCalled();
    expect(mocks.enqueueJob).not.toHaveBeenCalled();
    expect(mocks.captureWorkerFailure).not.toHaveBeenCalled();
  });

  it('still reports a failure for a schedule that is there', async () => {
    const { db } = worldDatabase(freshWorld());
    const run = await processClaimedScheduleRun(
      db,
      claimFor(),
      async () => {
        throw new Error('provider unavailable');
      },
      { timeoutMs: 1_000, now: () => COMPLETED },
    );
    expect(run.status).toBe('failed');
    expect(mocks.captureWorkerFailure).toHaveBeenCalledTimes(1);
  });
});

describe('a monitor: a schedule with a condition the server checks', () => {
  const watch = { kind: 'url_changed', url: 'https://example.com/releases.atom' } as const;

  it('runs nothing and sends nothing while the condition does not hold', async () => {
    const { db } = worldDatabase(freshWorld());
    const execute = vi.fn(succeeds);
    mocks.evaluateScheduleCondition.mockResolvedValue({
      checkedAt: COMPLETED.toISOString(),
      met: false,
      detail: 'The watched page has not changed',
      contentSha256: 'a'.repeat(64),
    });

    const run = await processClaimedScheduleRun(
      db,
      claimFor({ condition: watch, conditionState: null }),
      execute,
      { timeoutMs: 1_000, now: () => COMPLETED },
    );

    expect(run.status).toBe('cancelled');
    expect(execute).not.toHaveBeenCalled();
    expect(mocks.postAgentThreadCard).not.toHaveBeenCalled();
    expect(mocks.enqueueJob).not.toHaveBeenCalled();
  });

  it('runs, posts the card and notifies once the condition holds', async () => {
    const { db } = worldDatabase(freshWorld());
    const execute = vi.fn(succeeds);
    mocks.evaluateScheduleCondition.mockResolvedValue({
      checkedAt: COMPLETED.toISOString(),
      met: true,
      detail: 'The watched page changed',
      contentSha256: 'b'.repeat(64),
    });

    const run = await processClaimedScheduleRun(
      db,
      claimFor({ condition: watch, conditionState: null }),
      execute,
      { timeoutMs: 1_000, now: () => COMPLETED },
    );

    expect(run.status).toBe('success');
    expect(execute).toHaveBeenCalledTimes(1);
    expect(mocks.postAgentThreadCard).toHaveBeenCalledTimes(1);
    expect(mocks.enqueueJob).toHaveBeenCalledTimes(1);
  });

  it('decides the condition from the fetched page, never from the model', async () => {
    const { db } = worldDatabase(freshWorld());
    // The model answers that something changed; the server's own check says it did not.
    const claims = vi.fn(async () => ({
      text: 'The watched page changed: a new release is out.',
      model: 'model-1',
    }));
    mocks.evaluateScheduleCondition.mockResolvedValue({
      checkedAt: COMPLETED.toISOString(),
      met: false,
      detail: 'The watched page has not changed',
      contentSha256: 'a'.repeat(64),
    });
    await processClaimedScheduleRun(db, claimFor({ condition: watch }), claims, {
      timeoutMs: 1_000,
      now: () => COMPLETED,
    });
    expect(claims).not.toHaveBeenCalled();
    expect(mocks.postAgentThreadCard).not.toHaveBeenCalled();
  });
});
