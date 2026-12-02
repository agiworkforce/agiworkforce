import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
