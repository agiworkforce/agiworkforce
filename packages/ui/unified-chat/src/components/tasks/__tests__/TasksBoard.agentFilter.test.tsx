import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CloudAgentRun } from '@agiworkforce/cloud-contracts';
import { TasksBoard, type TasksBoardProps } from '../TasksBoard';

const RESEARCH = '11111111-1111-4111-8111-111111111111';
const SALES = '22222222-2222-4222-8222-222222222222';

function makeRun(id: string, agentId: CloudAgentRun['agentId']): CloudAgentRun {
  return {
    id,
    userId: 'user-1',
    requestId: `request-${id}`,
    conversationId: null,
    agentId,
    originSurface: 'web',
    workMode: 'agiwork',
    state: 'running',
    provider: 'openai',
    model: 'fixture-task-model',
    lastEventSequence: 1,
    cancellationRequestedAt: null,
    completedAt: null,
    createdAt: '2026-11-30T09:00:00.000Z',
    updatedAt: '2026-11-30T09:00:00.000Z',
  };
}

const RUNS = [
  makeRun('a', RESEARCH),
  makeRun('b', SALES),
  makeRun('c', null),
  makeRun('d', undefined),
];
const AGENTS = [
  { id: RESEARCH, name: 'Research assistant' },
  { id: SALES, name: 'Sales agent' },
];

function props(overrides: Partial<TasksBoardProps> = {}): TasksBoardProps {
  return {
    runs: RUNS,
    showEmptyStages: false,
    selectedRunId: null,
    runTitle: (run) => ({ title: `Task ${run.id}`, isFallback: false }),
    cancellingId: null,
    pausingId: null,
    archivingId: null,
    resolvingApprovalId: null,
    canArchive: true,
    onSelect: vi.fn(),
    onOpenConversation: vi.fn(),
    onApprove: vi.fn(),
    onDeny: vi.fn(),
    onPause: vi.fn(),
    onResume: vi.fn(),
    onCancel: vi.fn(),
    onArchive: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe('task board agent filter', () => {
  it('shows no filter when the host passes no agents', () => {
    render(<TasksBoard {...props()} />);

    expect(screen.queryByRole('combobox', { name: 'Agent' })).toBeNull();
    expect(screen.getAllByTestId(/^tasks-board-card-/)).toHaveLength(4);
  });

  it('lists every agent and keeps all runs while none is chosen', () => {
    render(<TasksBoard {...props({ agents: AGENTS, onAgentFilterChange: vi.fn() })} />);

    const select = screen.getByRole('combobox', { name: 'Agent' });
    const options = within(select)
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(options).toEqual(['All agents', 'Research assistant', 'Sales agent']);
    expect(screen.getAllByTestId(/^tasks-board-card-/)).toHaveLength(4);
  });

  it('shows only the chosen agent runs, and not runs with no or unknown agent', () => {
    render(
      <TasksBoard
        {...props({ agents: AGENTS, agentFilter: RESEARCH, onAgentFilterChange: vi.fn() })}
      />,
    );

    expect(screen.getAllByTestId(/^tasks-board-card-/)).toHaveLength(1);
    expect(screen.getByTestId('tasks-board-card-a')).toBeTruthy();
  });

  it('reports the chosen agent, and null for All agents', () => {
    const onAgentFilterChange = vi.fn();
    render(<TasksBoard {...props({ agents: AGENTS, onAgentFilterChange })} />);

    const select = screen.getByRole('combobox', { name: 'Agent' });
    fireEvent.change(select, { target: { value: SALES } });
    expect(onAgentFilterChange).toHaveBeenLastCalledWith(SALES);
    fireEvent.change(select, { target: { value: '' } });
    expect(onAgentFilterChange).toHaveBeenLastCalledWith(null);
  });

  it('says so in one line when the chosen agent has no tasks', () => {
    render(
      <TasksBoard
        {...props({
          runs: [makeRun('c', null)],
          agents: AGENTS,
          agentFilter: SALES,
          onAgentFilterChange: vi.fn(),
        })}
      />,
    );

    expect(screen.getByText('No tasks for this agent.')).toBeTruthy();
  });

  it('keeps the filter reachable at 44px on a coarse pointer', () => {
    render(<TasksBoard {...props({ agents: AGENTS, onAgentFilterChange: vi.fn() })} />);

    expect(screen.getByRole('combobox', { name: 'Agent' }).className).toContain(
      'pointer-coarse:min-h-11',
    );
  });
});
