import { createRequestAuthority } from '@/lib/identity/request-authority';
import { noteMessageSaved, noteMessageSaving } from '@/features/chat/lib/cached-transcript';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatProjectStore } from '@agiworkforce/unified-chat';
import { offlineErrorMessage } from '@/lib/user-error-message';
import {
  MANAGED_CLOUD_ORGANIZATION_HEADER,
  managedCloudConversationPath,
} from '@agiworkforce/cloud-contracts';
import { __resetComposerDraftStorageForTests } from '@/features/chat/components/Composer/composer-draft-storage';
import { DEFAULT_RESEARCH_DELIVERABLE, getModelsForTierAndSurface } from '@agiworkforce/types';
import { buildProposedTurnResearch } from '@/app/api/llm/v1/chat/completions/lib/assistant-turn-research';
import type { ProposedResearchPlan } from '@/app/api/llm/v1/chat/completions/lib/research-loop';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import {
  selectDeferredUnsentDraft,
  useChatStore,
  type Conversation,
} from '@shared/stores/web-chat-store';
import { useThinkingStore } from '@shared/stores/thinking-store';
import {
  clearPendingDraftClear,
  markPendingDraftClear,
} from '@/features/chat/lib/pending-draft-clear';
import {
  clearObservedConversationDraftRevisions,
  saveConversationDraft,
} from '@/features/chat/services/conversation-draft';
import {
  __resetConversationListLoadForTests,
  useConversations,
  useProjectConversations,
} from './useConversations';
import { __resetSavedCopiesForTests } from '@/features/chat/lib/cached-transcript';

type WorkspaceAdmissionModule = typeof import('@/features/workspaces/lib/workspace-admission');

const authMocks = vi.hoisted(() => ({
  getToken: vi.fn(),
  userId: 'user-1',
  sessionId: 'session-1',
  isSignedIn: true,
  isLoaded: true,
  sdk: {
    loaded: true,
    user: null as { id: string } | null,
    session: null as {
      id: string;
      user: { id: string };
      getToken: () => Promise<string | null>;
    } | null,
  },
}));

vi.mock('@clerk/nextjs', () => ({
  useAuth: () => ({
    getToken: authMocks.getToken,
    isLoaded: authMocks.isLoaded,
    isSignedIn: authMocks.isSignedIn,
    userId: authMocks.userId,
    sessionId: authMocks.sessionId,
  }),
  useClerk: () => authMocks.sdk,
}));

function switchSession(userId: string, sessionId: string, getToken = authMocks.getToken) {
  authMocks.userId = userId;
  authMocks.sessionId = sessionId;
  authMocks.sdk.user = { id: userId };
  authMocks.sdk.session = { id: sessionId, user: authMocks.sdk.user, getToken };
}

beforeEach(() => {
  authMocks.isLoaded = true;
  authMocks.isSignedIn = true;
  authMocks.sdk.loaded = true;
  switchSession('user-1', 'session-1');
});

afterEach(() => __resetConversationListLoadForTests());

const shownWorkspace = vi.hoisted(() => vi.fn<() => string | undefined>(() => undefined));
vi.mock('@/features/workspaces/lib/workspace-admission', async (importOriginal) => ({
  ...(await importOriginal<WorkspaceAdmissionModule>()),
  shownWorkspace,
}));
vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: async (headers: HeadersInit = {}) => ({
    ...headers,
    'x-csrf-token': 'csrf-token',
  }),
}));

const WIRE_CONVERSATION = {
  id: 'c0ffee00-0000-4000-8000-000000000001',
  title: 'New Chat',
  model: 'auto',
  project_id: null as string | null,
  pinned: false,
  starred: false,
  archived: false,
  is_temporary: false,
  created_at: '2026-07-16T00:00:00.000Z',
  updated_at: '2026-07-16T00:00:00.000Z',
};

const DEEP_LINK_MODEL = getModelsForTierAndSurface('max', 'web/cloud-chat', {
  modelTypes: ['chat', 'code', 'reasoning', 'multimodal', 'search'],
})[0];
if (!DEEP_LINK_MODEL) throw new Error('Expected a selectable Web cloud-chat model fixture');

const DEEP_LINK_CONVERSATION = {
  ...WIRE_CONVERSATION,
  id: 'c0ffee00-0000-4000-8000-000000000099',
  title: 'Older direct link',
  model: DEEP_LINK_MODEL.id,
};

function deferredResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function deferredBody(status = 200) {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>((done) => {
    resolve = done;
  });
  const response = new Response(null, { status });
  vi.spyOn(response, 'json').mockImplementation(() => promise);
  return { response, resolve };
}

type WireRow = typeof WIRE_CONVERSATION & { server_version?: string };

function conversationListResponse(conversations: WireRow[] = []) {
  return new Response(JSON.stringify({ conversations, hasMore: false, nextOffset: 0 }), {
    status: 200,
  });
}

function conversationDetailResponse() {
  return new Response(
    JSON.stringify({
      conversation: DEEP_LINK_CONVERSATION,
      messages: [],
      total: 0,
      hasMore: false,
    }),
    { status: 200 },
  );
}

function mockFetchRoutes() {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'POST' && String(input) === '/api/chat/conversations') {
      const body = JSON.parse(String(init.body)) as { projectId?: string };
      return new Response(
        JSON.stringify({
          conversation: { ...WIRE_CONVERSATION, project_id: body.projectId ?? null },
        }),
        { status: 201 },
      );
    }
    return new Response(JSON.stringify({ conversations: [], hasMore: false, nextOffset: 0 }), {
      status: 200,
    });
  });
}

function findPostBody(): Record<string, unknown> {
  const postCall = vi.mocked(fetch).mock.calls.find(([, init]) => init?.method === 'POST');
  expect(postCall).toBeDefined();
  return JSON.parse(String(postCall![1]!.body)) as Record<string, unknown>;
}

describe('useConversations.createConversation', () => {
  beforeEach(() => {
    __resetConversationListLoadForTests();
    __resetSavedCopiesForTests();
    clearObservedConversationDraftRevisions();
    useChatStore.getState().reset();
    useSettingsStore.getState().setNewChatsTemporary(false);
    useChatProjectStore.setState({ projects: [], activeProjectId: null });
    authMocks.getToken.mockResolvedValue('session-token');
    vi.stubGlobal('fetch', mockFetchRoutes());
  });

  it('does not publish a create response decoded after its original session retires', async () => {
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    let decode!: (value: unknown) => void;
    const response = new Response(null, { status: 200 });
    vi.spyOn(response, 'json').mockImplementation(
      () =>
        new Promise((resolve) => {
          decode = resolve;
        }),
    );
    vi.mocked(fetch).mockResolvedValueOnce(response);
    const authority = createRequestAuthority({
      userId: 'user-1',
      sessionId: 'session-1',
      isCurrent: () => true,
      getToken: async () => 'original-session-token',
    });
    await act(async () => {
      const creating = result.current.createConversation('New Chat', 'auto', null, { authority });
      const rejected = expect(creating).rejects.toMatchObject({ name: 'AbortError' });
      await vi.waitFor(() => expect(response.json).toHaveBeenCalled());
      authority.retire();
      decode({ conversation: WIRE_CONVERSATION });
      await rejected;
    });
    expect(useChatStore.getState().conversations).toHaveLength(0);
    expect(useChatStore.getState().activeConversationId).toBeNull();
    expect(useChatStore.getState().error).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('says which limit of the plan is used up, and not that the requests come too quickly', async () => {
    const resetsAt = new Date(Date.now() + 5 * 60 * 60_000 + 30_000).toISOString();
    const limitMessage =
      'Free accounts can start 100 conversations a day, and today’s are used up. Start more after midnight UTC, or upgrade for a higher limit.';
    const refuse = async (error: Record<string, unknown>) => {
      const { result, unmount } = renderHook(() => useConversations());
      await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
      vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error }, { status: 429 }));
      await act(async () => {
        expect(await result.current.createConversation('New Chat')).toBeNull();
      });
      unmount();
      return useChatStore.getState().error;
    };

    expect(
      await refuse({
        code: 'RATE_LIMIT_EXCEEDED',
        message: limitMessage,
        details: { code: 'free_daily_conversation_limit_reached', resetsAt },
      }),
    ).toBe(`${limitMessage} Resets in 5 hours.`);
    expect(
      await refuse({
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests. Please wait before trying again.',
      }),
    ).toBe('This account is sending requests too quickly. Wait a moment and try again.');
  });

  it('settles only its own create busy lease when an earlier request retires', async () => {
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    const earlierResponse = deferredResponse();
    const laterResponse = deferredResponse();
    vi.mocked(fetch)
      .mockReturnValueOnce(earlierResponse.promise)
      .mockReturnValueOnce(laterResponse.promise);
    const earlierAuthority = createRequestAuthority({
      userId: 'user-1',
      sessionId: 'session-1',
      isCurrent: () => true,
      getToken: async () => 'original-session-token',
    });
    const laterAuthority = createRequestAuthority(earlierAuthority.session);
    let earlier!: Promise<Conversation | null>;
    let later!: Promise<Conversation | null>;
    let rejected!: Promise<void>;
    await act(async () => {
      earlier = result.current.createConversation('Earlier', 'auto', null, {
        authority: earlierAuthority,
      });
      rejected = expect(earlier).rejects.toMatchObject({ name: 'AbortError' });
      await vi.waitFor(() =>
        expect(vi.mocked(fetch)).toHaveBeenCalledWith(
          '/api/chat/conversations',
          expect.objectContaining({ body: expect.stringContaining('Earlier') }),
        ),
      );
      later = result.current.createConversation('Later', 'auto', null, {
        authority: laterAuthority,
      });
      await vi.waitFor(() =>
        expect(vi.mocked(fetch)).toHaveBeenCalledWith(
          '/api/chat/conversations',
          expect.objectContaining({ body: expect.stringContaining('Later') }),
        ),
      );
    });
    expect(result.current.isLoading).toBe(true);
    await act(async () => {
      earlierAuthority.retire();
      earlierResponse.resolve(new Response(JSON.stringify({ conversation: WIRE_CONVERSATION })));
      await rejected;
    });
    expect(result.current.isLoading).toBe(true);
    expect(useChatStore.getState().conversations).toHaveLength(0);
    await act(async () => {
      laterResponse.resolve(new Response(JSON.stringify({ conversation: WIRE_CONVERSATION })));
      await later;
    });
    expect(result.current.isLoading).toBe(false);
  });

  it('retains an accepted background creation without activating it after navigation', async () => {
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    const response = deferredResponse();
    vi.mocked(fetch).mockReturnValueOnce(response.promise);
    const authority = createRequestAuthority({
      userId: 'user-1',
      sessionId: 'session-1',
      isCurrent: () => true,
      getToken: async () => 'original-session-token',
    });
    let foreground = true;
    await act(async () => {
      const creating = result.current.createConversation('New Chat', 'auto', null, {
        authority,
        shouldActivate: () => foreground,
      });
      await vi.waitFor(() =>
        expect(vi.mocked(fetch)).toHaveBeenCalledWith(
          '/api/chat/conversations',
          expect.objectContaining({ method: 'POST' }),
        ),
      );
      foreground = false;
      useChatStore.getState().setActiveConversation('different-chat');
      response.resolve(new Response(JSON.stringify({ conversation: WIRE_CONVERSATION })));
      await expect(creating).resolves.toMatchObject({ id: WIRE_CONVERSATION.id });
    });
    expect(
      useChatStore.getState().conversations.some((item) => item.id === WIRE_CONVERSATION.id),
    ).toBe(true);
    expect(useChatStore.getState().activeConversationId).toBe('different-chat');
    expect(authority.isCurrent()).toBe(true);
  });

  it('lists a new chat once when a list refresh brought it in before the create answer', async () => {
    const createAnswer = deferredResponse();
    let listHoldsNewChat = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST' && String(input) === '/api/chat/conversations') {
          return createAnswer.promise;
        }
        return conversationListResponse(listHoldsNewChat ? [WIRE_CONVERSATION] : []);
      }),
    );
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());

    let created!: Promise<unknown>;
    act(() => {
      created = result.current.createConversation('New Chat', 'auto');
    });
    listHoldsNewChat = true;
    await act(async () => {
      await result.current.fetchConversations();
    });
    createAnswer.resolve(
      new Response(JSON.stringify({ conversation: WIRE_CONVERSATION }), { status: 201 }),
    );
    await act(async () => {
      await created;
    });

    expect(useChatStore.getState().conversations.map((conversation) => conversation.id)).toEqual([
      WIRE_CONVERSATION.id,
    ]);
  });

  it('threads the selected projectId into the POST body and returns it on the conversation', async () => {
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());

    const out: { created: Conversation | null } = { created: null };
    await act(async () => {
      out.created = await result.current.createConversation('New Chat', 'auto', 'proj-123');
    });

    expect(findPostBody()).toMatchObject({
      title: 'New Chat',
      model: 'auto',
      projectId: 'proj-123',
    });
    expect(out.created?.projectId).toBe('proj-123');
  });

  it('names the workspace the page shows in the POST body', async () => {
    shownWorkspace.mockReturnValue('personal');
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());

    await act(async () => {
      await result.current.createConversation('New Chat', 'auto');
    });

    expect(findPostBody()).toMatchObject({ shownWorkspace: 'personal' });
    shownWorkspace.mockReturnValue(undefined);
  });

  it('omits projectId from the POST body when no project is selected', async () => {
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());

    await act(async () => {
      await result.current.createConversation('New Chat', 'auto');
    });

    expect(findPostBody()).not.toHaveProperty('projectId');
  });

  it('explains a conversation-creation rate limit using the server retry window', async () => {
    const normalFetch = mockFetchRoutes();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST' && String(input) === '/api/chat/conversations') {
          return new Response(JSON.stringify({ error: { code: 'RATE_LIMIT_EXCEEDED' } }), {
            status: 429,
            headers: { 'retry-after': '60' },
          });
        }
        return normalFetch(input, init);
      }),
    );

    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    let created: Conversation | null = null;
    await act(async () => {
      created = await result.current.createConversation('New Chat', 'auto');
    });

    expect(created).toBeNull();
    expect(useChatStore.getState().error).toMatch(/try again in about 60 seconds/i);
  });

  it('inherits the temporary default when there is no per-chat choice', async () => {
    useSettingsStore.getState().setNewChatsTemporary(true);
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    await act(async () => {
      await result.current.createConversation('New Chat', 'auto');
    });
    expect(findPostBody()).toMatchObject({ isTemporary: true });
  });

  it('preserves a captured opt-out after the active conversation consumes the pending choice', async () => {
    useSettingsStore.getState().setNewChatsTemporary(true);
    useChatStore.getState().setPendingTemporaryChat(false);
    useChatStore.getState().setActiveConversation('placeholder');
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    await act(async () => {
      await result.current.createConversation('New Chat', 'auto', null, { isTemporary: false });
    });
    expect(findPostBody()).not.toHaveProperty('isTemporary');
  });

  it('lets an explicit composer choice override the temporary default', async () => {
    useSettingsStore.getState().setNewChatsTemporary(true);
    useChatStore.getState().setPendingTemporaryChat(false);
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    await act(async () => {
      await result.current.createConversation('New Chat', 'auto');
    });
    expect(findPostBody()).not.toHaveProperty('isTemporary');
  });

  it('marks the first conversation temporary when armed from the composer before it existed', async () => {
    useChatStore.getState().setPendingTemporaryChat(true);
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());

    await act(async () => {
      await result.current.createConversation('New Chat', 'auto');
    });

    expect(findPostBody()).toMatchObject({ isTemporary: true });
  });

  it('honours the temporary intent the caller captured before the active id switch cleared it', async () => {
    useChatStore.getState().setPendingTemporaryChat(true);
    useChatStore.getState().setActiveConversation('placeholder-1');
    expect(useChatStore.getState().pendingTemporaryChat).toBeNull();
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());

    await act(async () => {
      await result.current.createConversation('New Chat', 'auto', null, { isTemporary: true });
    });

    expect(findPostBody()).toMatchObject({ isTemporary: true });
  });

  it('never quietly saves a chat the caller asked to keep temporary, even inside a project', async () => {
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());

    await act(async () => {
      await result.current.createConversation('New Chat', 'auto', 'proj-123', {
        isTemporary: true,
      });
    });

    expect(findPostBody()).toMatchObject({ projectId: 'proj-123', isTemporary: true });
  });

  it('starts a saved chat inside a project when temporary is only the default', async () => {
    useSettingsStore.getState().setNewChatsTemporary(true);
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());

    await act(async () => {
      await result.current.createConversation('New Chat', 'auto', 'proj-123');
    });

    expect(findPostBody()).toMatchObject({ projectId: 'proj-123' });
    expect(findPostBody()).not.toHaveProperty('isTemporary');
  });

  it('consuming the pending flag at creation clears it for the next chat', async () => {
    useChatStore.getState().setPendingTemporaryChat(true);
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());

    await act(async () => {
      await result.current.createConversation('New Chat', 'auto');
    });

    expect(useChatStore.getState().pendingTemporaryChat).toBeNull();
  });
});

