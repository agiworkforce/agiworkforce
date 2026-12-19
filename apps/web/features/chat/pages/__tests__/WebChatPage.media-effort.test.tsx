import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import type { ReactNode } from 'react';
import type { ImageRevisionRequest } from '../../components/ImageGenerationCard';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type ScanModule3 = typeof import('@agiworkforce/ui');
type ScanModule4 = typeof import('@agiworkforce/unified-chat');
type ScanModule5 = typeof import('../../components/ConversationTitleMenu');

vi.mock('@features/chat/hooks/use-media-model-availability', () => ({
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor: () => undefined,
    retry: vi.fn(),
  }),
}));

const mocks = vi.hoisted(() => ({
  sessionId: 'fixture-session',
  userId: 'fixture-user',
  modelId: '',
  temporaryConversation: false,
  generateImage: vi.fn(),
  startVideoGeneration: vi.fn(),
  watchVideoGeneration: vi.fn(),
  regenerateImage: undefined as
    undefined | ((messageId: string, options: ImageRevisionRequest) => Promise<string>),
  deleteMessage: undefined as undefined | ((messageId: string) => void),
  paywallDismiss: undefined as undefined | ((messageId: string) => void),
  routerReplace: vi.fn(),
  openSettings: vi.fn(),
  refreshUsage: vi.fn(),
  createConversation: vi.fn(),
}));

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000401';
const CONVERSATION = {
  id: CONVERSATION_ID,
  title: 'Image persistence fixture',
  createdAt: '2026-08-10T00:00:00.000Z',
  updatedAt: '2026-08-10T00:00:00.000Z',
  isTemporary: false,
};

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    replace: mocks.routerReplace,
    push: vi.fn(),
    back: vi.fn(),
  }),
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
      userId: mocks.userId,
      isSignedIn: true,
      sessionId: mocks.sessionId,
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
  fetchOwnedPreferenceNamespace: async () => ({ browserReplyReady: true }),
  readAutonomousToolApprovalsAllowed: async () => false,
  PREFERENCE_NAMESPACE_SAVED_EVENT: 'agi:preference-namespace-saved',
}));

vi.mock('@/lib/hooks/useConversations', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useConversations: () => ({
    conversations: [],
    isLoading: false,
    createConversation: mocks.createConversation,
    loadConversation: vi.fn(),
    deleteConversation: vi.fn(),
    updateConversation: vi.fn(),
    setActiveConversation: vi.fn(),
  }),
}));

vi.mock('@/features/study/hooks/use-conversation-study-session', async (importOriginal) => ({
  ...(await importOriginal<StudySessionHookModule>()),
  useConversationStudySession: () => ({
    session: null,
    endedHere: false,
    pending: false,
    error: null,
    leave: vi.fn(),
    resume: vi.fn(),
  }),
}));
vi.mock('@/lib/hooks/useManagedUsageSummary', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getWorstUsagePercent: () => 0,
  readManagedUsageBuckets: () => [],
  useManagedUsageSummary: () => ({ usage: null, refresh: mocks.refreshUsage }),
}));

vi.mock('@/lib/hooks/useMediaGeneration', async (importOriginal) => {
  const actual = await importOriginal<ScanModule2>();
  return {
    ...actual,
    useMediaGeneration: () => ({
      generateImage: mocks.generateImage,
      generateVideo: vi.fn(),
      startVideoGeneration: mocks.startVideoGeneration,
      watchVideoGeneration: mocks.watchVideoGeneration,
    }),
  };
});

vi.mock('../../components/Composer/ChatComposerNew', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ChatComposerNew: ({
    onGenerateImage,
    onGenerateVideo,
  }: {
    onGenerateImage?: (prompt: string, options: { aspectRatio: 'auto'; modelId: string }) => void;
    onGenerateVideo?: (
      prompt: string,
      options: {
        modelId: string;
        aspectRatio: string;
        resolution: string;
        durationSecs: number;
        inputImages?: { kind: 'first_frame'; image: { b64_json: string } };
      },
    ) => void;
  }) => (
    <>
      <button
        type="button"
        onClick={() =>
          onGenerateImage?.('synthetic page image prompt', {
            aspectRatio: 'auto',
            modelId: mocks.modelId,
          })
        }
      >
        Trigger image generation
      </button>
      <button
        type="button"
        onClick={() =>
          onGenerateVideo?.('synthetic page video prompt', {
            modelId: mocks.modelId,
            aspectRatio: '9:16',
            resolution: '1080p',
            durationSecs: 8,
          })
        }
      >
        Trigger video generation
      </button>
      <button
        type="button"
        onClick={() =>
          onGenerateVideo?.('synthetic page image video prompt', {
            modelId: mocks.modelId,
            aspectRatio: '9:16',
            resolution: '1080p',
            durationSecs: 8,
            inputImages: { kind: 'first_frame', image: { b64_json: 'Zml4dHVyZQ==' } },
          })
        }
      >
        Trigger video generation from an image
      </button>
    </>
  ),
  SEND_GUARD_BLOCKED: 'fixture-send-guard-blocked',
}));

