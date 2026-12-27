import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCHEDULE_RUN_REPLAYED_NOTICE } from '@agiworkforce/cloud-contracts';
import type { ScheduleApi } from '@/features/schedules/services/schedule-api';
import type { ScheduleRun, ScheduleTask } from '@/features/schedules/types';

const toast = vi.hoisted(() => ({ error: vi.fn(), info: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

import { AgentDeploymentsPanel } from '../components/AgentDeploymentsPanel';
import { useAgentRosterStore } from '../stores/agent-roster-store';
import { fakeApi, managedAgent } from './agent-test-api';

const SCHEDULE_ID = '0190a000-0000-7000-8000-0000000000d1';

function schedule(patch: Partial<ScheduleTask> = {}): ScheduleTask {
  return {
    id: SCHEDULE_ID,
    userId: 'user-1',
    name: 'Weekday digest',
    description: null,
    scheduleType: 'cron',
    cronExpression: '0 7 * * 1-5',
    executeAt: null,
    intervalMs: null,
    timezone: 'America/Los_Angeles',
    isEnabled: true,
    expiresAt: null,
    maxExecutions: null,
    executionCount: 3,
    actionType: 'agent',
    actionConfig: null,
    prompt: 'Summarize the week.',
    model: null,
    status: 'active',
    lastExecutedAt: '2026-10-21T14:00:00.000Z',
    nextExecutionAt: '2026-10-22T14:00:00.000Z',
    lastError: null,
    metadata: { productRecurrence: 'custom' },
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
    ...patch,
  };
}

function run(id: string, status: ScheduleRun['status']): ScheduleRun {
  return {
    id,
    taskId: SCHEDULE_ID,
    status,
    triggerSource: 'schedule',
    scheduledFor: null,
    startedAt: '2026-10-21T14:00:00.000Z',
    completedAt: '2026-10-21T14:00:05.000Z',
    durationMs: 5000,
    result: null,
    error: null,
    idempotencyKey: `schedule:${id}`,
    leaseExpiresAt: null,
    attemptCount: 1,
  };
}

function scheduleApiFake(patch: Partial<ScheduleApi> = {}): ScheduleApi {
  return {
    getSchedule: vi.fn(async () => schedule()),
    listRuns: vi.fn(async () => ({
      runs: [run('r1', 'success'), run('r2', 'failed')],
      pagination: { limit: 10, offset: 0 },
      hasMore: false,
    })),
    runNow: vi.fn(async () => ({ run: run('r3', 'running'), replay: false })),
    setScheduleEnabled: vi.fn(async (_id, isActive) => schedule({ isEnabled: isActive })),
    ...patch,
  } as unknown as ScheduleApi;
}

function agentApiWithRoutine() {
  return fakeApi({
    activity: vi.fn(async () => ({
      conversations: [],
      routines: [
        {
          id: SCHEDULE_ID,
          name: 'Weekday digest',
          status: 'active',
          lastExecutedAt: null,
          nextExecutionAt: null,
        },
      ],
    })),
  });
}

beforeEach(() => {
  toast.error.mockReset();
  toast.success.mockReset();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-22T09:00:00.000Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('AgentDeploymentsPanel', () => {
  it('shows each schedule bound to the agent with version, timing, next run and run activity', async () => {
    const agent = managedAgent({ publishedVersion: 2, hasUnpublishedChanges: false });
    render(
      <AgentDeploymentsPanel
        api={agentApiWithRoutine()}
        agent={agent}
        schedules={scheduleApiFake()}
      />,
    );
    const row = (await screen.findByRole('heading', { name: 'Weekday digest' })).closest('li')!;
    expect(within(row).getByText('v2')).toBeInTheDocument();
    expect(within(row).getByText(/Next in 5 hours/)).toBeInTheDocument();
    expect(within(row).getByText(/Last run/)).toBeInTheDocument();
    expect(within(row).getByRole('img')).toHaveAccessibleName('Last 2 runs: 1 succeeded, 1 failed');
    expect(within(row).getByRole('link', { name: 'View sessions' })).toHaveAttribute(
      'href',
      `/chat/schedules?schedule=${SCHEDULE_ID}`,
    );
  });

  it('labels the version Draft until the agent is published', async () => {
    render(
      <AgentDeploymentsPanel
        api={agentApiWithRoutine()}
        agent={managedAgent({ publishedVersion: null })}
        schedules={scheduleApiFake()}
      />,
    );
    const row = (await screen.findByRole('heading', { name: 'Weekday digest' })).closest('li')!;
    expect(within(row).getByText('Draft')).toBeInTheDocument();
  });

  it('runs the schedule now and refreshes its row', async () => {
    const schedules = scheduleApiFake();
    render(
      <AgentDeploymentsPanel
        api={agentApiWithRoutine()}
        agent={managedAgent()}
        schedules={schedules}
      />,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Run Weekday digest now' }));
    await waitFor(() =>
      expect(schedules.runNow).toHaveBeenCalledWith(SCHEDULE_ID, expect.any(String)),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Started Weekday digest.'));
    expect(schedules.listRuns).toHaveBeenCalledTimes(2);
  });

  it('asks for the same run again when the first answer was lost', async () => {
    const schedules = scheduleApiFake();
    vi.mocked(schedules.runNow).mockRejectedValueOnce(new Error('Failed to fetch'));
    render(
      <AgentDeploymentsPanel
        api={agentApiWithRoutine()}
        agent={managedAgent()}
        schedules={schedules}
      />,
    );
    const run = await screen.findByRole('button', { name: 'Run Weekday digest now' });
    await userEvent.click(run);
    await waitFor(() => expect(run).toBeEnabled());
    await userEvent.click(run);
    await waitFor(() => expect(run).toBeEnabled());
    await userEvent.click(run);
    await waitFor(() => expect(schedules.runNow).toHaveBeenCalledTimes(3));

    const [lost, again, next] = vi.mocked(schedules.runNow).mock.calls.map(([, key]) => key);
    expect(again).toBe(lost);
    expect(next).not.toBe(lost);
  });

  it('says no new run started when the server answers with the earlier one', async () => {
    const schedules = scheduleApiFake();
    const answer = await schedules.runNow(SCHEDULE_ID, 'seed');
    vi.mocked(schedules.runNow).mockResolvedValueOnce({ ...answer, replay: true });
    render(
      <AgentDeploymentsPanel
        api={agentApiWithRoutine()}
        agent={managedAgent()}
        schedules={schedules}
      />,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Run Weekday digest now' }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith(SCHEDULE_RUN_REPLAYED_NOTICE));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('drops the started message and the reload when the run answers after the account changed', async () => {
    for (const changeAccount of [true, false]) {
      toast.success.mockReset();
      let answer!: () => void;
      const schedules = scheduleApiFake({
        runNow: vi.fn(
          () =>
            new Promise<Awaited<ReturnType<ScheduleApi['runNow']>>>((resolve) => {
              answer = () => resolve({ run: run('r3', 'running'), replay: false });
            }),
        ),
      });
      const { unmount } = render(
        <AgentDeploymentsPanel
          api={agentApiWithRoutine()}
          agent={managedAgent()}
          schedules={schedules}
        />,
      );
      const button = await screen.findByRole('button', { name: 'Run Weekday digest now' });
      await userEvent.click(button);
      await waitFor(() => expect(schedules.runNow).toHaveBeenCalledTimes(1));
      expect(button).toBeDisabled();

      if (changeAccount) act(() => useAgentRosterStore.getState().reset());
      await act(async () => answer());

      await waitFor(() => expect(button).toBeEnabled());
      if (changeAccount) {
        expect(toast.success).not.toHaveBeenCalled();
        expect(schedules.listRuns).toHaveBeenCalledTimes(1);
      } else {
        expect(toast.success).toHaveBeenCalledWith('Started Weekday digest.');
        await waitFor(() => expect(schedules.listRuns).toHaveBeenCalledTimes(2));
      }
      unmount();
    }
  });

  it('keeps the row as it was when the reload after a run answers after the account changed', async () => {
    for (const changeAccount of [true, false]) {
      type RunPage = Awaited<ReturnType<ScheduleApi['listRuns']>>;
      const page = (runs: ScheduleRun[]): RunPage => ({
        runs,
        pagination: { limit: 10, offset: 0 },
        hasMore: false,
      });
      let answerReload!: () => void;
      const schedules = scheduleApiFake({
        listRuns: vi
          .fn()
          .mockResolvedValueOnce(page([run('r1', 'success'), run('r2', 'failed')]))
          .mockReturnValueOnce(
            new Promise<RunPage>((resolve) => {
              answerReload = () =>
                resolve(page([run('r3', 'success'), run('r1', 'success'), run('r2', 'failed')]));
            }),
          ),
      });
      const { unmount } = render(
        <AgentDeploymentsPanel
          api={agentApiWithRoutine()}
          agent={managedAgent()}
          schedules={schedules}
        />,
      );
      const button = await screen.findByRole('button', { name: 'Run Weekday digest now' });
      await userEvent.click(button);
      await waitFor(() => expect(schedules.listRuns).toHaveBeenCalledTimes(2));

      if (changeAccount) act(() => useAgentRosterStore.getState().reset());
      await act(async () => answerReload());

      await waitFor(() => expect(button).toBeEnabled());
      expect(screen.getByRole('img')).toHaveAccessibleName(
        changeAccount ? 'Last 2 runs: 1 succeeded, 1 failed' : 'Last 3 runs: 2 succeeded, 1 failed',
      );
      unmount();
    }
  });

  it('cannot run a paused schedule, and resumes it from the menu', async () => {
    const schedules = scheduleApiFake({
      getSchedule: vi.fn(async () => schedule({ isEnabled: false, status: 'paused' })),
    });
    render(
      <AgentDeploymentsPanel
        api={agentApiWithRoutine()}
        agent={managedAgent()}
        schedules={schedules}
      />,
    );
    expect(await screen.findByRole('button', { name: 'Run Weekday digest now' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'More actions for Weekday digest' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Resume' }));
    await waitFor(() =>
      expect(schedules.setScheduleEnabled).toHaveBeenCalledWith(SCHEDULE_ID, true),
    );
  });

  it('offers a way to add a deployment when none exist', async () => {
    render(
      <AgentDeploymentsPanel
        api={fakeApi()}
        agent={managedAgent()}
        schedules={scheduleApiFake()}
      />,
    );
    expect(await screen.findByText('No deployments yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New deployment' })).toHaveAttribute(
      'href',
      '/chat/schedules?agent=0190a000-0000-7000-8000-0000000000a1',
    );
  });

  it('shows an error with a retry when the deployments cannot be loaded', async () => {
    const activity = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({
      conversations: [],
      routines: [],
    });
    render(
      <AgentDeploymentsPanel
        api={fakeApi({ activity })}
        agent={managedAgent()}
        schedules={scheduleApiFake()}
      />,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No deployments yet.')).toBeInTheDocument();
  });

  it('says how many deployments could not be loaded and retries them', async () => {
    const SECOND_ID = '0190a000-0000-7000-8000-0000000000d2';
    const api = fakeApi({
      activity: vi.fn(async () => ({
        conversations: [],
        routines: [SCHEDULE_ID, SECOND_ID].map((id) => ({
          id,
          name: 'Routine',
          status: 'active' as const,
          lastExecutedAt: null,
          nextExecutionAt: null,
        })),
      })),
    });
    const getSchedule = vi.fn(async (id: string) => {
      if (id === SECOND_ID) throw new Error('offline');
      return schedule();
    });
    render(
      <AgentDeploymentsPanel
        api={api}
        agent={managedAgent()}
        schedules={scheduleApiFake({ getSchedule } as Partial<ScheduleApi>)}
      />,
    );
    expect(await screen.findByRole('heading', { name: 'Weekday digest' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('1 deployment could not be loaded.');
    expect(screen.queryByText('No deployments yet.')).toBeNull();
    getSchedule.mockImplementation(async (id: string) => schedule({ id, name: `Routine ${id}` }));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(2);
  });
});