describe('useConversations.updateConversation', () => {
  beforeEach(() => {
    __resetConversationListLoadForTests();
    __resetSavedCopiesForTests();
    useChatStore.getState().reset();
    useSettingsStore.getState().setNewChatsTemporary(false);
    useChatProjectStore.setState({
      projects: [
        {
          id: 'proj-123',
          name: 'Investor Demo Recall',
          createdAt: '2026-07-16T00:00:00.000Z',
          updatedAt: '2026-07-16T00:00:00.000Z',
          conversationIds: [],
        },
      ],
      activeProjectId: null,
    });
    authMocks.getToken.mockResolvedValue('session-token');
  });

  it('updates the shared project count after a conversation move succeeds', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          return new Response(
            JSON.stringify({
              conversation: { ...WIRE_CONVERSATION, project_id: 'proj-123' },
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({ conversations: [WIRE_CONVERSATION], hasMore: false, nextOffset: 0 }),
          { status: 200 },
        );
      }),
    );

    const { result } = renderHook(() => useConversations());
    await waitFor(() =>
      expect(
        useChatStore.getState().conversations.some(({ id }) => id === WIRE_CONVERSATION.id),
      ).toBe(true),
    );
    await act(async () => {
      await result.current.updateConversation(WIRE_CONVERSATION.id, {
        projectId: 'proj-123',
      });
    });

    expect(useChatProjectStore.getState().projects[0]?.conversationIds).toEqual([
      WIRE_CONVERSATION.id,
    ]);
  });

  it('takes a chat out of its project with a null projectId and drops it from the project view', async () => {
    const filed = { ...WIRE_CONVERSATION, project_id: 'proj-123' };
    useChatProjectStore.setState({
      projects: [
        {
          id: 'proj-123',
          name: 'Investor Demo Recall',
          createdAt: '2026-07-16T00:00:00.000Z',
          updatedAt: '2026-07-16T00:00:00.000Z',
          conversationIds: [filed.id],
          conversationCount: 1,
        },
      ],
      activeProjectId: null,
    });
    const putBodies: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          putBodies.push(JSON.parse(String(init.body)));
          return new Response(JSON.stringify({ conversation: { ...filed, project_id: null } }), {
            status: 200,
          });
        }
        return new Response(
          JSON.stringify({ conversations: [filed], hasMore: false, nextOffset: 1 }),
          { status: 200 },
        );
      }),
    );

    const { result } = renderHook(() => ({
      list: useConversations(),
      project: useProjectConversations('proj-123'),
    }));
    await waitFor(() => {
      expect(useChatStore.getState().conversations.some(({ id }) => id === filed.id)).toBe(true);
      expect(result.current.project.conversations.map(({ id }) => id)).toEqual([filed.id]);
    });

    await act(async () => {
      expect(await result.current.list.updateConversation(filed.id, { projectId: null })).toBe(
        true,
      );
    });

    expect(putBodies).toEqual([{ projectId: null }]);
    expect(
      useChatStore.getState().conversations.find(({ id }) => id === filed.id)?.projectId,
    ).toBeNull();
    expect(result.current.project.conversations).toEqual([]);
    const project = useChatProjectStore.getState().projects[0];
    expect(project?.conversationIds).toEqual([]);
    expect(project?.conversationCount).toBe(0);
  });

  it('persists a catalog model change and mirrors the server value into the conversation', async () => {
    const selectedModel = getModelsForTierAndSurface('max', 'web/cloud-chat', {
      modelTypes: ['chat', 'code', 'reasoning', 'multimodal', 'search'],
    })[0];
    expect(selectedModel).toBeDefined();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          expect(JSON.parse(String(init.body))).toMatchObject({ model: selectedModel!.id });
          return new Response(
            JSON.stringify({
              conversation: { ...WIRE_CONVERSATION, model: selectedModel!.id },
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({ conversations: [WIRE_CONVERSATION], hasMore: false, nextOffset: 0 }),
          { status: 200 },
        );
      }),
    );

    const { result } = renderHook(() => useConversations());
    await waitFor(() =>
      expect(
        useChatStore.getState().conversations.some(({ id }) => id === WIRE_CONVERSATION.id),
      ).toBe(true),
    );
    await act(async () => {
      expect(
        await result.current.updateConversation(WIRE_CONVERSATION.id, {
          model: selectedModel!.id,
        }),
      ).toBe(true);
    });

    expect(
      useChatStore.getState().conversations.find(({ id }) => id === WIRE_CONVERSATION.id)?.model,
    ).toBe(selectedModel!.id);
  });
});

