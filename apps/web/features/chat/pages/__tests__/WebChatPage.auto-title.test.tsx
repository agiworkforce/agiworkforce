import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import type { ReactNode } from 'react';
import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type ScanModule3 = typeof import('@agiworkforce/ui');
type ScanModule4 = typeof import('@agiworkforce/unified-chat');
type ScanModule5 = typeof import('../../components/ConversationTitleMenu');

const mocks = vi.hoisted(() => ({
  temporaryConversation: false,
  updateConversation: vi.fn(async () => true),
  renameFromMenu: null as null | ((title: string) => unknown),
}));

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000801';
const FIRST_USER_PROMPT =
  'Explain in detail how the two-stage conversation titler is supposed to behave end to end';
const CLIENT_TRUNCATION = FIRST_USER_PROMPT.slice(0, 60);
const STAGE_ONE_TITLE = `${FIRST_USER_PROMPT.slice(0, 50)}...`;
const GENERATED_TITLE = 'Two-stage titler behaviour';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
  useParams: () => ({ sessionId: CONVERSATION_ID }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => `/chat/${CONVERSATION_ID}`,
}));

vi.mock('@clerk/nextjs', async () => {
  const { createClerkSessionFixture } =
    await import('@/lib/identity/__tests__/clerk-session-fixture');
  const session = createClerkSessionFixture(
    () => ({
      getToken: async () => 'fixture-token',
      isLoaded: true,
      userId: 'fixture-user',
      isSignedIn: true,
      sessionId: 'fixture-session',
    }),
    { signOut: vi.fn() },
  );
  return {
    ...session,
    useUser: () => ({ user: null }),
  };
});

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string) => key,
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

// The real hook projects the store's conversation map, which is exactly what this
// suite asserts against: an adopted title must land there without a network write.
vi.mock('@/lib/hooks/useConversations', async (importOriginal) => {
  const { useChatStore } = await import('@shared/stores/web-chat-store');
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useConversations: () => ({
      conversations: useChatStore((state) => state.conversations),
      isLoading: false,
      createConversation: vi.fn(),
      loadConversation: vi.fn(),
      refreshOpenConversation: vi.fn(async () => undefined),
      deleteConversation: vi.fn(),
      updateConversation: mocks.updateConversation,
      setActiveConversation: vi.fn(),
    }),
  };
});

vi.mock('@/features/study/hooks/use-conversation-study-session', async (importOriginal) => ({
  ...(await importOriginal<StudySessionHookModule>()),
  useConversationStudySession: () => ({
    session: null,
    endedHere: false,
    pending: false,
    error: null,
    leave: vi.fn(),
    resume: vi.fn(),
  }),
}));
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
      generateImage: vi.fn(),
      generateVideo: vi.fn(),
      startVideoGeneration: vi.fn(),
      watchVideoGeneration: vi.fn(),
    }),
  };
});

vi.mock('../../components/Composer/ChatComposerNew', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ChatComposerNew: () => null,
  SEND_GUARD_BLOCKED: 'fixture-send-guard-blocked',
}));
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
    sendMessage: vi.fn(),
    stopGeneration: vi.fn(),
    continueGeneration: vi.fn(),
    resolveToolApproval: vi.fn(),
  }),
}));
vi.mock('../../hooks/use-artifact-cloud-sync', () => ({ useArtifactCloudSync: vi.fn() }));
vi.mock('../../hooks/use-share-conversation', () => ({
  useShareConversation: () => ({
    share: vi.fn(),
    isSharing: false,
    view: null,
    isViewCurrent: () => false,
    workspacePending: false,
    workspaceUnavailable: false,
    inventoryIncomplete: false,
  }),
}));
vi.mock('../../hooks/use-conversation-branches', () => ({
  useConversationBranches: () => ({
    groupsByMessageId: {},
    branchingMessageId: null,
    createBranch: vi.fn(),
    switchBranch: vi.fn(),
  }),
}));
vi.mock('../../hooks/use-keyboard-shortcuts', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  findShortcutDoc: vi.fn(() => undefined),
  formatShortcutKeys: vi.fn(() => []),
  KEYBOARD_SHORTCUT_DOCS: [],
  useKeyboardShortcuts: vi.fn(),
  checkShortcutBinding: vi.fn(),
  chordFromKeyboardEvent: vi.fn(),
  isRebindableShortcut: vi.fn(() => false),
  withShortcutBindings: vi.fn((docs: unknown) => docs),
}));

