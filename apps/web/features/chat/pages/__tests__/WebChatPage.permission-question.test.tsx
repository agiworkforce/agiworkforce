import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import type { ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type ScanModule3 = typeof import('@agiworkforce/ui');
type ScanModule4 = typeof import('@agiworkforce/unified-chat');
type ScanModule5 = typeof import('../../components/ConversationTitleMenu');

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000931';
const ANSWER_ID = '00000000-0000-4000-8000-0000000009c2';
const resolveToolApproval = vi.hoisted(() => vi.fn(async () => undefined));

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
      loadConversation: vi.fn(),
      refreshOpenConversation: vi.fn(async () => undefined),
      deleteConversation: vi.fn(),
      updateConversation: vi.fn(async () => true),
      setActiveConversation: vi.fn(),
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
  ChatComposerNew: ({
    question,
    awaitingApproval,
  }: {
    question?: ReactNode;
    awaitingApproval?: boolean;
  }) => (
    <div data-testid="chat-composer" data-holds-queue={String(awaitingApproval)}>
      {question ?? 'the message box'}
    </div>
  ),
  SEND_GUARD_BLOCKED: 'fixture-send-guard-blocked',
}));
vi.mock('../../components/messages/ChatMessageList', async (importOriginal) => {
  const { useApprovalDock } = await import('../../components/approvals/ApprovalDock');
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    ChatMessageList: () => (
      <div data-testid="message-list">
        {useApprovalDock()?.holds('00000000-0000-4000-8000-0000000009c2', 'call_1')
          ? 'asked at the message box'
          : 'nothing asked'}
      </div>
    ),
  };
});
vi.mock('../../components/GreetingBanner/GreetingBanner', () => ({
  GreetingBanner: () => null,
}));
vi.mock('../../components/ChatStreamRuntimeProvider', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useChatStreamRuntime: () => ({
    sendMessage: vi.fn(),
    stopGeneration: vi.fn(),
    continueGeneration: vi.fn(),
    resolveToolApproval,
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
  return {
    ...actual,
    Sidebar: ({ sessions }: { sessions: readonly { title: string; needsYou?: boolean }[] }) => (
      <ul data-testid="rail">
        {sessions.map(({ title, needsYou }) => (
          <li key={title}>{needsYou ? `${title}, needs you` : title}</li>
        ))}
      </ul>
    ),
  };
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

const workspaceFixture = createWebChatWorkspaceFixture();
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import { APPROVAL_SETTLE_MS } from '../../components/approvals/DockedApproval';

type Tool = NonNullable<NonNullable<Message['metadata']>['tools']>[number];

function open(tool: Partial<Tool>, after: Message[] = [], needsYou = false): void {
  useChatStore.getState().reset();
  useChatStore.getState().setConversations([
    {
      id: CONVERSATION_ID,
      title: 'Round the prices',
      createdAt: '2026-12-26T10:00:00.000Z',
      updatedAt: '2026-12-26T10:01:00.000Z',
      ...(needsYou ? { needsYou } : {}),
    },
  ]);
  useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
    {
      id: '00000000-0000-4000-8000-0000000009c1',
      role: 'user',
      content: 'Tell Lena.',
      createdAt: '2026-12-26T10:00:00.000Z',
    },
    {
      id: ANSWER_ID,
      role: 'assistant',
      content: 'I would like to tell her.',
      createdAt: '2026-12-26T10:00:01.000Z',
      metadata: {
        cloudAgentRun: { runId: '55555555-5555-4555-8555-555555555555' },
        tools: [
          {
            id: 'call_1',
            toolCallId: 'call_1',
            name: 'mcp__gmail__send_email',
            status: 'awaiting_approval',
            requiresApproval: true,
            parameters: { to: 'lena@example.com' },
            approvalReview: { riskTier: 'medium', destructive: false, scopes: ['once'] },
            ...tool,
          },
        ],
      } as Message['metadata'],
    },
    ...after,
  ]);
}

describe('a permission question in the chat page', () => {
  beforeEach(() => {
    resolveToolApproval.mockClear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('is asked where the message box is, tells the transcript so, and answers that call', async () => {
    open({});
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    const place = screen.getByTestId('chat-composer');
    expect(place).toHaveTextContent('Send Email in Gmail?');
    expect(place).toHaveTextContent('lena@example.com');
    expect(screen.getByTestId('message-list')).toHaveTextContent('asked at the message box');

    await act(() => new Promise((resolve) => setTimeout(resolve, APPROVAL_SETTLE_MS)));
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    expect(resolveToolApproval).toHaveBeenCalledExactlyOnceWith(ANSWER_ID, 'call_1', 'approved');
  });

  it('holds the messages that wait in line, and marks the chat, only while it can be answered', () => {
    open({});
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    expect(screen.getByTestId('chat-composer')).toHaveAttribute('data-holds-queue', 'true');
    expect(screen.getByTestId('rail')).toHaveTextContent('Round the prices, needs you');

    const answer = { createdAt: '2026-12-26T10:02:00.000Z', content: 'March is fine.' };
    act(() =>
      open(
        {},
        [
          { id: '00000000-0000-4000-8000-0000000009c3', role: 'user', ...answer },
          { id: '00000000-0000-4000-8000-0000000009c4', role: 'assistant', ...answer },
        ],
        true,
      ),
    );
    expect(screen.getByTestId('chat-composer')).toHaveTextContent('the message box');
    expect(screen.getByTestId('chat-composer')).toHaveAttribute('data-holds-queue', 'false');
    expect(screen.getByTestId('rail')).toHaveTextContent(/^Round the prices$/);
  });

  it('leaves as soon as the chat hears that it was answered elsewhere', () => {
    open({});
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    expect(screen.getByRole('button', { name: 'Allow' })).toBeInTheDocument();
    act(() => open({ status: 'completed', requiresApproval: false, approved: true }));
    expect(screen.getByTestId('chat-composer')).toHaveTextContent('the message box');
    expect(screen.getByTestId('message-list')).toHaveTextContent('nothing asked');
  });
});
