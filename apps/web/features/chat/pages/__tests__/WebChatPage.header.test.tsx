import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FREE_MODEL_PROMOTION_PATH } from '@agiworkforce/cloud-contracts';
import { MODEL_FAMILY_REGISTRY } from '@agiworkforce/types';
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type ScanModule3 = typeof import('@agiworkforce/ui');
type ScanModule4 = typeof import('@agiworkforce/unified-chat');

type ComposerOnSend = (
  content: string,
  attachments?: File[],
  skillId?: string,
  meta?: Record<string, unknown>,
) => unknown;

const mocks = vi.hoisted(() => ({
  composerOnSend: null as ComposerOnSend | null,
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
  pathname: '/chat',
  usage: null as null | { plan_tier: string },
  usageBuckets: [] as unknown[],
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
  useParams: () => (mocks.pathname === '/chat' ? {} : { sessionId: mocks.pathname.split('/')[2] }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => mocks.pathname,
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
      t: (key: string, given?: unknown) => {
        const values = (typeof given === 'object' ? given : { defaultValue: given }) as Record<
          string,
          unknown
        >;
        return typeof values?.['defaultValue'] === 'string'
          ? values['defaultValue'].replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
              String(values[name]),
            )
          : key;
      },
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
      refreshOpenConversation: vi.fn(),
      deleteConversation: vi.fn(),
      updateConversation: mocks.updateConversation,
      setActiveConversation: (id: string | null) =>
        useChatStore.getState().setActiveConversation(id),
    }),
  };
});

vi.mock('@/lib/hooks/useManagedUsageSummary', async (importOriginal) => ({
  ...(await importOriginal()),
  getWorstUsagePercent: () => 0,
  readManagedUsageBuckets: () => mocks.usageBuckets,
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
  ChatComposerNew: (props: { onSend: ComposerOnSend }) => {
    mocks.composerOnSend = props.onSend;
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
  useSettingsModal: () => ({ openSettings: vi.fn() }),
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
    useManagedCloudProjects: () => ({ projects: [], isReady: true, retry: vi.fn() }),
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

const workspaceFixture = createWebChatWorkspaceFixture();
import promotionConfig from '@/config/free-model-promotion.json';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { pageTab, showTab, useSidePanelStore } from '../../components/side-panel/side-panel-store';

const PROMOTED_MODEL = Object.values(MODEL_FAMILY_REGISTRY).find(
  (family) =>
    family.provider === promotionConfig.provider && family.tier === promotionConfig.modelFamilyTier,
)?.activeModelId;
const ENDS_AT = new Date(Date.now() + 7 * 24 * 60 * 60 * 1_000).toISOString();

function stubFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      String(url) === FREE_MODEL_PROMOTION_PATH
        ? new Response(JSON.stringify({ promotion: { modelId: PROMOTED_MODEL, endsAt: ENDS_AT } }))
        : new Response(JSON.stringify({}), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
    ),
  );
}

function setTier(tier: string) {
  useBillingStore.setState({
    user: { id: 'fixture-user' },
    subscription: {
      tier: tier as never,
      display_name: tier,
      status: 'active',
      current_period_end: null,
      plan_name: tier,
    },
    initialized: true,
    isLoading: false,
    unauthenticated: false,
    error: null,
  });
}

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000a01';

function openChat(title: string, more: { isTemporary?: boolean } = {}) {
  useChatStore.getState().setConversations([
    {
      id: CONVERSATION_ID,
      title,
      createdAt: '2026-12-07T00:00:00.000Z',
      updatedAt: '2026-12-07T00:00:00.000Z',
      ...more,
    },
  ]);
  useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
    {
      id: '00000000-0000-4000-8000-000000000a02',
      role: 'user',
      content: 'Summarize my day',
      createdAt: '2026-12-07T00:00:01.000Z',
    },
  ]);
  mocks.pathname = `/chat/${CONVERSATION_ID}`;
}

async function showHeader() {
  const { container } = render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
  await waitFor(() => expect(container.querySelector('[data-app-header]')).not.toBeNull());
  return container.querySelector<HTMLElement>('[data-app-header]')!;
}