vi.mock('@/features/settings/components/SettingsModalProvider', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSettingsModal: () => ({ openSettings: vi.fn() }),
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
  const projectState = {
    projects: [],
    activeProjectId: null,
    setActiveProject: vi.fn(),
    updateProject: vi.fn(),
    removeProject: vi.fn(),
    setProjects: vi.fn(),
  };
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useManagedCloudProjects: () => ({ projects: [], isReady: true }),
    useProjectStore: (selector: (value: typeof projectState) => unknown) => selector(projectState),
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
  const actual = await importOriginal<ScanModule3>();
  return { ...actual, Sidebar: () => null };
});
vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<ScanModule4>();
  return {
    ...actual,
    LocalByokHandoffDialog: () => null,
    UsageWarningBanner: () => null,
  };
});

vi.mock('../../components/dialogs/GlobalSearchDialog', () => ({ GlobalSearchDialog: () => null }));
vi.mock('../../components/dialogs/KeyboardShortcutsDialog', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  KeyboardShortcutsDialog: () => null,
}));
vi.mock('../../components/dialogs/CreateProjectDialog', () => ({
  CreateProjectDialog: () => null,
}));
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
  ...(await importOriginal<ScanModule5>()),
  ConversationTitleMenu: (props: { onRename: (title: string) => unknown }) => {
    mocks.renameFromMenu = props.onRename;
    return null;
  },
}));
vi.mock('../../components/approvals/ApprovalInbox', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ApprovalInbox: () => null,
}));
vi.mock('../../components/work-session/WorkSessionPanel', () => ({
  hasWorkSession: () => false,
  WorkSessionPanel: () => null,
  WorkSessionToggleButton: () => null,
}));
vi.mock('../../components/artifacts/ArtifactsPanel', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ArtifactsPanel: () => null,
  ArtifactsToggleButton: () => null,
}));
vi.mock('../../components/research/ResearchPanel', async (importOriginal) => ({
  ...(await importOriginal()),
  ResearchPanel: ({ children }: { children?: ReactNode }) => <>{children}</>,
  ResearchToggleButton: () => null,
}));
vi.mock('@shared/components/agi/SidebarWordmark', () => ({ SidebarWordmark: () => null }));

import WebChatPage from '../WebChatPage';

const workspaceFixture = createWebChatWorkspaceFixture();
import { useChatStore } from '@shared/stores/web-chat-store';

type StudySessionHookModule =
  typeof import('@/features/study/hooks/use-conversation-study-session');

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

const LOCAL_MODEL_ID = 'local:ollama/qwen2.5:1.5b';

function seedFirstTurn(options: {
  title: string;
  isTemporary?: boolean;
  answeredOnDevice?: boolean;
  streaming?: boolean;
}): void {
  useChatStore.getState().reset();
  useChatStore.getState().setConversations([
    {
      id: CONVERSATION_ID,
      title: options.title,
      createdAt: '2026-08-15T00:00:00.000Z',
      updatedAt: '2026-08-15T00:00:00.000Z',
      ...(options.isTemporary ? { isTemporary: true } : {}),
    },
  ]);
  useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
    {
      id: '00000000-0000-4000-8000-0000000008a1',
      role: 'user',
      content: FIRST_USER_PROMPT,
      createdAt: '2026-08-15T00:00:01.000Z',
    },
    {
      id: '00000000-0000-4000-8000-0000000008a2',
      role: 'assistant',
      content: 'Sure.',
      createdAt: '2026-08-15T00:00:02.000Z',
      ...(options.streaming ? { isStreaming: true } : {}),
      ...(options.answeredOnDevice
        ? { model: LOCAL_MODEL_ID, metadata: { privacyMode: 'local' as const } }
        : {}),
    },
  ]);
}

function conversationRequests(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls
    .map(([input]) => String(input))
    .filter((url) => url.includes(`/api/chat/conversations/${CONVERSATION_ID}`));
}

function isTitleRead(input: RequestInfo | URL): boolean {
  return String(input).includes(`/api/chat/conversations/${CONVERSATION_ID}?`);
}

function conversationTitleReads(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return conversationRequests(fetchMock).filter(isTitleRead);
}

function storeTitle(): string | undefined {
  return useChatStore.getState().conversations.find((c) => c.id === CONVERSATION_ID)?.title;
}

