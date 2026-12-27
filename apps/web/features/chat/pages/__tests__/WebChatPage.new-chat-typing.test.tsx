import { CapabilityProvider } from '@agiworkforce/unified-chat/capabilities';
import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import { startTransition, use, useEffect, useState, type ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type UseConnectorsModule = typeof import('@features/connectors/hooks/use-connectors');
type ScanModule3 = typeof import('../../hooks/use-keyboard-shortcuts');
type ScanModule4 = typeof import('@shared/utils/browser-utils');
type ScanModule5 = typeof import('@agiworkforce/ui');
type ScanModule6 = typeof import('@agiworkforce/unified-chat');
type ScanModule7 = typeof import('../../components/ConversationTitleMenu');
type ScanModule8 = typeof import('@features/chat/hooks/use-voice-session');

const mocks = vi.hoisted(() => ({
  createConversation: vi.fn(),
  delivered: [] as Array<{ content: string; conversationId: string }>,
  useKeyboardShortcuts: vi.fn(),
  writeText: vi.fn(async () => true),
  deleteConversation: vi.fn(async () => true),
  openSettings: vi.fn(),
  openModelPicker: vi.fn(() => true),
  exitVoiceSession: vi.fn(),
  enterVoiceSession: vi.fn(),
  sendMessage: vi.fn(),
  generateImage: vi.fn(),
  connectors: {
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
    connectedAtMap: {},
    grantedScopes: {},
    needsReauthorizationIds: new Set<string>(),
    notRespondingIds: new Set<string>(),
    availableIds: new Set<string>(),
    setupRequirements: {},
    mutatingIds: new Set<string>(),
    connect: vi.fn(),
    reconnect: vi.fn(),
    disconnect: vi.fn(),
    retry: vi.fn(),
    loading: false,
    error: null as string | null,
  },
}));

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000912';

const nextRouter = vi.hoisted(() => ({
  committed: { pathname: '/chat', params: {} as Record<string, string> },
  pending: null as null | { discarded: boolean; land: () => void },
  setState: null as null | ((state: unknown) => void),
  writeHistory: null as null | ((href: string) => void),
}));

function routeFor(pathname: string) {
  const sessionId = pathname.startsWith('/chat/') ? pathname.slice('/chat/'.length) : '';
  return { pathname, params: sessionId ? { sessionId } : ({} as Record<string, string>) };
}

vi.mock('next/navigation', async () => {
  const React = await import('react');
  const RouteContext = React.createContext(nextRouter.committed);
  const navigate = (href: string) => {
    if (nextRouter.pending) nextRouter.pending.discarded = true;
    const navigation = { discarded: false, land: () => {} };
    const landed = new Promise((resolve) => {
      navigation.land = () => {
        if (navigation.discarded) return;
        nextRouter.pending = null;
        nextRouter.committed = routeFor(href);
        nextRouter.writeHistory?.(href);
        resolve(nextRouter.committed);
      };
    });
    nextRouter.pending = navigation;
    React.startTransition(() => nextRouter.setState?.(landed));
  };
  return {
    RouteContext,
    useRouter: () => ({
      push: navigate,
      replace: navigate,
      back: () => {},
      prefetch: () => {},
      refresh: () => {},
    }),
    useParams: () => React.useContext(RouteContext).params,
    usePathname: () => React.useContext(RouteContext).pathname,
    useSearchParams: () => new URLSearchParams(),
  };
});

vi.mock('@clerk/nextjs', async () => {
  const { createClerkSessionFixture } =
    await import('@/lib/identity/__tests__/clerk-session-fixture');
  return {
    ...createClerkSessionFixture(
      () => ({
        getToken: async () => 'fixture-token',
        isLoaded: true,
        isSignedIn: true,
        userId: 'fixture-user',
        sessionId: 'fixture-session',
      }),
      { signOut: vi.fn() },
    ),
    useUser: () => ({ user: null }),
  };
});

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key,
      i18n: { language: 'en', changeLanguage: vi.fn() },
    }),
  };
});

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: async (headers: HeadersInit = {}) => headers,
}));
vi.mock('@/app/settings/_lib/preferences-client', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  fetchPreferenceNamespace: async () => ({ browserReplyReady: true }),
  readAutonomousToolApprovalsAllowed: async () => false,
  PREFERENCE_NAMESPACE_SAVED_EVENT: 'agi:preference-namespace-saved',
}));

