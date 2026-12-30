import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FREE_MODEL_PROMOTION_PATH } from '@agiworkforce/cloud-contracts';
import type { ManagedCloudAgent } from '@agiworkforce/cloud-contracts';
import type { AgentsApi } from '@/features/agents/services/agents-client';

type ClerkSessionModule = typeof import('@/lib/clerk-session');
type WebPushClientModule = typeof import('@/features/notifications/lib/web-push-client');

vi.mock('@shared/lib/logger', () => {
  const logger = { auth: vi.fn(), debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() };
  return { logger, default: logger };
});
vi.mock('@shared/services/authentication-manager', () => ({
  authService: {
    getCurrentUser: vi.fn(() => new Promise(() => undefined)),
    logout: vi.fn(async () => ({ error: null })),
    isSessionSuperseded: vi.fn(() => false),
  },
}));
vi.mock('@/lib/clerk-session', async (importOriginal) => ({
  ...(await importOriginal<ClerkSessionModule>()),
  subscribeToClerkSessionChange: () => () => undefined,
}));
vi.mock('@/features/notifications/lib/web-push-client', async (importOriginal) => ({
  ...(await importOriginal<WebPushClientModule>()),
  disableWebPush: vi.fn(async () => true),
}));

const USAGE_PATH = '/api/usage';
const FUTURE = new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString();

interface PendingRead {
  url: string;
  resolve: (response: Response) => void;
}

const pendingReads: PendingRead[] = [];

const answerFetch = (input: unknown) => {
  const url = String(input);
  if (url !== USAGE_PATH && url !== FREE_MODEL_PROMOTION_PATH) {
    return Promise.resolve(new Response('{}', { status: 503 }));
  }
  return new Promise<Response>((resolve) => pendingReads.push({ url, resolve }));
};
const fetchMock = vi.fn(answerFetch);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function readsOf(url: string): PendingRead[] {
  return pendingReads.filter((read) => read.url === url);
}

function answerRead(url: string, index: number, body: unknown, status = 200): void {
  const read = readsOf(url)[index];
  if (!read) throw new Error(`no read #${index} of ${url}`);
  read.resolve(new Response(JSON.stringify(body), { status }));
}

function usageOf(sessionPercentage: number) {
  return {
    plan_tier: 'premium',
    usage_percentage: 10,
    usage_reset_at: FUTURE,
    has_usage_remaining: true,
    period_start: new Date(Date.now() - 24 * 60 * 60_000).toISOString(),
    period_end: FUTURE,
    subscription_status: 'active',
    session_usage_percentage: sessionPercentage,
    session_reset_at: FUTURE,
    weekly_usage_percentage: 10,
    weekly_reset_at: FUTURE,
    flagship_weekly_usage_percentage: 10,
    flagship_weekly_reset_at: FUTURE,
  };
}

function agentOf(id: string): ManagedCloudAgent {
  return { id, name: `Agent ${id}`, presence: 'idle' } as unknown as ManagedCloudAgent;
}

function rosterApi(answers: Array<Promise<{ agents: ManagedCloudAgent[] }>>): AgentsApi {
  let next = 0;
  return {
    roster: () => {
      const answer = answers[next];
      next += 1;
      if (!answer) throw new Error('no roster answer left');
      return answer.then(({ agents }) => ({ agents, cloudComputerAvailable: true }));
    },
  } as unknown as AgentsApi;
}

async function cleanupAllStores(): Promise<void> {
  const auth = await import('../authentication-store');
  await auth.cleanupAllStores();
}

