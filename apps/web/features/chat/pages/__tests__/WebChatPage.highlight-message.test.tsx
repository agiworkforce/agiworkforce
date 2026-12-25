import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import type { ReactNode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type ScanModule3 = typeof import('@agiworkforce/ui');
type ScanModule4 = typeof import('@agiworkforce/unified-chat');
type ScanModule5 = typeof import('../../components/ConversationTitleMenu');

const mocks = vi.hoisted(() => ({
  highlightParam: null as string | null,
  routerReplace: vi.fn(),
  virtualised: false,
  jumpToMessageId: undefined as string | null | undefined,
  contentPendingMs: 0,
  showApprovalMessage: undefined as ((messageId: string) => void) | undefined,
}));

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000911';
const FIRST_MESSAGE_ID = '00000000-0000-4000-8000-0000000009b1';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mocks.routerReplace, push: vi.fn(), back: vi.fn() }),
  useParams: () => ({ sessionId: CONVERSATION_ID }),
  useSearchParams: () =>
    new URLSearchParams(
      mocks.highlightParam === null ? '' : [['highlightMessage', mocks.highlightParam]],
    ),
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
  ChatComposerNew: () => null,
  SEND_GUARD_BLOCKED: 'fixture-send-guard-blocked',
}));
vi.mock('../../components/messages/ChatMessageList', async (importOriginal) => {
  const { useChatStore } = await import('@shared/stores/web-chat-store');
  const React = await import('react');
  const { MESSAGE_CONTENT_PENDING_ATTRIBUTE } =
    await import('../../components/messages/message-content-pending');
  // Stands in for a row whose renderer chunk is still loading.
  const MockRow = ({ id, content }: { id: string; content: string }) => {
    const [pending, setPending] = React.useState(mocks.contentPendingMs > 0);
    React.useEffect(() => {
      if (!pending) return;
      const timer = setTimeout(() => setPending(false), mocks.contentPendingMs);
      return () => clearTimeout(timer);
    }, [pending]);
    return (
      <div data-message-id={id}>
        {pending ? <div {...{ [MESSAGE_CONTENT_PENDING_ATTRIBUTE]: '' }} /> : content}
      </div>
    );
  };
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    ChatMessageList: ({ jumpToMessageId }: { jumpToMessageId?: string | null }) => {
      const messages = useChatStore((state) => state.messages);
      const [scrolledTo, setScrolledTo] = React.useState<string | null>(null);
      mocks.jumpToMessageId = jumpToMessageId;
      // A long transcript mounts only the rows near the bottom until the list
      // is told which older row to scroll into view.
      React.useEffect(() => {
        if (!mocks.virtualised || !jumpToMessageId) return;
        const timer = setTimeout(() => setScrolledTo(jumpToMessageId), 120);
        return () => clearTimeout(timer);
      }, [jumpToMessageId]);
      const mounted = mocks.virtualised
        ? messages.filter(
            (message, index) => message.id === scrolledTo || index === messages.length - 1,
          )
        : messages;
      return (
        <div data-testid="message-list">
          {mounted.map((message) => (
            <MockRow key={message.id} id={message.id} content={message.content} />
          ))}
        </div>
      );
    },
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
  ApprovalInbox: ({ onShowMessage }: { onShowMessage?: (messageId: string) => void }) => {
    mocks.showApprovalMessage = onShowMessage;
    return null;
  },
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

function openConversationWithMessages(): void {
  useChatStore.getState().reset();
  useChatStore.getState().setConversations([
    {
      id: CONVERSATION_ID,
      title: 'Searched chat',
      createdAt: '2026-08-20T00:00:00.000Z',
      updatedAt: '2026-08-20T00:00:00.000Z',
    },
  ]);
  useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
    {
      id: FIRST_MESSAGE_ID,
      role: 'user',
      content: 'Find this later',
      createdAt: '2026-08-20T00:00:01.000Z',
    },
    {
      id: '00000000-0000-4000-8000-0000000009b2',
      role: 'assistant',
      content: 'Noted.',
      createdAt: '2026-08-20T00:00:02.000Z',
    },
  ]);
}

