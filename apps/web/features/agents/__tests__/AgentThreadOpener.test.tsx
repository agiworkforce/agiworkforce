import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentThreadResponse } from '@agiworkforce/cloud-contracts';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const { replace } = router;

import { AgentThreadOpener } from '../components/AgentThreadOpener';
import { useAgentRosterStore } from '../stores/agent-roster-store';
import type { AgentsApi } from '../services/agents-client';
import { fakeApi, managedAgent } from './agent-test-api';

type AgentRosterResponse = Awaited<ReturnType<AgentsApi['roster']>>;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const AGENT_ID = managedAgent().id;
const THREAD_OF_A = '0190a000-0000-7000-8000-0000000000ca';
const THREAD_OF_B = '0190a000-0000-7000-8000-0000000000cb';

function thread(conversationId: string): AgentThreadResponse {
  return {
    agentId: AGENT_ID,
    conversationId,
    settings: { notifyLevel: 'needs_me', memoryEnabled: true, usesAccountMemory: true },
  };
}

const ALERT = '[role="alert"]';
const EMPTY_ROSTER: AgentRosterResponse = { agents: [], cloudComputerAvailable: false };

beforeEach(() => {
  replace.mockReset();
  useAgentRosterStore.getState().reset();
});

describe('AgentThreadOpener across an account change', () => {
  it('opens the next account thread, not the previous one, when the open answers after the change', async () => {
    const openedForA = deferred<AgentThreadResponse>();
    const openThread = vi
      .fn()
      .mockReturnValueOnce(openedForA.promise)
      .mockResolvedValueOnce(thread(THREAD_OF_B));
    const api = fakeApi({ openThread, roster: vi.fn(async () => EMPTY_ROSTER) });
    render(<AgentThreadOpener agentId={AGENT_ID} api={api} />);
    await waitFor(() => expect(openThread).toHaveBeenCalledTimes(1));

    act(() => useAgentRosterStore.getState().reset());
    await act(async () => openedForA.resolve(thread(THREAD_OF_A)));

    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/chat/${THREAD_OF_B}`));
    expect(replace).not.toHaveBeenCalledWith(`/chat/${THREAD_OF_A}`);
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it('drops the previous account thread when the account changes during the roster refresh', async () => {
    const rosterForA = deferred<AgentRosterResponse>();
    const openThread = vi
      .fn()
      .mockResolvedValueOnce(thread(THREAD_OF_A))
      .mockResolvedValueOnce(thread(THREAD_OF_B));
    const roster = vi.fn().mockReturnValueOnce(rosterForA.promise).mockResolvedValue(EMPTY_ROSTER);
    const api = fakeApi({ openThread, roster });
    render(<AgentThreadOpener agentId={AGENT_ID} api={api} />);
    await waitFor(() => expect(roster).toHaveBeenCalledTimes(1));

    act(() => useAgentRosterStore.getState().reset());
    await act(async () => rosterForA.resolve(EMPTY_ROSTER));

    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/chat/${THREAD_OF_B}`));
    expect(replace).not.toHaveBeenCalledWith(`/chat/${THREAD_OF_A}`);
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it('drops the previous account reply that lands before the change re-renders the opener', async () => {
    const openedForA = deferred<AgentThreadResponse>();
    const openThread = vi
      .fn()
      .mockReturnValueOnce(openedForA.promise)
      .mockReturnValueOnce(new Promise<AgentThreadResponse>(() => undefined));
    const roster = vi.fn(async () => EMPTY_ROSTER);
    const api = fakeApi({ openThread, roster });
    render(<AgentThreadOpener agentId={AGENT_ID} api={api} />);
    await waitFor(() => expect(openThread).toHaveBeenCalledTimes(1));

    await act(async () => {
      openedForA.resolve(thread(THREAD_OF_A));
      useAgentRosterStore.getState().reset();
      await openedForA.promise;
    });

    await waitFor(() => expect(openThread).toHaveBeenCalledTimes(2));
    expect(roster).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it('drops the previous account thread when the roster refresh lands before the change re-renders the opener', async () => {
    const rosterForA = deferred<AgentRosterResponse>();
    const openThread = vi
      .fn()
      .mockResolvedValueOnce(thread(THREAD_OF_A))
      .mockReturnValueOnce(new Promise<AgentThreadResponse>(() => undefined));
    const roster = vi.fn().mockReturnValueOnce(rosterForA.promise);
    const api = fakeApi({ openThread, roster });
    render(<AgentThreadOpener agentId={AGENT_ID} api={api} />);
    await waitFor(() => expect(roster).toHaveBeenCalledTimes(1));
    const refreshForA = useAgentRosterStore.getState().inFlight;
    expect(refreshForA).not.toBeNull();

    await act(async () => {
      void refreshForA!.then(() => useAgentRosterStore.getState().reset());
      rosterForA.resolve(EMPTY_ROSTER);
      await new Promise((settled) => setTimeout(settled, 0));
    });

    await waitFor(() => expect(openThread).toHaveBeenCalledTimes(2));
    expect(replace).not.toHaveBeenCalled();
  });

  it('never shows the previous account error that lands before the change re-renders the opener', async () => {
    let failForA!: (reason: unknown) => void;
    const openedForA = new Promise<AgentThreadResponse>((_, reject) => {
      failForA = reject;
    });
    const openThread = vi
      .fn()
      .mockReturnValueOnce(openedForA)
      .mockReturnValueOnce(new Promise<AgentThreadResponse>(() => undefined));
    const api = fakeApi({ openThread, roster: vi.fn(async () => EMPTY_ROSTER) });
    const view = render(<AgentThreadOpener agentId={AGENT_ID} api={api} />);
    await waitFor(() => expect(openThread).toHaveBeenCalledTimes(1));
    const shownAlerts: Node[] = [];
    const noteAlerts = (records: MutationRecord[]) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (!(node instanceof Element)) return;
          if (node.matches(ALERT) || node.querySelector(ALERT)) shownAlerts.push(node);
        });
      }
    };
    const watcher = new MutationObserver(noteAlerts);
    watcher.observe(view.container, { childList: true, subtree: true });

    await act(async () => {
      failForA(new Error('The previous account cannot open this agent.'));
      useAgentRosterStore.getState().reset();
      await new Promise((settled) => setTimeout(settled, 0));
    });
    await waitFor(() => expect(openThread).toHaveBeenCalledTimes(2));
    noteAlerts(watcher.takeRecords());
    watcher.disconnect();

    expect(shownAlerts).toEqual([]);
    expect(view.queryByRole('alert')).toBeNull();
  });

  it('opens the thread when the account holds', async () => {
    const api = fakeApi({
      openThread: vi.fn(async () => thread(THREAD_OF_A)),
      roster: vi.fn(async () => EMPTY_ROSTER),
    });
    render(<AgentThreadOpener agentId={AGENT_ID} api={api} />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/chat/${THREAD_OF_A}`));
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it('shows the error with a retry when the open fails and the account holds', async () => {
    const api = fakeApi({
      openThread: vi.fn(async () => {
        throw new Error('This agent could not be opened.');
      }),
      roster: vi.fn(async () => EMPTY_ROSTER),
    });
    const view = render(<AgentThreadOpener agentId={AGENT_ID} api={api} />);
    expect(await view.findByRole('alert')).toBeInTheDocument();
    expect(view.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it('names the failure and leads back when the agent cannot be opened', async () => {
    const api = fakeApi({
      openThread: vi.fn(async () => Promise.reject(new Error('Agent not found'))),
      roster: vi.fn(async () => EMPTY_ROSTER),
    });
    render(<AgentThreadOpener agentId={AGENT_ID} api={api} />);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This agent cannot be opened' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Agents' })).toHaveAttribute(
      'href',
      '/chat/agents',
    );
  });
});
