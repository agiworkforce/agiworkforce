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
  updateConversation: vi.fn(async () => true),
  loadConversation: vi.fn(async () => true),
  refreshOpenConversation: vi.fn(async () => true),
}));

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000902';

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

vi.mock('@/lib/hooks/useConversations', async (importOriginal) => {
  const { useChatStore } = await import('@shared/stores/web-chat-store');
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useConversations: () => ({
      conversations: useChatStore((state) => state.conversations),
      isLoading: false,
      createConversation: vi.fn(),
      loadConversation: mocks.loadConversation,
      refreshOpenConversation: mocks.refreshOpenConversation,
      deleteConversation: vi.fn(),
      updateConversation: mocks.updateConversation,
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

import WebChatPage from '../WebChatPage';

const workspaceFixture = createWebChatWorkspaceFixture();
import { useChatStore } from '@shared/stores/web-chat-store';
import { TRANSCRIPT_REREAD_EVENT, TURN_MAY_RUN_EVENT } from '@/lib/hooks/inFlightTurnRecovery';
import {
  __resetComposerDraftStorageForTests,
  writePersistedDraft,
} from '../../components/Composer/composer-draft-storage';
import { __resetSavedCopiesForTests, noteMessageHeld } from '../../lib/cached-transcript';
import {
  __resetUnsentQuestionsForTests,
  keepUnsentQuestion,
  takeUnsentQuestions,
} from '../../lib/unsent-questions';

function cacheConversation(): void {
  useChatStore.getState().reset();
  useChatStore.getState().setConversations([
    {
      id: CONVERSATION_ID,
      title: 'Morning brief',
      createdAt: '2026-11-27T00:00:00.000Z',
      updatedAt: '2026-11-27T00:00:00.000Z',
    },
  ]);
  useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
    {
      id: '00000000-0000-4000-8000-0000000009b1',
      role: 'user',
      content: 'Summarize my day',
      createdAt: '2026-11-27T00:00:01.000Z',
    },
    {
      id: '00000000-0000-4000-8000-0000000009b2',
      role: 'assistant',
      content: 'First run.',
      createdAt: '2026-11-27T00:00:02.000Z',
    },
  ]);
}

function cacheConversationWithoutOpeningIt(): void {
  cacheConversation();
  useChatStore.getState().setActiveConversation(null);
}

describe('WebChatPage opening a chat it already holds', () => {
  beforeEach(() => {
    mocks.loadConversation.mockClear();
    mocks.refreshOpenConversation.mockClear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the cached transcript at once and reads the chat again for turns added elsewhere', async () => {
    cacheConversationWithoutOpeningIt();

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() =>
      expect(mocks.refreshOpenConversation).toHaveBeenCalledWith(CONVERSATION_ID),
    );
    expect(useChatStore.getState().activeConversationId).toBe(CONVERSATION_ID);
    expect(mocks.loadConversation).not.toHaveBeenCalled();
  });

  it('reads the chat again when it is still the active one from the last visit', async () => {
    cacheConversation();
    expect(useChatStore.getState().activeConversationId).toBe(CONVERSATION_ID);

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() =>
      expect(mocks.refreshOpenConversation).toHaveBeenCalledWith(CONVERSATION_ID),
    );
    expect(mocks.refreshOpenConversation).toHaveBeenCalledTimes(1);
    expect(mocks.loadConversation).not.toHaveBeenCalled();
  });

  it('reads it again at every return to the tab, once for each', async () => {
    cacheConversation();
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(mocks.refreshOpenConversation).toHaveBeenCalledTimes(1));
    const clock = vi.spyOn(Date, 'now');
    const comeBack = (at: number) => {
      clock.mockReturnValue(at);
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const start = Date.parse('2026-12-26T10:00:00.000Z');

    comeBack(start);
    expect(mocks.refreshOpenConversation).toHaveBeenCalledTimes(2);
    comeBack(start + 5_000);
    expect(mocks.refreshOpenConversation).toHaveBeenCalledTimes(3);
    clock.mockRestore();
  });

  it('says so once it was read, for a turn of another tab to be followed', async () => {
    const read = vi.fn();
    window.addEventListener(TRANSCRIPT_REREAD_EVENT, read);
    cacheConversation();
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(read).toHaveBeenCalled());
    expect((read.mock.calls[0]?.[0] as CustomEvent).detail).toEqual({
      conversationId: CONVERSATION_ID,
    });
    window.removeEventListener(TRANSCRIPT_REREAD_EVENT, read);
  });

  it('gives back the words an earlier load of the page sent and the server never got', async () => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    __resetComposerDraftStorageForTests();
    __resetUnsentQuestionsForTests();
    __resetSavedCopiesForTests();
    const lost = '00000000-0000-4000-8000-0000000009c1';
    const arrived = '00000000-0000-4000-8000-0000000009c2';
    keepUnsentQuestion(CONVERSATION_ID, { id: lost, text: 'lost send?' });
    keepUnsentQuestion(CONVERSATION_ID, { id: arrived, text: 'only its reply was lost' });
    __resetUnsentQuestionsForTests();
    __resetComposerDraftStorageForTests();
    cacheConversation();
    mocks.refreshOpenConversation.mockImplementationOnce(async () => {
      noteMessageHeld(arrived);
      return true;
    });
    const mayRun = vi.fn();
    window.addEventListener(TURN_MAY_RUN_EVENT, mayRun);

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() =>
      expect(useChatStore.getState().getDraftContent(CONVERSATION_ID)).toBe('lost send?'),
    );
    expect(mayRun).toHaveBeenCalledOnce();
    expect((mayRun.mock.calls[0]?.[0] as CustomEvent).detail).toEqual({
      conversationId: CONVERSATION_ID,
    });
    window.removeEventListener(TURN_MAY_RUN_EVENT, mayRun);
  });

  it('shows them as waiting when the message box has other words, and keeps them stored', async () => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    __resetComposerDraftStorageForTests();
    __resetUnsentQuestionsForTests();
    __resetSavedCopiesForTests();
    const nextLoad = () => {
      __resetUnsentQuestionsForTests();
      __resetComposerDraftStorageForTests();
    };
    writePersistedDraft(CONVERSATION_ID, 'next words');
    keepUnsentQuestion(CONVERSATION_ID, { id: crypto.randomUUID(), text: 'refused words' });
    nextLoad();
    cacheConversation();

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() =>
      expect(useChatStore.getState().deferredUnsentDraftsByConversation).toEqual({
        [CONVERSATION_ID]: 'refused words',
      }),
    );
    nextLoad();
    expect(takeUnsentQuestions(CONVERSATION_ID, () => false)).toMatchObject([
      { text: 'refused words' },
    ]);
  });
});