describe('useConversations.updateConversation with a new name', () => {
  const id = WIRE_CONVERSATION.id;
  const shownTitle = () =>
    useChatStore.getState().conversations.find((conversation) => conversation.id === id)?.title;
  const minute = (at: number) => `2026-07-16T00:0${at}:00.000Z`;
  const saved = (title: string, at = 0, changes: Partial<WireRow> = {}) =>
    new Response(
      JSON.stringify({
        conversation: { ...WIRE_CONVERSATION, title, updated_at: minute(at), ...changes },
      }),
      { status: 200 },
    );
  const refused = () => new Response(JSON.stringify({ error: 'no' }), { status: 500 });

  async function renderList(projectId?: string) {
    const answers: ReturnType<typeof deferredResponse>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method !== 'PUT') {
          return Promise.resolve(conversationListResponse([WIRE_CONVERSATION]));
        }
        const answer = deferredResponse();
        answers.push(answer);
        return answer.promise;
      }),
    );
    const { result } = renderHook(() => ({
      list: useConversations(),
      project: useProjectConversations(projectId),
    }));
    await waitFor(() => expect(shownTitle()).toBe('New Chat'));
    const update = async (updates: {
      title?: string;
      pinned?: boolean;
      expectedTitle?: string;
    }) => {
      const sent = answers.length;
      let done!: Promise<boolean>;
      act(() => {
        done = result.current.list.updateConversation(id, updates);
      });
      await waitFor(() => expect(answers).toHaveLength(sent + 1));
      return async (response: Response) => {
        answers[sent]!.resolve(response);
        let accepted = false;
        await act(async () => {
          accepted = await done;
        });
        return accepted;
      };
    };
    return { result, update };
  }

  beforeEach(() => {
    __resetConversationListLoadForTests();
    __resetSavedCopiesForTests();
    useChatStore.getState().reset();
    useSettingsStore.getState().setNewChatsTemporary(false);
    authMocks.getToken.mockResolvedValue('session-token');
  });

  it('shows the name before the server has answered', async () => {
    const { update } = await renderList();
    const answer = await update({ title: 'Trip to Rome' });
    expect(shownTitle()).toBe('Trip to Rome');
    expect(await answer(saved('Trip to Rome'))).toBe(true);
    expect(shownTitle()).toBe('Trip to Rome');
  });

  it('takes the name back when the server refuses it', async () => {
    const { update } = await renderList();
    const answer = await update({ title: 'Trip to Rome' });
    expect(await answer(refused())).toBe(false);
    expect(shownTitle()).toBe('New Chat');
  });

  it('keeps the new name when an answer from before it arrives', async () => {
    const { result, update } = await renderList();
    const rename = await update({ title: 'Trip to Rome' });
    await act(async () => {
      await result.current.list.fetchConversations();
    });
    expect(shownTitle()).toBe('Trip to Rome');
    const pin = await update({ pinned: true });
    await pin(saved('New Chat'));
    expect(shownTitle()).toBe('Trip to Rome');
    await rename(saved('Trip to Rome'));
    expect(shownTitle()).toBe('Trip to Rome');
  });

  it('shows the latest of two names, and goes back to the one the server has', async () => {
    const { update } = await renderList();
    const first = await update({ title: 'Rome' });
    const second = await update({ title: 'Rome in May' });
    await first(saved('Rome'));
    expect(shownTitle()).toBe('Rome in May');
    await second(refused());
    expect(shownTitle()).toBe('Rome');
  });

  it('leaves a later name alone when an earlier one is refused', async () => {
    const { update } = await renderList();
    const first = await update({ title: 'Rome' });
    const second = await update({ title: 'Rome in May' });
    await first(refused());
    expect(shownTitle()).toBe('Rome in May');
    await second(saved('Rome in May'));
    expect(shownTitle()).toBe('Rome in May');
  });

  it('keeps the new name when the chat was read before the rename and answers after it', async () => {
    const { result, update } = await renderList();
    const chat = deferredResponse();
    const answerRenames = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation((input, init) =>
      init?.method !== 'PUT' && String(input).startsWith(`${managedCloudConversationPath(id)}?`)
        ? chat.promise
        : answerRenames(input, init),
    );
    let opened!: Promise<boolean>;
    act(() => {
      opened = result.current.list.loadConversation(id);
    });
    const rename = await update({ title: 'Trip to Rome' });
    await rename(saved('Trip to Rome', 1));
    chat.resolve(
      new Response(
        JSON.stringify({
          conversation: WIRE_CONVERSATION,
          messages: [],
          total: 0,
          hasMore: false,
        }),
        { status: 200 },
      ),
    );
    await act(async () => {
      expect(await opened).toBe(true);
    });
    expect(shownTitle()).toBe('Trip to Rome');
  });

  it('keeps every change when the list was read before it and answers after it', async () => {
    const { result, update } = await renderList();
    const list = deferredResponse();
    const answerRenames = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation((input, init) =>
      init?.method === 'PUT' ? answerRenames(input, init) : list.promise,
    );
    let read!: Promise<void>;
    act(() => {
      read = result.current.list.fetchConversations();
    });
    const rename = await update({ title: 'Trip to Rome' });
    await rename(saved('Trip to Rome', 1));
    const pin = await update({ pinned: true });
    await pin(saved('Trip to Rome', 2, { pinned: true }));
    list.resolve(conversationListResponse([WIRE_CONVERSATION]));
    await act(async () => {
      await read;
    });
    expect(useChatStore.getState().conversations).toEqual([
      expect.objectContaining({ id, title: 'Trip to Rome', isPinned: true, updatedAt: minute(2) }),
    ]);
  });

  it('keeps a new name that left the last use as it was over a list read before it', async () => {
    const { result, update } = await renderList();
    const list = deferredResponse();
    const answerRenames = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation((input, init) =>
      init?.method === 'PUT' ? answerRenames(input, init) : list.promise,
    );
    let read!: Promise<void>;
    act(() => {
      read = result.current.list.fetchConversations();
    });
    const rename = await update({ title: 'Trip to Rome' });
    await rename(saved('Trip to Rome', 0, { server_version: '8' }));
    list.resolve(conversationListResponse([{ ...WIRE_CONVERSATION, server_version: '7' }]));
    await act(async () => {
      await read;
    });
    expect(shownTitle()).toBe('Trip to Rome');
  });

  it('shows the later of two names when the earlier one is answered last', async () => {
    const { update } = await renderList();
    const first = await update({ title: 'Rome' });
    const second = await update({ title: 'Rome in May' });
    await second(saved('Rome in May', 2));
    await first(saved('Rome', 1));
    expect(shownTitle()).toBe('Rome in May');
  });

  it('shows a name given elsewhere after the rename here', async () => {
    const { result, update } = await renderList();
    const rename = await update({ title: 'Trip to Rome' });
    await rename(saved('Trip to Rome', 1));
    vi.mocked(fetch).mockResolvedValue(
      conversationListResponse([
        { ...WIRE_CONVERSATION, title: 'Named on the phone', updated_at: minute(2) },
      ]),
    );
    await act(async () => {
      await result.current.list.fetchConversations();
    });
    expect(shownTitle()).toBe('Named on the phone');
  });

  it("waits for the server with the app's own title, which gives way to a person's", async () => {
    const { update } = await renderList();
    const answer = await update({ title: 'Plans', expectedTitle: 'New Chat' });
    expect(shownTitle()).toBe('New Chat');
    await answer(saved('Chosen by the owner'));
    expect(shownTitle()).toBe('Chosen by the owner');
  });

  it("shows the name in the project's own list too, and takes it back there", async () => {
    const { result, update } = await renderList('proj-123');
    const title = () => result.current.project.conversations[0]?.title;
    await waitFor(() => expect(title()).toBe('New Chat'));
    const answer = await update({ title: 'Trip to Rome' });
    expect(title()).toBe('Trip to Rome');
    await answer(refused());
    expect(title()).toBe('New Chat');
  });
});

