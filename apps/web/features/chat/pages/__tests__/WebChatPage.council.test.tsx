import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type ScanModule3 = typeof import('@agiworkforce/ui');
type ScanModule4 = typeof import('@agiworkforce/unified-chat');
type ScanModule5 = typeof import('../../components/ConversationTitleMenu');

const QUESTION = 'Should we move the invoices to one ledger?';
const mockPathname = vi.hoisted(() => ({ current: '/chat' }));
const councilMocks = vi.hoisted(() => ({
  createConversation: vi.fn(),
  refreshOpenConversation: vi.fn(async () => true),
  sendMessage: vi.fn(async () => true),
}));
const mockRouter = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => mockPathname.current,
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

vi.mock('@/lib/identity/token', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getIdentityToken: async () => 'fixture-token',
}));
type SonnerModule = typeof import('sonner');
const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', async (importOriginal) => {
  const actual = await importOriginal<SonnerModule>();
  return { ...actual, toast: Object.assign(vi.fn(), actual.toast, { error: toastError }) };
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
      createConversation: councilMocks.createConversation,
      loadConversation: vi.fn(),
      refreshOpenConversation: councilMocks.refreshOpenConversation,
      deleteConversation: vi.fn(),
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
  useManagedUsageSummary: () => ({ usage: null, refresh: vi.fn(async () => undefined) }),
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
  ChatComposerNew: ({
    onSend,
    onStop,
    isGenerating,
    councilAtWork,
    unsettledCouncils,
    councilBlockedReason,
  }: {
    onSend: (content: string, files: undefined, skill: undefined, meta: object) => unknown;
    onStop: () => void;
    isGenerating: boolean;
    councilAtWork: string | null;
    unsettledCouncils: readonly string[];
    councilBlockedReason?: string | null;
  }) => (
    <div
      data-testid="chat-composer"
      data-generating={String(isGenerating)}
      data-at-work={String(councilAtWork)}
      data-unsettled={unsettledCouncils.join(' ')}
      data-council={String(councilBlockedReason)}
    >
      <button
        type="button"
        onClick={() => onSend(QUESTION, undefined, undefined, { council: { config: null } })}
      >
        Ask the council
      </button>
      <button type="button" onClick={onStop}>
        Stop reply
      </button>
    </div>
  ),
  SEND_GUARD_BLOCKED: 'fixture-send-guard-blocked',
}));
vi.mock('../../components/messages/ChatMessageList', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ChatMessageList: ({ messages }: { messages: Message[] }) => (
    <ol data-testid="message-list">
      {messages.map((message) => (
        <li key={message.id}>
          {`${message.role}: ${message.content} [${message.metadata?.council?.status ?? ''}]`}
        </li>
      ))}
    </ol>
  ),
}));
vi.mock('../../components/GreetingBanner/GreetingBanner', () => ({
  GreetingBanner: () => <div data-testid="greeting" />,
}));
vi.mock('../../components/NewChat/NewChatConnectorSuggestions', () => ({
  NewChatConnectorSuggestions: ({ show }: { show: boolean }) =>
    show ? <div data-testid="connector-suggestions" /> : null,
}));
vi.mock('../../components/ChatStreamRuntimeProvider', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useChatStreamRuntime: () => ({
    sendMessage: councilMocks.sendMessage,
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
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import { resetCouncilRuns } from '@/features/council/stores/council-run-store';
import {
  CONVERSATION_ID,
  runFixture,
  settledRun,
} from '@/features/council/__tests__/council-fixtures';
import { councilReferenceFrom } from '@/features/council/lib/council-reference';

const workspaceFixture = createWebChatWorkspaceFixture();
const RUNS = '/api/council/runs';

type Reply = { status: number; body: unknown };
let started: Record<string, unknown>[] = [];
let acted: Record<string, unknown>[] = [];
let startReply: (request: Record<string, unknown>) => Reply;
let pollReply: () => Reply;

function council(url: string, init: RequestInit | undefined): Reply {
  if (init?.method !== 'POST') return pollReply();
  const request = JSON.parse(String(init.body)) as Record<string, unknown>;
  if (url.endsWith('/actions')) {
    acted.push(request);
    return { status: 200, body: { run: settledRun({ outcome: 'cancelled', answer: null }) } };
  }
  started.push(request);
  return startReply(request);
}

const accepted = (request: Record<string, unknown>): Reply => ({
  status: 200,
  body: {
    run: runFixture({ messageId: String(request['assistantMessageId']) }),
    userMessageId: request['userMessageId'],
    assistantMessageId: request['assistantMessageId'],
  },
});

const conversation = {
  id: CONVERSATION_ID,
  title: 'New chat',
  createdAt: '2026-12-26T10:00:00.000Z',
  updatedAt: '2026-12-26T10:00:00.000Z',
};

const rows = () => useChatStore.getState().messagesByConversation[CONVERSATION_ID] ?? [];

describe('WebChatPage council', () => {
  beforeEach(() => {
    mockPathname.current = '/chat';
    started = [];
    acted = [];
    toastError.mockClear();
    startReply = accepted;
    // The page is signed in, which it looks up again whenever the connection returns.
    document.cookie = '__client_uat=1700000000';
    pollReply = () => ({ status: 200, body: { changed: false, revision: 7 } });
    useChatStore.getState().reset();
    councilMocks.createConversation.mockImplementation(async () => {
      useChatStore.getState().addConversation(conversation as never);
      return conversation;
    });
    councilMocks.refreshOpenConversation.mockResolvedValue(true);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const reply = url.includes(RUNS) ? council(url, init) : { status: 200, body: {} };
        return new Response(JSON.stringify(reply.body), { status: reply.status });
      }),
    );
  });

  afterEach(() => {
    resetCouncilRuns();
    vi.unstubAllGlobals();
    document.cookie = '__client_uat=; max-age=0';
    window.history.replaceState(null, '', '/');
  });

  it('starts a council from a new chat outside the chat stream', async () => {
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    const composer = await screen.findByTestId('chat-composer');
    expect(composer).toHaveAttribute('data-council', 'null');
    fireEvent.click(screen.getByRole('button', { name: 'Ask the council' }));

    await waitFor(() => expect(started).toHaveLength(1));
    expect(started[0]).toMatchObject({ conversationId: CONVERSATION_ID, objective: QUESTION });
    expect(councilMocks.createConversation).toHaveBeenCalledTimes(1);
    expect(councilMocks.sendMessage).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId('message-list')).toHaveTextContent('[running]'));
    expect(rows().map(({ id }) => id)).toEqual([
      started[0]!['userMessageId'],
      started[0]!['assistantMessageId'],
    ]);
    expect(screen.getByTestId('chat-composer')).toHaveAttribute('data-generating', 'true');
  });

  it('gives the text and the armed Council back when the start is refused', async () => {
    startReply = () => ({
      status: 402,
      body: { error: { message: 'Your week is almost used up.' } },
    });
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    fireEvent.click(await screen.findByRole('button', { name: 'Ask the council' }));

    await waitFor(() =>
      expect(useChatStore.getState().getDraftContent(CONVERSATION_ID)).toBe(QUESTION),
    );
    expect(rows()).toHaveLength(0);
    expect(useChatStore.getState().getComposerToggles(CONVERSATION_ID).councilEnabled).toBe(true);
    expect(toastError).toHaveBeenCalledWith('Your week is almost used up.');
  });

  it('keeps the question while no answer comes, and gives it back when it is refused later', async () => {
    startReply = () => ({ status: 503, body: {} });
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    fireEvent.click(await screen.findByRole('button', { name: 'Ask the council' }));
    await waitFor(() => expect(started).toHaveLength(1));
    await act(async () => {});
    expect(rows().map(({ id }) => id)).toEqual([
      started[0]!['userMessageId'],
      started[0]!['assistantMessageId'],
    ]);
    expect(toastError).not.toHaveBeenCalled();
    expect(screen.getByTestId('chat-composer')).toHaveAttribute('data-generating', 'true');

    startReply = () => ({ status: 402, body: { error: { message: 'Your week is used up.' } } });
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() =>
      expect(useChatStore.getState().getDraftContent(CONVERSATION_ID)).toBe(QUESTION),
    );
    expect(started[1]!['requestId']).toBe(started[0]!['requestId']);
    expect(rows()).toHaveLength(0);
    expect(useChatStore.getState().getComposerToggles(CONVERSATION_ID).councilEnabled).toBe(true);
    expect(toastError).toHaveBeenCalledWith('Your week is used up.');
  });

  it('gives up in the end with the last reason, and asks for the same council when it is sent again', async () => {
    const reason = 'Council is switched off while we look into a problem.';
    startReply = () => ({
      status: 503,
      body: { error: { code: 'council_turned_off', message: reason } },
    });
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    fireEvent.click(await screen.findByRole('button', { name: 'Ask the council' }));
    for (let tries = 1; tries <= 8; tries += 1) {
      await waitFor(() => expect(started).toHaveLength(tries));
      await act(async () => void window.dispatchEvent(new Event('online')));
    }
    await waitFor(() =>
      expect(useChatStore.getState().getDraftContent(CONVERSATION_ID)).toBe(QUESTION),
    );
    expect(rows()).toHaveLength(0);
    expect(useChatStore.getState().getComposerToggles(CONVERSATION_ID).councilEnabled).toBe(true);
    expect(toastError).toHaveBeenCalledWith('chat:council.composer.unanswered', {
      description: reason,
    });

    startReply = accepted;
    fireEvent.click(await screen.findByRole('button', { name: 'Ask the council' }));
    await waitFor(() => expect(started).toHaveLength(9));
    expect(new Set(started.map((request) => request['requestId'])).size).toBe(1);
  });

  it('puts nothing back for a council that was stopped before it began', async () => {
    startReply = () => ({ status: 503, body: {} });
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    fireEvent.click(await screen.findByRole('button', { name: 'Ask the council' }));
    await waitFor(() => expect(started).toHaveLength(1));
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Stop reply' }));

    startReply = () => ({
      status: 404,
      body: { error: { code: 'council_not_started', message: 'It never started.' } },
    });
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(rows()).toHaveLength(0));
    expect(started[1]).toMatchObject({ onlyIfStarted: true });
    await act(async () => {});
    expect(useChatStore.getState().getDraftContent(CONVERSATION_ID)).toBe('');
    expect(useChatStore.getState().getComposerToggles(CONVERSATION_ID).councilEnabled).toBeFalsy();
    expect(toastError).not.toHaveBeenCalled();
  });

  function openRunningChat() {
    mockPathname.current = `/chat/${CONVERSATION_ID}`;
    const run = runFixture();
    act(() => {
      const chat = useChatStore.getState();
      chat.addConversation(conversation as never);
      chat.setActiveConversation(CONVERSATION_ID);
      chat.setMessages(
        [
          { id: 'q', role: 'user', content: QUESTION, createdAt: run.createdAt },
          {
            id: run.messageId!,
            role: 'assistant',
            content: '',
            createdAt: run.createdAt,
            metadata: { council: councilReferenceFrom(run) },
          },
        ],
        CONVERSATION_ID,
      );
    });
  }

  it('follows a council that was running before the page was loaded, to its answer', async () => {
    pollReply = () => ({ status: 200, body: { changed: true, run: runFixture() } });
    openRunningChat();
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() =>
      expect(screen.getByTestId('chat-composer')).toHaveAttribute('data-generating', 'true'),
    );
    expect(councilMocks.sendMessage).not.toHaveBeenCalled();

    councilMocks.refreshOpenConversation.mockClear();
    pollReply = () => ({ status: 200, body: { changed: true, run: settledRun() } });
    await waitFor(
      () => expect(screen.getByTestId('message-list')).toHaveTextContent('[completed]'),
      { timeout: 4_000 },
    );
    expect(screen.getByTestId('message-list')).toHaveTextContent(settledRun().answer!);
    expect(screen.getByTestId('chat-composer')).toHaveAttribute('data-generating', 'false');
    expect(councilMocks.refreshOpenConversation).toHaveBeenCalledWith(CONVERSATION_ID);
  });

  it('tells the composer which council still has to answer, though the composer is free', async () => {
    const hold = { reason: 'plan_approval', message: '', detail: null } as const;
    pollReply = () => ({ status: 200, body: { changed: true, run: runFixture({ hold }) } });
    openRunningChat();
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(screen.getByTestId('message-list')).toHaveTextContent('[paused]'));
    const composer = screen.getByTestId('chat-composer');
    expect(composer).toHaveAttribute('data-generating', 'false');
    expect(composer).toHaveAttribute('data-at-work', 'null');
    expect(composer).toHaveAttribute('data-unsettled', runFixture().messageId!);
  });

  it('asks before the composer stops a council, then stops it', async () => {
    pollReply = () => ({ status: 200, body: { changed: true, run: runFixture() } });
    openRunningChat();
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() =>
      expect(screen.getByTestId('chat-composer')).toHaveAttribute('data-generating', 'true'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Stop reply' }));
    const question = await screen.findByRole('alertdialog');
    expect(acted).toHaveLength(0);
    fireEvent.click(within(question).getByRole('button', { name: 'council.stop.confirm' }));
    await waitFor(() => expect(acted).toEqual([{ action: 'cancel' }]));
    await waitFor(() =>
      expect(screen.getByTestId('chat-composer')).toHaveAttribute('data-generating', 'false'),
    );
  });
});
