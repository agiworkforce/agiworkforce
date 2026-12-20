import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MANAGED_CLOUD_AGENTS_PATH, type ManagedCloudAgent } from '@agiworkforce/cloud-contracts';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/identity/token', () => ({ getIdentityToken: vi.fn(async () => 'session-token') }));

import { AgentsPage } from '../components/AgentsPage';
import { useAgentRosterStore } from '../stores/agent-roster-store';
import { managedAgent } from './agent-test-api';

const AGENT_OF_A = managedAgent({
  id: '0190a000-0000-7000-8000-0000000000a1',
  name: 'Quarterly close helper',
});
const AGENT_OF_B = managedAgent({
  id: '0190a000-0000-7000-8000-0000000000a2',
  name: 'Onboarding planner',
});

type RosterAnswer = { ok: true; agents: ManagedCloudAgent[] } | { ok: false; status: number };
type Handler = () => Response | Promise<Response>;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function rosterResponse(answer: RosterAnswer): Response {
  return answer.ok
    ? json({ agents: answer.agents, cloudComputerAvailable: false })
    : json({ error: { message: 'The roster is unavailable.' } }, answer.status);
}

/**
 * The network: each roster GET is answered from the queue in order (a pending
 * entry waits), the CSRF token is always issued, and any other request needs a
 * handler keyed by method and path.
 */
function serveNetwork(
  rosterAnswers: Array<RosterAnswer | Promise<RosterAnswer>>,
  handlers: Record<string, Handler> = {},
) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = init?.method ?? 'GET';
    if (method === 'GET' && url === MANAGED_CLOUD_AGENTS_PATH) {
      const next = rosterAnswers.shift();
      if (!next) throw new Error('no roster answer left');
      return rosterResponse(await next);
    }
    if (method === 'GET' && url === '/api/csrf') {
      return json({ token: 'csrf-token', expiresIn: 3_600_000 });
    }
    const handler = handlers[`${method} ${url}`];
    if (!handler) throw new Error(`unexpected request ${method} ${url}`);
    return handler();
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function rosterReads(fetchMock: ReturnType<typeof serveNetwork>): number {
  return fetchMock.mock.calls.filter(
    ([input, init]) => input === MANAGED_CLOUD_AGENTS_PATH && (init?.method ?? 'GET') === 'GET',
  ).length;
}

function signIn() {
  document.cookie = '__client_uat=200; path=/';
}

function signOutElsewhere() {
  document.cookie = '__client_uat=; Max-Age=0; path=/';
}

beforeEach(() => {
  push.mockReset();
  vi.mocked(toast.success).mockReset();
  useAgentRosterStore.getState().reset();
  signIn();
});

afterEach(() => {
  signOutElsewhere();
  vi.unstubAllGlobals();
});

