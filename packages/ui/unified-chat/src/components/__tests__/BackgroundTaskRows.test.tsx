import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentActivityState, McpBackgroundTask } from '@agiworkforce/client-runtime';
import { AgentActivityTimeline } from '../AgentActivityTimeline';
import { BACKGROUND_TASK_REFRESH_MS, BackgroundTaskRows } from '../BackgroundTaskRows';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const TASK = '0190a000-0000-4000-8000-000000000001';
const OTHER = '0190a000-0000-4000-8000-000000000002';

function activityWith(
  taskIds: string[],
  status: 'running' | 'completed' = 'completed',
): AgentActivityState {
  return {
    schemaVersion: 1,
    sessionId: 'session-1',
    turnId: 'turn-1',
    lastSequence: 6,
    status: 'completed',
    startedAtMs: 1_000,
    updatedAtMs: 2_000,
    entries: [
      {
        kind: 'tool',
        id: 'tool:call-1',
        toolCallId: 'call-1',
        name: 'mcp__fixture-crm__research_account',
        category: 'connector',
        summary: 'Researching the account',
        status: 'completed',
        startedAtMs: 1_100,
        completedAtMs: 1_200,
      },
      ...taskIds.map((taskId) => ({
        kind: 'progress' as const,
        id: `progress:mcp-task:${taskId}`,
        progressId: `mcp-task:${taskId}`,
        summary: 'Fixture CRM is working on this in the background',
        // The turn settles its own rows when it ends; that says nothing about the task.
        status,
        startedAtMs: 1_150,
      })),
    ],
  } as AgentActivityState;
}

function task(
  id: string,
  status: McpBackgroundTask['status'],
  statusMessage: string | null = null,
): McpBackgroundTask {
  return {
    id,
    conversationId: 'conversation-1',
    toolCallId: 'call-1',
    connectorId: 'fixture-crm',
    toolName: 'research_account',
    status,
    statusMessage,
    createdAt: '2026-12-19T10:00:00.000Z',
    updatedAt: '2026-12-19T10:00:05.000Z',
    deliveredAt: null,
    cancelRequestedAt: null,
  };
}

describe('BackgroundTaskRows', () => {
  it('renders nothing for a turn that started no background task', () => {
    const { container } = render(
      <BackgroundTaskRows activity={activityWith([])} loadTasks={vi.fn()} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('shows each task with its real state and the connector words apart', async () => {
    const loadTasks = vi.fn(async () => [
      task(TASK, 'working', 'Reading 40 accounts'),
      task(OTHER, 'expired'),
    ]);
    render(<BackgroundTaskRows activity={activityWith([TASK, OTHER])} loadTasks={loadTasks} />);
    const statuses = await screen.findAllByTestId('background-task-status');
    expect(statuses[0]?.textContent).toContain('Running in the background · Reading 40 accounts');
    expect(statuses[1]?.textContent).toContain('Expired before it finished');
  });

  it.each([
    ['completed', 'Finished'],
    ['failed', 'Failed'],
    ['cancelled', 'Cancelled'],
    ['lost', 'Stopped: the connector stopped answering'],
  ] as const)('shows a %s task as %s and stops refreshing', async (status, label) => {
    vi.useFakeTimers();
    const loadTasks = vi.fn(async () => [task(TASK, status)]);
    render(<BackgroundTaskRows activity={activityWith([TASK])} loadTasks={loadTasks} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId('background-task-status').textContent).toContain(label);
    await act(async () => {
      vi.advanceTimersByTime(BACKGROUND_TASK_REFRESH_MS * 3);
    });
    expect(loadTasks).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });

  it('refreshes while the task runs and shows the change', async () => {
    vi.useFakeTimers();
    const loadTasks = vi
      .fn<(signal: AbortSignal) => Promise<McpBackgroundTask[]>>()
      .mockResolvedValueOnce([task(TASK, 'working')])
      .mockResolvedValue([task(TASK, 'completed')]);
    render(<BackgroundTaskRows activity={activityWith([TASK])} loadTasks={loadTasks} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId('background-task-status').textContent).toContain(
      'Running in the background',
    );
    await act(async () => {
      vi.advanceTimersByTime(BACKGROUND_TASK_REFRESH_MS);
      await Promise.resolve();
    });
    expect(screen.getByTestId('background-task-status').textContent).toContain('Finished');
  });

  it('cancels a running task only after the person confirms, naming the consequence', async () => {
    const loadTasks = vi.fn(async () => [task(TASK, 'working')]);
    const cancelTask = vi.fn(async () => task(TASK, 'cancelled'));
    render(
      <BackgroundTaskRows
        activity={activityWith([TASK])}
        loadTasks={loadTasks}
        cancelTask={cancelTask}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(cancelTask).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('no result will arrive');
    expect(within(dialog).getByRole('button', { name: 'Keep running' })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel task' }));
    await waitFor(() => expect(cancelTask).toHaveBeenCalledWith(TASK));
    await waitFor(() =>
      expect(screen.getByTestId('background-task-status').textContent).toContain('Cancelled'),
    );
  });

  it('offers no Cancel where the surface cannot send one', async () => {
    render(
      <BackgroundTaskRows
        activity={activityWith([TASK])}
        loadTasks={vi.fn(async () => [task(TASK, 'working')])}
      />,
    );
    await screen.findByText('Running in the background');
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });
});

describe('AgentActivityTimeline with a background task', () => {
  it('leaves the task row out of the turn steps, whatever the turn marked it', () => {
    render(<AgentActivityTimeline activity={activityWith([TASK], 'completed')} defaultExpanded />);
    expect(screen.queryByText('Fixture CRM is working on this in the background')).toBeNull();
  });
});
