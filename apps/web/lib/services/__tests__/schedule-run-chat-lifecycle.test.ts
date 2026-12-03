import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

type ClaimedUserScopeDbModule = typeof import('@/lib/server/claimed-user-scope-db');
type ScheduleRunChatModule = typeof import('../schedule-run-chat');
type JobServiceModule = typeof import('@/lib/jobs/job-service');

const chat = vi.hoisted(() => ({ write: vi.fn() }));
const jobs = vi.hoisted(() => ({ enqueue: vi.fn() }));

vi.mock('@/lib/server/claimed-user-scope-db', async (importOriginal) => ({
  ...(await importOriginal<ClaimedUserScopeDbModule>()),
  createClaimedUserScopedDb: vi.fn((db: DatabaseAdapter) => db),
}));
vi.mock('../schedule-run-chat', async (importOriginal) => ({
  ...(await importOriginal<ScheduleRunChatModule>()),
  writeScheduleRunIntoChat: chat.write,
}));
vi.mock('@/lib/jobs/job-service', async (importOriginal) => ({
  ...(await importOriginal<JobServiceModule>()),
  enqueueJob: jobs.enqueue,
}));

import {
  listRecentScheduleRuns,
  listScheduleRuns,
  processClaimedScheduleRun,
  type ClaimedScheduleRun,
} from '../schedule-service';

const ORG = '11111111-1111-4111-8111-111111111111';