describe('WebChatPage highlightMessage query parameter (F15)', () => {
  beforeEach(() => {
    mocks.highlightParam = null;
    mocks.virtualised = false;
    mocks.jumpToMessageId = undefined;
    mocks.contentPendingMs = 0;
    mocks.routerReplace.mockClear();
    HTMLElement.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('scrolls to the message named by a well-formed highlightMessage id', async () => {
    mocks.highlightParam = FIRST_MESSAGE_ID;
    openConversationWithMessages();

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() =>
      expect(
        document.querySelector<HTMLElement>(`[data-message-id="${FIRST_MESSAGE_ID}"]`)?.style
          .outline,
      ).toBe('2px solid var(--chat-accent-primary)'),
    );
    expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it('jumps to the message behind an approval when the approvals list asks for it', async () => {
    openConversationWithMessages();
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await screen.findByTestId('message-list');

    expect(mocks.showApprovalMessage).toBeDefined();
    mocks.showApprovalMessage!(FIRST_MESSAGE_ID);

    expect(mocks.routerReplace).toHaveBeenCalledWith(
      expect.stringContaining(`?highlightMessage=${FIRST_MESSAGE_ID}`),
      { scroll: false },
    );
  });

  it('highlights an older message whose row mounts only after the list scrolls to it', async () => {
    mocks.highlightParam = FIRST_MESSAGE_ID;
    mocks.virtualised = true;
    openConversationWithMessages();

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    expect(await screen.findByTestId('message-list')).toBeTruthy();
    expect(mocks.jumpToMessageId).toBe(FIRST_MESSAGE_ID);
    await waitFor(() =>
      expect(
        document.querySelector<HTMLElement>(`[data-message-id="${FIRST_MESSAGE_ID}"]`)?.style
          .outline,
      ).toBe('2px solid var(--chat-accent-primary)'),
    );
    expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it('waits for the row to render its text before outlining and centring it', async () => {
    mocks.highlightParam = FIRST_MESSAGE_ID;
    mocks.virtualised = true;
    mocks.contentPendingMs = 300;
    openConversationWithMessages();
    const outlineWhenTextArrived: string[] = [];
    const observer = new MutationObserver(() => {
      const row = document.querySelector<HTMLElement>(`[data-message-id="${FIRST_MESSAGE_ID}"]`);
      if (row?.style.outline && !row.textContent?.includes('Find this later')) {
        outlineWhenTextArrived.push(row.style.outline);
      }
    });
    observer.observe(document.body, { attributes: true, childList: true, subtree: true });

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() =>
      expect(
        document.querySelector(
          `[data-message-id="${FIRST_MESSAGE_ID}"] [data-message-content-pending]`,
        ),
      ).not.toBeNull(),
    );
    expect(HTMLElement.prototype.scrollIntoView).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        document.querySelector<HTMLElement>(`[data-message-id="${FIRST_MESSAGE_ID}"]`)?.style
          .outline,
      ).toBe('2px solid var(--chat-accent-primary)'),
    );
    observer.disconnect();
    expect(outlineWhenTextArrived).toEqual([]);
    expect(screen.getByText('Find this later')).toBeTruthy();
    expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it('keeps rendering the conversation when highlightMessage carries selector metacharacters', async () => {
    mocks.highlightParam = '"],*{x:1},[x="';
    openConversationWithMessages();

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    expect(await screen.findByTestId('message-list')).toBeTruthy();
    expect(screen.getByText('Find this later')).toBeTruthy();
    expect(
      document.querySelector<HTMLElement>(`[data-message-id="${FIRST_MESSAGE_ID}"]`)?.style.outline,
    ).toBe('');
  });
});