const names = (root: HTMLElement) =>
  within(root)
    .queryAllByRole('button')
    .map((button) => button.getAttribute('aria-label') ?? button.textContent);

describe('the first row of the chat', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useSidePanelStore.getState().reset();
    useChatStore.getState().reset();
    stubFetch();
    setTier('free');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    mocks.pathname = '/chat';
    useBillingStore.setState({
      user: null,
      subscription: null,
      initialized: false,
      isLoading: true,
    });
  });

  it('offers a temporary chat and the side panel on the start page, without a line under it', async () => {
    const header = await showHeader();

    expect(header.className).toContain('h-11');
    expect(header.className).not.toContain('border-b');
    expect(names(header)).toEqual(['Temporary chat', 'Open side panel']);

    fireEvent.click(within(header).getByRole('button', { name: 'Temporary chat' }));
    expect(useChatStore.getState().pendingTemporaryChat).toBe(true);
    expect(within(header).getByRole('button', { name: 'Temporary' })).toBeInTheDocument();
  });

  it('names a chat by its first words, then Share, Overview and the side panel in this order', async () => {
    openChat('New Chat');
    const header = await showHeader();

    expect(header.className).toContain('border-b');
    expect(names(header)).toEqual([
      'Summarize my day. Conversation options',
      'Share chat',
      'Overview',
      'Open side panel',
    ]);
  });

  it('opens the side panel beside the chat and leaves Share to the title menu', async () => {
    openChat('Morning brief');
    const header = await showHeader();
    fireEvent.click(within(header).getByRole('button', { name: 'Open side panel' }));

    const panel = screen.getByRole('complementary', { name: 'Side panel' });
    expect(within(panel).getByRole('textbox', { name: 'Search files' })).toBeInTheDocument();
    expect(names(header)).toEqual(['Morning brief. Conversation options', 'Overview']);

    fireEvent.click(within(panel).getByRole('button', { name: 'Close side panel' }));
    expect(screen.queryByRole('complementary', { name: 'Side panel' })).toBeNull();
  });

  it('opens the overview only when asked and remembers it', async () => {
    openChat('Morning brief');
    const header = await showHeader();
    expect(screen.queryByTestId('overview-column')).toBeNull();

    fireEvent.click(within(header).getByRole('button', { name: 'Overview' }));
    expect(screen.getByTestId('overview-column')).toBeInTheDocument();
    expect(useSidePanelStore.getState().overviewOpen).toBe(true);

    act(() => useSidePanelStore.getState().change((view) => ({ ...view, open: true })));
    expect(screen.queryByTestId('overview-column')).toBeNull();
    act(() => useSidePanelStore.getState().change((view) => ({ ...view, open: false })));
    expect(screen.getByTestId('overview-column')).toBeInTheDocument();
  });

  it('keeps the message box while the side panel has the whole room', async () => {
    openChat('Morning brief');
    const header = await showHeader();
    fireEvent.click(within(header).getByRole('button', { name: 'Open side panel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Full view' }));

    expect(header.className).toContain('hidden');
    expect(screen.getByRole('main')).toHaveAttribute('data-full-view');
    expect(mocks.composerOnSend).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Exit full view' }));
    expect(screen.getByRole('main')).not.toHaveAttribute('data-full-view');
  });

  it('shows one message box while a side chat has the whole room', async () => {
    openChat('Morning brief');
    await showHeader();
    act(() => useSidePanelStore.getState().change((view) => showTab(view, pageTab('side-chat'))));
    expect(screen.getByRole('main')).not.toHaveClass('hidden');

    act(() => useSidePanelStore.getState().setFullView(true));
    expect(screen.getByRole('main')).toHaveClass('hidden');
    act(() => useSidePanelStore.getState().change((view) => showTab(view, pageTab('files'))));
    expect(screen.getByRole('main')).not.toHaveClass('hidden');
  });

  it('puts Temporary directly after the title of a temporary chat', async () => {
    openChat('Morning brief', { isTemporary: true });
    const header = await showHeader();
    const title = within(header).getByRole('button', { name: /Conversation options/ });

    expect(title.parentElement).not.toHaveClass('flex-1');
    expect(title.parentElement?.nextElementSibling).toBe(
      within(header).getByRole('button', { name: 'Temporary' }),
    );
  });
});