describe('useConversations.loadConversation pagination races', () => {
  beforeEach(() => {
    __resetConversationListLoadForTests();
    __resetSavedCopiesForTests();
    useChatStore.getState().reset();
    useSettingsStore.getState().setNewChatsTemporary(false);
    authMocks.getToken.mockResolvedValue('session-token');
    clearPendingDraftClear(DEEP_LINK_CONVERSATION.id);
  });

  it('does not resurrect a cleared local draft from an older server snapshot after reload', async () => {
    markPendingDraftClear(DEEP_LINK_CONVERSATION.id);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes(DEEP_LINK_CONVERSATION.id)
          ? new Response(
              JSON.stringify({
                conversation: { ...DEEP_LINK_CONVERSATION, draft: 'cleared before refresh' },
                messages: [],
                total: 0,
                hasMore: false,
              }),
              { status: 200 },
            )
          : conversationListResponse([WIRE_CONVERSATION]),
      ),
    );
    const { result } = renderHook(() => useConversations());

    await act(async () => {
      expect(await result.current.loadConversation(DEEP_LINK_CONVERSATION.id)).toBe(true);
    });

    expect(useChatStore.getState().getDraftContent(DEEP_LINK_CONVERSATION.id)).toBe('');
    expect(useChatStore.getState().draftsByConversation[DEEP_LINK_CONVERSATION.id]).toBe('');
  });

  it('carries the loaded server draft revision into the next save', async () => {
    const revision = '2026-09-23T00:00:00.000Z';
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return new Response(
          JSON.stringify({ saved: true, draftUpdatedAt: '2026-09-23T00:00:01.000Z' }),
          { status: 200 },
        );
      }
      return String(input).includes(DEEP_LINK_CONVERSATION.id)
        ? new Response(
            JSON.stringify({
              conversation: {
                ...DEEP_LINK_CONVERSATION,
                draft: 'an earlier draft',
                draft_updated_at: revision,
              },
              messages: [],
              total: 0,
              hasMore: false,
            }),
            { status: 200 },
          )
        : conversationListResponse([WIRE_CONVERSATION]);
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useConversations());

    await act(async () => {
      expect(await result.current.loadConversation(DEEP_LINK_CONVERSATION.id)).toBe(true);
    });
    expect(
      await saveConversationDraft(
        DEEP_LINK_CONVERSATION.id,
        'edited draft',
        {
          userId: authMocks.userId,
          sessionId: authMocks.sessionId,
          isCurrent: () => true,
          getToken: authMocks.getToken,
        },
        () => true,
      ),
    ).toBe('saved');

    const putCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(putCall).toBeDefined();
    expect(JSON.parse(String(putCall![1]?.body)).draftUpdatedAt).toBe(revision);
  });

  it('does not erase a live local draft when another tab has a pending clear marker', async () => {
    markPendingDraftClear(DEEP_LINK_CONVERSATION.id);
    useChatStore.getState().setDraftContent('newer text in this tab', DEEP_LINK_CONVERSATION.id);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes(DEEP_LINK_CONVERSATION.id)
          ? new Response(
              JSON.stringify({
                conversation: { ...DEEP_LINK_CONVERSATION, draft: 'older server text' },
                messages: [],
                total: 0,
                hasMore: false,
              }),
              { status: 200 },
            )
          : conversationListResponse([WIRE_CONVERSATION]),
      ),
    );
    const { result } = renderHook(() => useConversations());

    await act(async () => {
      expect(await result.current.loadConversation(DEEP_LINK_CONVERSATION.id)).toBe(true);
    });

    expect(useChatStore.getState().getDraftContent(DEEP_LINK_CONVERSATION.id)).toBe(
      'newer text in this tab',
    );
  });

  describe('a draft another tab saved while this box holds other words', () => {
    const at = (second: number) => `2026-09-23T00:00:0${second}.000Z`;
    beforeEach(() => {
      window.localStorage.clear();
      __resetComposerDraftStorageForTests();
    });
    const waiting = () =>
      selectDeferredUnsentDraft(DEEP_LINK_CONVERSATION.id)(useChatStore.getState());

    /** The chat as the server has it, read again each time the page comes back to it. */
    async function openWith(first: { draft: string; at: string }) {
      let served = first;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) =>
          String(input).includes(DEEP_LINK_CONVERSATION.id)
            ? new Response(
                JSON.stringify({
                  conversation: {
                    ...DEEP_LINK_CONVERSATION,
                    draft: served.draft,
                    draft_updated_at: served.at,
                  },
                  messages: [],
                  total: 0,
                  hasMore: false,
                }),
                { status: 200 },
              )
            : conversationListResponse([WIRE_CONVERSATION]),
        ),
      );
      const { result } = renderHook(() => useConversations());
      await act(async () => {
        await result.current.loadConversation(DEEP_LINK_CONVERSATION.id);
      });
      return async (next: { draft: string; at: string }) => {
        served = next;
        await act(async () => {
          await result.current.refreshOpenConversation(DEEP_LINK_CONVERSATION.id);
        });
      };
    }

    it('waits above the box, once, and keeps up with what is typed there', async () => {
      const comeBack = await openWith({ draft: 'alpha', at: at(0) });
      useChatStore.getState().setDraftContent('gamma', DEEP_LINK_CONVERSATION.id);

      await comeBack({ draft: 'beta', at: at(1) });
      expect(waiting()).toBe('beta');
      await comeBack({ draft: 'beta', at: at(1) });
      expect(waiting()).toBe('beta');
      await comeBack({ draft: 'beta and more', at: at(2) });
      expect(waiting()).toBe('beta and more');
      expect(useChatStore.getState().getDraftContent(DEEP_LINK_CONVERSATION.id)).toBe('gamma');
    });

    it('is not made of what this page saved or read itself', async () => {
      const comeBack = await openWith({ draft: 'alpha', at: at(1) });
      useChatStore.getState().setDraftContent('gamma', DEEP_LINK_CONVERSATION.id);

      await comeBack({ draft: 'alpha', at: at(1) });
      await comeBack({ draft: 'an answer older than that', at: at(0) });
      expect(waiting()).toBe('');
    });
  });

  it('upserts a deep-linked detail after the first sidebar page has loaded', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes(DEEP_LINK_CONVERSATION.id)
          ? conversationDetailResponse()
          : conversationListResponse([WIRE_CONVERSATION]),
      ),
    );
    const { result } = renderHook(() => useConversations());
    await waitFor(() =>
      expect(useChatStore.getState().conversations).toContainEqual(
        expect.objectContaining({ id: WIRE_CONVERSATION.id }),
      ),
    );

    await act(async () => {
      expect(await result.current.loadConversation(DEEP_LINK_CONVERSATION.id)).toBe(true);
    });

    expect(useChatStore.getState().conversations).toContainEqual(
      expect.objectContaining({
        id: DEEP_LINK_CONVERSATION.id,
        model: DEEP_LINK_CONVERSATION.model,
      }),
    );
  });

  it('reopens a chat at the effort its last turn was sent with', async () => {
    useThinkingStore.setState({
      enabled: true,
      effort: 'medium',
      byConversation: {},
      choiceTimeByConversation: {},
    });
    const userTurn = {
      id: '10000000-0000-4000-8000-0000000000a1',
      role: 'user' as const,
      content: 'Name three tools',
      model: null,
      provider: null,
      input_tokens: 0,
      output_tokens: 0,
      created_at: '2026-07-16T00:02:00.000Z',
      metadata: { sendReplay: { thinkingEnabled: true, thinkingEffort: 'high' } },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes(DEEP_LINK_CONVERSATION.id)
          ? new Response(
              JSON.stringify({
                conversation: DEEP_LINK_CONVERSATION,
                messages: [userTurn],
                total: 1,
                hasMore: false,
              }),
              { status: 200 },
            )
          : conversationListResponse([WIRE_CONVERSATION]),
      ),
    );
    const { result } = renderHook(() => useConversations());

    await act(async () => {
      expect(await result.current.loadConversation(DEEP_LINK_CONVERSATION.id)).toBe(true);
    });

    expect(useThinkingStore.getState().byConversation[DEEP_LINK_CONVERSATION.id]).toEqual({
      enabled: true,
      effort: 'high',
    });
    expect(useThinkingStore.getState().effort).toBe('medium');
  });

  it('loads every message page before installing the transcript', async () => {
    const wireMessage = (id: string, content: string) => ({
      id,
      role: 'assistant' as const,
      content,
      model: null,
      provider: null,
      input_tokens: 0,
      output_tokens: 0,
      created_at: '2026-07-16T00:02:00.000Z',
      metadata: null,
    });
    const firstMessages = [
      wireMessage('10000000-0000-4000-8000-000000000001', 'first'),
      wireMessage('10000000-0000-4000-8000-000000000002', 'second'),
    ];
    const finalMessage = wireMessage('10000000-0000-4000-8000-000000000003', 'third');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (!url.includes(DEEP_LINK_CONVERSATION.id)) {
          return conversationListResponse([WIRE_CONVERSATION]);
        }
        const secondPage = url.includes('offset=2');
        return new Response(
          JSON.stringify({
            conversation: DEEP_LINK_CONVERSATION,
            messages: secondPage ? [finalMessage] : firstMessages,
            total: 3,
            hasMore: !secondPage,
          }),
          { status: 200 },
        );
      }),
    );
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());

    await act(async () => {
      expect(await result.current.loadConversation(DEEP_LINK_CONVERSATION.id)).toBe(true);
    });

    expect(
      useChatStore
        .getState()
        .messagesByConversation[DEEP_LINK_CONVERSATION.id]?.map(({ content }) => content),
    ).toEqual(['first', 'second', 'third']);
    const detailUrls = vi
      .mocked(fetch)
      .mock.calls.map(([input]) => String(input))
      .filter((url) => url.includes(DEEP_LINK_CONVERSATION.id));
    expect(detailUrls).toEqual([
      `${managedCloudConversationPath(DEEP_LINK_CONVERSATION.id)}?limit=500&offset=0`,
      `${managedCloudConversationPath(DEEP_LINK_CONVERSATION.id)}?limit=500&offset=2`,
    ]);
  });

  describe('reopening a cached transcript', () => {
    const cachedId = '10000000-0000-4000-8000-000000000011';
    const newerId = '10000000-0000-4000-8000-000000000012';
    const wireMessage = (id: string, content: string, parentId: string | null) => ({
      id,
      role: 'assistant' as const,
      content,
      model: null,
      provider: null,
      input_tokens: 0,
      output_tokens: 0,
      created_at: '2026-07-16T00:02:00.000Z',
      parent_id: parentId,
      metadata: null,
    });

    beforeEach(() => {
      useChatStore.getState().setActiveConversationWithMessages(
        DEEP_LINK_CONVERSATION.id,
        [
          {
            id: cachedId,
            role: 'assistant',
            content: 'cached locally',
            createdAt: '2026-07-16T00:02:00.000Z',
            parentId: null,
          },
        ],
        null,
      );
      useChatStore.getState().setActiveConversation(null);
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) =>
          String(input).includes(DEEP_LINK_CONVERSATION.id)
            ? new Response(
                JSON.stringify({
                  conversation: { ...DEEP_LINK_CONVERSATION, active_leaf_message_id: newerId },
                  messages: [
                    wireMessage(cachedId, 'server copy', null),
                    wireMessage(newerId, 'persisted elsewhere', cachedId),
                  ],
                  total: 2,
                  hasMore: false,
                }),
                { status: 200 },
              )
            : conversationListResponse([WIRE_CONVERSATION]),
        ),
      );
    });

    it('takes the server copy of an answer a council finished', async () => {
      const council = {
        runId: '10000000-0000-4000-8000-000000000021',
        agents: 7,
        startedAt: '2026-07-16T00:02:00.000Z',
      };
      const setCached = (content: string, status: 'running' | 'completed', endedAt?: string) =>
        useChatStore.getState().setMessages(
          [
            {
              id: cachedId,
              role: 'assistant',
              content,
              createdAt: '2026-07-16T00:02:00.000Z',
              parentId: null,
              metadata: { council: { ...council, status, ...(endedAt ? { endedAt } : {}) } },
            },
          ],
          DEEP_LINK_CONVERSATION.id,
        );
      setCached('', 'running');
      const endedAt = '2026-07-16T00:06:00.000Z';
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) =>
          String(input).includes(DEEP_LINK_CONVERSATION.id)
            ? new Response(
                JSON.stringify({
                  conversation: { ...DEEP_LINK_CONVERSATION, active_leaf_message_id: null },
                  messages: [
                    {
                      ...wireMessage(cachedId, 'The final answer', null),
                      metadata: { council: { ...council, status: 'completed', endedAt } },
                    },
                  ],
                  total: 1,
                  hasMore: false,
                }),
                { status: 200 },
              )
            : conversationListResponse([WIRE_CONVERSATION]),
        ),
      );
      const { result } = renderHook(() => useConversations());
      await act(async () => {
        await result.current.loadConversation(DEEP_LINK_CONVERSATION.id);
      });
      const [answer] = useChatStore.getState().messages;
      expect(answer).toMatchObject({
        content: 'The final answer',
        metadata: { council: { status: 'completed', endedAt } },
      });
    });

    it('keeps the whole transcript when a council turned the chat into a thread', async () => {
      const askedId = '10000000-0000-4000-8000-000000000031';
      const council = {
        runId: '10000000-0000-4000-8000-000000000021',
        agents: 7,
        startedAt: '2026-07-16T00:02:00.000Z',
      };
      const row = (id: string, role: 'user' | 'assistant', content: string, second: number) => ({
        id,
        role,
        content,
        createdAt: `2026-07-16T00:02:0${second}.000Z`,
      });
      useChatStore.getState().setMessages(
        [
          row(cachedId, 'assistant', 'Earlier reply', 0),
          row(askedId, 'user', 'Merge the ledgers?', 1),
          {
            ...row(newerId, 'assistant', '', 2),
            metadata: { council: { ...council, status: 'running' } },
          },
        ],
        DEEP_LINK_CONVERSATION.id,
      );
      const persisted = {
        ...wireMessage(newerId, 'The final answer', askedId),
        metadata: {
          council: { ...council, status: 'completed', endedAt: '2026-07-16T00:06:00.000Z' },
        },
      };
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) =>
          String(input).includes(DEEP_LINK_CONVERSATION.id)
            ? new Response(
                JSON.stringify({
                  conversation: { ...DEEP_LINK_CONVERSATION, active_leaf_message_id: newerId },
                  messages: [
                    wireMessage(cachedId, 'Earlier reply', null),
                    { ...wireMessage(askedId, 'Merge the ledgers?', cachedId), role: 'user' },
                    persisted,
                  ],
                  total: 3,
                  hasMore: false,
                }),
                { status: 200 },
              )
            : conversationListResponse([WIRE_CONVERSATION]),
        ),
      );
      const { result } = renderHook(() => useConversations());
      await act(async () => {
        await result.current.loadConversation(DEEP_LINK_CONVERSATION.id);
      });
      expect(useChatStore.getState().messages.map(({ content }) => content)).toEqual([
        'Earlier reply',
        'Merge the ledgers?',
        'The final answer',
      ]);
    });

    it('takes newer persisted messages while keeping the cached rows', async () => {
      const { result } = renderHook(() => useConversations());

      await act(async () => {
        expect(await result.current.loadConversation(DEEP_LINK_CONVERSATION.id)).toBe(true);
      });

      const state = useChatStore.getState();
      expect(state.activeConversationId).toBe(DEEP_LINK_CONVERSATION.id);
      expect(state.messages.map(({ content }) => content)).toEqual([
        'cached locally',
        'persisted elsewhere',
      ]);
      expect(state.activeLeafByConversation[DEEP_LINK_CONVERSATION.id]).toBe(newerId);
    });

    it('takes the parents another tab gave the cached rows, so the whole thread stays in view', async () => {
      const [q1, a1, q2, a2, a2b] = [21, 22, 23, 24, 25].map(
        (suffix) => `10000000-0000-4000-8000-0000000000${suffix}`,
      ) as [string, string, string, string, string];
      const at = (minute: number) => `2026-07-16T00:0${minute}:00.000Z`;
      useChatStore.getState().setActiveConversationWithMessages(
        DEEP_LINK_CONVERSATION.id,
        [q1, a1, q2, a2].map((id, index) => ({
          id,
          role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
          content: id,
          createdAt: at(index),
        })),
        null,
      );
      const cachedFirst = useChatStore.getState().messages[0];
      const parents: [string, string | null][] = [
        [q1, null],
        [a1, q1],
        [q2, a1],
        [a2, q2],
        [a2b, q2],
      ];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) =>
          String(input).includes(DEEP_LINK_CONVERSATION.id)
            ? new Response(
                JSON.stringify({
                  conversation: { ...DEEP_LINK_CONVERSATION, active_leaf_message_id: a2b },
                  messages: parents.map(([id, parentId], index) => ({
                    ...wireMessage(id, id, parentId),
                    role: id === q1 || id === q2 ? 'user' : 'assistant',
                    created_at: at(index),
                  })),
                  total: parents.length,
                  hasMore: false,
                }),
                { status: 200 },
              )
            : conversationListResponse([WIRE_CONVERSATION]),
        ),
      );
      const { result } = renderHook(() => useConversations());

      await act(async () => {
        expect(await result.current.refreshOpenConversation(DEEP_LINK_CONVERSATION.id)).toBe(true);
      });
      useChatStore.getState().ensureLocalThreadParents(DEEP_LINK_CONVERSATION.id);

      const { messages } = useChatStore.getState();
      expect(messages.map(({ id }) => id)).toEqual([q1, a1, q2, a2b]);
      expect(messages.find(({ id }) => id === q2)?.parentId).toBe(a1);
      expect(messages[0]).toBe(cachedFirst);
    });

    describe('after another tab or device changed it', () => {
      const [q1, a1, q2, a2, q3, q4] = [31, 32, 33, 34, 35, 36].map(
        (suffix) => `10000000-0000-4000-8000-0000000000${suffix}`,
      ) as [string, string, string, string, string, string];
      const names: Record<string, string> = { q1, a1, q2, a2, q3, q4 };
      const nameOf = (id: string | null | undefined) =>
        Object.keys(names).find((name) => names[name] === id) ?? null;
      type ServerRow = { id: string; parent?: string | null; content?: string; metadata?: object };
      const serverHas = (rows: ServerRow[], leaf: string | null) => {
        const read = vi.fn(async (input: RequestInfo | URL) =>
          String(input).includes(DEEP_LINK_CONVERSATION.id)
            ? new Response(
                JSON.stringify({
                  conversation: { ...DEEP_LINK_CONVERSATION, active_leaf_message_id: leaf },
                  messages: rows.map((row) => ({
                    ...wireMessage(row.id, row.content ?? nameOf(row.id) ?? '', row.parent ?? null),
                    role: nameOf(row.id)?.startsWith('q') ? 'user' : 'assistant',
                    metadata: row.metadata ?? null,
                  })),
                  total: rows.length,
                  hasMore: false,
                }),
                { status: 200 },
              )
            : conversationListResponse([WIRE_CONVERSATION]),
        );
        vi.stubGlobal('fetch', read);
        return () =>
          read.mock.calls.filter(([input]) => String(input).includes(DEEP_LINK_CONVERSATION.id))
            .length;
      };
      const shown = () =>
        useChatStore
          .getState()
          .messages.map((message) => `${nameOf(message.id)}:${message.content}`);
      const linear: ServerRow[] = [{ id: q1 }, { id: a1 }, { id: q2 }, { id: a2 }];
      const tree: ServerRow[] = [
        { id: q1 },
        { id: a1, parent: q1 },
        { id: q2, parent: a1 },
        { id: a2, parent: q1 },
      ];

      async function reopened(before: [ServerRow[], string | null], between?: () => void) {
        useChatStore.getState().reset();
        const { result } = renderHook(() => useConversations());
        serverHas(...before);
        await act(async () => {
          await result.current.loadConversation(DEEP_LINK_CONVERSATION.id);
        });
        between?.();
        return async (after: [ServerRow[], string | null]) => {
          const reads = serverHas(...after);
          await act(async () => {
            await result.current.loadConversation(DEEP_LINK_CONVERSATION.id);
          });
          expect(reads()).toBe(1);
        };
      }

      it('takes an edit, and leaves the rows that did not change alone', async () => {
        const reopen = await reopened([linear, null]);
        const untouched = useChatStore.getState().messages[0];

        await reopen([[{ id: q1 }, { id: a1, content: 'edited' }, { id: q2 }, { id: a2 }], null]);

        expect(shown()).toEqual(['q1:q1', 'a1:edited', 'q2:q2', 'a2:a2']);
        expect(useChatStore.getState().messages[0]).toBe(untouched);
      });

      it('takes a mark that only changed what the row carries', async () => {
        const reopen = await reopened([linear, null]);

        await reopen([[...linear.slice(0, 3), { id: a2, metadata: { isPinned: true } }], null]);

        expect(useChatStore.getState().messages.at(-1)?.metadata).toEqual({ isPinned: true });
      });

      it.each<[string, object]>([
        ['the run that answers it again', { answeringRunId: 'run-2' }],
        ['that its answer was deleted', { answerDeleted: true }],
      ])('takes %s for a question sent here and never read back', async (_name, metadata) => {
        const sent = { sendReplay: { thinkingEffort: 'low' } };
        const reopen = await reopened([linear, null], () => {
          useChatStore
            .getState()
            .updateMessage(q2, { metadata: sent as never }, DEEP_LINK_CONVERSATION.id);
          noteMessageSaved(q2);
        });

        await reopen([[...linear.slice(0, 2), { id: q2, metadata }, { id: a2 }], null]);

        expect(useChatStore.getState().messages[2]?.metadata).toEqual({ ...sent, ...metadata });
      });

      it('drops deleted messages', async () => {
        const reopen = await reopened([linear, null]);

        await reopen([linear.slice(0, 2), null]);

        expect(shown()).toEqual(['q1:q1', 'a1:a1']);
      });

      describe('while its pages are being read', () => {
        type Page = { rows: ServerRow[]; total: number };
        /** Answers one page after the other; the last two repeat for as long as they are asked for. */
        const serverAnswers = (pages: Page[]) => {
          let asked = 0;
          vi.stubGlobal(
            'fetch',
            vi.fn(async (input: RequestInfo | URL) => {
              if (!String(input).includes(DEEP_LINK_CONVERSATION.id)) {
                return conversationListResponse([WIRE_CONVERSATION]);
              }
              const page = pages[asked < pages.length ? asked : pages.length - 2 + (asked % 2)]!;
              const first = asked % 2 === 0;
              asked += 1;
              return new Response(
                JSON.stringify({
                  conversation: { ...DEEP_LINK_CONVERSATION, active_leaf_message_id: null },
                  messages: page.rows.map((row) => ({
                    ...wireMessage(row.id, nameOf(row.id) ?? '', null),
                    role: nameOf(row.id)?.startsWith('q') ? 'user' : 'assistant',
                  })),
                  total: page.total,
                  hasMore: first,
                }),
                { status: 200 },
              );
            }),
          );
          return () => asked;
        };
        const all: ServerRow[] = [...linear, { id: q4 }];
        // a1 goes after the first page was sent, so a2 moves up and is in neither page.
        const moved: Page[] = [
          { rows: [{ id: q1 }, { id: a1 }, { id: q2 }], total: 5 },
          { rows: [{ id: q4 }], total: 4 },
        ];

        it('reads again instead of dropping a message that only moved', async () => {
          await reopened([all, null]);
          const asked = serverAnswers([
            ...moved,
            { rows: [{ id: q1 }, { id: q2 }, { id: a2 }], total: 4 },
            { rows: [{ id: q4 }], total: 4 },
          ]);
          const { result } = renderHook(() => useConversations());
          await act(async () => {
            await result.current.loadConversation(DEEP_LINK_CONVERSATION.id);
          });

          expect(asked()).toBe(4);
          expect(shown()).toEqual(['q1:q1', 'q2:q2', 'a2:a2', 'q4:q4']);
        });

        it('keeps what is here when the chat moves again', async () => {
          await reopened([all, null]);
          const asked = serverAnswers(moved);
          const { result } = renderHook(() => useConversations());
          await act(async () => {
            await result.current.loadConversation(DEEP_LINK_CONVERSATION.id);
          });

          expect(asked()).toBe(4);
          expect(shown()).toEqual(['q1:q1', 'a1:a1', 'q2:q2', 'a2:a2', 'q4:q4']);
        });
      });

      it('moves a reader whose version was deleted, and only that reader', async () => {
        const reopen = await reopened([tree, a2]);
        await reopen([tree.slice(0, 3), q2]);
        expect(shown()).toEqual(['q1:q1', 'a1:a1', 'q2:q2']);

        const stay = await reopened([tree, q2]);
        await stay([tree.slice(0, 3), a1]);
        expect(shown()).toEqual(['q1:q1', 'a1:a1', 'q2:q2']);
      });

      it('keeps every turn above an unsent message in a chat stored without most parents', async () => {
        const inLine: ServerRow[] = [{ id: q1 }, { id: a1, parent: q1 }, { id: q2 }, { id: a2 }];
        const typed = 'c0000000-0000-4000-8000-000000000001';
        const reopen = await reopened([inLine, null], () =>
          useChatStore.getState().addMessage({
            id: typed,
            role: 'user',
            content: 'not sent',
            createdAt: '2026-08-01T00:00:09.000Z',
          }),
        );

        await reopen([inLine, null]);

        expect(useChatStore.getState().messages.map((message) => message.content)).toEqual([
          'q1',
          'a1',
          'q2',
          'a2',
          'not sent',
        ]);
      });

      it('keeps a message that was never sent when the one before it is deleted', async () => {
        const unsent = () =>
          useChatStore
            .getState()
            .addMessage(
              { id: q3, role: 'user', content: 'not sent', createdAt: '2026-07-16T00:09:00.000Z' },
              DEEP_LINK_CONVERSATION.id,
            );
        const reopen = await reopened([linear, null], unsent);
        await reopen([linear.slice(0, 3), null]);
        expect(shown()).toEqual(['q1:q1', 'a1:a1', 'q2:q2', 'q3:not sent']);

        const branched = await reopened([tree, a2], unsent);
        await branched([tree.slice(0, 3), q2]);
        expect(shown()).toEqual(['q1:q1', 'q3:not sent']);
        expect(nameOf(useChatStore.getState().messages.at(-1)?.parentId)).toBe('q1');
      });

      it('keeps an answer that is still being made, whatever the server has of it', async () => {
        const reopen = await reopened([linear, null], () =>
          useChatStore
            .getState()
            .updateMessage(a2, { isStreaming: true }, DEEP_LINK_CONVERSATION.id),
        );

        await reopen([linear.slice(0, 3), null]);

        expect(shown()).toEqual(['q1:q1', 'a1:a1', 'q2:q2', 'a2:a2']);
      });

      it('keeps an answer whose last save has not gone through', async () => {
        const reopen = await reopened([linear, null], () => {
          noteMessageSaving(a2);
          useChatStore
            .getState()
            .updateMessage(a2, { content: 'continued here' }, DEEP_LINK_CONVERSATION.id);
        });

        await reopen([linear, null]);

        expect(shown().at(-1)).toBe('a2:continued here');
      });

      it('does not bring back a message deleted here while the chat was being read', async () => {
        await reopened([linear, null]);
        const { result } = renderHook(() => useConversations());
        serverHas(linear, null);
        await act(async () => {
          const read = result.current.loadConversation(DEEP_LINK_CONVERSATION.id);
          useChatStore.getState().deleteMessage(a2, DEEP_LINK_CONVERSATION.id);
          await read;
        });

        expect(shown()).toEqual(['q1:q1', 'a1:a1', 'q2:q2']);
      });
    });

    it.each([
      ['takes the saved reply over one followed after a reload', { phase: 'complete', sources: 4 }],
      ['keeps a followed reply until the saved one has its research', undefined],
    ] as const)('%s', async (_name, savedResearch) => {
      const [cached] = useChatStore.getState().messagesByConversation[DEEP_LINK_CONVERSATION.id]!;
      useChatStore.getState().setActiveConversation(DEEP_LINK_CONVERSATION.id);
      useChatStore.getState().updateMessage(
        cached!.id,
        {
          role: 'assistant',
          followedAfterReload: true,
          metadata: { thinkingContent: 'kept', research: { phase: 'complete', steps: [] } },
        },
        DEEP_LINK_CONVERSATION.id,
      );
      const fetchBefore = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementation(async (input, init) => {
        const response = await fetchBefore(input, init);
        if (!String(input).includes(DEEP_LINK_CONVERSATION.id)) return response;
        const body = (await response.json()) as {
          messages: Array<{ id: string; metadata?: unknown }>;
          total: number;
        };
        const messages = body.messages
          .filter((message) => message.id === cached!.id)
          .map((message) => ({
            ...message,
            role: 'assistant',
            metadata: savedResearch ? { research: savedResearch } : {},
          }));
        return new Response(JSON.stringify({ ...body, messages, total: messages.length }));
      });
      const { result } = renderHook(() => useConversations());

      await act(async () => {
        await result.current.refreshOpenConversation(DEEP_LINK_CONVERSATION.id);
      });

      const [shown] = useChatStore.getState().messagesByConversation[DEEP_LINK_CONVERSATION.id]!;
      expect(shown?.metadata?.thinkingContent).toBe('kept');
      expect(shown?.metadata?.research?.sources).toBe(savedResearch?.sources);
      expect(shown?.followedAfterReload).toBe(savedResearch ? undefined : true);
    });

    it('brings back the plan the server stored for a research run cut off by a reload', async () => {
      const plan: ProposedResearchPlan = {
        steps: [{ id: 'plan-1', type: 'search', description: 'Compare both', status: 'pending' }],
        runConfig: {
          sources: { files: false, allowDomains: [], denyDomains: [], connectors: [] },
          deliverable: DEFAULT_RESEARCH_DELIVERABLE,
        },
        questions: ['Which region?'],
        clarify: [
          {
            id: 'region',
            header: 'Region',
            question: 'Which region?',
            multiSelect: false,
            isOther: true,
            isSecret: false,
            options: [{ id: 'europe', label: 'Europe', description: 'EU and UK' }],
          },
        ],
        title: 'Solar and wind',
        runId: 'counted-run-1',
      };
      const [cached] = useChatStore.getState().messagesByConversation[DEEP_LINK_CONVERSATION.id]!;
      useChatStore.getState().setActiveConversation(DEEP_LINK_CONVERSATION.id);
      useChatStore.getState().updateMessage(
        cached!.id,
        {
          role: 'assistant',
          followedAfterReload: true,
          metadata: { research: { phase: 'interrupted' } },
        },
        DEEP_LINK_CONVERSATION.id,
      );
      const fetchBefore = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementation(async (input, init) => {
        const response = await fetchBefore(input, init);
        if (!String(input).includes(DEEP_LINK_CONVERSATION.id)) return response;
        const body = (await response.json()) as { messages: Array<{ id: string }> };
        const messages = body.messages
          .filter((message) => message.id === cached!.id)
          .map((message) => ({
            ...message,
            role: 'assistant',
            metadata: { research: buildProposedTurnResearch(plan) },
          }));
        return new Response(JSON.stringify({ ...body, messages, total: messages.length }));
      });
      const { result } = renderHook(() => useConversations());

      await act(async () => {
        await result.current.refreshOpenConversation(DEEP_LINK_CONVERSATION.id);
      });

      const [shown] = useChatStore.getState().messagesByConversation[DEEP_LINK_CONVERSATION.id]!;
      expect(shown?.metadata?.research).toEqual({
        phase: 'awaiting_approval',
        sources: 0,
        steps: plan.steps,
        runConfig: plan.runConfig,
        questions: plan.questions,
        clarify: plan.clarify,
        planTitle: 'Solar and wind',
        runId: 'counted-run-1',
      });
    });

    it('keeps the cached transcript while a turn is streaming in it', async () => {
      useChatStore.setState({ streamingConversationIds: [DEEP_LINK_CONVERSATION.id] });
      const { result } = renderHook(() => useConversations());

      await act(async () => {
        expect(await result.current.loadConversation(DEEP_LINK_CONVERSATION.id)).toBe(true);
      });

      expect(
        useChatStore
          .getState()
          .messagesByConversation[DEEP_LINK_CONVERSATION.id]?.map(({ content }) => content),
      ).toEqual(['cached locally']);
    });

    it('quietly takes a turn added on another surface into the open conversation', async () => {
      useChatStore.getState().setActiveConversation(DEEP_LINK_CONVERSATION.id);
      const { result } = renderHook(() => useConversations());

      await act(async () => {
        expect(await result.current.refreshOpenConversation(DEEP_LINK_CONVERSATION.id)).toBe(true);
      });

      const state = useChatStore.getState();
      expect(state.messages.map(({ content }) => content)).toEqual([
        'cached locally',
        'persisted elsewhere',
      ]);
      expect(result.current.isLoading).toBe(false);
      expect(state.error).toBeNull();
    });

    it('names the transcript it holds on a quiet refresh, and keeps it when nothing changed', async () => {
      const sent: (string | null)[] = [];
      let serverVersion = '42.2.900';
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          if (!String(input).includes(DEEP_LINK_CONVERSATION.id)) {
            return conversationListResponse([WIRE_CONVERSATION]);
          }
          const held = new Headers(init?.headers).get('x-agi-transcript-version');
          sent.push(held);
          if (held === serverVersion) return new Response(null, { status: 304 });
          return new Response(
            JSON.stringify({
              conversation: { ...DEEP_LINK_CONVERSATION, active_leaf_message_id: newerId },
              messages: [
                wireMessage(cachedId, 'server copy', null),
                wireMessage(newerId, 'persisted elsewhere', cachedId),
              ],
              total: 2,
              hasMore: false,
            }),
            { status: 200, headers: { 'x-agi-transcript-version': serverVersion } },
          );
        }),
      );
      useChatStore.getState().setActiveConversation(DEEP_LINK_CONVERSATION.id);
      const { result } = renderHook(() => useConversations());
      const refresh = () =>
        act(async () => {
          expect(await result.current.refreshOpenConversation(DEEP_LINK_CONVERSATION.id)).toBe(
            true,
          );
        });

      await refresh();
      await refresh();
      expect(sent).toEqual(['', '42.2.900']);
      expect(useChatStore.getState().messages.map(({ content }) => content)).toEqual([
        'cached locally',
        'persisted elsewhere',
      ]);

      serverVersion = '42.3.1000';
      await refresh();
      await refresh();
      expect(sent.slice(2)).toEqual(['42.2.900', '42.3.1000']);

      useChatStore.getState().deleteMessage(newerId, DEEP_LINK_CONVERSATION.id);
      await refresh();
      expect(sent.at(-1)).toBe('');
      expect(useChatStore.getState().messages).toHaveLength(2);
    });

    it.each([
      { named: false, title: 'keeps a row that was never saved' },
      { named: true, title: 'drops rows a send without an answer replaced on the server' },
    ])('$title', async ({ named }) => {
      const replacedId = '10000000-0000-4000-8000-000000000013';
      const cached = useChatStore.getState().messagesByConversation[DEEP_LINK_CONVERSATION.id]!;
      useChatStore
        .getState()
        .setMessages(
          [...cached, { ...cached[0]!, id: replacedId, content: 'replaced', parentId: cachedId }],
          DEEP_LINK_CONVERSATION.id,
        );
      useChatStore.getState().setActiveConversation(DEEP_LINK_CONVERSATION.id);
      const { result } = renderHook(() => useConversations());

      await act(async () => {
        await result.current.refreshOpenConversation(
          DEEP_LINK_CONVERSATION.id,
          named ? [replacedId] : undefined,
        );
      });

      const rows = useChatStore
        .getState()
        .messagesByConversation[DEEP_LINK_CONVERSATION.id]?.map(({ content }) => content);
      expect(rows).toHaveLength(named ? 2 : 3);
      expect(rows).toEqual(expect.arrayContaining(['cached locally', 'persisted elsewhere']));
      expect(rows?.includes('replaced')).toBe(!named);
    });

    it('keeps a row that was never saved when the server replaced nothing', async () => {
      const unsavedId = '10000000-0000-4000-8000-000000000014';
      const cached = useChatStore.getState().messagesByConversation[DEEP_LINK_CONVERSATION.id]!;
      useChatStore
        .getState()
        .setMessages(
          [
            ...cached,
            { ...cached[0]!, id: newerId, content: 'persisted elsewhere', parentId: cachedId },
            { ...cached[0]!, id: unsavedId, content: 'never saved', parentId: newerId },
          ],
          DEEP_LINK_CONVERSATION.id,
        );
      useChatStore.getState().setActiveConversation(DEEP_LINK_CONVERSATION.id);
      const { result } = renderHook(() => useConversations());

      await act(async () => {
        await result.current.refreshOpenConversation(DEEP_LINK_CONVERSATION.id, [unsavedId]);
      });

      expect(
        useChatStore
          .getState()
          .messagesByConversation[DEEP_LINK_CONVERSATION.id]?.map(({ content }) => content),
      ).toContain('never saved');
    });

    it('does not refresh a conversation that is not open or has a turn in flight', async () => {
      const { result } = renderHook(() => useConversations());
      await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
      vi.mocked(fetch).mockClear();

      await act(async () => {
        expect(await result.current.refreshOpenConversation(DEEP_LINK_CONVERSATION.id)).toBe(false);
      });
      useChatStore.getState().setActiveConversation(DEEP_LINK_CONVERSATION.id);
      useChatStore.setState({ streamingConversationIds: [DEEP_LINK_CONVERSATION.id] });
      await act(async () => {
        expect(await result.current.refreshOpenConversation(DEEP_LINK_CONVERSATION.id)).toBe(false);
      });

      expect(
        vi
          .mocked(fetch)
          .mock.calls.filter(([input]) => String(input).includes(DEEP_LINK_CONVERSATION.id)),
      ).toHaveLength(0);
    });

    it('keeps a failed refresh silent', async () => {
      useChatStore.getState().setActiveConversation(DEEP_LINK_CONVERSATION.id);
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) =>
          String(input).includes(DEEP_LINK_CONVERSATION.id)
            ? new Response(JSON.stringify({ error: 'unavailable' }), { status: 503 })
            : conversationListResponse([WIRE_CONVERSATION]),
        ),
      );
      const { result } = renderHook(() => useConversations());

      await act(async () => {
        expect(await result.current.refreshOpenConversation(DEEP_LINK_CONVERSATION.id)).toBe(false);
      });

      expect(useChatStore.getState().error).toBeNull();
      expect(result.current.getConversationLoadError()).toBeNull();
      expect(
        useChatStore
          .getState()
          .messagesByConversation[DEEP_LINK_CONVERSATION.id]?.map(({ content }) => content),
      ).toEqual(['cached locally']);
    });
  });

  it('preserves a deep-linked detail when the first sidebar page resolves later', async () => {
    const list = deferredResponse();
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        String(input).includes(DEEP_LINK_CONVERSATION.id)
          ? Promise.resolve(conversationDetailResponse())
          : list.promise,
      ),
    );
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1));

    await act(async () => {
      expect(await result.current.loadConversation(DEEP_LINK_CONVERSATION.id)).toBe(true);
    });
    await act(async () => {
      list.resolve(conversationListResponse([WIRE_CONVERSATION]));
      await list.promise;
    });

    await waitFor(() =>
      expect(useChatStore.getState().conversations).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: DEEP_LINK_CONVERSATION.id,
            model: DEEP_LINK_CONVERSATION.model,
          }),
          expect.objectContaining({ id: WIRE_CONVERSATION.id }),
        ]),
      ),
    );
  });
});

