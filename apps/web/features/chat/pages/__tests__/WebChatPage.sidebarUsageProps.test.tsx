import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { isValidElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type ScanModule3 = typeof import('@agiworkforce/ui');
type ScanModule4 = typeof import('@agiworkforce/unified-chat');
type ScanModule5 = typeof import('../../components/ConversationTitleMenu');

type ComposerOnSend = (
  content: string,
  attachments?: File[],
  skillId?: string,
  meta?: Record<string, unknown>,
) => unknown;

const mocks = vi.hoisted(() => ({
  projects: [] as Array<Record<string, unknown>>,
  composerOnSend: null as ComposerOnSend | null,
  composerProjects: null as unknown,
  sendMessage: vi.fn(
    async (_content: string, options?: { ensureConversationId?: () => Promise<unknown> }) => {
      await options?.ensureConversationId?.();
      return true;
    },
  ),
  createConversation: vi.fn(async (..._args: unknown[]) => ({
    id: '00000000-0000-4000-8000-000000000901',
    title: 'New Chat',
    createdAt: '2026-10-02T00:00:00.000Z',
    updatedAt: '2026-10-02T00:00:00.000Z',
    isTemporary: true,
  })),
  updateConversation: vi.fn(async () => true),
  toastError: vi.fn(),
  usage: null as null | Record<string, unknown>,
  sidebarProps: null as null | Record<string, unknown>,
  showFooter: false,
  prepareSettings: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/chat',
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
  getCsrfToken: async () => 'fixture-csrf-token',
}));
vi.mock('@/app/settings/_lib/preferences-client', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  fetchPreferenceNamespace: async () => ({ browserReplyReady: true }),
  readAutonomousToolApprovalsAllowed: async () => false,
  PREFERENCE_NAMESPACE_SAVED_EVENT: 'agi:preference-namespace-saved',
}));

vi.mock('sonner', () => ({ toast: { error: mocks.toastError, dismiss: vi.fn() } }));

vi.mock('@/lib/hooks/useConversations', async (importOriginal) => {
  const { useChatStore } = await import('@shared/stores/web-chat-store');
  return {
    ...(await importOriginal()),
    useConversations: () => ({
      conversations: useChatStore((state) => state.conversations),
      isLoading: false,
      listError: null,
      getConversationLoadError: () => null,
      createConversation: mocks.createConversation,
      loadConversation: vi.fn(),
      deleteConversation: vi.fn(),
      updateConversation: mocks.updateConversation,
      setActiveConversation: (id: string | null) =>
        useChatStore.getState().setActiveConversation(id),
    }),
  };
});

vi.mock('@/lib/hooks/useManagedUsageSummary', async (importOriginal) => ({
  ...(await importOriginal()),
  useManagedUsageSummary: () => ({ usage: mocks.usage, refresh: vi.fn() }),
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
  ...(await importOriginal()),
  ChatComposerNew: (props: { onSend: ComposerOnSend; projectPicker?: { projects: unknown } }) => {
    mocks.composerOnSend = props.onSend;
    if (props.projectPicker) mocks.composerProjects = props.projectPicker.projects;
    return null;
  },
  SEND_GUARD_BLOCKED: 'guard-blocked',
}));
vi.mock('../../components/messages/ChatMessageList', async (importOriginal) => ({
  ...(await importOriginal()),
  ChatMessageList: () => null,
}));
vi.mock('../../components/GreetingBanner/GreetingBanner', () => ({
  GreetingBanner: () => null,
}));
vi.mock('../../components/ChatStreamRuntimeProvider', async (importOriginal) => ({
  ...(await importOriginal()),
  useChatStreamRuntime: () => ({
    sendMessage: mocks.sendMessage,
    stopGeneration: vi.fn(),
    continueGeneration: vi.fn(),
    resumeInteractiveCardTurn: vi.fn(),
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
  ...(await importOriginal()),
  useSettingsModal: () => ({ openSettings: vi.fn(), prepareSettings: mocks.prepareSettings }),
}));
vi.mock('@/features/connectors/stores/tool-permissions-store', async (importOriginal) => {
  const state = { hydrateFromServer: vi.fn() };
  return {
    ...(await importOriginal()),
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
    ...(await importOriginal()),
    useManagedCloudProjects: () => ({
      projects: mocks.projects,
      isReady: true,
      retry: vi.fn(),
    }),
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
    Sidebar: (props: Record<string, unknown>) => {
      mocks.sidebarProps = props;
      return mocks.showFooter ? <>{props['footerSlot'] as ReactNode}</> : null;
    },
  };
});
vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<ScanModule4>();
  return {
    ...actual,
    LocalByokHandoffDialog: () => null,
    UsageWarningBanner: ({
      warning,
      upgradeLabel,
    }: {
      warning: { headline: string; resetLabel: string | null } | null;
      upgradeLabel?: string;
    }) =>
      warning ? (
        <p data-testid="usage-warning">
          {[warning.headline, warning.resetLabel, upgradeLabel].filter(Boolean).join(' | ')}
        </p>
      ) : null,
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
  UpgradePlanDialog: ({ open }: { open?: boolean }) =>
    open ? <div data-testid="upgrade-dialog" /> : null,
}));
vi.mock('@features/billing/components/UpgradeConfirmDialog', () => ({
  UpgradeConfirmDialog: () => null,
}));
vi.mock('@/features/time-focus/TimeFocusReminder', async (importOriginal) => ({
  ...(await importOriginal()),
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
  ...(await importOriginal()),
  ArtifactsPanel: () => null,
}));
vi.mock('../../components/research/ResearchPanel', async (importOriginal) => ({
  ...(await importOriginal()),
  ResearchPanel: () => null,
}));
vi.mock('@shared/components/agi/SidebarWordmark', () => ({ SidebarWordmark: () => null }));

