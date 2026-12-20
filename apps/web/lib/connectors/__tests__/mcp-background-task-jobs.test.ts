import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const tasks = vi.hoisted(() => ({ active: vi.fn(), poll: vi.fn() }));
const jobs = vi.hoisted(() => ({ enqueue: vi.fn() }));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({}),
}));
vi.mock('@/lib/server/claimed-user-scope-db', async (importOriginal) => ({
  ...(await importOriginal<ClaimedScopeModule>()),
  createClaimedUserScopedDb: () => ({}),
}));
vi.mock('@/lib/jobs/job-service', async (importOriginal) => ({
  ...(await importOriginal<JobServiceModule>()),
  enqueueJob: jobs.enqueue,
}));
vi.mock('../mcp-background-tasks', async (importOriginal) => ({
  ...(await importOriginal<TasksModule>()),
  activeMcpBackgroundTasksForTurn: tasks.active,
  pollMcpBackgroundTask: tasks.poll,
}));

type NeonDbModule = typeof import('@/lib/server/neon-db');
type ClaimedScopeModule = typeof import('@/lib/server/claimed-user-scope-db');
type JobServiceModule = typeof import('@/lib/jobs/job-service');
type TasksModule = typeof import('../mcp-background-tasks');

import {
  MCP_TASK_POLL_ROUND_MS,
  MCP_TASK_POLLS_PER_OWNER,
  pollMcpTasksForTurn,
  runMcpTaskPollJob,
} from '../mcp-background-task-jobs';

const owner = { userId: 'user-1', organizationId: null };

function taskRow(id: string) {
  return { id, next_poll_at: new Date().toISOString() };
}

beforeEach(() => {
  tasks.active.mockReset();
  tasks.poll.mockReset();
  jobs.enqueue.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('live polls during a turn', () => {
  it('cuts a hung server off at the round deadline and runs at most the owner share at once', async () => {
    vi.useFakeTimers();
    tasks.active.mockResolvedValue([taskRow('a'), taskRow('b'), taskRow('c')]);
    let running = 0;
    let peak = 0;
    tasks.poll.mockImplementation(
      (_db: unknown, _input: unknown, deps: { signal?: AbortSignal }) =>
        new Promise((resolve) => {
          running += 1;
          peak = Math.max(peak, running);
          deps.signal?.addEventListener('abort', () => {
            running -= 1;
            resolve({ kind: 'skipped' });
          });
        }),
    );
    let settled = false;
    const polled = pollMcpTasksForTurn(owner, 'turn-1').then((state) => {
      settled = true;
      return state;
    });
    await vi.advanceTimersByTimeAsync(MCP_TASK_POLL_ROUND_MS);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(MCP_TASK_POLL_ROUND_MS);
    expect(settled).toBe(true);
    expect(peak).toBe(MCP_TASK_POLLS_PER_OWNER);
    expect((await polled).active).toBe(3);
  });
});

describe('the live wait of a turn', () => {
  it('stops polling when the wait runs out, leaving the rest to the queue', async () => {
    vi.useFakeTimers();
    tasks.active.mockResolvedValue(Array.from({ length: 16 }, (_, index) => taskRow(`t${index}`)));
    tasks.poll.mockImplementation(
      (_db: unknown, _input: unknown, deps: { signal?: AbortSignal }) =>
        new Promise((resolve) =>
          deps.signal?.addEventListener('abort', () => resolve({ kind: 'skipped' })),
        ),
    );
    let settled = false;
    const polled = pollMcpTasksForTurn(owner, 'turn-1', undefined, 30_000).then((state) => {
      settled = true;
      return state;
    });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(settled).toBe(true);
    expect(tasks.poll.mock.calls.length).toBeLessThanOrEqual(2 * MCP_TASK_POLLS_PER_OWNER);
    expect((await polled).active).toBe(16);
  });
});

describe('queued polls', () => {
  function context(running: number) {
    return {
      job: {
        id: 'job-9',
        userId: 'user-1',
        organizationId: null,
        payload: { taskRowId: 'task-row-1', expectedSeq: 3 },
      },
      db: { query: vi.fn(async () => [{ count: String(running) }]) },
      signal: new AbortController().signal,
      isFinalAttempt: false,
    } as never;
  }

  it('steps aside when the account already uses its share of the queue', async () => {
    const result = await runMcpTaskPollJob(context(MCP_TASK_POLLS_PER_OWNER));
    expect(result).toEqual({ deferred: 'owner_busy' });
    expect(tasks.poll).not.toHaveBeenCalled();
    expect(jobs.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        kind: 'mcp-tasks.poll',
        payload: { taskRowId: 'task-row-1', expectedSeq: 3 },
        idempotencyKey: 'mcp-task-poll:task-row-1:3:busy:job-9',
      }),
    );
  });

  it('polls under a round deadline when the account has room', async () => {
    tasks.poll.mockResolvedValue({ kind: 'skipped' });
    await runMcpTaskPollJob(context(0));
    const deps = tasks.poll.mock.calls[0]?.[2] as { signal?: AbortSignal };
    expect(deps.signal).toBeInstanceOf(AbortSignal);
    expect(deps.signal?.aborted).toBe(false);
  });
});
