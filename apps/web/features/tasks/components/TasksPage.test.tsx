import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SCHEDULE_DRAFT_QUERY_PARAM,
  takeScheduleDraftPrompt,
} from '@/features/schedules/components/schedule-from-turn';

const push = vi.fn();
const listRuns = vi.fn();
const getRun = vi.fn();
const search = { value: '' };

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(search.value),
}));

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('../services/cloud-tasks-client', () => ({
  createWebCloudTasksClient: () => ({ listRuns, getRun }),
  setWebCloudTaskArchived: vi.fn(),
}));

import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/types';
import { TasksPage } from './TasksPage';
import { useChatStore, PENDING_CONVERSATION_KEY } from '@shared/stores/web-chat-store';
import { agentsApi } from '@/features/agents/services/agents-client';
import { useAgentRosterStore } from '@/features/agents/stores/agent-roster-store';
import { managedAgent } from '@/features/agents/__tests__/agent-test-api';

const GOAL_EVENT = {
  schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
  sessionId: 'conversation-1',
  turnId: 'turn-1',
  sequence: 0,
  emittedAtMs: 1_785_000_000_000,
  event: {
    type: 'progress-update',
    progressId: 'agiwork:goal',
    summary: 'Watch competitor prices',
    detail: 'Constraints: public sources only\nDeliverable: a CSV',
    status: 'completed',
  },
};