// The account cleanup loads every account store; the first load must not eat a test's wait budget.
beforeAll(async () => {
  await Promise.all([
    import('../authentication-store'),
    import('@/features/agents/stores/agent-roster-store'),
    import('@/features/chat/stores/research-panel-store'),
    import('@/lib/hooks/useManagedUsageSummary'),
    import('@/features/chat/hooks/use-free-model-promotion'),
    import('@/features/chat/stores/freeTrialStore'),
  ]);
  await cleanupAllStores();
}, 60_000);

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset().mockImplementation(answerFetch);
  pendingReads.length = 0;
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the security token across an account change', () => {
  it('asks for a new one, so the next account can save', async () => {
    let made = 0;
    fetchMock.mockImplementation((input: unknown) => {
      if (String(input) !== '/api/csrf') {
        return Promise.resolve(new Response('{}', { status: 503 }));
      }
      made += 1;
      return Promise.resolve(
        new Response(JSON.stringify({ token: `token-${made}`, expiresIn: 3_600_000 })),
      );
    });
    const { getCsrfToken } = await import('@/lib/client/csrf');
    expect(await getCsrfToken()).toBe('token-1');
    expect(await getCsrfToken()).toBe('token-1');

    await cleanupAllStores();

    expect(await getCsrfToken()).toBe('token-2');
  });
});

describe('the agent roster across an account change', () => {
  it('forgets the previous account agents at once', async () => {
    const { useAgentRosterStore } = await import('@/features/agents/stores/agent-roster-store');
    await useAgentRosterStore
      .getState()
      .refresh(rosterApi([Promise.resolve({ agents: [agentOf('agent-of-a')] })]));
    expect(useAgentRosterStore.getState().agents?.map((agent) => agent.id)).toEqual(['agent-of-a']);

    await cleanupAllStores();

    expect(useAgentRosterStore.getState().agents).toBeNull();
    expect(useAgentRosterStore.getState().cloudComputerAvailable).toBe(false);
    expect(useAgentRosterStore.getState().loadedAt).toBe(0);
    expect(useAgentRosterStore.getState().inFlight).toBeNull();
  });

  it('drops a roster read of the previous account that answers after the change', async () => {
    const { useAgentRosterStore } = await import('@/features/agents/stores/agent-roster-store');
    const answerForA = deferred<{ agents: ManagedCloudAgent[] }>();
    const answerForB = deferred<{ agents: ManagedCloudAgent[] }>();
    const api = rosterApi([answerForA.promise, answerForB.promise]);
    const readForA = useAgentRosterStore.getState().refresh(api);
    const outcomeForA = readForA.then(
      (agents) => ({ agents }),
      () => ({ agents: null }),
    );

    await cleanupAllStores();
    const readForB = useAgentRosterStore.getState().refresh(api);
    answerForA.resolve({ agents: [agentOf('agent-of-a')] });

    expect(await outcomeForA).toEqual({ agents: null });
    expect(useAgentRosterStore.getState().agents).toBeNull();
    expect(useAgentRosterStore.getState().inFlight).toBe(readForB);

    answerForB.resolve({ agents: [agentOf('agent-of-b')] });
    await readForB;
    expect(useAgentRosterStore.getState().agents?.map((agent) => agent.id)).toEqual(['agent-of-b']);
  });
});