describe('useConversations offline error', () => {
  beforeEach(() => {
    __resetConversationListLoadForTests();
    __resetSavedCopiesForTests();
    useChatStore.getState().reset();
    useChatProjectStore.setState({ projects: [], activeProjectId: null });
    authMocks.getToken.mockResolvedValue('session-token');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => conversationListResponse()),
    );
  });

  it('clears the offline message when the connection returns', async () => {
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => {
      useChatStore.getState().setError(offlineErrorMessage(), undefined);
    });
    expect(useChatStore.getState().error).toBe(offlineErrorMessage());

    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(useChatStore.getState().error).toBeNull();
  });

  it('keeps any other error when the connection returns', async () => {
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => {
      useChatStore.getState().setError('Failed to create conversation', undefined);
    });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(useChatStore.getState().error).toBe('Failed to create conversation');
  });
});

describe("a refused change of a chat and the turn's own error", () => {
  beforeEach(() => {
    __resetConversationListLoadForTests();
    __resetSavedCopiesForTests();
    useChatStore.getState().reset();
    useChatProjectStore.setState({ projects: [], activeProjectId: null });
    authMocks.getToken.mockResolvedValue('session-token');
  });

  async function openChatOnARefusingServer() {
    const list = new Response(
      JSON.stringify({ conversations: [WIRE_CONVERSATION], hasMore: true, nextOffset: 1 }),
    );
    vi.stubGlobal(
      'fetch',
      vi
        .fn(async () => new Response(JSON.stringify({ error: 'no' }), { status: 500 }))
        .mockResolvedValueOnce(list),
    );
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(result.current.hasMoreConversations).toBe(true));
    act(() => useChatStore.getState().setActiveConversation(WIRE_CONVERSATION.id));
    return result;
  }

  type Chats = ReturnType<typeof useConversations>;
  const CHANGES: ReadonlyArray<readonly [string, (chats: Chats) => Promise<boolean>]> = [
    ['rename', (chats) => chats.updateConversation(WIRE_CONVERSATION.id, { title: 'Rome' })],
    ['pin', (chats) => chats.updateConversation(WIRE_CONVERSATION.id, { pinned: true })],
    ['archive', (chats) => chats.updateConversation(WIRE_CONVERSATION.id, { archived: true })],
    ['move', (chats) => chats.updateConversation(WIRE_CONVERSATION.id, { projectId: null })],
    ['delete', (chats) => chats.deleteConversation(WIRE_CONVERSATION.id)],
    ['next page of the list', (chats) => chats.loadMoreConversations()],
  ];

  it.each(CHANGES)('leaves the open chat without an error: %s', async (_name, change) => {
    const result = await openChatOnARefusingServer();
    await act(async () => {
      expect(await change(result.current)).toBe(false);
    });
    expect(useChatStore.getState().error).toBeNull();
  });

  it.each(CHANGES)('leaves the error of a failed answer alone: %s', async (_name, change) => {
    const result = await openChatOnARefusingServer();
    act(() => useChatStore.getState().setError('The answer failed', WIRE_CONVERSATION.id));
    await act(async () => {
      expect(await change(result.current)).toBe(false);
    });
    expect(useChatStore.getState().error).toBe('The answer failed');
  });
});