const taskRow = {
  id: 'task-1',
  user_id: 'user-1',
  organization_id: ORG,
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

function runRow(status: 'success' | 'failed', extra: Record<string, unknown> = {}) {
  return {
    id: 'run-1',
    task_id: 'task-1',
    status,
    trigger_source: 'manual',
    scheduled_for: '2026-07-15T12:00:00.000Z',
    started_at: '2026-07-15T12:00:00.000Z',
    completed_at: '2026-07-15T12:00:02.000Z',
    duration_ms: 2000,
    result: status === 'success' ? { text: 'Done' } : null,
    error: status === 'success' ? null : 'provider unavailable',
    idempotency_key: 'manual:run-now-0001',
    lease_expires_at: null,
    attempt_count: 1,
    ...extra,
  };
}

const claim: ClaimedScheduleRun = {
  runId: 'run-1',
  scheduledFor: '2026-07-15T12:00:00.000Z',
  triggerSource: 'manual',
  scope: { userId: 'user-1', organizationId: ORG },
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

type QueryFn = (sql: string, params?: unknown[]) => unknown;

function database(query: QueryFn): DatabaseAdapter {
  return {
    query: (sql: string, params?: unknown[]) =>
      sql.includes('and scheduled_task_id = $2') ? [{ used: 0 }] : query(sql, params),
    execute: vi.fn(),
    transaction: vi.fn(async (callback: (db: DatabaseAdapter) => Promise<unknown>) =>
      callback(database(query)),
    ),
    withUser: vi.fn(),
    dispose: vi.fn(),
  } as unknown as DatabaseAdapter;
}

beforeEach(() => {
  chat.write.mockReset();
  jobs.enqueue.mockReset();
});

describe('a scheduled run and its chat', () => {
  it('writes a successful run into the task chat before announcing it, and returns that chat', async () => {
    const order: string[] = [];
    chat.write.mockImplementation(async () => {
      order.push('chat');
      return 'conv-task';
    });
    jobs.enqueue.mockImplementation(async () => {
      order.push('notify');
    });
    const query = vi
      .fn()
      .mockResolvedValueOnce([taskRow])
      .mockResolvedValueOnce([runRow('success')])
      .mockResolvedValueOnce([{ id: 'task-1' }]);
    const db = database(query);

    const run = await processClaimedScheduleRun(
      db,
      claim,
      vi.fn().mockResolvedValue({ text: 'Done', model: 'm' }),
      {
        timeoutMs: 1000,
        now: () => new Date('2026-07-15T12:00:02.000Z'),
      },
    );

    expect(run).toMatchObject({ status: 'success', conversationId: 'conv-task' });
    expect(chat.write).toHaveBeenCalledWith(db, {
      userId: 'user-1',
      organizationId: ORG,
      taskId: 'task-1',
      runId: 'run-1',
    });
    expect(order).toEqual(['chat', 'notify']);
  });

  it('still finishes and announces a successful run whose chat could not be written', async () => {
    chat.write.mockResolvedValue(null);
    const query = vi
      .fn()
      .mockResolvedValueOnce([taskRow])
      .mockResolvedValueOnce([runRow('success')])
      .mockResolvedValueOnce([{ id: 'task-1' }]);

    const run = await processClaimedScheduleRun(
      database(query),
      claim,
      vi.fn().mockResolvedValue({ text: 'Done', model: 'm' }),
      {
        timeoutMs: 1000,
        now: () => new Date('2026-07-15T12:00:02.000Z'),
      },
    );

    expect(run).toMatchObject({ status: 'success', conversationId: null, output: 'Done' });
    expect(jobs.enqueue).toHaveBeenCalledTimes(1);
  });

  it('writes nothing into a chat for a failed run', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([taskRow])
      .mockResolvedValueOnce([runRow('failed')])
      .mockResolvedValueOnce([{ id: 'task-1' }]);

    const run = await processClaimedScheduleRun(
      database(query),
      claim,
      vi.fn().mockRejectedValue(new Error('provider unavailable')),
      { timeoutMs: 1000, now: () => new Date('2026-07-15T12:00:02.000Z') },
    );

    expect(run.status).toBe('failed');
    expect(chat.write).not.toHaveBeenCalled();
  });
});

describe('listing runs with their chat', () => {
  it('names a run chat only while that chat exists and is not deleted', async () => {
    const query = vi.fn().mockResolvedValue([
      {
        owner_task_id: 'task-1',
        ...runRow('success', {
          id: 'run-live',
          answer_conversation_id: 'conv-1',
          open_conversation_id: 'conv-1',
        }),
      },
      {
        owner_task_id: 'task-1',
        ...runRow('success', {
          id: 'run-gone',
          answer_conversation_id: 'conv-2',
          open_conversation_id: null,
        }),
      },
      {
        owner_task_id: 'task-1',
        ...runRow('success', {
          id: 'run-old',
          answer_conversation_id: null,
          open_conversation_id: null,
        }),
      },
    ]);

    const runs = await listScheduleRuns(database(query), 'user-1', 'task-1', {
      limit: 3,
      offset: 0,
    });

    expect(runs.map((run) => [run.id, run.conversationId])).toEqual([
      ['run-live', 'conv-1'],
      ['run-gone', null],
      ['run-old', null],
    ]);
    const [sql] = query.mock.calls[0] as [string];
    expect(sql).toContain('where conversation.id = paged_runs.answer_conversation_id');
    expect(sql).toContain('and conversation.user_id = $2');
    expect(sql).toContain('and conversation.deleted_at is null) as open_conversation_id');
  });

  it('names the chat on the recent runs every surface lists', async () => {
    const query = vi.fn().mockResolvedValue([
      {
        ...runRow('success', { answer_conversation_id: 'conv-1', open_conversation_id: 'conv-1' }),
        task_name: 'Daily briefing',
        page_sort_key: '2026-07-15T12:00:00.000000Z',
      },
    ]);

    const page = await listRecentScheduleRuns(database(query), 'user-1', {
      limit: 10,
      cursor: null,
    });

    expect(page.runs[0]).toMatchObject({ taskName: 'Daily briefing', conversationId: 'conv-1' });
    const [sql] = query.mock.calls[0] as [string];
    expect(sql).toContain('where conversation.id = run.answer_conversation_id');
    expect(sql).toContain('and conversation.user_id = $1');
  });
});
