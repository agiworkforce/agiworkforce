import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import type { ReactNode } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type ScanModule3 = typeof import('@agiworkforce/ui');
type ScanModule4 = typeof import('@agiworkforce/unified-chat');
type ScanModule5 = typeof import('../../components/ConversationTitleMenu');

const mocks = vi.hoisted(() => ({
  updateConversation: vi.fn(async () => true),
  pathname: '/chat',
}));

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000901';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
  useParams: () => ({}),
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
      updateConversation: mocks.updateConversation,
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
import { FREE_TRIAL_MODEL } from '@/lib/free-trial-config';
import { isModelOnPlan } from '@features/chat/lib/default-model-preference';
import {
  resetLastPickedModelForTest,
  selectWithoutPicking,
  trackLastPickedModel,
} from '@features/chat/lib/last-picked-model';
import { AVAILABLE_MODELS, findSelectableModel, useModelStore } from '@shared/stores/model-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { useChatStore } from '@shared/stores/web-chat-store';

const workspaceFixture = createWebChatWorkspaceFixture();

const PAID_TIER = 'ultra';
const LAST_PICKED_STORAGE_KEY = 'agi-last-picked-model';

function paidOnly(providerKey?: string) {
  return AVAILABLE_MODELS.find((candidate) => {
    const model = findSelectableModel(candidate.id);
    return (
      model !== null &&
      (providerKey === undefined || model.providerKey === providerKey) &&
      model.id !== FREE_TRIAL_MODEL &&
      isModelOnPlan(model, PAID_TIER) &&
      !isModelOnPlan(model, 'free')
    );
  });
}

const CLAUDE_PICK = paidOnly('anthropic');
const OTHER_PAID = AVAILABLE_MODELS.find(
  (candidate) =>
    candidate.id !== CLAUDE_PICK?.id &&
    candidate.id !== FREE_TRIAL_MODEL &&
    findSelectableModel(candidate.id) !== null &&
    isModelOnPlan(candidate, PAID_TIER),
);

/**
 * The previous visit picked `pick`, then left `onScreen` on screen without a pick
 * (an open chat's own model). The reload keeps localStorage and loses module state.
 */
function coldLoad(pick: string, onScreen: string): void {
  resetLastPickedModelForTest();
  useModelStore.getState().setSelectedModelId(FREE_TRIAL_MODEL);
  trackLastPickedModel();
  useModelStore.getState().setSelectedModelId(pick);
  expect(window.localStorage.getItem(LAST_PICKED_STORAGE_KEY)).toBe(pick);
  selectWithoutPicking(() => useModelStore.getState().setSelectedModelId(onScreen));
  const kept = Array.from({ length: window.localStorage.length }, (_, index) => {
    const key = window.localStorage.key(index)!;
    return [key, window.localStorage.getItem(key)!] as const;
  });
  resetLastPickedModelForTest();
  for (const [key, value] of kept) window.localStorage.setItem(key, value);
}

function planReadsFreeBeforeTheAccountLoads(): void {
  useBillingStore.setState({
    user: null,
    subscription: null,
    initialized: true,
    isLoading: false,
    unauthenticated: false,
    error: null,
  });
}

function accountPlan(tier: string): void {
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

function openConversationSavedWith(model: string): void {
  mocks.pathname = `/chat/${CONVERSATION_ID}`;
  useChatStore.getState().setConversations([
    {
      id: CONVERSATION_ID,
      title: 'Saved chat',
      createdAt: '2026-12-19T00:00:00.000Z',
      updatedAt: '2026-12-19T00:00:00.000Z',
      model,
    },
  ]);
  useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
    {
      id: '00000000-0000-4000-8000-0000000009a1',
      role: 'user',
      content: 'Which model is this?',
      createdAt: '2026-12-19T00:00:01.000Z',
    },
  ]);
}

