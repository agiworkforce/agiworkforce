import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: toastError, success: vi.fn() } }));
vi.mock('@/features/schedules/services/schedule-api', () => ({
  scheduleApi: { listSchedules: vi.fn(async () => ({ schedules: [] })) },
}));

import { AgentThreadPanel } from '../components/AgentThreadPanel';
import { useAgentRosterStore } from '../stores/agent-roster-store';
import { fakeApi, managedAgent } from './agent-test-api';

const AGENT = managedAgent({
  id: '0190a000-0000-7000-8000-0000000000b1',
  name: 'Assistant',
  kind: 'assistant',
  presence: 'idle',
});

beforeEach(() => {
  toastError.mockReset();
  useAgentRosterStore.setState({ agents: [AGENT], error: null, loadedAt: Date.now() });
});

async function openMemory(api: ReturnType<typeof fakeApi>) {
  render(<AgentThreadPanel agentId={AGENT.id} onClose={vi.fn()} api={api} />);
  await userEvent.click(screen.getByRole('tab', { name: 'Memory' }));
}

describe('the Memory tab of an agent thread panel', () => {
  it('shows the account memory choice as the person set it', async () => {
    const api = fakeApi({
      memory: vi.fn(async () => ({
        memories: [],
        hasMore: false,
        memoryEnabled: true,
        usesAccountMemory: false,
      })),
    });
    await openMemory(api);

    const toggle = await screen.findByRole('switch', { name: 'Use my account memory' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
  });

  it('saves the account memory choice on the person thread settings', async () => {
    const api = fakeApi();
    await openMemory(api);

    await userEvent.click(await screen.findByRole('switch', { name: 'Use my account memory' }));

    expect(api.updateThreadSettings).toHaveBeenCalledWith(AGENT.id, { usesAccountMemory: false });
    await waitFor(() =>
      expect(
        screen.getByRole('switch', { name: 'Use my account memory' }).getAttribute('aria-checked'),
      ).toBe('false'),
    );
  });

  it('puts the switch back and says so when the choice could not be saved', async () => {
    const api = fakeApi({
      updateThreadSettings: vi.fn(async () => {
        throw new Error('offline');
      }),
    });
    await openMemory(api);

    await userEvent.click(await screen.findByRole('switch', { name: 'Use my account memory' }));

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(
      screen.getByRole('switch', { name: 'Use my account memory' }).getAttribute('aria-checked'),
    ).toBe('true');
  });
});

describe('the Activity tab of an agent thread panel', () => {
  it('does not re-read a run in progress while the page is hidden', async () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const runs = vi.fn(async () => [
      {
        id: '0190a000-0000-7000-8000-0000000000e3',
        userId: 'user_1',
        requestId: 'req_live',
        conversationId: null,
        agentId: AGENT.id,
        originSurface: 'web' as const,
        workMode: 'chat' as const,
        state: 'running' as const,
        provider: 'openai',
        model: 'fixture',
        lastEventSequence: 1,
        cancellationRequestedAt: null,
        completedAt: null,
        createdAt: '2026-11-30T09:00:00.000Z',
        updatedAt: '2026-11-30T09:00:00.000Z',
      },
    ]);
    render(<AgentThreadPanel agentId={AGENT.id} onClose={vi.fn()} api={fakeApi({ runs })} />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    await act(async () => void (await vi.advanceTimersByTimeAsync(20_000)));
    const watched = runs.mock.calls.length;
    expect(watched).toBeGreaterThan(1);

    visibility.mockReturnValue('hidden');
    await act(async () => void (await vi.advanceTimersByTimeAsync(10 * 60_000)));
    expect(runs).toHaveBeenCalledTimes(watched);

    visibility.mockRestore();
    vi.useRealTimers();
  });

  it('names each run by its own prompt', async () => {
    const runOf = (id: string, preview: string) => ({
      id,
      userId: 'user_1',
      requestId: `req_${id}`,
      conversationId: '0190a000-0000-7000-8000-0000000000c9',
      agentId: AGENT.id,
      conversationTitle: 'Assistant',
      conversationPreview: preview,
      originSurface: 'web' as const,
      workMode: 'chat' as const,
      state: 'ready_for_review' as const,
      provider: 'openai',
      model: 'fixture',
      lastEventSequence: 1,
      cancellationRequestedAt: null,
      completedAt: null,
      createdAt: '2026-11-30T09:00:00.000Z',
      updatedAt: '2026-11-30T09:00:00.000Z',
    });
    const api = fakeApi({
      runs: vi.fn(async () => [
        runOf('0190a000-0000-7000-8000-0000000000e2', 'Which units do I prefer?'),
        runOf('0190a000-0000-7000-8000-0000000000e1', 'Remember that I prefer metric units'),
      ]),
    });
    render(<AgentThreadPanel agentId={AGENT.id} onClose={vi.fn()} api={api} />);

    expect(await screen.findByText('Which units do I prefer?')).toBeTruthy();
    expect(screen.getByText('Remember that I prefer metric units')).toBeTruthy();
    expect(screen.getAllByText('Done')).toHaveLength(2);
    expect(screen.queryByText('Ready for review')).toBeNull();
  });
});
