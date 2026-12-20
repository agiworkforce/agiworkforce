import { CapabilityProvider } from '@agiworkforce/unified-chat/capabilities';
import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type UseConnectorsModule = typeof import('@features/connectors/hooks/use-connectors');
type ScanModule3 = typeof import('../../hooks/use-keyboard-shortcuts');
type ScanModule4 = typeof import('@shared/utils/browser-utils');
type ScanModule5 = typeof import('@agiworkforce/ui');
type ScanModule6 = typeof import('@agiworkforce/unified-chat');
type ScanModule7 = typeof import('../../components/ConversationTitleMenu');
type ScanModule8 = typeof import('@features/chat/hooks/use-voice-session');

const mocks = vi.hoisted(() => ({
  useKeyboardShortcuts: vi.fn(),
  writeText: vi.fn(async () => true),
  deleteConversation: vi.fn(async () => true),
  openSettings: vi.fn(),
  openModelPicker: vi.fn(() => true),
  exitVoiceSession: vi.fn(),
  enterVoiceSession: vi.fn(),
  sendMessage: vi.fn(),
  connectors: {
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
    connectedAtMap: {},
    grantedScopes: {},
    needsReauthorizationIds: new Set<string>(),
    notRespondingIds: new Set<string>(),
    availableIds: new Set<string>(),
    setupRequirements: {},
    mutatingIds: new Set<string>(),
    connect: vi.fn(),
    reconnect: vi.fn(),
    disconnect: vi.fn(),
    retry: vi.fn(),
    loading: false,
    error: null as string | null,
  },
}));

const managedUsage = vi.hoisted(() => ({ current: null as Record<string, unknown> | null }));

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000912';

const navigation = vi.hoisted(() => ({ sessionId: undefined as string | undefined }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), back: vi.fn(), push: vi.fn() }),
  useParams: () => (navigation.sessionId ? { sessionId: navigation.sessionId } : {}),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => (navigation.sessionId ? `/chat/${navigation.sessionId}` : '/chat'),
}));

vi.mock('@clerk/nextjs', async () => {
  const { createClerkSessionFixture } =
    await import('@/lib/identity/__tests__/clerk-session-fixture');
  return {
    ...createClerkSessionFixture(
      () => ({
        getToken: async () => 'fixture-token',
        isLoaded: true,
        isSignedIn: true,
        userId: 'fixture-user',
        sessionId: 'fixture-session',
      }),
      { signOut: vi.fn() },
    ),
    useUser: () => ({ user: null }),
  };
});

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key,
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
      loadConversation: vi.fn(async () => true),
      refreshOpenConversation: vi.fn(async () => true),
      deleteConversation: mocks.deleteConversation,
      updateConversation: vi.fn(async () => true),
      setActiveConversation: (id: string | null) =>
        useChatStore.getState().setActiveConversation(id),
    }),
  };
});

vi.mock('@/lib/hooks/useManagedUsageSummary', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getWorstUsagePercent: () => 0,
  useManagedUsageSummary: () => ({ usage: managedUsage.current, refresh: vi.fn() }),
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
    sendMessage: mocks.sendMessage,
    stopGeneration: vi.fn(),
    continueGeneration: vi.fn(),
    resolveToolApproval: vi.fn(),
  }),
}));
vi.mock('@features/chat/hooks/use-media-model-availability', () => ({
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor: (modelId: string) => ({
      model_id: modelId,
      name: modelId,
      kind: 'image',
      provider: 'fixture',
      state: 'enabled',
    }),
    retry: () => undefined,
  }),
}));
vi.mock('@features/chat/hooks/use-skills-list', () => ({
  useSkillsList: () => ({ skills: [], loading: false, error: null }),
}));
vi.mock('@features/chat/hooks/use-promotional-media-models', () => ({
  usePromotionalMediaModels: () => ({
    models: [],
    issuer: 'QwenCloud',
    limited: { image: null, video: null },
    availability: { image: 'not_offered', video: 'not_offered' },
    status: 'ready',
    refresh: () => undefined,
    retry: () => undefined,
  }),
}));
vi.mock('@features/connectors/hooks/use-connectors', async (importOriginal) => ({
  ...(await importOriginal<UseConnectorsModule>()),
  useConnectors: () => mocks.connectors,
}));
vi.mock('../../hooks/use-artifact-cloud-sync', () => ({ useArtifactCloudSync: vi.fn() }));
vi.mock('../../hooks/use-share-conversation', () => ({
  useShareConversation: () => ({ share: vi.fn(), isSharing: false, isViewCurrent: () => true }),
}));
vi.mock('../../hooks/use-conversation-branches', () => ({
  useConversationBranches: () => ({
    groupsByMessageId: {},
    branchingMessageId: null,
    createBranch: vi.fn(),
    switchBranch: vi.fn(),
  }),
}));
vi.mock('../../lib/model-picker-trigger', () => ({
  MODEL_SELECTOR_TRIGGER_ID: 'model-selector',
  openModelPicker: mocks.openModelPicker,
}));
vi.mock('@features/chat/hooks/use-voice-session', async (importOriginal) => ({
  ...(await importOriginal<ScanModule8>()),
  exitVoiceSession: mocks.exitVoiceSession,
}));
vi.mock('../../hooks/use-keyboard-shortcuts', async (importOriginal) => {
  const actual = await importOriginal<ScanModule3>();
  return { ...actual, useKeyboardShortcuts: mocks.useKeyboardShortcuts };
});
vi.mock('@shared/utils/browser-utils', async (importOriginal) => {
  const actual = await importOriginal<ScanModule4>();
  return { ...actual, safeClipboard: { ...actual.safeClipboard, writeText: mocks.writeText } };
});