describe('WEB-WEB-CHAT-PAGE-SIDEBAR-RECENTS-LIST-HARD-01', () => {
  const PAGE = [
    WIRE_CONVERSATION,
    { ...WIRE_CONVERSATION, id: 'c0ffee00-0000-4000-8000-000000000011' },
    { ...WIRE_CONVERSATION, id: 'c0ffee00-0000-4000-8000-000000000012' },
  ];

  beforeEach(() => {
    __resetConversationListLoadForTests();
    __resetSavedCopiesForTests();
    useChatStore.getState().reset();
    useSettingsStore.getState().setNewChatsTemporary(false);
    useChatProjectStore.setState({ projects: [], activeProjectId: null });
    authMocks.getToken.mockResolvedValue('session-token');
  });

  function stubPagedList(): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(
          JSON.stringify({ conversations: PAGE, hasMore: true, nextOffset: PAGE.length }),
          { status: 200 },
        );
      }),
    );
  }

  it.each([
    { isTemporary: true, workspace: 'personal', ended: true },
    { isTemporary: true, workspace: undefined, ended: false },
    { isTemporary: false, workspace: 'personal', ended: false },
  ])(
    'counts a missing chat as deleted: temporary $isTemporary, looked for in $workspace, $ended',
    async ({ isTemporary, workspace, ended }) => {
      shownWorkspace.mockReturnValue(workspace);
      const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
        init?.method === 'DELETE'
          ? new Response(JSON.stringify({ error: { message: 'Conversation not found' } }), {
              status: 404,
            })
          : new Response(JSON.stringify({ conversations: [], hasMore: false }), { status: 200 }),
      );
      vi.stubGlobal('fetch', fetchMock);
      const { result } = renderHook(() => useConversations());
      act(() => {
        useChatStore.setState({
          conversations: [
            { id: 'gone', title: 'Gone', createdAt: '', updatedAt: '', isTemporary },
          ] as never,
        });
      });

      let deleted: boolean | undefined;
      await act(async () => {
        deleted = await result.current.deleteConversation('gone');
      });
      shownWorkspace.mockReturnValue(undefined);

      const sent = fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE')![1];
      expect(new Headers(sent?.headers).get(MANAGED_CLOUD_ORGANIZATION_HEADER)).toBe(
        workspace ?? null,
      );
      expect(deleted).toBe(ended);
      expect(useChatStore.getState().conversations.some(({ id }) => id === 'gone')).toBe(!ended);
    },
  );

  it('resumes after the rows still held, so deleting one skips none of the rest', async () => {
    stubPagedList();
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(result.current.hasMoreConversations).toBe(true));

    act(() => {
      useChatStore.getState().deleteConversation(PAGE[1]!.id);
    });
    await act(async () => {
      await result.current.loadMoreConversations();
    });

    expect(fetch).toHaveBeenLastCalledWith(
      expect.stringContaining(`offset=${PAGE.length - 1}`),
      expect.any(Object),
    );
  });

  it('resumes at the served count when nothing was removed', async () => {
    stubPagedList();
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(result.current.hasMoreConversations).toBe(true));

    await act(async () => {
      await result.current.loadMoreConversations();
    });

    expect(fetch).toHaveBeenLastCalledWith(
      expect.stringContaining(`offset=${PAGE.length}`),
      expect.any(Object),
    );
  });
});

