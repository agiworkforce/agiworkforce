import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import { act, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SEND_GUARD_BLOCKED } from '../../components/Composer/ChatComposerNew';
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
) => false | void | typeof SEND_GUARD_BLOCKED | Promise<false | void | typeof SEND_GUARD_BLOCKED>;

type UploadAttempt = {
  id: string;
  content: string;
  files: File[];
  statuses: Array<{ phase: string; error?: string }>;
};

const mocks = vi.hoisted(() => ({
  sdk: {
    loaded: true,
    user: { id: 'fixture-user' },
    session: { id: 'fixture-session', user: { id: 'fixture-user' } },
    signOut: vi.fn(),
  },
  composerOnSend: null as ComposerOnSend | null,
  effortLabels: [] as string[],
  composerDroppedFiles: null as File[] | null,
  composerConversationId: null as string | null,
  composerPrefillText: undefined as string | undefined,
  composerUploadAttempt: null as UploadAttempt | null,
  retryAttachmentUpload: null as ((index: number) => void) | null,
  removeAttachmentUpload: null as ((index: number) => void) | null,
  sendMessage: vi.fn(async (_content: string, ..._rest: unknown[]) => true),
  createConversation: vi.fn(async () => ({
    id: 'real-conversation-id',
    title: 'New Chat',
    createdAt: '2026-09-03T00:00:00.000Z',
    updatedAt: '2026-09-03T00:00:00.000Z',
  })),
  uploadChatAttachments: vi.fn(),
  keptSettle: vi.fn(),
  keptDiscard: vi.fn(async (_authority: unknown) => undefined),
  toastError: vi.fn(),
  uploadResolvers: [] as Array<(value: unknown[]) => void>,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/chat',
}));

vi.mock('@clerk/nextjs', () => ({
  useAuth: () => ({
    getToken: async () => 'fixture-token',
    isLoaded: true,
    userId: 'fixture-user',
    sessionId: 'fixture-session',
    isSignedIn: true,
  }),
  useClerk: () => mocks.sdk,
  useUser: () => ({ user: null }),
}));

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
  ...(await importOriginal<Record<string, unknown>>()),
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
    ...(await importOriginal<Record<string, unknown>>()),
    useConversations: () => ({
      conversations: [],
      isLoading: false,
      listError: null,
      getConversationLoadError: () => null,
      createConversation: mocks.createConversation,
      loadConversation: vi.fn(),
      deleteConversation: vi.fn(),
      updateConversation: vi.fn(async () => true),
      // Delegates to the real store, matching production: this hook's
      // `setActiveConversation` IS what keeps `activeConversationId` in step
      // with the id `sendContent` just claimed. A no-op mock here made the
      // page believe a route change was still pending and stopped rendering
      // any composer at all for the rest of the test.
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

type AttachmentUploadModule = typeof import('../../services/chat-attachment-upload');
vi.mock('../../services/chat-attachment-upload', async (importOriginal) => ({
  ...(await importOriginal<AttachmentUploadModule>()),
  uploadChatAttachments: mocks.uploadChatAttachments,
  releaseStagedChatAttachment: async () => undefined,
}));

vi.mock('../../components/Composer/ChatComposerNew', async (importOriginal) => {
  const { useThinkingStore } = await import('@shared/stores/thinking-store');
  const { PENDING_CONVERSATION_KEY } = await import('@shared/stores/web-chat-store');
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    ChatComposerNew: (props: { onSend: ComposerOnSend; conversationId?: string | null }) => {
      mocks.composerOnSend = props.onSend;
      const effort = useThinkingStore(
        (s) => s.byConversation[props.conversationId ?? PENDING_CONVERSATION_KEY]?.effort,
      );
      mocks.effortLabels.push(effort ?? 'default');
      return null;
    },
    SEND_GUARD_BLOCKED: 'guard-blocked',
  };
});
vi.mock('../../components/messages/ChatMessageList', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ChatMessageList: () => null,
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
  ResearchPanel: () => null,
  ResearchToggleButton: () => null,
}));
vi.mock('@shared/components/agi/SidebarWordmark', () => ({ SidebarWordmark: () => null }));

import WebChatPage from '../WebChatPage';
const workspaceFixture = createWebChatWorkspaceFixture();
import { PENDING_CONVERSATION_KEY, useChatStore } from '@shared/stores/web-chat-store';
import { useThinkingStore } from '@shared/stores/thinking-store';

describe('WebChatPage effort across the first send', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
    useThinkingStore.setState({ enabled: false, effort: 'medium', byConversation: {} });
    mocks.composerOnSend = null;
    mocks.effortLabels = [];
    mocks.createConversation.mockClear();
    mocks.sendMessage.mockReset();
  });

  it('carries the effort picked on the new-chat page to the saved conversation id without showing the default', async () => {
    useThinkingStore.getState().setConversationEffort(PENDING_CONVERSATION_KEY, 'max');
    mocks.sendMessage.mockImplementationOnce(async (_content: string, ...rest: unknown[]) => {
      const options = rest[0] as { ensureConversationId?: () => Promise<string | null> };
      await options.ensureConversationId?.();
      return true;
    });
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(mocks.composerOnSend).not.toBeNull());
    expect(mocks.effortLabels.at(-1)).toBe('max');

    mocks.effortLabels = [];
    await act(async () => {
      await mocks.composerOnSend!('hello', [], undefined, {});
    });
    await waitFor(() => expect(mocks.createConversation).toHaveBeenCalled());

    expect(useThinkingStore.getState().byConversation['real-conversation-id']?.effort).toBe('max');
    expect(mocks.effortLabels.length).toBeGreaterThan(0);
    expect(mocks.effortLabels).not.toContain('default');
  });
});