describe('WebChatPage auto-title (WEB-85)', () => {
  beforeEach(() => {
    mocks.temporaryConversation = false;
    mocks.updateConversation.mockClear();
    mocks.renameFromMenu = null;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('adopts the server title instead of writing its own truncation', async () => {
    seedFirstTurn({ title: 'New Chat' });
    const fetchMock = vi.fn(async () =>
      jsonResponse({ conversation: { id: CONVERSATION_ID, title: GENERATED_TITLE } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() => expect(storeTitle()).toBe(GENERATED_TITLE));
    expect(conversationTitleReads(fetchMock).length).toBeGreaterThan(0);
    expect(mocks.updateConversation).not.toHaveBeenCalledWith(
      CONVERSATION_ID,
      expect.objectContaining({ title: expect.anything() }),
    );
  });

  it('lets the background LLM title replace the stage-1 truncation it first read', async () => {
    seedFirstTurn({ title: 'Image generation' });
    let reads = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (!isTitleRead(input)) return jsonResponse({});
      reads += 1;
      return jsonResponse({
        conversation: {
          id: CONVERSATION_ID,
          title: reads === 1 ? STAGE_ONE_TITLE : GENERATED_TITLE,
        },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() => expect(storeTitle()).toBe(STAGE_ONE_TITLE));
    await waitFor(() => expect(storeTitle()).toBe(GENERATED_TITLE), { timeout: 6000 });
    expect(mocks.updateConversation).not.toHaveBeenCalledWith(
      CONVERSATION_ID,
      expect.objectContaining({ title: expect.anything() }),
    );
  }, 15000);

  it('keeps an accepted rename when an older title read settles afterwards', async () => {
    seedFirstTurn({ title: 'Image generation' });
    const MANUAL_TITLE = 'Quarterly launch plan';
    let releaseSecondRead: (response: Response) => void = () => undefined;
    let reads = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (!isTitleRead(input)) {
        return jsonResponse({});
      }
      reads += 1;
      if (reads === 1) {
        return jsonResponse({ conversation: { id: CONVERSATION_ID, title: STAGE_ONE_TITLE } });
      }
      return new Promise<Response>((resolve) => {
        releaseSecondRead = resolve;
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() => expect(storeTitle()).toBe(STAGE_ONE_TITLE));
    await waitFor(() => expect(reads).toBe(2), { timeout: 6000 });
    await waitFor(() => expect(mocks.renameFromMenu).not.toBeNull());
    await mocks.renameFromMenu?.(MANUAL_TITLE);
    useChatStore.getState().updateConversation(CONVERSATION_ID, { title: MANUAL_TITLE });
    releaseSecondRead(
      jsonResponse({ conversation: { id: CONVERSATION_ID, title: GENERATED_TITLE } }),
    );
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(storeTitle()).toBe(MANUAL_TITLE);
  }, 15000);

  it('sends its fallback title only over the placeholder it started from', async () => {
    seedFirstTurn({ title: 'Image generation' });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) =>
      isTitleRead(input) ? new Response('{}', { status: 503 }) : jsonResponse({}),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() => expect(mocks.updateConversation).toHaveBeenCalledTimes(1), {
      timeout: 8000,
    });
    expect(mocks.updateConversation).toHaveBeenCalledWith(CONVERSATION_ID, {
      title: CLIENT_TRUNCATION,
      expectedTitle: 'Image generation',
    });
  }, 20000);

  it('does not send its fallback title over a rename made while every read failed', async () => {
    seedFirstTurn({ title: 'Image generation' });
    const MANUAL_TITLE = 'Quarterly launch plan';
    const fetchMock = vi.fn(async (input: RequestInfo | URL) =>
      isTitleRead(input) ? new Response('{}', { status: 503 }) : jsonResponse({}),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() => expect(conversationTitleReads(fetchMock)).toHaveLength(1), {
      timeout: 6000,
    });
    await waitFor(() => expect(mocks.renameFromMenu).not.toBeNull());
    await mocks.renameFromMenu?.(MANUAL_TITLE);
    await waitFor(() => expect(conversationTitleReads(fetchMock)).toHaveLength(3), {
      timeout: 8000,
    });
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(mocks.updateConversation).toHaveBeenCalledTimes(1);
    expect(mocks.updateConversation).toHaveBeenCalledWith(CONVERSATION_ID, {
      title: MANUAL_TITLE,
    });
  }, 20000);

  it('reads the title while the first answer is still streaming, as soon as the server writes it', async () => {
    seedFirstTurn({ title: 'New Chat', streaming: true });
    const fetchMock = vi.fn(async () =>
      jsonResponse({ conversation: { id: CONVERSATION_ID, title: GENERATED_TITLE } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() => expect(storeTitle()).toBe(GENERATED_TITLE));
    expect(
      useChatStore.getState().messagesByConversation[CONVERSATION_ID]?.at(-1)?.isStreaming,
    ).toBe(true);
  });

  it('keeps a temporary chat title on this device and never writes it to the server', async () => {
    seedFirstTurn({ title: 'New Chat', isTemporary: true });
    const fetchMock = vi.fn(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() => expect(storeTitle()).toBe(CLIENT_TRUNCATION));
    expect(mocks.updateConversation).not.toHaveBeenCalled();
    expect(conversationTitleReads(fetchMock)).toEqual([]);
  });

  it('keeps the title of a saved chat answered on this device off the server', async () => {
    seedFirstTurn({ title: 'New Chat', answeredOnDevice: true });
    const fetchMock = vi.fn(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() => expect(storeTitle()).toBe(CLIENT_TRUNCATION));
    expect(mocks.updateConversation).not.toHaveBeenCalled();
    expect(conversationRequests(fetchMock)).toEqual([]);
  });
});