vi.mock('@/lib/hooks/useConversations', async (importOriginal) => {
  const { useChatStore } = await import('@shared/stores/web-chat-store');
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useConversations: () => ({
      conversations: useChatStore((state) => state.conversations),
      isLoading: false,
      createConversation: mocks.createConversation,
      loadConversation: vi.fn(async () => true),
      refreshOpenConversation: vi.fn(async () => true),
      deleteConversation: mocks.deleteConversation,
      updateConversation: vi.fn(async () => true),
      setActiveConversation: (id: string | null) =>
        useChatStore.getState().setActiveConversation(id),
    }),
  };
});

vi.mock('@/lib/hooks/useManagedUsageSummary', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getWorstUsagePercent: () => 0,
  readManagedUsageBuckets: () => [],
  useManagedUsageSummary: () => ({ usage: null }),
}));

vi.mock('@/lib/hooks/useMediaGeneration', async (importOriginal) => {
  const actual = await importOriginal<ScanModule2>();
  return {
    ...actual,
    useMediaGeneration: () => ({
      generateImage: mocks.generateImage,
      generateVideo: vi.fn(),
      startVideoGeneration: vi.fn(),
      watchVideoGeneration: vi.fn(),
    }),
  };
});

vi.mock('../../components/messages/ChatMessageList', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ChatMessageList: () => <div data-testid="message-list" />,
}));
vi.mock('../../components/GreetingBanner/GreetingBanner', () => ({
  GreetingBanner: () => null,
}));
vi.mock('../../components/ChatStreamRuntimeProvider', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useChatStreamRuntime: () => ({
    sendMessage: mocks.sendMessage,
    stopGeneration: vi.fn(),
    continueGeneration: vi.fn(),
    resolveToolApproval: vi.fn(),
  }),
}));
vi.mock('@features/chat/hooks/use-media-model-availability', () => ({
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor: (modelId: string) => ({
      model_id: modelId,
      name: modelId,
      kind: 'image',
      provider: 'fixture',
      state: 'enabled',
    }),
    retry: () => undefined,
  }),
}));
vi.mock('@features/chat/hooks/use-skills-list', () => ({
  useSkillsList: () => ({ skills: [], loading: false, error: null }),
}));
vi.mock('@features/chat/hooks/use-promotional-media-models', () => ({
  usePromotionalMediaModels: () => ({
    models: [],
    issuer: 'QwenCloud',
    limited: { image: null, video: null },
    availability: { image: 'not_offered', video: 'not_offered' },
    status: 'ready',
    refresh: () => undefined,
    retry: () => undefined,
  }),
}));
vi.mock('@features/connectors/hooks/use-connectors', async (importOriginal) => ({
  ...(await importOriginal<UseConnectorsModule>()),
  useConnectors: () => mocks.connectors,
}));
vi.mock('../../hooks/use-artifact-cloud-sync', () => ({ useArtifactCloudSync: vi.fn() }));
vi.mock('../../hooks/use-share-conversation', () => ({
  useShareConversation: () => ({ share: vi.fn(), isSharing: false, isViewCurrent: () => true }),
}));
vi.mock('../../hooks/use-conversation-branches', () => ({
  useConversationBranches: () => ({
    groupsByMessageId: {},
    branchingMessageId: null,
    createBranch: vi.fn(),
    switchBranch: vi.fn(),
  }),
}));
vi.mock('../../lib/model-picker-trigger', () => ({
  MODEL_SELECTOR_TRIGGER_ID: 'model-selector',
  openModelPicker: mocks.openModelPicker,
}));
vi.mock('@features/chat/hooks/use-voice-session', async (importOriginal) => ({
  ...(await importOriginal<ScanModule8>()),
  exitVoiceSession: mocks.exitVoiceSession,
}));
vi.mock('../../hooks/use-keyboard-shortcuts', async (importOriginal) => {
  const actual = await importOriginal<ScanModule3>();
  return { ...actual, useKeyboardShortcuts: mocks.useKeyboardShortcuts };
});
vi.mock('@shared/utils/browser-utils', async (importOriginal) => {
  const actual = await importOriginal<ScanModule4>();
  return { ...actual, safeClipboard: { ...actual.safeClipboard, writeText: mocks.writeText } };
});