describe('the model a person picked, across a fresh page load of the chat page', () => {
  beforeEach(() => {
    mocks.pathname = '/chat';
    useChatStore.getState().reset();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ promotion: null }), { status: 200 })),
    );
  });

  afterEach(() => {
    resetLastPickedModelForTest();
    vi.unstubAllGlobals();
    useBillingStore.setState({
      user: null,
      subscription: null,
      initialized: false,
      isLoading: true,
      unauthenticated: false,
      error: null,
    });
  });

  it('finds a paid Claude model and a second paid model in the catalogue', () => {
    expect(CLAUDE_PICK).toBeDefined();
    expect(OTHER_PAID).toBeDefined();
  });

  it('keeps the pick in a new chat when the plan reads Free before the paid plan arrives', async () => {
    coldLoad(CLAUDE_PICK!.id, CLAUDE_PICK!.id);
    planReadsFreeBeforeTheAccountLoads();

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(useModelStore.getState().selectedModelId).toBe(FREE_TRIAL_MODEL));

    act(() => accountPlan(PAID_TIER));

    await waitFor(() => expect(useModelStore.getState().selectedModelId).toBe(CLAUDE_PICK!.id));
    expect(window.localStorage.getItem(LAST_PICKED_STORAGE_KEY)).toBe(CLAUDE_PICK!.id);
    expect(screen.queryByTestId('unavailable-model-notice')).toBeNull();
  });

  it("keeps an open chat's model when the plan reads Free before the paid plan arrives", async () => {
    coldLoad(OTHER_PAID!.id, CLAUDE_PICK!.id);
    openConversationSavedWith(CLAUDE_PICK!.id);
    planReadsFreeBeforeTheAccountLoads();

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(useModelStore.getState().selectedModelId).toBe(FREE_TRIAL_MODEL));

    act(() => accountPlan(PAID_TIER));

    await waitFor(() => expect(useModelStore.getState().selectedModelId).toBe(CLAUDE_PICK!.id));
    expect(window.localStorage.getItem(LAST_PICKED_STORAGE_KEY)).toBe(OTHER_PAID!.id);
  });

  it('opens a new chat on the pick, not on the model of the chat shown before the reload', async () => {
    coldLoad(CLAUDE_PICK!.id, OTHER_PAID!.id);
    accountPlan(PAID_TIER);

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() => expect(useModelStore.getState().selectedModelId).toBe(CLAUDE_PICK!.id));
  });

  it('says so in a new chat when the pick is not on the plan, and keeps the pick', async () => {
    coldLoad(CLAUDE_PICK!.id, CLAUDE_PICK!.id);
    accountPlan('free');

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    const notice = await screen.findByTestId('unavailable-model-notice');
    expect(notice.getAttribute('data-requested-model')).toBe(CLAUDE_PICK!.id);
    expect(notice.getAttribute('data-resolved-model')).toBe(FREE_TRIAL_MODEL);
    expect(notice.textContent).toContain(CLAUDE_PICK!.name);
    expect(useModelStore.getState().selectedModelId).toBe(FREE_TRIAL_MODEL);
    expect(window.localStorage.getItem(LAST_PICKED_STORAGE_KEY)).toBe(CLAUDE_PICK!.id);
  });

  it("says so in an open chat when the chat's model is not on the plan", async () => {
    coldLoad(CLAUDE_PICK!.id, CLAUDE_PICK!.id);
    openConversationSavedWith(CLAUDE_PICK!.id);
    accountPlan('free');

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    const notice = await screen.findByTestId('unavailable-model-notice');
    expect(notice.getAttribute('data-requested-model')).toBe(CLAUDE_PICK!.id);
    expect(notice.getAttribute('data-resolved-model')).toBe(FREE_TRIAL_MODEL);
  });

  it('counts a pick made on this page as the pick', async () => {
    resetLastPickedModelForTest();
    useModelStore.getState().setSelectedModelId(OTHER_PAID!.id);
    accountPlan(PAID_TIER);
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    trackLastPickedModel();

    act(() => useModelStore.getState().setSelectedModelId(CLAUDE_PICK!.id));

    await waitFor(() =>
      expect(window.localStorage.getItem(LAST_PICKED_STORAGE_KEY)).toBe(CLAUDE_PICK!.id),
    );
    expect(screen.queryByTestId('unavailable-model-notice')).toBeNull();
  });

  it('keeps a model picked on another page before the chat page loaded', async () => {
    coldLoad(OTHER_PAID!.id, OTHER_PAID!.id);
    useModelStore.getState().setSelectedModelId(CLAUDE_PICK!.id);
    accountPlan(PAID_TIER);

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await waitFor(() =>
      expect(window.localStorage.getItem(LAST_PICKED_STORAGE_KEY)).toBe(CLAUDE_PICK!.id),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(useModelStore.getState().selectedModelId).toBe(CLAUDE_PICK!.id);
  });
});
