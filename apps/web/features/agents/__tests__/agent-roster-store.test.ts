import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  useAgentRoster,
  useAgentRosterStore,
  useAgentTurnPresence,
} from '../stores/agent-roster-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { managedAgent } from './agent-test-api';

const THREAD = '0190a000-0000-7000-8000-0000000000c9';
const AGENT = managedAgent({ presence: 'idle', threadConversationId: THREAD });

beforeEach(() => {
  useAgentRosterStore.setState({
    agents: [AGENT],
    error: null,
    loadedAt: Date.now(),
    inFlight: null,
  });
});

describe('agent roster store', () => {
  it('shows a turn of the thread as Working at once and re-reads the roster when it ends', async () => {
    const refresh = vi.fn(async () => [AGENT]);
    useAgentRosterStore.setState({ refresh });
    const { rerender } = renderHook(({ active }) => useAgentTurnPresence(AGENT.id, active), {
      initialProps: { active: false },
    });
    expect(refresh).not.toHaveBeenCalled();
    rerender({ active: true });
    expect(useAgentRosterStore.getState().agents?.[0]?.presence).toBe('working');
    rerender({ active: false });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('shows a turn in flight as Working over a deliverable that only waits for review', () => {
    useAgentRosterStore.setState({ agents: [{ ...AGENT, presence: 'ready_for_review' }] });
    renderHook(() => useAgentTurnPresence(AGENT.id, true));
    expect(useAgentRosterStore.getState().agents?.[0]?.presence).toBe('working');
  });

  it('never turns a waiting agent back to Working', () => {
    useAgentRosterStore.setState({ agents: [{ ...AGENT, presence: 'needs_input' }] });
    useAgentRosterStore.getState().markWorking(AGENT.id);
    expect(useAgentRosterStore.getState().agents?.[0]?.presence).toBe('needs_input');
    useAgentRosterStore.setState({ agents: [{ ...AGENT, presence: 'paused' }] });
    useAgentRosterStore.getState().markWorking(AGENT.id);
    expect(useAgentRosterStore.getState().agents?.[0]?.presence).toBe('paused');
  });

  it('forgets a thread that leaves the chat list, so its link opens a new one', () => {
    useChatStore.setState({ conversations: [{ id: THREAD } as never] });
    renderHook(() => useAgentRoster());
    act(() => {
      useChatStore.setState({ conversations: [] });
    });
    expect(useAgentRosterStore.getState().agents?.[0]?.threadConversationId).toBeNull();
  });
});

describe('an agent roster left on screen', () => {
  const HOUR_MS = 60 * 60_000;

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it.each([
    ['needs_input', false],
    ['working', true],
  ] as const)('with an agent in %s, keeps being read untouched: %s', async (presence, followed) => {
    const agent = { ...AGENT, presence };
    const refresh = vi.fn(async () => [agent]);
    useAgentRosterStore.setState({ agents: [agent], loadedAt: Date.now(), refresh });
    const { unmount } = renderHook(() => useAgentRoster());
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    expect(refresh).toHaveBeenCalled();
    await act(async () => void (await vi.advanceTimersByTimeAsync(HOUR_MS)));
    const before = refresh.mock.calls.length;
    await act(async () => void (await vi.advanceTimersByTimeAsync(HOUR_MS)));
    expect(refresh.mock.calls.length > before).toBe(followed);
    unmount();
  });
});