vi.mock('@/features/settings/components/SettingsModalProvider', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSettingsModal: () => ({ openSettings: mocks.openSettings }),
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
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useManagedCloudProjects: () => ({ projects: [], isReady: true }),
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
  const actual = await importOriginal<ScanModule5>();
  return {
    ...actual,
    Sidebar: ({ onNewChat }: { onNewChat?: () => void }) => (
      <button type="button" onClick={onNewChat}>
        New chat
      </button>
    ),
  };
});
vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<ScanModule6>();
  return {
    ...actual,
    LocalByokHandoffDialog: () => null,
  };
});

vi.mock('../../components/dialogs/GlobalSearchDialog', () => ({ GlobalSearchDialog: () => null }));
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
  ...(await importOriginal<ScanModule7>()),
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

import { __resetComposerDraftStorageForTests } from '../../components/Composer/composer-draft-storage';
import WebChatPage from '../WebChatPage';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useBillingStore } from '@shared/stores/web-auth-store';

const workspaceFixture = createWebChatWorkspaceFixture();

function PublicComposer({ children }: { children: ReactNode }) {
  return (
    <CapabilityProvider platform="web" document={null}>
      <workspaceFixture.wrapper>{children}</workspaceFixture.wrapper>
    </CapabilityProvider>
  );
}

function openConversation(): void {
  useChatStore.getState().reset();
  useChatStore.getState().setConversations([
    {
      id: CONVERSATION_ID,
      title: 'Bakery plan',
      createdAt: '2026-11-28T00:00:00.000Z',
      updatedAt: '2026-11-28T00:00:00.000Z',
    },
  ]);
  useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
    {
      id: '00000000-0000-4000-8000-0000000009c1',
      role: 'user',
      content: 'Plan the bakery week',
      createdAt: '2026-11-28T00:00:01.000Z',
    },
    {
      id: '00000000-0000-4000-8000-0000000009c2',
      role: 'assistant',
      content: 'Here is the plan.',
      createdAt: '2026-11-28T00:00:02.000Z',
    },
  ]);
}

function usageAt(weeklyPercent: number): Record<string, unknown> {
  return {
    plan_tier: 'premium',
    usage_percentage: 10,
    session_usage_percentage: 10,
    weekly_usage_percentage: weeklyPercent,
    weekly_reset_at: new Date(Date.now() + 3 * 24 * 60 * 60_000).toISOString(),
    flagship_weekly_usage_percentage: null,
  };
}

describe('dismissing the usage warning', () => {
  beforeEach(() => {
    navigation.sessionId = CONVERSATION_ID;
    window.history.replaceState(null, '', `/chat/${CONVERSATION_ID}`);
    useBillingStore.setState({
      subscription: {
        tier: 'premium',
        display_name: 'Premium',
        status: 'active',
        current_period_end: null,
        plan_name: 'Premium',
      },
      initialized: true,
      isLoading: false,
      error: null,
    });
    window.localStorage.clear();
    window.sessionStorage.clear();
    __resetComposerDraftStorageForTests();
    openConversation();
    managedUsage.current = usageAt(80);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it('keeps it hidden after a reload until usage reaches the next threshold', async () => {
    const first = render(<WebChatPage />, { wrapper: PublicComposer });
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss usage warning' }));
    expect(screen.queryByTestId('usage-warning-banner')).toBeNull();
    first.unmount();

    const reloaded = render(<WebChatPage />, { wrapper: PublicComposer });
    await waitFor(() => expect(document.querySelector('textarea')).not.toBeNull());
    expect(screen.queryByTestId('usage-warning-banner')).toBeNull();
    reloaded.unmount();

    managedUsage.current = usageAt(95);
    render(<WebChatPage />, { wrapper: PublicComposer });
    expect(await screen.findByTestId('usage-warning-banner')).toHaveAttribute(
      'data-severity',
      'critical',
    );
  });
});