describe('useProjectConversations', () => {
  beforeEach(() => {
    __resetConversationListLoadForTests();
    __resetSavedCopiesForTests();
    useChatStore.getState().reset();
    useSettingsStore.getState().setNewChatsTemporary(false);
    authMocks.getToken.mockResolvedValue('session-token');
  });

  it('loads the canonical server project_id listing without reading project.conversationIds', async () => {
    const projectConversation = {
      ...WIRE_CONVERSATION,
      id: 'c0ffee00-0000-4000-8000-000000000002',
      title: 'Project planning',
      project_id: 'proj-123',
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              conversations: [projectConversation],
              hasMore: false,
              nextOffset: 1,
            }),
            { status: 200 },
          ),
      ),
    );

    const { result } = renderHook(() => useProjectConversations('proj-123'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(fetch).toHaveBeenCalledWith(
      '/api/chat/conversations?projectId=proj-123&limit=100&offset=0',
      expect.objectContaining({ credentials: 'omit' }),
    );
    expect(new Headers(vi.mocked(fetch).mock.calls[0]?.[1]?.headers).get('Authorization')).toBe(
      'Bearer session-token',
    );
    expect(result.current.conversations).toEqual([
      expect.objectContaining({
        id: projectConversation.id,
        projectId: 'proj-123',
        title: 'Project planning',
      }),
    ]);
    expect(result.current.error).toBeNull();
  });

  it('exposes a user-safe error when the project conversation list fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { message: 'Project chats unavailable' } }), {
            status: 503,
          }),
      ),
    );

    const { result } = renderHook(() => useProjectConversations('proj-123'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.conversations).toEqual([]);
    expect(result.current.error).toBe('Something went wrong on our side. Try again shortly.');
    expect(result.current.error).not.toContain('Project chats unavailable');
  });

  it('pages and deduplicates older project chats through the same filtered route', async () => {
    const first = { ...WIRE_CONVERSATION, project_id: 'proj-123' };
    const second = {
      ...WIRE_CONVERSATION,
      id: 'c0ffee00-0000-4000-8000-000000000003',
      project_id: 'proj-123',
    };
    let requestCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        requestCount += 1;
        return new Response(
          JSON.stringify({
            conversations: requestCount === 1 ? [first] : [first, second],
            hasMore: requestCount === 1,
            nextOffset: requestCount === 1 ? 100 : 102,
          }),
          { status: 200 },
        );
      }),
    );

    const { result } = renderHook(() => useProjectConversations('proj-123'));
    await waitFor(() => expect(result.current.hasMore).toBe(true));

    await act(async () => result.current.loadMore());

    expect(fetch).toHaveBeenLastCalledWith(
      '/api/chat/conversations?projectId=proj-123&limit=100&offset=100',
      expect.any(Object),
    );
    expect(result.current.conversations.map((conversation) => conversation.id)).toEqual([
      first.id,
      second.id,
    ]);
    expect(result.current.hasMore).toBe(false);
  });
});

describe('useConversations list rate limiting', () => {
  const RATE_LIMITED = () =>
    new Response(JSON.stringify({ error: { message: 'Too many requests.' } }), { status: 429 });

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    __resetConversationListLoadForTests();
    __resetSavedCopiesForTests();
    useChatStore.setState({ conversations: [], activeConversationId: null, error: null });
    authMocks.getToken.mockResolvedValue('token');
  });

  it('keeps the sidebar quiet while a retry is pending, then recovers', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(RATE_LIMITED())
      .mockImplementation(async () => conversationListResponse([WIRE_CONVERSATION]));
    vi.stubGlobal('fetch', fetchMock);

    try {
      const { result } = renderHook(() => useConversations());

      let loading!: Promise<void>;
      await act(async () => {
        loading = result.current.fetchConversations();
      });
      expect(result.current.listError).toBeNull();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_000);
        await loading;
      });

      await waitFor(() => expect(result.current.conversations).toHaveLength(1));
      expect(result.current.listError).toBeNull();
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('keeps the prior list and hides server details when a retry cannot fix a 500', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(conversationListResponse([WIRE_CONVERSATION]))
      .mockImplementation(
        async () =>
          new Response(JSON.stringify({ error: { message: 'Server exploded.' } }), {
            status: 500,
          }),
      );
    vi.stubGlobal('fetch', fetchMock);

    try {
      const { result } = renderHook(() => useConversations());

      await waitFor(() => expect(result.current.conversations).toHaveLength(1));

      await act(async () => {
        await result.current.fetchConversations();
      });

      await waitFor(() =>
        expect(result.current.listError).toBe(
          'Something went wrong on our side. Try again shortly.',
        ),
      );
      expect(result.current.conversations.map((conversation) => conversation.id)).toEqual([
        WIRE_CONVERSATION.id,
      ]);
      expect(result.current.listError).not.toContain('Server exploded');
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});

/**
 * AGI-30. One send produced about ten requests under `/api/chat/conversations`
 * and the list was a share of them, because the mount effect is the only list
 * caller but is not the only MOUNT. The first send routes `/chat` to
 * `/chat/<id>`, a different route segment, so the chat page unmounts and mounts
 * again in the middle of the turn and asked the server for a list it had just
 * been given; on shell routes a second copy of the hook mounts alongside the
 * page's and the two race in the same tick.
 *
 * These count requests, not renders: a debounce would have made the same
 * assertions pass while the storm continued underneath.
 */
describe('useConversations list request coalescing', () => {
  beforeEach(() => {
    __resetConversationListLoadForTests();
    __resetSavedCopiesForTests();
    useChatStore.getState().reset();
    useSettingsStore.getState().setNewChatsTemporary(false);
    useChatProjectStore.setState({ projects: [], activeProjectId: null });
    authMocks.getToken.mockResolvedValue('session-token');
    authMocks.userId = 'user-1';
  });

  function stubList() {
    const fetchMock = vi.fn(async () => conversationListResponse([WIRE_CONVERSATION]));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  function listRequestCount(fetchMock: { mock: { calls: unknown[][] } }): number {
    return fetchMock.mock.calls.filter((call) =>
      String(call[0]).startsWith('/api/chat/conversations?'),
    ).length;
  }

  it('asks for the list once when one copy of the hook mounts', async () => {
    const fetchMock = stubList();
    const { result } = renderHook(() => useConversations());

    await waitFor(() => expect(result.current.conversations).toHaveLength(1));

    expect(listRequestCount(fetchMock)).toBe(1);
  });

  it('asks once for two copies mounted in the same tick, and both see the list', async () => {
    const fetchMock = stubList();
    const first = renderHook(() => useConversations());
    const second = renderHook(() => useConversations());

    await waitFor(() => expect(first.result.current.conversations).toHaveLength(1));
    await waitFor(() => expect(second.result.current.conversations).toHaveLength(1));

    expect(listRequestCount(fetchMock)).toBe(1);
  });

  it('does not ask again when the route change inside a turn remounts the hook', async () => {
    const fetchMock = stubList();
    const first = renderHook(() => useConversations());
    await waitFor(() => expect(first.result.current.conversations).toHaveLength(1));
    first.unmount();

    const second = renderHook(() => useConversations());
    await waitFor(() => expect(second.result.current.conversations).toHaveLength(1));

    expect(listRequestCount(fetchMock)).toBe(1);
  });

  it('hands a copy that skipped the request the paging state it would have got', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ conversations: [WIRE_CONVERSATION], hasMore: true, nextOffset: 1 }),
          { status: 200 },
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const first = renderHook(() => useConversations());
    await waitFor(() => expect(first.result.current.hasMoreConversations).toBe(true));
    first.unmount();

    const second = renderHook(() => useConversations());

    await waitFor(() => expect(second.result.current.hasMoreConversations).toBe(true));
    expect(listRequestCount(fetchMock)).toBe(1);
  });

  it('still goes to the server when the sidebar retry calls fetchConversations', async () => {
    const fetchMock = stubList();
    const { result } = renderHook(() => useConversations());
    await waitFor(() => expect(result.current.conversations).toHaveLength(1));

    await act(async () => {
      await result.current.fetchConversations();
    });

    expect(listRequestCount(fetchMock)).toBe(2);
  });

  it('reloads for a different signed-in user rather than serving the last account list', async () => {
    const fetchMock = stubList();
    const first = renderHook(() => useConversations());
    await waitFor(() => expect(first.result.current.conversations).toHaveLength(1));
    first.unmount();

    switchSession('user-2', 'session-2');
    const second = renderHook(() => useConversations());
    await waitFor(() => expect(second.result.current.conversations).toHaveLength(1));

    expect(listRequestCount(fetchMock)).toBe(2);
  });

  it('shows the failure in a copy that joined an in-flight request it did not start', async () => {
    const list = deferredResponse();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => list.promise),
    );
    const first = renderHook(() => useConversations());
    const second = renderHook(() => useConversations());

    await act(async () => {
      list.resolve(new Response(JSON.stringify({ error: { message: 'nope' } }), { status: 500 }));
      await list.promise;
    });

    await waitFor(() =>
      expect(second.result.current.listError).toBe(
        'Something went wrong on our side. Try again shortly.',
      ),
    );
    expect(first.result.current.listError).toBe(
      'Something went wrong on our side. Try again shortly.',
    );
  });
});

