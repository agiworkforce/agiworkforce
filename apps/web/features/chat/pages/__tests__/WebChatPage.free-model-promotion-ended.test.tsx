import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FREE_MODEL_PROMOTION_PATH } from '@agiworkforce/cloud-contracts';
import {
  getAllowedModelsForTier,
  getAutoRoutingProfileTiers,
  getDefaultAutoRoutingProfile,
  getMinimumRequiredTier,
  getRoutingSlotModel,
} from '@agiworkforce/types';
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
  ...(await importOriginal()),
  TimeFocusReminder: () => null,
}));
vi.mock('../../components/ConversationTitleMenu', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  ConversationTitleMenu: () => null,
}));
vi.mock('../../components/approvals/ApprovalInbox', async (importOriginal) => ({
  ...(await importOriginal()),
  ApprovalInbox: () => null,
}));
vi.mock('../../components/work-session/WorkSessionPanel', () => ({
  hasWorkSession: () => false,
  WorkSessionPanel: () => null,
  WorkSessionToggleButton: () => null,
}));
vi.mock('../../components/artifacts/ArtifactsPanel', async (importOriginal) => ({
  ...(await importOriginal()),
  ArtifactsPanel: () => null,
  ArtifactsToggleButton: () => null,
}));
vi.mock('../../components/research/ResearchPanel', async (importOriginal) => ({
  ...(await importOriginal()),
  ResearchPanel: () => null,
  ResearchToggleButton: () => null,
}));
vi.mock('@shared/components/agi/SidebarWordmark', () => ({ SidebarWordmark: () => null }));

import WebChatPage from '../WebChatPage';

const workspaceFixture = createWebChatWorkspaceFixture();
import { FREE_TRIAL_MODEL, FREE_TRIAL_MODELS } from '@/lib/free-trial-config';
import {
  recordPickedModel,
  resetLastPickedModelForTest,
} from '@features/chat/lib/last-picked-model';
import { isSelectableModelId, useModelStore } from '@shared/stores/model-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { useChatStore } from '@shared/stores/web-chat-store';

const FAST_ANTHROPIC_MODEL = getRoutingSlotModel('fast_anthropic');
const AUTO_MODEL = getDefaultAutoRoutingProfile().id;
const PAID_ONLY_MODEL = getAllowedModelsForTier('premium_additions').find(isSelectableModelId);
function stubFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      String(url) === FREE_MODEL_PROMOTION_PATH
        ? new Response(JSON.stringify({ promotion: null }))
        : new Response(JSON.stringify({}), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
    ),
  );
}

