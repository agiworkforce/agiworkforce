import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { agentsApi } from '../services/agents-client';
import {
  useAgentRoster,
  useAgentRosterStore,
  useRosterAccount,
} from '../stores/agent-roster-store';
import { managedAgent } from './agent-test-api';

const AGENT = managedAgent({ id: '0190a000-0000-7000-8000-0000000000a1', name: 'Close helper' });

function signIn(clientUat: number) {
  document.cookie = `__client_uat=${clientUat}; path=/`;
}

function signOutElsewhere() {
  document.cookie = '__client_uat=; Max-Age=0; path=/';
}

beforeEach(() => {
  useAgentRosterStore.getState().reset();
  signIn(200);
});

afterEach(() => {
  signOutElsewhere();
  vi.restoreAllMocks();
});

describe('agent roster across a session that ends and returns', () => {
  it('reads the roster again when the account signs back in after a reset with no session', async () => {
    const read = vi
      .spyOn(agentsApi, 'roster')
      .mockResolvedValue({ agents: [AGENT], cloudComputerAvailable: false });
    const { result } = renderHook(() => useAgentRoster());
    await waitFor(() => expect(result.current?.map((agent) => agent.id)).toEqual([AGENT.id]));

    signOutElsewhere();
    act(() => useAgentRosterStore.getState().reset());
    await act(async () => {
      await new Promise((settle) => setTimeout(settle, 20));
    });
    expect(result.current).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);

    signIn(300);

    await waitFor(() => expect(result.current?.map((agent) => agent.id)).toEqual([AGENT.id]), {
      timeout: 4000,
    });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('moves the account token on every reset, an empty roster included', () => {
    const { result } = renderHook(() => useRosterAccount());
    const before = result.current;

    act(() => useAgentRosterStore.getState().reset());

    expect(result.current).not.toBe(before);
  });
});