describe('useConversations session-owned reads', () => {
  beforeEach(() => {
    __resetConversationListLoadForTests();
    __resetSavedCopiesForTests();
    useChatStore.getState().reset();
    authMocks.getToken.mockResolvedValue('token-a');
  });

  it('does not dispatch a delayed original token after the live account changes', async () => {
    let resolveToken!: (token: string) => void;
    authMocks.getToken.mockReturnValueOnce(
      new Promise<string>((resolve) => {
        resolveToken = resolve;
      }),
    );
    const fetchMock = vi.fn(async () => conversationListResponse([WIRE_CONVERSATION]));
    vi.stubGlobal('fetch', fetchMock);
    const hook = renderHook(() => useConversations());
    await waitFor(() => expect(authMocks.getToken).toHaveBeenCalledOnce());
    const nextToken = vi.fn(async () => 'token-b');

    await act(async () => {
      switchSession('user-2', 'session-2', nextToken);
      resolveToken('token-a');
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(nextToken).toHaveBeenCalledOnce();
    for (const [, init] of vi.mocked(fetch).mock.calls) {
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-b');
    }

    hook.rerender();
    await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(new Headers(vi.mocked(fetch).mock.calls[0]?.[1]?.headers).get('Authorization')).toBe(
      'Bearer token-b',
    );
    expect(vi.mocked(fetch).mock.calls[0]?.[1]?.credentials).toBe('omit');
  });

  it.each([
    ['user-2', 'session-2'],
    ['user-1', 'session-new'],
  ])(
    'does not join or publish the old session body after switching to %s/%s',
    async (userId, sessionId) => {
      const oldBody = deferredBody();
      const currentConversation = {
        ...WIRE_CONVERSATION,
        id: DEEP_LINK_CONVERSATION.id,
        title: 'Current account',
      };
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(oldBody.response)
        .mockImplementation(async () => conversationListResponse([currentConversation]));
      vi.stubGlobal('fetch', fetchMock);
      const hook = renderHook(() => useConversations());
      await waitFor(() => expect(oldBody.response.json).toHaveBeenCalled());

      switchSession(
        userId,
        sessionId,
        vi.fn(async () => 'token-new'),
      );
      hook.rerender();
      await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
      expect(fetchMock).toHaveBeenCalledTimes(2);

      await act(async () => {
        oldBody.resolve({ conversations: [WIRE_CONVERSATION], hasMore: true, nextOffset: 99 });
      });
      expect(hook.result.current.conversations.map(({ id }) => id)).toEqual([
        currentConversation.id,
      ]);
      expect(hook.result.current.hasMoreConversations).toBe(false);
      expect(hook.result.current.listError).toBeNull();
      hook.unmount();
      const remount = renderHook(() => useConversations());
      await waitFor(() => expect(remount.result.current.isLoading).toBe(false));
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it('keeps a shared request alive when its initiating hook unmounts', async () => {
    const pending = deferredResponse();
    const fetchMock = vi.fn(() => pending.promise);
    vi.stubGlobal('fetch', fetchMock);
    const first = renderHook(() => useConversations());
    const second = renderHook(() => useConversations());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const signal = vi.mocked(fetch).mock.calls[0]?.[1]?.signal;
    first.unmount();
    expect(signal?.aborted).toBe(false);
    await act(async () => {
      pending.resolve(conversationListResponse([WIRE_CONVERSATION]));
    });
    await waitFor(() => expect(second.result.current.isLoading).toBe(false));
    expect(second.result.current.conversations).toHaveLength(1);
    expect(second.result.current.listError).toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each([200, 500])(
    'does not let a superseded same-chat %s completion clear the new opening',
    async (status) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => conversationListResponse()),
      );
      const hook = renderHook(() => useConversations());
      await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
      const earlier = deferredBody(status);
      const later = deferredResponse();
      vi.mocked(fetch).mockResolvedValueOnce(earlier.response).mockReturnValueOnce(later.promise);
      let first!: Promise<boolean>;
      let second!: Promise<boolean>;
      await act(async () => {
        first = hook.result.current.loadConversation(DEEP_LINK_CONVERSATION.id);
      });
      await waitFor(() => expect(earlier.response.json).toHaveBeenCalled());
      await act(async () => {
        second = hook.result.current.loadConversation(DEEP_LINK_CONVERSATION.id);
      });
      await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(3));
      await act(async () => {
        earlier.resolve(
          status === 200
            ? { conversation: DEEP_LINK_CONVERSATION, messages: [], total: 0, hasMore: false }
            : { error: 'Original request failed' },
        );
        expect(await first).toBe(true);
      });
      expect(hook.result.current.isLoading).toBe(true);
      expect(hook.result.current.getConversationLoadError()).toBeNull();
      expect(useChatStore.getState().error).toBeNull();
      expect(useChatStore.getState().activeConversationId).toBeNull();
      await act(async () => {
        later.resolve(conversationDetailResponse());
        expect(await second).toBe(true);
      });
      expect(hook.result.current.isLoading).toBe(false);
      expect(useChatStore.getState().activeConversationId).toBe(DEEP_LINK_CONVERSATION.id);
    },
  );

  it.each([false, true])(
    'stops detail pagination and draft hydration after live signout, quiet=%s',
    async (quiet) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => conversationListResponse()),
      );
      const hook = renderHook(() => useConversations());
      await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
      if (quiet) useChatStore.getState().setActiveConversation(DEEP_LINK_CONVERSATION.id);
      const body = deferredBody();
      vi.mocked(fetch).mockResolvedValueOnce(body.response);
      let loading!: Promise<boolean>;
      await act(async () => {
        loading = quiet
          ? hook.result.current.refreshOpenConversation(DEEP_LINK_CONVERSATION.id)
          : hook.result.current.loadConversation(DEEP_LINK_CONVERSATION.id);
      });
      await waitFor(() => expect(body.response.json).toHaveBeenCalled());
      await act(async () => {
        authMocks.sdk.session = null;
        authMocks.sdk.user = null;
        body.resolve({
          conversation: { ...DEEP_LINK_CONVERSATION, draft: 'private old draft' },
          messages: [
            {
              id: '10000000-0000-4000-8000-000000000031',
              role: 'assistant',
              content: 'private old turn',
              model: null,
              provider: null,
              input_tokens: 0,
              output_tokens: 0,
              created_at: WIRE_CONVERSATION.created_at,
              metadata: null,
            },
          ],
          total: 2,
          hasMore: true,
        });
        expect(await loading).toBe(true);
      });
      expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
      expect(useChatStore.getState().conversations).toHaveLength(0);
      expect(useChatStore.getState().getDraftContent(DEEP_LINK_CONVERSATION.id)).toBe('');
      expect(
        useChatStore.getState().messagesByConversation[DEEP_LINK_CONVERSATION.id],
      ).toBeUndefined();
      expect(useChatStore.getState().error).toBeNull();
      expect(hook.result.current.getConversationLoadError()).toBeNull();
    },
  );

  it('does not publish an unmounted detail read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => conversationListResponse()),
    );
    const hook = renderHook(() => useConversations());
    await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
    const body = deferredBody();
    vi.mocked(fetch).mockResolvedValueOnce(body.response);
    let loading!: Promise<boolean>;
    await act(async () => {
      loading = hook.result.current.loadConversation(DEEP_LINK_CONVERSATION.id);
    });
    await waitFor(() => expect(body.response.json).toHaveBeenCalled());
    hook.unmount();
    await act(async () => {
      body.resolve({
        conversation: DEEP_LINK_CONVERSATION,
        messages: [],
        total: 0,
        hasMore: false,
      });
      expect(await loading).toBe(true);
    });
    expect(useChatStore.getState().conversations).toHaveLength(0);
    expect(useChatStore.getState().activeConversationId).toBeNull();
  });

  it.each([200, 503])(
    'ignores an old account pagination %s body without clearing the new request',
    async (status) => {
      const list = () =>
        new Response(
          JSON.stringify({ conversations: [WIRE_CONVERSATION], hasMore: true, nextOffset: 1 }),
        );
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => list()),
      );
      const hook = renderHook(() => useConversations());
      await waitFor(() => expect(hook.result.current.hasMoreConversations).toBe(true));
      const oldPage = deferredBody(status);
      vi.mocked(fetch).mockResolvedValueOnce(oldPage.response);
      let loading!: Promise<boolean>;
      await act(async () => {
        loading = hook.result.current.loadMoreConversations();
      });
      await waitFor(() => expect(oldPage.response.json).toHaveBeenCalled());
      switchSession(
        'user-2',
        'session-2',
        vi.fn(async () => 'token-b'),
      );
      hook.rerender();
      await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
      const currentPage = deferredResponse();
      vi.mocked(fetch).mockReturnValueOnce(currentPage.promise);
      let currentLoading!: Promise<boolean>;
      await act(async () => {
        currentLoading = hook.result.current.loadMoreConversations();
      });
      await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(4));
      await act(async () => {
        oldPage.resolve(
          status === 200
            ? { conversations: [DEEP_LINK_CONVERSATION], hasMore: false, nextOffset: 2 }
            : { error: 'Old account page failed' },
        );
        await loading;
      });
      expect(hook.result.current.isLoadingMoreConversations).toBe(true);
      expect(hook.result.current.conversations.map(({ id }) => id)).toEqual([WIRE_CONVERSATION.id]);
      expect(useChatStore.getState().error).toBeNull();
      await act(async () => {
        currentPage.resolve(conversationListResponse());
        await currentLoading;
      });
      expect(hook.result.current.isLoadingMoreConversations).toBe(false);
    },
  );

  it('does not retry a captured session after live signout', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const limited = deferredBody(429);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(limited.response));
    try {
      const hook = renderHook(() => useConversations());
      await waitFor(() => expect(limited.response.json).toHaveBeenCalled());
      await act(async () => {
        limited.resolve({ error: 'Rate limited' });
      });
      expect(hook.result.current.listError).toBeNull();
      authMocks.sdk.session = null;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(vi.mocked(fetch)).toHaveBeenCalledOnce();
      expect(authMocks.getToken).toHaveBeenCalledOnce();
      expect(hook.result.current.isLoading).toBe(false);
      expect(hook.result.current.listError).toBeNull();
    } finally {
      __resetConversationListLoadForTests();
      __resetSavedCopiesForTests();
      vi.useRealTimers();
    }
  });

  it('continues a shared rate-limit retry after the initiating hook unmounts', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const limited = deferredBody(429);
    const retried = deferredResponse();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(limited.response).mockReturnValueOnce(retried.promise),
    );
    try {
      const first = renderHook(() => useConversations());
      await waitFor(() => expect(limited.response.json).toHaveBeenCalled());
      let settled = false;
      let loading!: Promise<void>;
      await act(async () => {
        loading = first.result.current.fetchConversations().then(() => {
          settled = true;
        });
        limited.resolve({ error: 'Rate limited' });
      });
      expect(first.result.current.isLoading).toBe(false);
      expect(settled).toBe(false);
      const second = renderHook(() => useConversations());
      expect(second.result.current.isLoading).toBe(false);
      first.unmount();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });
      expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
      expect(second.result.current.isLoading).toBe(true);
      expect(settled).toBe(false);
      await act(async () => {
        retried.resolve(conversationListResponse([WIRE_CONVERSATION]));
        await loading;
      });
      expect(second.result.current.conversations).toHaveLength(1);
      expect(second.result.current.isLoading).toBe(false);
      expect(second.result.current.listError).toBeNull();
      expect(settled).toBe(true);
    } finally {
      __resetConversationListLoadForTests();
      __resetSavedCopiesForTests();
      vi.useRealTimers();
    }
  });
});

describe('useProjectConversations session-owned reads', () => {
  beforeEach(() => {
    authMocks.getToken.mockResolvedValue('token-a');
  });

  it.each([200, 503])(
    'ignores an old account project %s body and retains the current loading owner',
    async (status) => {
      const original = deferredBody(status);
      const current = deferredResponse();
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValueOnce(original.response).mockReturnValueOnce(current.promise),
      );
      const hook = renderHook(() => useProjectConversations('project-1'));
      await waitFor(() => expect(original.response.json).toHaveBeenCalled());
      switchSession(
        'user-2',
        'session-2',
        vi.fn(async () => 'token-b'),
      );
      hook.rerender();
      await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2));
      await act(async () => {
        original.resolve(
          status === 200
            ? { conversations: [WIRE_CONVERSATION], hasMore: true, nextOffset: 1 }
            : { error: 'Private old project error' },
        );
      });
      expect(hook.result.current.isLoading).toBe(true);
      expect(hook.result.current.conversations).toHaveLength(0);
      expect(hook.result.current.error).toBeNull();
      await act(async () => {
        current.resolve(conversationListResponse([DEEP_LINK_CONVERSATION]));
      });
      expect(hook.result.current.isLoading).toBe(false);
      expect(hook.result.current.conversations.map(({ id }) => id)).toEqual([
        DEEP_LINK_CONVERSATION.id,
      ]);
    },
  );

  it('does not dispatch a project request whose token resolves after navigation', async () => {
    let resolveToken!: (token: string) => void;
    authMocks.getToken.mockReturnValueOnce(
      new Promise<string>((resolve) => {
        resolveToken = resolve;
      }),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => conversationListResponse()),
    );
    const hook = renderHook(({ projectId }) => useProjectConversations(projectId), {
      initialProps: { projectId: 'project-1' },
    });
    await waitFor(() => expect(authMocks.getToken).toHaveBeenCalledOnce());
    hook.rerender({ projectId: 'project-2' });
    await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
    await act(async () => {
      resolveToken('token-a');
    });
    expect(vi.mocked(fetch)).toHaveBeenCalledOnce();
    expect(String(vi.mocked(fetch).mock.calls[0]?.[0])).toContain('projectId=project-2');
  });

  it('aborts only its own pending project read on unmount', async () => {
    const pending = deferredBody();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(pending.response));
    const hook = renderHook(() => useProjectConversations('project-1'));
    await waitFor(() => expect(pending.response.json).toHaveBeenCalled());
    const signal = vi.mocked(fetch).mock.calls[0]?.[1]?.signal;
    hook.unmount();
    expect(signal?.aborted).toBe(true);
    await act(async () => {
      pending.resolve({ conversations: [WIRE_CONVERSATION], hasMore: false, nextOffset: 0 });
    });
    expect(vi.mocked(fetch)).toHaveBeenCalledOnce();
  });
});