vi.mock('../../components/messages/ChatMessageList', async (importOriginal) => {
  const { ImageGenerationCard } = await import('../../components/ImageGenerationCard');
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    ChatMessageList: ({
      messages,
      onRegenerateImage,
      onDelete,
      onPaywallDismiss,
    }: {
      messages?: Array<{
        id: string;
        role: string;
        content?: string;
        isStreaming?: boolean;
        metadata?: Record<string, unknown>;
      }>;
      onRegenerateImage?: typeof mocks.regenerateImage;
      onDelete?: typeof mocks.deleteMessage;
      onPaywallDismiss?: typeof mocks.paywallDismiss;
    }) => {
      mocks.regenerateImage = onRegenerateImage;
      mocks.deleteMessage = onDelete;
      mocks.paywallDismiss = onPaywallDismiss;
      return (
        <div data-testid="message-list">
          {messages?.map((message) => {
            const metadata = message.metadata;
            if (message.role !== 'assistant' || metadata?.['toolType'] !== 'image-generation') {
              return null;
            }
            const imageUrl =
              typeof metadata['imageUrl'] === 'string' ? metadata['imageUrl'] : undefined;
            const prompt =
              typeof metadata['imageGenPrompt'] === 'string'
                ? metadata['imageGenPrompt']
                : undefined;
            const aspectRatio = metadata['imageGenAspect'] as
              Parameters<typeof ImageGenerationCard>[0]['aspectRatio'] | undefined;
            const modelId =
              typeof metadata['imageGenModel'] === 'string' ? metadata['imageGenModel'] : undefined;
            const retryAt =
              typeof metadata['imageRetryAt'] === 'string' ? metadata['imageRetryAt'] : undefined;
            return (
              <div key={message.id}>
                {message.content && message.content !== '\u200b' ? <p>{message.content}</p> : null}
                <ImageGenerationCard
                  imageUrl={imageUrl}
                  isGenerating={Boolean(message.isStreaming)}
                  prompt={prompt}
                  aspectRatio={aspectRatio}
                  modelId={modelId}
                  retryAt={retryAt}
                  onRegenerate={
                    onRegenerateImage
                      ? (options) => onRegenerateImage(message.id, options)
                      : undefined
                  }
                />
              </div>
            );
          })}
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
vi.mock('../../hooks/use-free-model-promotion', () => ({
  useFreeModelPromotion: () => ({ ready: true, promotion: null }),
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
type MailSendCapabilityModule = typeof import('../../hooks/useMailSendCapability');

vi.mock('../../hooks/useMailSendCapability', async (importOriginal) => ({
  ...(await importOriginal<MailSendCapabilityModule>()),
  ConversationMailSendScope: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

import WebChatPage from '../WebChatPage';
import { useThinkingStore } from '@shared/stores/thinking-store';

const workspaceFixture = createWebChatWorkspaceFixture();
import { IMAGE_MODELS } from '../../lib/imageGenerationOptions';
import { useImageTranscriptRecoveryStore } from '../../stores/image-transcript-recovery-store';
import { PENDING_CONVERSATION_KEY, useChatStore } from '@shared/stores/web-chat-store';

type StudySessionHookModule =
  typeof import('@/features/study/hooks/use-conversation-study-session');

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const CREATED_CONVERSATION_ID = '00000000-0000-4000-8000-000000000999';

describe('the effort picked in a new chat across a media turn', () => {
  beforeEach(() => {
    const executableModel = IMAGE_MODELS[0];
    if (!executableModel) throw new Error('Canonical image catalog fixture is missing');
    mocks.modelId = executableModel.id;
    mocks.generateImage.mockReset();
    mocks.startVideoGeneration.mockReset();
    mocks.createConversation.mockReset();
    mocks.createConversation.mockResolvedValue({
      ...CONVERSATION,
      id: CREATED_CONVERSATION_ID,
    });
    mocks.generateImage.mockRejectedValue(new Error('stop after the conversation exists'));
    mocks.startVideoGeneration.mockRejectedValue(new Error('stop after the conversation exists'));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return jsonResponse(200, { message: { id: body['id'] } });
      }),
    );
    useImageTranscriptRecoveryStore.getState().reset();
    useChatStore.getState().reset();
    useThinkingStore.setState({ enabled: false, effort: 'medium', byConversation: {} });
    useThinkingStore.getState().setConversationEffort(PENDING_CONVERSATION_KEY, 'xhigh');
  });

  it.each(['image', 'video'] as const)(
    'moves the pending effort onto the chat a first %s turn creates',
    async (kind) => {
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

      fireEvent.click(screen.getByRole('button', { name: `Trigger ${kind} generation` }));

      await waitFor(() => expect(mocks.createConversation).toHaveBeenCalledTimes(1));
      const { byConversation } = useThinkingStore.getState();
      expect(byConversation[CREATED_CONVERSATION_ID]?.effort).toBe('xhigh');
      expect(byConversation[PENDING_CONVERSATION_KEY]).toBeUndefined();
    },
  );
});
