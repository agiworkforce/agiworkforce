import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type SonnerModule = typeof import('sonner');
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type ScanModule3 = typeof import('@agiworkforce/ui');
type ScanModule4 = typeof import('@agiworkforce/unified-chat');
type ScanModule5 = typeof import('../../components/ConversationTitleMenu');

const mocks = vi.hoisted(() => ({
  chatId: '00000000-0000-4000-8000-000000000902' as string | undefined,
  root: '/chat',
  loadError: '',
  router: { replace: vi.fn(), push: vi.fn(), back: vi.fn() },
  toastError: vi.fn(),
  updateConversation: vi.fn(async () => true),
  loadConversation: vi.fn(async () => true),
  refreshOpenConversation: vi.fn(async () => true),
}));

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000902';
const OTHER_ID = '00000000-0000-4000-8000-000000000903';

vi.mock('sonner', async (importOriginal) => {
  const actual = await importOriginal<SonnerModule>();
  return { ...actual, toast: Object.assign(vi.fn(), actual.toast, { error: mocks.toastError }) };
});

vi.mock('next/navigation', () => ({
  useRouter: () => mocks.router,
  useParams: () => (mocks.chatId ? { sessionId: mocks.chatId } : {}),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => (mocks.chatId ? `${mocks.root}/${mocks.chatId}` : mocks.root),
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

vi.mock('@/lib/hooks/useConversations', async (importOriginal) => {
  const { useChatStore } = await import('@shared/stores/web-chat-store');
  const setActiveConversation = (id: string | null) =>
    useChatStore.getState().setActiveConversation(id);
  const getConversationLoadError = () => mocks.loadError;
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useConversations: () => ({
      conversations: useChatStore((state) => state.conversations),
      isLoading: false,
      createConversation: vi.fn(),
      loadConversation: mocks.loadConversation,
      getConversationLoadError,
      refreshOpenConversation: mocks.refreshOpenConversation,
      deleteConversation: vi.fn(),
      updateConversation: mocks.updateConversation,
      setActiveConversation,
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
  ConversationTitleMenu: () => null,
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
import { useChatStore } from '@shared/stores/web-chat-store';
import { CONVERSATION_NOT_FOUND_MESSAGE } from '@/lib/conversation-load-error';

const workspaceFixture = createWebChatWorkspaceFixture();
const LOAD_FAILED = "Couldn't load this conversation. Check your connection and try again.";

function openAnotherChat(): void {
  useChatStore.getState().reset();
  useChatStore.getState().setActiveConversationWithMessages(OTHER_ID, [
    {
      id: '00000000-0000-4000-8000-0000000009c1',
      role: 'user',
      content: 'An earlier chat',
      createdAt: '2026-11-27T00:00:01.000Z',
    },
  ]);
}

describe('WebChatPage when a chat cannot be loaded', () => {
  beforeEach(() => {
    mocks.chatId = CONVERSATION_ID;
    mocks.root = '/chat';
    mocks.loadError = LOAD_FAILED;
    mocks.loadConversation.mockReset().mockResolvedValue(false);
    mocks.router.replace.mockReset();
    mocks.toastError.mockClear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
    openAnotherChat();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("stays on the chat's address and opens it when Try again is pressed", async () => {
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    const retry = await screen.findByRole('button', { name: 'boundary.tryAgain' });
    await act(async () => undefined);
    expect(mocks.router.replace).not.toHaveBeenCalled();
    expect(mocks.loadConversation).toHaveBeenCalledTimes(1);

    mocks.loadConversation.mockImplementation(async () => {
      useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
        {
          id: '00000000-0000-4000-8000-0000000009d1',
          role: 'user',
          content: 'The chat that failed',
          createdAt: '2026-11-27T00:00:01.000Z',
        },
      ]);
      return true;
    });
    fireEvent.click(retry);

    expect(await screen.findByTestId('message-list')).toBeTruthy();
    expect(mocks.loadConversation).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: 'boundary.tryAgain' })).toBeNull();
  });

  it('leads back to the window it is in, not to the whole app from Quick Ask', async () => {
    const page = render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    const back = () => screen.findByRole('link', { name: 'chatFailure.backToChat' });
    expect(await back()).toHaveAttribute('href', '/chat');
    page.unmount();

    mocks.root = '/quick-ask';
    openAnotherChat();
    render(<WebChatPage compact />, { wrapper: workspaceFixture.wrapper });
    expect(await back()).toHaveAttribute('href', '/quick-ask');
  });

  it('asks again when the person comes back to the chat', async () => {
    const page = render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await screen.findByRole('button', { name: 'boundary.tryAgain' });

    mocks.chatId = undefined;
    page.rerender(<WebChatPage />);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'boundary.tryAgain' })).toBeNull(),
    );

    mocks.chatId = CONVERSATION_ID;
    page.rerender(<WebChatPage />);
    await waitFor(() => expect(mocks.loadConversation).toHaveBeenCalledTimes(2));
  });

  it('leaves the next chat alone when the one before it fails late', async () => {
    let failLate: (ok: boolean) => void = () => undefined;
    mocks.loadConversation.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          failLate = resolve;
        }),
    );
    const page = render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(mocks.loadConversation).toHaveBeenCalledTimes(1));

    mocks.chatId = OTHER_ID;
    page.rerender(<WebChatPage />);
    expect(await screen.findByTestId('message-list')).toBeTruthy();
    await act(async () => failLate(false));

    expect(screen.getByTestId('message-list')).toBeTruthy();
    expect(useChatStore.getState().activeConversationId).toBe(OTHER_ID);
    expect(mocks.router.replace).not.toHaveBeenCalled();
  });

  it('leaves the address of a chat that is gone', async () => {
    mocks.loadError = CONVERSATION_NOT_FOUND_MESSAGE;
    mocks.router.replace.mockImplementation(() => {
      mocks.chatId = undefined;
    });
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() => expect(mocks.router.replace).toHaveBeenCalledWith('/chat'));
    expect(mocks.toastError.mock.calls[0]![0]).toBe(CONVERSATION_NOT_FOUND_MESSAGE);
    expect(screen.queryByRole('button', { name: 'boundary.tryAgain' })).toBeNull();
  });
});