describe('AgentsPage across an account change', () => {
  it('shows loading, never the previous roster, until the next account roster arrives', async () => {
    const rosterOfB = deferred<RosterAnswer>();
    const fetchMock = serveNetwork([{ ok: true, agents: [AGENT_OF_A] }, rosterOfB.promise]);
    render(<AgentsPage />);
    expect(await screen.findByText(AGENT_OF_A.name)).toBeInTheDocument();

    act(() => useAgentRosterStore.getState().reset());

    expect(screen.queryByText(AGENT_OF_A.name)).toBeNull();
    expect(screen.getByRole('status', { name: 'Loading agents' })).toBeInTheDocument();
    await waitFor(() => expect(rosterReads(fetchMock)).toBe(2));
    expect(screen.queryByText(AGENT_OF_A.name)).toBeNull();

    await act(async () => rosterOfB.resolve({ ok: true, agents: [AGENT_OF_B] }));

    expect(await screen.findByText(AGENT_OF_B.name)).toBeInTheDocument();
    expect(screen.queryByText(AGENT_OF_A.name)).toBeNull();
  });

  it('shows its error state, not the previous roster, when the next account read fails', async () => {
    const retriedRosterOfB = deferred<RosterAnswer>();
    serveNetwork([
      { ok: true, agents: [AGENT_OF_A] },
      { ok: false, status: 500 },
      retriedRosterOfB.promise,
    ]);
    render(<AgentsPage />);
    expect(await screen.findByText(AGENT_OF_A.name)).toBeInTheDocument();

    act(() => useAgentRosterStore.getState().reset());

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(AGENT_OF_A.name)).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('status', { name: 'Loading agents' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => retriedRosterOfB.resolve({ ok: true, agents: [AGENT_OF_B] }));

    expect(await screen.findByText(AGENT_OF_B.name)).toBeInTheDocument();
    expect(screen.queryByText(AGENT_OF_A.name)).toBeNull();
  });

  it('shows nothing of the previous account when the session ended in another tab', async () => {
    const fetchMock = serveNetwork([{ ok: true, agents: [AGENT_OF_A] }]);
    render(<AgentsPage />);
    expect(await screen.findByText(AGENT_OF_A.name)).toBeInTheDocument();

    signOutElsewhere();
    act(() => useAgentRosterStore.getState().reset());

    expect(screen.queryByText(AGENT_OF_A.name)).toBeNull();
    expect(screen.queryByRole('status', { name: 'Loading agents' })).toBeNull();
    const signInLink = screen.getByRole('link', { name: 'Sign in' });
    expect(
      new URL(signInLink.getAttribute('href')!, 'https://agi.invalid').searchParams.get(
        'redirectTo',
      ),
    ).toBe('/chat/agents');
    await act(async () => {
      await new Promise((settle) => setTimeout(settle, 20));
    });
    expect(screen.queryByText(AGENT_OF_A.name)).toBeNull();
    expect(rosterReads(fetchMock)).toBe(1);
  });

  it('reads the roster again when the account signs back in after a sign-out elsewhere', async () => {
    const fetchMock = serveNetwork([
      { ok: true, agents: [AGENT_OF_A] },
      { ok: true, agents: [AGENT_OF_A] },
    ]);
    render(<AgentsPage />);
    expect(await screen.findByText(AGENT_OF_A.name)).toBeInTheDocument();

    signOutElsewhere();
    act(() => useAgentRosterStore.getState().reset());
    await act(async () => {
      await new Promise((settle) => setTimeout(settle, 20));
    });
    expect(rosterReads(fetchMock)).toBe(1);
    expect(screen.queryByText(AGENT_OF_A.name)).toBeNull();

    document.cookie = '__client_uat=300; path=/';

    expect(
      await screen.findByText(AGENT_OF_A.name, undefined, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(rosterReads(fetchMock)).toBe(2);
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
  });

  it('asks a visitor with no session to sign in and reads nothing', async () => {
    signOutElsewhere();
    const fetchMock = serveNetwork([]);
    render(<AgentsPage />);

    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Loading agents' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'New agent' })).toBeNull();
    await act(async () => {
      await new Promise((settle) => setTimeout(settle, 20));
    });
    expect(rosterReads(fetchMock)).toBe(0);
  });

  it('reads the roster, and asks no one to sign in, while a session token waits for its handshake', async () => {
    signOutElsewhere();
    document.cookie = '__session=pending-handshake; path=/';
    try {
      const fetchMock = serveNetwork([{ ok: true, agents: [AGENT_OF_A] }]);
      render(<AgentsPage />);

      expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
      expect(await screen.findByText(AGENT_OF_A.name)).toBeInTheDocument();
      expect(rosterReads(fetchMock)).toBe(1);
    } finally {
      document.cookie = '__session=; Max-Age=0; path=/';
    }
  });

  it('never lands a read of the previous account that answers after the change', async () => {
    const rosterOfA = deferred<RosterAnswer>();
    serveNetwork([rosterOfA.promise, { ok: true, agents: [AGENT_OF_B] }]);
    render(<AgentsPage />);
    expect(screen.getByRole('status', { name: 'Loading agents' })).toBeInTheDocument();

    act(() => useAgentRosterStore.getState().reset());
    await act(async () => rosterOfA.resolve({ ok: true, agents: [AGENT_OF_A] }));

    expect(await screen.findByText(AGENT_OF_B.name)).toBeInTheDocument();
    expect(screen.queryByText(AGENT_OF_A.name)).toBeNull();
  });

  it('drops an agent the previous account imported when the import answers after the change', async () => {
    const importOfA = deferred<Response>();
    const IMPORTED_BY_A = managedAgent({
      id: '0190a000-0000-7000-8000-0000000000a3',
      name: 'Contract reviewer',
    });
    serveNetwork(
      [
        { ok: true, agents: [AGENT_OF_A] },
        { ok: true, agents: [AGENT_OF_B] },
      ],
      { [`POST ${MANAGED_CLOUD_AGENTS_PATH}/import`]: () => importOfA.promise },
    );
    const { container } = render(<AgentsPage />);
    expect(await screen.findByText(AGENT_OF_A.name)).toBeInTheDocument();
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    await userEvent.upload(
      input,
      new File(['---\nname: reviewer\n---\nReview contracts.'], 'reviewer.md', {
        type: 'text/markdown',
      }),
    );

    act(() => useAgentRosterStore.getState().reset());
    expect(await screen.findByText(AGENT_OF_B.name)).toBeInTheDocument();
    await act(async () => importOfA.resolve(json({ agent: IMPORTED_BY_A })));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Import' })).toBeEnabled());
    expect(screen.queryByText(IMPORTED_BY_A.name)).toBeNull();
    expect(useAgentRosterStore.getState().agents?.map((agent) => agent.id)).toEqual([
      AGENT_OF_B.id,
    ]);
    expect(push).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('drops the assistant the previous account created when its thread opens after the change', async () => {
    const ASSISTANT_OF_A = managedAgent({
      id: '0190a000-0000-7000-8000-0000000000b1',
      name: 'Assistant',
      kind: 'assistant',
    });
    const threadOfA = deferred<Response>();
    serveNetwork(
      [
        { ok: true, agents: [] },
        { ok: true, agents: [AGENT_OF_B] },
      ],
      {
        [`POST ${MANAGED_CLOUD_AGENTS_PATH}/assistant`]: () => json({ agent: ASSISTANT_OF_A }),
        [`POST ${MANAGED_CLOUD_AGENTS_PATH}/${ASSISTANT_OF_A.id}/thread`]: () => threadOfA.promise,
      },
    );
    render(<AgentsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Create assistant' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Create assistant' })).toBeDisabled(),
    );

    act(() => useAgentRosterStore.getState().reset());
    expect(await screen.findByText(AGENT_OF_B.name)).toBeInTheDocument();
    await act(async () =>
      threadOfA.resolve(
        json({
          agentId: ASSISTANT_OF_A.id,
          conversationId: '0190a000-0000-7000-8000-0000000000c2',
          settings: { notifyLevel: 'needs_me', memoryEnabled: true, usesAccountMemory: true },
        }),
      ),
    );

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Create assistant' })).toBeEnabled(),
    );
    expect(useAgentRosterStore.getState().agents?.map((agent) => agent.id)).toEqual([
      AGENT_OF_B.id,
    ]);
    expect(push).not.toHaveBeenCalled();
  });
});
