import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { AGENT_ID, OWNER, TEAMMATE } from './agent-fixtures';

vi.mock('server-only', () => ({}));

const runs = vi.hoisted(() => ({
  requestCloudAgentRunCancellation: vi.fn(),
  cancelHumanHeldCloudAgentRun: vi.fn(),
}));

type RunServiceModule = typeof import('@/lib/services/cloud-agent-run-service');
vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<RunServiceModule>()),
  requestCloudAgentRunCancellation: runs.requestCloudAgentRunCancellation,
  cancelHumanHeldCloudAgentRun: runs.cancelHumanHeldCloudAgentRun,
}));

const { stopActiveAgentRuns } = await import('../agent-stop');

interface Call {
  sql: string;
  params: unknown[];
}

function serviceDb(activeRuns: { id: string; user_id: string }[], cancelledSchedules = 0) {
  const calls: Call[] = [];
  const db = {
    query: async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      return sql.includes('from public.cloud_agent_runs') ? activeRuns : [];
    },
    execute: async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      return cancelledSchedules;
    },
  } as unknown as DatabaseAdapter;
  return { db, calls };
}

describe('stopActiveAgentRuns', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    runs.requestCloudAgentRunCancellation.mockImplementation(
      async (_db: unknown, input: { runId: string }) => ({ id: input.runId, state: 'running' }),
    );
    runs.cancelHumanHeldCloudAgentRun.mockResolvedValue({});
  });

  it('asks every active run of the agent to stop, for every person who has one', async () => {
    const { db, calls } = serviceDb([
      { id: 'run-a', user_id: OWNER },
      { id: 'run-b', user_id: TEAMMATE },
    ]);
    await stopActiveAgentRuns(db, AGENT_ID);

    expect(runs.requestCloudAgentRunCancellation).toHaveBeenCalledWith(db, {
      userId: OWNER,
      runId: 'run-a',
    });
    expect(runs.requestCloudAgentRunCancellation).toHaveBeenCalledWith(db, {
      userId: TEAMMATE,
      runId: 'run-b',
    });
    const select = calls.find((call) => call.sql.includes('from public.cloud_agent_runs'));
    expect(select?.sql).toContain('agent_id = $1');
    expect(select?.params[0]).toBe(AGENT_ID);
    expect(select?.params[1]).toEqual(
      expect.arrayContaining([
        'queued',
        'running',
        'awaiting_approval',
        'awaiting_input',
        'paused',
      ]),
    );
    expect(select?.params[1]).not.toContain('completed');
    expect(select?.params[1]).not.toContain('cancelled');
  });

  it('ends a run parked on a person at once, because no executor is polling it', async () => {
    runs.requestCloudAgentRunCancellation.mockImplementation(
      async (_db: unknown, input: { runId: string }) => ({
        id: input.runId,
        state: 'awaiting_approval',
        workState: 'awaiting_approval',
      }),
    );
    const { db } = serviceDb([{ id: 'run-a', user_id: OWNER }]);
    await stopActiveAgentRuns(db, AGENT_ID);
    expect(runs.cancelHumanHeldCloudAgentRun).toHaveBeenCalledWith(db, {
      userId: OWNER,
      runId: 'run-a',
    });
  });

  it('leaves a run an executor holds to its own cancellation poll', async () => {
    const { db } = serviceDb([{ id: 'run-a', user_id: OWNER }]);
    await stopActiveAgentRuns(db, AGENT_ID);
    expect(runs.cancelHumanHeldCloudAgentRun).not.toHaveBeenCalled();
  });

  it('cancels the agent’s schedule runs that are running or waiting for approval', async () => {
    const { db, calls } = serviceDb([], 2);
    const stopped = await stopActiveAgentRuns(db, AGENT_ID);
    const update = calls.find((call) => call.sql.includes('update public.scheduled_task_runs'));
    expect(update?.sql).toContain("set status = 'cancelled'");
    expect(update?.sql).toContain("run.status in ('running', 'awaiting_approval')");
    expect(update?.sql).toContain('task.agent_id = $1');
    expect(update?.params).toEqual([AGENT_ID]);
    expect(stopped).toEqual({ cloudRuns: 0, scheduleRuns: 2 });
  });

  it('keeps stopping the rest when one run cannot be stopped, then reports the failure', async () => {
    runs.requestCloudAgentRunCancellation
      .mockRejectedValueOnce(new Error('database unavailable'))
      .mockImplementation(async (_db: unknown, input: { runId: string }) => ({
        id: input.runId,
        state: 'running',
      }));
    const { db } = serviceDb([
      { id: 'run-a', user_id: OWNER },
      { id: 'run-b', user_id: TEAMMATE },
    ]);
    await expect(stopActiveAgentRuns(db, AGENT_ID)).rejects.toThrow('database unavailable');
    expect(runs.requestCloudAgentRunCancellation).toHaveBeenCalledTimes(2);
  });
});