vi.mock('@/features/settings/components/SettingsModalProvider', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSettingsModal: () => ({ openSettings: mocks.openSettings }),
}));
vi.mock('@/features/connectors/stores/tool-permissions-store', async (importOriginal) => {
  const state = { hydrateFromServer: vi.fn() };
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useToolPermissionsStore: Object.assign(
      (selector: (value: typeof state) => unknown) => selector(state),
      { getState: () => state },
    ),
  };
});

vi.mock('@features/projects', async (importOriginal) => {
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useManagedCloudProjects: () => ({ projects: [], isReady: true }),
    ProjectSettingsDialog: () => null,
  };
});
vi.mock('@features/projects/services/managed-cloud-projects', () => ({
  webManagedCloudProjects: {
    updateProject: vi.fn(),
    deleteProject: vi.fn(),
    createProject: vi.fn(),
  },
}));

vi.mock('@agiworkforce/ui', async (importOriginal) => {
  const actual = await importOriginal<ScanModule5>();
  return {
    ...actual,
    Sidebar: ({ onNewChat }: { onNewChat?: () => void }) => (
      <button type="button" onClick={onNewChat}>
        New chat
      </button>
    ),
  };
});
vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<ScanModule6>();
  return {
    ...actual,
    LocalByokHandoffDialog: () => null,
    UsageWarningBanner: () => null,
  };
});