describe('the agent roster when the next account is signed in', () => {
  function signInAs(subject: string): void {
    const encode = (value: unknown) =>
      btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    document.cookie = `__client_uat=200; path=/`;
    document.cookie = `__session=${encode({ alg: 'none' })}.${encode({ sub: subject })}.fixture; path=/`;
  }

  afterEach(() => {
    document.cookie = '__client_uat=; Max-Age=0; path=/';
    document.cookie = '__session=; Max-Age=0; path=/';
  });

  it('answers a caller of the previous account read with the next account roster', async () => {
    signInAs('user_b');
    const { useAgentRosterStore } = await import('@/features/agents/stores/agent-roster-store');
    const answerForA = deferred<{ agents: ManagedCloudAgent[] }>();
    const api = rosterApi([
      answerForA.promise,
      Promise.resolve({ agents: [agentOf('agent-of-b')] }),
    ]);
    const readForA = useAgentRosterStore.getState().refresh(api);

    await cleanupAllStores();
    answerForA.resolve({ agents: [agentOf('agent-of-a')] });

    expect((await readForA).map((agent) => agent.id)).toEqual(['agent-of-b']);
    expect(useAgentRosterStore.getState().agents?.map((agent) => agent.id)).toEqual(['agent-of-b']);
  });

  it('reads the next account roster again for a mounted reader', async () => {
    signInAs('user_b');
    const roster = await import('@/features/agents/stores/agent-roster-store');
    const agentsClient = await import('@/features/agents/services/agents-client');
    const read = vi
      .spyOn(agentsClient.agentsApi, 'roster')
      .mockResolvedValueOnce({ agents: [agentOf('agent-of-a')], cloudComputerAvailable: true })
      .mockResolvedValueOnce({ agents: [agentOf('agent-of-b')], cloudComputerAvailable: true });
    const { result } = renderHook(() => roster.useAgentRoster());
    await waitFor(() => expect(result.current?.map((agent) => agent.id)).toEqual(['agent-of-a']));

    await act(async () => cleanupAllStores());

    await waitFor(() => expect(result.current?.map((agent) => agent.id)).toEqual(['agent-of-b']));
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('asks for no roster once no one is signed in', async () => {
    const roster = await import('@/features/agents/stores/agent-roster-store');
    const agentsClient = await import('@/features/agents/services/agents-client');
    signInAs('user_a');
    const read = vi
      .spyOn(agentsClient.agentsApi, 'roster')
      .mockResolvedValue({ agents: [agentOf('agent-of-a')], cloudComputerAvailable: true });
    const { result } = renderHook(() => roster.useAgentRoster());
    await waitFor(() => expect(result.current?.map((agent) => agent.id)).toEqual(['agent-of-a']));

    document.cookie = '__client_uat=; Max-Age=0; path=/';
    document.cookie = '__session=; Max-Age=0; path=/';
    await act(async () => cleanupAllStores());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(result.current).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe('the research panel across an account change', () => {
  it('forgets the sources the previous account had open', async () => {
    const { useResearchPanelStore } = await import('@/features/chat/stores/research-panel-store');
    useResearchPanelStore
      .getState()
      .openPanel(
        'conversation-of-a',
        'message-of-a',
        [{ url: 'https://example.com/a', title: 'source of a' }] as never,
        [],
        'query of a',
      );
    useResearchPanelStore
      .getState()
      .openResearchView('conversation-of-a', 'message-of-a', 'report');

    await cleanupAllStores();

    expect(useResearchPanelStore.getState()).toMatchObject({
      panelOpen: false,
      messageId: null,
      cited: [],
      more: [],
      query: undefined,
      memories: null,
      conversationId: null,
      view: 'sources',
      researchMessageId: null,
    });
  });
});

describe('the managed usage summary across an account change', () => {
  it('forgets the previous account usage at once for every mounted reader', async () => {
    const { useManagedUsageSummary } = await import('@/lib/hooks/useManagedUsageSummary');
    const { result } = renderHook(() => useManagedUsageSummary());
    await waitFor(() => expect(readsOf(USAGE_PATH)).toHaveLength(1));
    await act(async () => answerRead(USAGE_PATH, 0, usageOf(42)));
    await waitFor(() => expect(result.current.usage?.session_usage_percentage).toBe(42));

    await act(async () => cleanupAllStores());

    expect(result.current.usage).toBeNull();
    expect(result.current.lastUpdatedAt).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it('drops a usage read of the previous account that answers after the change', async () => {
    const { useManagedUsageSummary } = await import('@/lib/hooks/useManagedUsageSummary');
    const { result } = renderHook(() => useManagedUsageSummary());
    await waitFor(() => expect(readsOf(USAGE_PATH)).toHaveLength(1));
    expect(result.current.loading).toBe(true);

    await act(async () => cleanupAllStores());
    let readForB: Promise<void> = Promise.resolve();
    act(() => {
      readForB = result.current.refresh();
    });
    await waitFor(() => expect(readsOf(USAGE_PATH)).toHaveLength(2));
    // The previous account's read answers while the next account's is in flight.
    await act(async () => answerRead(USAGE_PATH, 0, usageOf(77)));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(result.current.usage).toBeNull();

    // A reader mounted now joins the next account's read instead of starting another.
    const { result: laterReader } = renderHook(() => useManagedUsageSummary());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(readsOf(USAGE_PATH)).toHaveLength(2);

    await act(async () => {
      answerRead(USAGE_PATH, 1, usageOf(5));
      await readForB;
    });
    expect(result.current.usage?.session_usage_percentage).toBe(5);
    expect(laterReader.current.usage?.session_usage_percentage).toBe(5);
  });
});

describe('the free model promotion across an account change', () => {
  it('forgets the offer of the previous account at once in a mounted reader', async () => {
    const { useFreeModelPromotion } =
      await import('@/features/chat/hooks/use-free-model-promotion');
    const { result } = renderHook(() => useFreeModelPromotion(true));
    await waitFor(() => expect(readsOf(FREE_MODEL_PROMOTION_PATH)).toHaveLength(1));
    await act(async () =>
      answerRead(FREE_MODEL_PROMOTION_PATH, 0, {
        promotion: { modelId: 'promoted-model-of-a', endsAt: FUTURE },
      }),
    );
    await waitFor(() => expect(result.current.promotion?.modelId).toBe('promoted-model-of-a'));

    await act(async () => cleanupAllStores());

    expect(result.current).toEqual({ ready: false, promotion: null });
    await waitFor(() => expect(readsOf(FREE_MODEL_PROMOTION_PATH)).toHaveLength(2));
    await act(async () => answerRead(FREE_MODEL_PROMOTION_PATH, 1, { promotion: null }));
    await waitFor(() => expect(result.current).toEqual({ ready: true, promotion: null }));
  });

  it('keeps the next account offer read when a read of the previous account fails after the change', async () => {
    const { useFreeModelPromotion } =
      await import('@/features/chat/hooks/use-free-model-promotion');
    const { result } = renderHook(() => useFreeModelPromotion(true));
    await waitFor(() => expect(readsOf(FREE_MODEL_PROMOTION_PATH)).toHaveLength(1));

    await act(async () => cleanupAllStores());
    await waitFor(() => expect(readsOf(FREE_MODEL_PROMOTION_PATH)).toHaveLength(2));
    // The previous account's read is refused while the next account's is in flight.
    await act(async () => answerRead(FREE_MODEL_PROMOTION_PATH, 0, { error: 'Unauthorized' }, 401));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(result.current).toEqual({ ready: false, promotion: null });

    // A reader mounted now shares the next account's read instead of starting another.
    const { result: laterReader } = renderHook(() => useFreeModelPromotion(true));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(readsOf(FREE_MODEL_PROMOTION_PATH)).toHaveLength(2);

    await act(async () =>
      answerRead(FREE_MODEL_PROMOTION_PATH, 1, {
        promotion: { modelId: 'promoted-model-of-b', endsAt: FUTURE },
      }),
    );
    await waitFor(() => expect(result.current.promotion?.modelId).toBe('promoted-model-of-b'));
    expect(laterReader.current.promotion?.modelId).toBe('promoted-model-of-b');
  });
});

describe('the free trial limit across an account change', () => {
  it('forgets that the previous account reached its limit', async () => {
    const { useFreeTrialStore } = await import('@/features/chat/stores/freeTrialStore');
    useFreeTrialStore.getState().markLimitReached();
    expect(useFreeTrialStore.getState().limitReached).toBe(true);

    await cleanupAllStores();

    expect(useFreeTrialStore.getState().limitReached).toBe(false);
  });
});

describe('the side panel across an account change', () => {
  it('forgets the side chats and drafts of the previous account', async () => {
    const { useSidePanelStore } =
      await import('@/features/chat/components/side-panel/side-panel-store');
    useSidePanelStore.getState().rememberSideChat('conversation-of-a', 'side-chat-of-a');
    useSidePanelStore.getState().setSideDraft('conversation-of-a', 'words of a');

    await cleanupAllStores();

    const { sideChats, sideDrafts } = useSidePanelStore.getState();
    expect({ sideChats, sideDrafts }).toEqual({ sideChats: {}, sideDrafts: {} });
  });
});