describe('a Free account on the chat page once the free model promotion is over', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
    resetLastPickedModelForTest();
    mocks.composerOnSend = null;
    mocks.sendMessage.mockClear();
    useBillingStore.setState({
      user: { id: 'fixture-user' },
      subscription: {
        tier: 'free' as never,
        display_name: 'Free',
        status: 'active',
        current_period_end: null,
        plan_name: 'Free',
      },
      initialized: true,
      isLoading: false,
      unauthenticated: false,
      error: null,
    });
    stubFetch();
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

  it('opens on Auto when the last choice was a model outside the Free plan, and sends that', async () => {
    expect(PAID_ONLY_MODEL).toBeDefined();
    expect(getMinimumRequiredTier(PAID_ONLY_MODEL!)).not.toBe('free');
    expect(FREE_TRIAL_MODELS).not.toContain(PAID_ONLY_MODEL);
    recordPickedModel(PAID_ONLY_MODEL!);
    useModelStore.getState().setSelectedModelId(PAID_ONLY_MODEL!);

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(mocks.composerOnSend).not.toBeNull());
    await waitFor(() => expect(useModelStore.getState().selectedModelId).toBe(AUTO_MODEL));
    act(() => {
      mocks.composerOnSend!('hello', undefined, undefined, { projectId: null });
    });
    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(1));
    const [, options] = mocks.sendMessage.mock.calls[0]! as unknown as [string, { model?: string }];

    expect(options.model).toBe(AUTO_MODEL);
  });

  it('sends Auto, not a stored Fast, Best or Economy, because Free has no row for them', async () => {
    // The person's last choice was Fast, so the new chat restores Fast; only the
    // send clamps it, which is what this asserts.
    useModelStore.getState().setRoutingProfile('speed');
    try {
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
      await waitFor(() => expect(mocks.composerOnSend).not.toBeNull());
      await waitFor(() => expect(useModelStore.getState().routingProfile).toBe('speed'));
      act(() => {
        mocks.composerOnSend!('hello', undefined, undefined, { projectId: null });
      });
      await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(1));
      const [, options] = mocks.sendMessage.mock.calls[0]! as unknown as [
        string,
        { routingProfile?: string },
      ];

      expect(useModelStore.getState().routingProfile).toBe('speed');
      expect(options.routingProfile).toBe('auto');
    } finally {
      useModelStore.setState({ routingProfile: 'auto' });
    }
  });

  it('keeps Fast on the first chat of a paid account after its first message is saved', async () => {
    useBillingStore.setState({
      subscription: {
        tier: 'premium' as never,
        display_name: 'Premium',
        status: 'active',
        current_period_end: null,
        plan_name: 'Premium',
      },
    });
    const ECONOMY_ALIAS = getAutoRoutingProfileTiers().find(
      (tier) => tier.profile === 'economy',
    )!.id;
    mocks.createConversation.mockImplementationOnce(async (...args: unknown[]) => {
      const saved = {
        id: '00000000-0000-4000-8000-000000000902',
        title: 'New Chat',
        model: args[1] as string,
        createdAt: '2026-10-02T00:00:00.000Z',
        updatedAt: '2026-10-02T00:00:00.000Z',
        isTemporary: false,
      };
      useChatStore.getState().addConversation(saved as never);
      return saved as never;
    });
    useModelStore.getState().setRoutingProfile('speed');
    try {
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
      await waitFor(() => expect(mocks.composerOnSend).not.toBeNull());
      await waitFor(() => expect(useModelStore.getState().routingProfile).toBe('speed'));

      act(() => {
        mocks.composerOnSend!('first', undefined, undefined, { projectId: null });
      });
      await waitFor(() => expect(mocks.createConversation).toHaveBeenCalledTimes(1));
      await act(async () => {
        await Promise.resolve();
      });
      expect(mocks.createConversation.mock.calls[0]?.[1]).toBe(ECONOMY_ALIAS);
      expect(useModelStore.getState().routingProfile).toBe('speed');

      act(() => {
        mocks.composerOnSend!('second', undefined, undefined, { projectId: null });
      });
      await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(2));
      const sent = mocks.sendMessage.mock.calls.map(
        (call) => (call as unknown as [string, { routingProfile?: string }])[1].routingProfile,
      );
      expect(sent).toEqual(['speed', 'speed']);
    } finally {
      useModelStore.setState({ routingProfile: 'auto' });
    }
  });

  it('keeps a persisted selection of the second Free model, the fast Anthropic one, and sends that', async () => {
    expect(FREE_TRIAL_MODELS).toContain(FAST_ANTHROPIC_MODEL);
    expect(FAST_ANTHROPIC_MODEL).not.toBe(FREE_TRIAL_MODEL);
    recordPickedModel(FAST_ANTHROPIC_MODEL);
    useModelStore.getState().setSelectedModelId(FAST_ANTHROPIC_MODEL);

    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(mocks.composerOnSend).not.toBeNull());
    act(() => {
      mocks.composerOnSend!('hello', undefined, undefined, { projectId: null });
    });
    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(1));
    const [, options] = mocks.sendMessage.mock.calls[0]! as unknown as [string, { model?: string }];

    expect(options.model).toBe(FAST_ANTHROPIC_MODEL);
    expect(useModelStore.getState().selectedModelId).toBe(FAST_ANTHROPIC_MODEL);
  });
});