vi.mock('../../components/dialogs/GlobalSearchDialog', () => ({ GlobalSearchDialog: () => null }));
vi.mock('../../components/dialogs/UpgradePlanDialog', () => ({
  UpgradePlanDialog: () => null,
}));
vi.mock('@features/billing/components/UpgradeConfirmDialog', () => ({
  UpgradeConfirmDialog: () => null,
}));
vi.mock('@/features/time-focus/TimeFocusReminder', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  TimeFocusReminder: () => null,
}));
vi.mock('../../components/ConversationTitleMenu', async (importOriginal) => ({
  ...(await importOriginal<ScanModule7>()),
  ConversationTitleMenu: () => null,
}));
vi.mock('../../components/work-session/WorkSessionPanel', () => ({
  WorkSessionPanel: () => null,
}));
vi.mock('../../components/artifacts/ArtifactsPanel', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ArtifactsPanel: () => null,
}));
vi.mock('../../components/research/ResearchPanel', async (importOriginal) => ({
  ...(await importOriginal()),
  ResearchPanel: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock('@shared/components/agi/SidebarWordmark', () => ({ SidebarWordmark: () => null }));

import {
  __resetComposerDraftStorageForTests,
  readPersistedDraft,
} from '../../components/Composer/composer-draft-storage';
import * as navigationModule from 'next/navigation';
import WebChatPage from '../WebChatPage';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { probeNodeIdentity } from './nodeIdentityProbe';
import { noteRouterMove } from '@shared/lib/router-move';

const RouteContext = (
  navigationModule as unknown as {
    RouteContext: React.Context<{ pathname: string; params: Record<string, string> }>;
  }
).RouteContext;

const workspaceFixture = createWebChatWorkspaceFixture();

function PublicComposer({ children }: { children: ReactNode }) {
  return (
    <CapabilityProvider platform="web" document={null}>
      <workspaceFixture.wrapper>{children}</workspaceFixture.wrapper>
    </CapabilityProvider>
  );
}

type Route = { pathname: string; params: Record<string, string> };

function NextAppRouter() {
  const [state, setState] = useState<Route | Promise<Route>>(nextRouter.committed);
  nextRouter.setState = setState as (state: unknown) => void;
  const route = state instanceof Promise ? use(state) : state;
  useEffect(() => {
    const originalPush = window.history.pushState.bind(window.history);
    const originalReplace = window.history.replaceState.bind(window.history);
    nextRouter.writeHistory = (href) => originalPush({ __NA: true }, '', href);
    const restore = (url: string | URL) => {
      if (nextRouter.pending) nextRouter.pending.discarded = true;
      nextRouter.pending = null;
      nextRouter.committed = {
        pathname: new URL(url, window.location.href).pathname,
        params: nextRouter.committed.params,
      };
      const restored = nextRouter.committed;
      startTransition(() => setState(restored));
    };
    window.history.pushState = (data: unknown, unused: string, url?: string | URL | null) => {
      if (url && !(data as { __NA?: boolean } | null)?.__NA) restore(url);
      originalPush(data, unused, url);
    };
    window.history.replaceState = (data: unknown, unused: string, url?: string | URL | null) => {
      if (url && !(data as { __NA?: boolean } | null)?.__NA) restore(url);
      originalReplace(data, unused, url);
    };
    return () => {
      window.history.pushState = originalPush;
      window.history.replaceState = originalReplace;
    };
  }, []);
  return (
    <RouteContext.Provider value={route}>
      <WebChatPage key={route.params['sessionId'] ?? 'new-chat-page'} />
    </RouteContext.Provider>
  );
}

function openConversation(): void {
  useChatStore.getState().reset();
  useChatStore.getState().setConversations([
    {
      id: CONVERSATION_ID,
      title: 'Bakery plan',
      createdAt: '2026-11-28T00:00:00.000Z',
      updatedAt: '2026-11-28T00:00:00.000Z',
    },
  ]);
  useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
    {
      id: '00000000-0000-4000-8000-0000000009c1',
      role: 'user',
      content: 'Plan the bakery week',
      createdAt: '2026-11-28T00:00:01.000Z',
    },
    {
      id: '00000000-0000-4000-8000-0000000009c2',
      role: 'assistant',
      content: 'Here is the plan.',
      createdAt: '2026-11-28T00:00:02.000Z',
    },
  ]);
}

const TYPED = 'h1 reply with the single word ok';
const PICTURE_REQUEST = 'Create an image of a fast house';
const VIDEO_REQUEST = 'Create a video of a fast house';
const TYPED_NEXT = 'and now with a red door';
const NEW_CONVERSATION_ID = '00000000-0000-4000-8000-000000000a01';

function composer(): HTMLTextAreaElement {
  const node = document.querySelector('textarea');
  if (!node) throw new Error('the composer is not mounted');
  return node;
}

function newChatThenTypeAndSend(): void {
  fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
  fireEvent.change(composer(), { target: { value: TYPED } });
  fireEvent.keyDown(composer(), { key: 'Enter', metaKey: true });
}

describe('New chat from an open chat, then typing at once', () => {
  let createConversationResponds: () => void = () => {};

  beforeEach(() => {
    window.history.replaceState(null, '', `/chat/${CONVERSATION_ID}`);
    nextRouter.committed = routeFor(`/chat/${CONVERSATION_ID}`);
    nextRouter.pending = null;
    mocks.delivered = [];
    mocks.createConversation.mockReset();
    mocks.createConversation.mockImplementation(
      () =>
        new Promise((resolve) => {
          createConversationResponds = () =>
            resolve({
              id: NEW_CONVERSATION_ID,
              title: 'New Chat',
              createdAt: '2026-11-28T00:01:00.000Z',
              updatedAt: '2026-11-28T00:01:00.000Z',
            });
        }),
    );
    mocks.generateImage.mockReset();
    mocks.generateImage.mockReturnValue(new Promise(() => {}));
    mocks.sendMessage.mockReset();
    mocks.sendMessage.mockImplementation(
      async (
        content: string,
        options: { conversationId: string; ensureConversationId?: () => Promise<string | null> },
      ) => {
        useChatStore.getState().addMessage(
          {
            id: crypto.randomUUID(),
            role: 'user',
            content,
            createdAt: '2026-11-28T00:01:00.000Z',
          },
          options.conversationId,
        );
        const conversationId = (await options.ensureConversationId?.()) ?? options.conversationId;
        mocks.delivered.push({ content, conversationId });
        return true;
      },
    );
    useBillingStore.setState({
      subscription: {
        tier: 'premium',
        display_name: 'Premium',
        status: 'active',
        current_period_end: null,
        plan_name: 'Premium',
      },
      initialized: true,
      isLoading: false,
      error: null,
    });
    window.localStorage.clear();
    window.sessionStorage.clear();
    __resetComposerDraftStorageForTests();
    openConversation();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
  });

  it('keeps the same composer, on the new chat, with the text saved as the new chat draft', async () => {
    render(<NextAppRouter />, { wrapper: PublicComposer });
    await waitFor(() => expect(document.querySelector('textarea')).not.toBeNull());
    const probe = probeNodeIdentity(document, { composer: 'textarea' });

    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    fireEvent.change(composer(), { target: { value: TYPED } });

    expect(composer()).toBe(probe.nodes['composer']);
    expect(probe.removed).toEqual([]);
    expect(composer().value).toBe(TYPED);
    expect(window.location.pathname).toBe('/chat');
    expect(useChatStore.getState().activeConversationId).toBeNull();
    expect(readPersistedDraft(null)).toBe(TYPED);
    expect(readPersistedDraft(CONVERSATION_ID)).not.toBe(TYPED);
    probe.stop();
  });

  it('sends into a new chat and stays on it when the send takes its address first', async () => {
    render(<NextAppRouter />, { wrapper: PublicComposer });
    await waitFor(() => expect(document.querySelector('textarea')).not.toBeNull());

    newChatThenTypeAndSend();
    await waitFor(() => expect(mocks.createConversation).toHaveBeenCalledTimes(1));
    await act(async () => createConversationResponds());
    await act(async () => nextRouter.pending?.land());

    await waitFor(() =>
      expect(mocks.delivered).toEqual([{ content: TYPED, conversationId: NEW_CONVERSATION_ID }]),
    );
    expect(window.location.pathname).toBe(`/chat/${NEW_CONVERSATION_ID}`);
    expect(useChatStore.getState().activeConversationId).toBe(NEW_CONVERSATION_ID);
  });

  it('sends into a new chat when the route would have landed before the chat was saved', async () => {
    render(<NextAppRouter />, { wrapper: PublicComposer });
    await waitFor(() => expect(document.querySelector('textarea')).not.toBeNull());

    newChatThenTypeAndSend();
    await waitFor(() => expect(mocks.createConversation).toHaveBeenCalledTimes(1));
    await act(async () => nextRouter.pending?.land());
    await act(async () => createConversationResponds());

    await waitFor(() =>
      expect(mocks.delivered).toEqual([{ content: TYPED, conversationId: NEW_CONVERSATION_ID }]),
    );
    expect(window.location.pathname).toBe(`/chat/${NEW_CONVERSATION_ID}`);
    expect(useChatStore.getState().activeConversationId).toBe(NEW_CONVERSATION_ID);
  });

  it('sends into a new chat when the route would have landed right after Enter', async () => {
    render(<NextAppRouter />, { wrapper: PublicComposer });
    await waitFor(() => expect(document.querySelector('textarea')).not.toBeNull());

    newChatThenTypeAndSend();
    await act(async () => nextRouter.pending?.land());
    await waitFor(() => expect(mocks.createConversation).toHaveBeenCalledTimes(1));
    await act(async () => createConversationResponds());

    await waitFor(() =>
      expect(mocks.delivered).toEqual([{ content: TYPED, conversationId: NEW_CONVERSATION_ID }]),
    );
    expect(window.location.pathname).toBe(`/chat/${NEW_CONVERSATION_ID}`);
    expect(useChatStore.getState().activeConversationId).toBe(NEW_CONVERSATION_ID);
  });

  it.each([
    ['stays on the new chat opened since', true, '/chat', null],
    [
      'gives the chat its address while it is still shown',
      false,
      `/chat/${NEW_CONVERSATION_ID}`,
      NEW_CONVERSATION_ID,
    ],
  ])(
    'when a click on another page never arrives, %s',
    async (_name, opensNewChat, address, shownId) => {
      render(<NextAppRouter />, { wrapper: PublicComposer });
      await waitFor(() => expect(document.querySelector('textarea')).not.toBeNull());
      newChatThenTypeAndSend();
      await waitFor(() => expect(mocks.createConversation).toHaveBeenCalledTimes(1));
      noteRouterMove('/chat/projects');
      await act(async () => createConversationResponds());
      await waitFor(() => expect(mocks.delivered).toHaveLength(1));
      expect(window.location.pathname).toBe('/chat');

      if (opensNewChat) fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
      const givenUpAt = Date.now() + 31_000;
      const clock = vi.spyOn(Date, 'now').mockImplementation(() => givenUpAt);
      await act(async () => new Promise((resolve) => setTimeout(resolve, 250)));
      clock.mockRestore();

      expect(window.location.pathname).toBe(address);
      expect(useChatStore.getState().activeConversationId).toBe(shownId);
    },
  );

  async function askForPictureThenType(): Promise<Element> {
    render(<NextAppRouter />, { wrapper: PublicComposer });
    await waitFor(() => expect(document.querySelector('textarea')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    await act(async () => nextRouter.pending?.land());
    fireEvent.change(composer(), { target: { value: PICTURE_REQUEST } });
    fireEvent.keyDown(composer(), { key: 'Enter', metaKey: true });
    await waitFor(() => expect(mocks.createConversation).toHaveBeenCalledTimes(1));
    expect(composer().value).toBe('');
    const box = composer();
    fireEvent.change(box, { target: { value: TYPED_NEXT } });
    return box;
  }

  it('keeps the words typed after a picture request while its new chat is saved', async () => {
    const box = await askForPictureThenType();
    expect(useChatStore.getState().messages.map((message) => message.content)).toEqual([
      PICTURE_REQUEST,
    ]);

    await act(async () => createConversationResponds());
    await act(async () => nextRouter.pending?.land());

    await waitFor(() => expect(mocks.generateImage).toHaveBeenCalledTimes(1));
    expect(window.location.pathname).toBe(`/chat/${NEW_CONVERSATION_ID}`);
    expect(useChatStore.getState().activeConversationId).toBe(NEW_CONVERSATION_ID);
    expect(composer()).toBe(box);
    expect(composer().value).toBe(TYPED_NEXT);
    expect(readPersistedDraft(NEW_CONVERSATION_ID)).toBe(TYPED_NEXT);
  });

  describe('the choice between a temporary and an ordinary new chat', () => {
    afterEach(() => useSettingsStore.getState().setNewChatsTemporary(false));

    async function askIn(temporary: boolean, words: string): Promise<void> {
      useSettingsStore.getState().setNewChatsTemporary(!temporary);
      if (words === VIDEO_REQUEST) {
        const { subscription } = useBillingStore.getState();
        useBillingStore.setState({
          subscription: { ...subscription!, tier: 'ultra', display_name: 'Ultra' },
        });
      }
      render(<NextAppRouter />, { wrapper: PublicComposer });
      await waitFor(() => expect(document.querySelector('textarea')).not.toBeNull());
      fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
      await act(async () => nextRouter.pending?.land());
      act(() => useChatStore.getState().setPendingTemporaryChat(temporary));
      if (words === VIDEO_REQUEST) {
        act(() => useChatStore.getState().setComposerToggles({ videoMode: true }, null));
      }
      fireEvent.change(composer(), { target: { value: words } });
      fireEvent.keyDown(composer(), { key: 'Enter', metaKey: true });
      await waitFor(() => expect(mocks.createConversation).toHaveBeenCalledTimes(1));
    }

    it.each([
      { asked: 'Image', words: PICTURE_REQUEST, temporary: true },
      { asked: 'Image', words: PICTURE_REQUEST, temporary: false },
      { asked: 'Video', words: VIDEO_REQUEST, temporary: true },
      { asked: 'Video', words: VIDEO_REQUEST, temporary: false },
    ])(
      'creates the chat of the $asked as it was chosen, temporary: $temporary',
      async ({ asked, words, temporary }) => {
        await askIn(temporary, words);

        expect(mocks.createConversation.mock.calls[0]?.[0]).toBe(`${asked} generation`);
        expect(mocks.createConversation.mock.calls[0]?.[3]).toMatchObject({
          isTemporary: temporary,
        });
        await act(async () => createConversationResponds());
        expect(useChatStore.getState().activeConversationId).toBe(NEW_CONVERSATION_ID);
        expect(useChatStore.getState().pendingTemporaryChat).toBeNull();
      },
    );

    it.each([
      { sent: 'picture request', words: PICTURE_REQUEST },
      { sent: 'message', words: TYPED },
    ])('still holds when the server refuses the chat of a $sent', async ({ words }) => {
      mocks.createConversation.mockImplementation(
        () =>
          new Promise((resolve) => {
            createConversationResponds = () => resolve(null);
          }),
      );
      mocks.sendMessage.mockImplementation(
        async (
          _content: string,
          options: { ensureConversationId?: () => Promise<string | null> },
        ) => Boolean(await options.ensureConversationId?.()),
      );
      await askIn(true, words);

      await act(async () => createConversationResponds());

      await waitFor(() => expect(useChatStore.getState().activeConversationId).toBeNull());
      expect(useChatStore.getState().pendingTemporaryChat).toBe(true);
      await waitFor(() => expect(composer().value).toBe(words));
      fireEvent.keyDown(composer(), { key: 'Enter', metaKey: true });
      await waitFor(() => expect(mocks.createConversation).toHaveBeenCalledTimes(2));
      expect(mocks.createConversation.mock.calls[1]?.[3]).toMatchObject({ isTemporary: true });
    });

    it('leaves no typed words behind on the device while a temporary chat is saved', async () => {
      await askIn(true, PICTURE_REQUEST);

      fireEvent.change(composer(), { target: { value: TYPED_NEXT } });

      expect(composer().value).toBe(TYPED_NEXT);
      expect(readPersistedDraft(useChatStore.getState().activeConversationId)).toBe('');
      expect(JSON.stringify({ ...window.localStorage, ...window.sessionStorage })).not.toContain(
        TYPED_NEXT,
      );
    });
  });

  it('gives a picture request back after the words typed since when its chat is refused', async () => {
    mocks.createConversation.mockImplementation(
      () =>
        new Promise((resolve) => {
          createConversationResponds = () => resolve(null);
        }),
    );
    await askForPictureThenType();

    await act(async () => createConversationResponds());

    await waitFor(() => expect(useChatStore.getState().activeConversationId).toBeNull());
    expect(composer().value).toBe(TYPED_NEXT);
    fireEvent.change(composer(), { target: { value: '' } });
    await waitFor(() => expect(composer().value).toBe(PICTURE_REQUEST));
  });
});