describe('web TasksPage empty state', () => {
  beforeEach(() => {
    push.mockReset();
    listRuns.mockReset();
    listRuns.mockResolvedValue({ runs: [], nextCursor: null });
    getRun.mockReset();
    search.value = '';
    useChatStore.getState().reset();
  });

  it('opens the run named by a push notification deep link', async () => {
    const RUN_ID = '0190a000-0000-7000-8000-00000000abcd';
    search.value = `run=${RUN_ID}`;
    getRun.mockResolvedValue({
      run: {
        id: RUN_ID,
        userId: 'user-1',
        requestId: 'request-1',
        conversationId: 'conversation-1',
        originSurface: 'web',
        workMode: 'agiwork',
        state: 'completed',
        provider: 'openai',
        model: 'fixture-task-model',
        lastEventSequence: 0,
        cancellationRequestedAt: null,
        completedAt: '2026-07-30T12:00:10.000Z',
        createdAt: '2026-07-30T12:00:00.000Z',
        updatedAt: '2026-07-30T12:00:10.000Z',
      },
      events: [],
      nextAfterSequence: 0,
    });

    render(<TasksPage />);

    await waitFor(() => expect(getRun).toHaveBeenCalledWith(RUN_ID, expect.anything()));
  });

  it('opens a chat, with nothing chosen, when there are no tasks', async () => {
    render(<TasksPage />);

    await userEvent.click(await screen.findByRole('button', { name: 'New chat' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/chat'));
    expect(
      useChatStore.getState().composerTogglesByConversation[PENDING_CONVERSATION_KEY],
    ).toBeUndefined();
  });

  it('loads a finished task with its limits into a new chat to run it again', async () => {
    const RUN_ID = '0190a000-0000-7000-8000-00000000abcd';
    search.value = `run=${RUN_ID}`;
    const run = {
      id: RUN_ID,
      userId: 'user-1',
      requestId: 'request-1',
      conversationId: 'conversation-1',
      originSurface: 'web',
      workMode: 'agiwork',
      state: 'completed',
      provider: 'openai',
      model: 'fixture-task-model',
      lastEventSequence: 0,
      cancellationRequestedAt: null,
      completedAt: '2026-07-30T12:00:10.000Z',
      createdAt: '2026-07-30T12:00:00.000Z',
      updatedAt: '2026-07-30T12:00:10.000Z',
    };
    listRuns.mockResolvedValue({ runs: [run], nextCursor: null });
    getRun.mockResolvedValue({ run, events: [GOAL_EVENT], nextAfterSequence: 0 });

    render(<TasksPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Re-run this task' }));

    expect(push).toHaveBeenCalledWith('/chat');
    const state = useChatStore.getState();
    expect(state.draftsByConversation[PENDING_CONVERSATION_KEY]).toBe('Watch competitor prices');
    expect(state.getComposerToggles(PENDING_CONVERSATION_KEY).taskRerun).toEqual({
      constraints: 'public sources only',
      deliverable: 'a CSV',
      excludedTools: [],
    });
  });

  it('saves a finished task as a routine by opening Schedules with its goal', async () => {
    const RUN_ID = '0190a000-0000-7000-8000-00000000abce';
    search.value = `run=${RUN_ID}`;
    const run = {
      id: RUN_ID,
      userId: 'user-1',
      requestId: 'request-1',
      conversationId: 'conversation-1',
      originSurface: 'web',
      workMode: 'agiwork',
      state: 'completed',
      provider: 'openai',
      model: 'fixture-task-model',
      lastEventSequence: 0,
      cancellationRequestedAt: null,
      completedAt: '2026-07-30T12:00:10.000Z',
      createdAt: '2026-07-30T12:00:00.000Z',
      updatedAt: '2026-07-30T12:00:10.000Z',
    };
    listRuns.mockResolvedValue({ runs: [run], nextCursor: null });
    getRun.mockResolvedValue({ run, events: [GOAL_EVENT], nextAfterSequence: 0 });

    render(<TasksPage />);

    await userEvent.click(await screen.findByRole('button', { name: /Save as routine/ }));
    const target = new URL(String(push.mock.calls.at(-1)?.[0]), 'https://agi.invalid');
    expect(target.pathname).toBe('/chat/schedules');
    expect(target.search).not.toContain('competitor');
    expect(takeScheduleDraftPrompt(target.searchParams.get(SCHEDULE_DRAFT_QUERY_PARAM))).toBe(
      'Watch competitor prices\n\nConstraints: public sources only\n\nDeliverable: a CSV',
    );
  });
});

describe('web TasksPage agent filter', () => {
  const BUSY_AGENT = managedAgent({
    id: '0190a000-0000-7000-8000-0000000000d1',
    name: 'Vendor quote checker',
    presence: 'working',
  });

  beforeEach(() => {
    push.mockReset();
    search.value = '';
    getRun.mockReset();
    listRuns.mockReset();
    listRuns.mockResolvedValue({
      runs: [
        {
          id: '0190a000-0000-7000-8000-00000000abcf',
          userId: 'user-1',
          requestId: 'request-1',
          conversationId: 'conversation-1',
          agentId: BUSY_AGENT.id,
          originSurface: 'web',
          workMode: 'agiwork',
          state: 'running',
          provider: 'openai',
          model: 'fixture-task-model',
          lastEventSequence: 0,
          cancellationRequestedAt: null,
          completedAt: null,
          createdAt: '2026-07-30T12:00:00.000Z',
          updatedAt: '2026-07-30T12:00:10.000Z',
        },
      ],
      nextCursor: null,
    });
    useChatStore.getState().reset();
    useAgentRosterStore.setState({
      agents: [BUSY_AGENT],
      error: null,
      loadedAt: Date.now(),
      inFlight: null,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    useAgentRosterStore.getState().reset();
  });

  it('offers the roster agents without polling the roster beside the app shell', async () => {
    const rosterRead = vi
      .spyOn(agentsApi, 'roster')
      .mockResolvedValue({ agents: [BUSY_AGENT], cloudComputerAvailable: false });
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    expect(document.visibilityState).toBe('visible');

    render(<TasksPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Board' }));

    const filter = await screen.findByRole('combobox', { name: 'Agent' });
    expect(within(filter).getByRole('option', { name: BUSY_AGENT.name })).toBeInTheDocument();
    vi.advanceTimersByTime(30_000);
    expect(rosterRead).not.toHaveBeenCalled();
  });
});