import WebChatPage from '../WebChatPage';
import { AccountFooter } from '@shared/components/layout/AccountFooter';

const workspaceFixture = createWebChatWorkspaceFixture();
import { useBillingStore } from '@shared/stores/web-auth-store';
import { useChatStore } from '@shared/stores/web-chat-store';

const DAY_MS = 24 * 60 * 60 * 1_000;

describe('the usage widget props WebChatPage hands the sidebar', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
    mocks.sidebarProps = null;
    mocks.showFooter = false;
    mocks.prepareSettings.mockClear();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({}), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    useBillingStore.setState({
      user: null,
      subscription: null,
      initialized: false,
      isLoading: true,
    });
  });

  it('tells the sidebar how each project is shared, so it offers only what the person may do', async () => {
    mocks.projects.push(
      { id: 'own', name: 'Mine' },
      { id: 'edit', name: 'Shared to edit', isOrgShared: true, sharedAccess: 'write' },
      { id: 'read', name: 'Shared to read', isOrgShared: true, sharedAccess: 'read' },
    );
    try {
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
      await waitFor(() => expect(mocks.sidebarProps?.['projects']).toHaveLength(3));
      expect(mocks.sidebarProps?.['projects']).toEqual([
        expect.objectContaining({ id: 'own', access: 'owner' }),
        expect.objectContaining({ id: 'edit', access: 'editor' }),
        expect.objectContaining({ id: 'read', access: 'viewer' }),
      ]);
    } finally {
      mocks.projects.length = 0;
    }
  });

  it('closes the list over a phone page when its name starts a new chat', async () => {
    const { innerWidth } = window;
    window.innerWidth = 390;
    try {
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
      await waitFor(() => expect(mocks.sidebarProps).not.toBeNull());
      act(() => (mocks.sidebarProps?.['onToggleCollapse'] as () => void)());
      expect(await screen.findByTestId('chat-mobile-nav-drawer')).toBeInTheDocument();

      const name = mocks.sidebarProps?.['headerSlot'];
      act(() => (isValidElement<{ onPress: () => void }>(name) ? name.props.onPress() : undefined));
      await waitFor(() => expect(screen.queryByTestId('chat-mobile-nav-drawer')).toBeNull());
    } finally {
      window.innerWidth = innerWidth;
    }
  });

  it('leaves an archived project out of the sidebar and of the message box, starred or not', async () => {
    mocks.projects.push(
      { id: 'open', name: 'Open' },
      { id: 'away', name: 'Put away', isArchived: true, starred: true },
    );
    try {
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
      await waitFor(() => expect(mocks.sidebarProps?.['projects']).toBeDefined());
      expect(mocks.sidebarProps?.['projects']).toEqual([expect.objectContaining({ id: 'open' })]);
      expect(mocks.composerProjects).toEqual([{ id: 'open', name: 'Open' }]);
    } finally {
      mocks.projects.length = 0;
    }
  });

  it('passes the window bucket and the reset as parts, so the sidebar words both in the reader language', async () => {
    useBillingStore.setState({
      user: { id: 'fixture-user' },
      subscription: {
        tier: 'premium' as never,
        display_name: 'premium',
        status: 'active',
        current_period_end: null,
        plan_name: 'premium',
      },
      initialized: true,
      isLoading: false,
      unauthenticated: false,
      error: null,
    });
    mocks.usage = {
      plan_tier: 'premium',
      usage_percentage: 10,
      weekly_usage_percentage: 80,
      weekly_reset_at: new Date(Date.now() + 3 * DAY_MS + 3_600_000).toISOString(),
    };

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() => expect(mocks.sidebarProps?.['showUsageWidget']).toBe(true));
    expect(mocks.sidebarProps).toMatchObject({
      budgetPercent: 80,
      budgetWindow: 'weekly',
      budgetResetLabel: { unit: 'days', days: 3 },
    });
    expect(typeof mocks.sidebarProps?.['budgetWindowLabel']).toBe('string');
  });

  it('builds the sidebar footer from the shared AccountFooter, so /chat offers what every other page offers', async () => {
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() => expect(mocks.sidebarProps).not.toBeNull());
    const footer = mocks.sidebarProps?.['footerSlot'];
    expect(isValidElement(footer) && footer.type).toBe(AccountFooter);
  });

  it('prepares the Settings window when its account menu opens, not before', async () => {
    mocks.showFooter = true;
    useBillingStore.setState({ user: { id: 'fixture-user', name: 'Ada Example' } });
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    const trigger = await screen.findByTitle('Ada Example');
    expect(mocks.prepareSettings).not.toHaveBeenCalled();
    await userEvent.setup().click(trigger);

    expect(await screen.findByRole('menu')).toBeInTheDocument();
    expect(mocks.prepareSettings).toHaveBeenCalledTimes(1);
  });
});
