import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import type { ReactNode } from 'react';
import type { ImageRevisionRequest } from '../../components/ImageGenerationCard';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type SonnerModule = typeof import('sonner');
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
  newChat: false,
  returnedFiles: undefined as undefined | File[] | null,
  createConversation: vi.fn(),
  uploadChatAttachments: vi.fn(),
  generateImage: vi.fn(),
  followImage: vi.fn(),
  startVideoGeneration: vi.fn(),
  watchVideoGeneration: vi.fn(),
  regenerateImage: undefined as
    undefined | ((messageId: string, options: ImageRevisionRequest) => Promise<string>),
  deleteMessage: undefined as undefined | ((messageId: string) => void),
  retryVideo: undefined as undefined | ((messageId: string) => void),
  paywallDismiss: undefined as undefined | ((messageId: string) => void),
  deleteVariant: undefined as undefined | ((messageId: string) => void),
  pinMessage: undefined as undefined | ((messageId: string) => void),
  reactToMessage: undefined as
    undefined | ((messageId: string, reaction: 'up' | 'down' | null) => void),
  toastError: vi.fn(),
  routerReplace: vi.fn(),
  openSettings: vi.fn(),
  refreshUsage: vi.fn(),
}));

vi.mock('sonner', async (importOriginal) => {
  const actual = await importOriginal<SonnerModule>();
  return { ...actual, toast: Object.assign(vi.fn(), actual.toast, { error: mocks.toastError }) };
});

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000401';
const GENERATED_ASSET_URL = '/api/files/00000000-0000-4000-8000-000000000402';
const SOURCE_PICTURE = new File(['fixture'], 'picture.png', { type: 'image/png' });
const STORED_PICTURE = {
  id: '00000000-0000-4000-8000-000000000403',
  assetId: '00000000-0000-4000-8000-000000000403',
  type: 'image' as const,
  name: 'picture.png',
  mimeType: 'image/png',
  url: '/api/files/00000000-0000-4000-8000-000000000403',
};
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
  useParams: () => (mocks.newChat ? {} : { sessionId: CONVERSATION_ID }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => (mocks.newChat ? '/chat' : `/chat/${CONVERSATION_ID}`),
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
    conversations: [{ ...CONVERSATION, isTemporary: mocks.temporaryConversation }],
    isLoading: false,
    createConversation: mocks.createConversation,
    loadConversation: vi.fn(),
    refreshOpenConversation: vi.fn(async () => undefined),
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
      followImage: mocks.followImage,
      generateVideo: vi.fn(),
      startVideoGeneration: mocks.startVideoGeneration,
      watchVideoGeneration: mocks.watchVideoGeneration,
    }),
  };
});

type UploadModule = typeof import('../../services/chat-attachment-upload');
vi.mock('@features/chat/services/chat-attachment-upload', async (importOriginal) => ({
  ...(await importOriginal<UploadModule>()),
  uploadChatAttachments: mocks.uploadChatAttachments,
}));

vi.mock('../../components/Composer/ChatComposerNew', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ChatComposerNew: ({
    onGenerateImage,
    onGenerateVideo,
    droppedFiles,
  }: {
    droppedFiles?: File[] | null;
    onGenerateImage?: (
      prompt: string,
      options: {
        aspectRatio: 'auto';
        modelId: string;
        edit?: { operation: 'edit'; sourceImage: File };
        files?: File[];
      },
    ) => void;
    onGenerateVideo?: (
      prompt: string,
      options: {
        modelId: string;
        aspectRatio: string;
        resolution: string;
        durationSecs: number;
        inputImages?: { kind: 'first_frame'; image: { b64_json: string } };
        files?: File[];
      },
    ) => void;
  }) => {
    mocks.returnedFiles = droppedFiles ?? mocks.returnedFiles;
    return (
      <>
        <button
          type="button"
          onClick={() =>
            onGenerateImage?.('synthetic page picture edit', {
              aspectRatio: 'auto',
              modelId: mocks.modelId,
              edit: { operation: 'edit', sourceImage: SOURCE_PICTURE },
              files: [SOURCE_PICTURE],
            })
          }
        >
          Trigger picture edit
        </button>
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
              files: [SOURCE_PICTURE],
            })
          }
        >
          Trigger video generation from an image
        </button>
      </>
    );
  },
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
      onDeleteVariant,
      onPin,
      onReact,
      onRetryVideo,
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
      onDeleteVariant?: typeof mocks.deleteVariant;
      onPin?: typeof mocks.pinMessage;
      onReact?: typeof mocks.reactToMessage;
      onRetryVideo?: typeof mocks.retryVideo;
      onPaywallDismiss?: typeof mocks.paywallDismiss;
    }) => {
      mocks.regenerateImage = onRegenerateImage;
      mocks.deleteMessage = onDelete;
      mocks.deleteVariant = onDeleteVariant;
      mocks.pinMessage = onPin;
      mocks.reactToMessage = onReact;
      mocks.retryVideo = onRetryVideo;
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
vi.mock('../../hooks/useMailSendCapability', () => ({
  ConversationMailSendScope: ({ children }: { children?: ReactNode }) => <>{children}</>,
  MessageMailSendScope: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

import { ManagedCloudMessageMarkSchema } from '@agiworkforce/cloud-contracts';
import { toast } from 'sonner';
import WebChatPage from '../WebChatPage';

const workspaceFixture = createWebChatWorkspaceFixture();
import { IMAGE_MODELS } from '../../lib/imageGenerationOptions';
import { useImageTranscriptRecoveryStore } from '../../stores/image-transcript-recovery-store';
import { trackMessageSave } from '../../lib/pending-message-saves';
import { CHAT_MESSAGE_PERSISTENCE_TIMEOUT_MS } from '@shared/config/network';
import {
  selectDraftContent,
  useChatStore,
  type MessageMetadata,
} from '@shared/stores/web-chat-store';
import { MediaGenerationApiError } from '@/lib/hooks/useMediaGeneration';

type StudySessionHookModule =
  typeof import('@/features/study/hooks/use-conversation-study-session');

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function capturedDeleteMessage(): (messageId: string) => void {
  const handler = mocks.deleteMessage;
  if (!handler) throw new Error('ChatMessageList delete handler was not captured');
  return handler;
}

function generatedImageResult(imageUrl = GENERATED_ASSET_URL, modelId = mocks.modelId) {
  const model = IMAGE_MODELS.find((candidate) => candidate.id === modelId);
  if (!model) throw new Error('Canonical image result fixture is missing');
  return { imageUrl, provider: model.provider, model: model.id };
}

describe('WebChatPage paid image transcript recovery', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    const executableModel = IMAGE_MODELS[0];
    if (!executableModel) throw new Error('Canonical image catalog fixture is missing');
    mocks.sessionId = 'fixture-session';
    mocks.userId = 'fixture-user';
    mocks.modelId = executableModel.id;
    mocks.temporaryConversation = false;
    mocks.newChat = false;
    mocks.returnedFiles = undefined;
    mocks.createConversation.mockReset();
    mocks.uploadChatAttachments.mockReset();
    mocks.uploadChatAttachments.mockResolvedValue([STORED_PICTURE]);
    mocks.generateImage.mockReset();
    mocks.followImage.mockReset();
    mocks.startVideoGeneration.mockReset();
    mocks.watchVideoGeneration.mockReset();
    mocks.regenerateImage = undefined;
    mocks.deleteMessage = undefined;
    mocks.routerReplace.mockReset();
    mocks.refreshUsage.mockReset();

    useImageTranscriptRecoveryStore.getState().reset();
    useChatStore.getState().reset();
    useChatStore.getState().setConversations([CONVERSATION]);
    useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, []);
  });

  it.each(['image', 'video'] as const)(
    'does not start %s after its prompt save crosses a session change',
    async (kind) => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        await gate;
        return jsonResponse(200, { message: { id: body['id'] } });
      });
      vi.stubGlobal('fetch', fetchMock);
      const view = render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
      fireEvent.click(screen.getByRole('button', { name: `Trigger ${kind} generation` }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      mocks.sessionId = 'replacement-session';
      view.rerender(<WebChatPage />);
      await act(async () => {
        release();
        await gate;
      });
      expect(mocks.generateImage).not.toHaveBeenCalled();
      expect(mocks.startVideoGeneration).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(useImageTranscriptRecoveryStore.getState().recoveries).toEqual({});
    },
  );

  it('refuses video provider start after a placeholder save crosses sessions', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      if (body['role'] === 'assistant') await gate;
      return jsonResponse(200, { message: { id: body['id'] } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const view = render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Trigger video generation' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    mocks.sessionId = 'replacement-session';
    view.rerender(<WebChatPage />);
    await act(async () => {
      release();
      await gate;
    });
    expect(mocks.startVideoGeneration).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('keeps same-session image work alive across a page remount', async () => {
    let resolveImage!: (image: ReturnType<typeof generatedImageResult>) => void;
    const image = new Promise<ReturnType<typeof generatedImageResult>>((resolve) => {
      resolveImage = resolve;
    });
    mocks.generateImage.mockReturnValue(image);
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return jsonResponse(200, { message: { id: body['id'] } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const first = render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Trigger image generation' }));
    await waitFor(() => expect(mocks.generateImage).toHaveBeenCalledTimes(1));
    first.unmount();
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await act(async () => {
      resolveImage(generatedImageResult());
      await image;
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(
      useChatStore
        .getState()
        .messagesByConversation[CONVERSATION_ID]?.some(
          (message) => message.metadata?.imageUrl === GENERATED_ASSET_URL,
        ),
    ).toBe(true);
    expect(mocks.generateImage).toHaveBeenCalledTimes(1);
  });

  it('keeps a retired prompt recovery owner across a remount instead of recapturing', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(403, { error: { message: 'prompt refused' } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const first = render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Trigger image generation' }));
    await screen.findByText('Image request was not sent');
    const recovery = Object.values(useImageTranscriptRecoveryStore.getState().recoveries)[0];
    expect(recovery?.authority).toBeDefined();
    mocks.sessionId = 'replacement-session';
    first.rerender(<WebChatPage />);
    expect(recovery?.authority?.isCurrent()).toBe(false);
    first.unmount();
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Retry save and create image' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mocks.generateImage).not.toHaveBeenCalled();
    expect(
      useImageTranscriptRecoveryStore.getState().recoveries[recovery!.assistantMessageId]
        ?.authority,
    ).toBe(recovery!.authority);
  });

  it('suppresses late image publication and persistence after a replacement account', async () => {
    let resolveImage!: (image: ReturnType<typeof generatedImageResult>) => void;
    const image = new Promise<ReturnType<typeof generatedImageResult>>((resolve) => {
      resolveImage = resolve;
    });
    mocks.generateImage.mockReturnValue(image);
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return jsonResponse(200, { message: { id: body['id'] } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const view = render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Trigger image generation' }));
    await waitFor(() => expect(mocks.generateImage).toHaveBeenCalledTimes(1));
    mocks.userId = 'replacement-user';
    mocks.sessionId = 'replacement-session';
    view.rerender(<WebChatPage />);
    await act(async () => {
      resolveImage(generatedImageResult());
      await image;
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(
      useChatStore
        .getState()
        .messagesByConversation[CONVERSATION_ID]?.some(
          (message) => message.metadata?.imageUrl === GENERATED_ASSET_URL,
        ),
    ).toBe(false);
    expect(useImageTranscriptRecoveryStore.getState().recoveries).toEqual({});
  });

  it('persists a definite video-start HTTP failure after both transcript rows and before reload', async () => {
    const events: string[] = [];
    const requests: Array<{ url: string; method: string; body: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      requests.push({ url, method, body });
      if (method === 'PATCH') {
        events.push('failure-cas');
        return jsonResponse(200, {
          ok: true,
          applied: true,
          message: {
            content: 'Video generation failed: Provider unavailable',
            model: null,
            provider: null,
            metadata: {
              toolType: 'video-generation',
              videoStatus: 'failed',
              videoError: 'Provider unavailable',
            },
          },
        });
      }
      events.push(body['role'] === 'user' ? 'prompt-persisted' : 'placeholder-persisted');
      return jsonResponse(200, { message: { id: body['id'] } });
    });
    vi.stubGlobal('fetch', fetchMock);
    mocks.startVideoGeneration.mockImplementation(async () => {
      events.push('provider-start-attempt');
      throw new MediaGenerationApiError('Provider unavailable', {
        status: 503,
        code: 'service_unavailable',
      });
    });
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    fireEvent.click(screen.getByRole('button', { name: 'Trigger video generation' }));

    await waitFor(() => expect(events).toContain('failure-cas'));
    expect(mocks.startVideoGeneration).toHaveBeenCalledWith(
      'synthetic page video prompt',
      expect.objectContaining({
        modelId: mocks.modelId,
        aspectRatio: '9:16',
        resolution: '1080p',
        durationSecs: 8,
      }),
    );
    expect(events).toEqual([
      'prompt-persisted',
      'placeholder-persisted',
      'provider-start-attempt',
      'failure-cas',
    ]);
    expect(mocks.watchVideoGeneration).not.toHaveBeenCalled();
    const casRequest = requests.find((request) => request.method === 'PATCH');
    expect(casRequest).toMatchObject({
      url: expect.stringMatching(/\/messages\/[0-9a-f-]+$/i),
      body: { videoStartFailure: { publicError: 'Provider unavailable' } },
    });
    const assistant = useChatStore
      .getState()
      .messagesByConversation[CONVERSATION_ID]?.find((message) => message.role === 'assistant');
    expect(assistant).toMatchObject({
      content: 'Video generation failed: Provider unavailable',
      isStreaming: false,
      metadata: {
        toolType: 'video-generation',
        videoStatus: 'failed',
        videoError: 'Provider unavailable',
      },
    });
  });

  it('hands the composer input images to the video start request', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        if (init?.method === 'PATCH') {
          return jsonResponse(200, {
            ok: true,
            applied: true,
            message: { content: 'Video generation failed: Provider unavailable', metadata: {} },
          });
        }
        return jsonResponse(200, { message: { id: body['id'] } });
      }),
    );
    mocks.startVideoGeneration.mockRejectedValue(
      new MediaGenerationApiError('Provider unavailable', {
        status: 503,
        code: 'service_unavailable',
      }),
    );
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    fireEvent.click(screen.getByRole('button', { name: 'Trigger video generation from an image' }));

    await waitFor(() => expect(mocks.startVideoGeneration).toHaveBeenCalledTimes(1));
    expect(mocks.startVideoGeneration).toHaveBeenCalledWith(
      'synthetic page image video prompt',
      expect.objectContaining({
        inputImages: { kind: 'first_frame', image: { b64_json: 'Zml4dHVyZQ==' } },
      }),
    );
  });

  it.each([
    ['picture', 'Trigger picture edit', 'synthetic page picture edit'],
    ['video', 'Trigger video generation from an image', 'synthetic page image video prompt'],
  ])(
    'gives the words and files of a %s request back when its chat could not be made',
    async (_kind, trigger, prompt) => {
      mocks.newChat = true;
      mocks.createConversation.mockResolvedValue(null);
      useChatStore.getState().reset();
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

      fireEvent.click(screen.getByRole('button', { name: trigger }));

      await waitFor(() => expect(selectDraftContent(null)(useChatStore.getState())).toBe(prompt));
      expect(mocks.returnedFiles).toEqual([SOURCE_PICTURE]);
      expect(mocks.createConversation).toHaveBeenCalledTimes(1);
      expect(mocks.generateImage).not.toHaveBeenCalled();
      expect(mocks.startVideoGeneration).not.toHaveBeenCalled();
    },
  );

  const savedRows = (fetchMock: ReturnType<typeof vi.fn>) =>
    fetchMock.mock.calls
      .map(([, init]) => JSON.parse(String((init as RequestInit | undefined)?.body ?? '{}')))
      .filter((body) => body['role']);
  const savedUserRow = (fetchMock: ReturnType<typeof vi.fn>) =>
    savedRows(fetchMock).findLast((body) => body['role'] === 'user');
  const savesEveryRow = () =>
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return jsonResponse(200, { message: { id: body['id'] } });
    });
  const uploadStillRunning = () => {
    let finish!: () => void;
    mocks.uploadChatAttachments.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve([STORED_PICTURE]);
        }),
    );
    return { finish: () => act(async () => finish()) };
  };
  const shownUserMessage = () =>
    useChatStore
      .getState()
      .messagesByConversation[CONVERSATION_ID]?.find((message) => message.role === 'user');

  it.each([
    ['picture edit', 'Trigger picture edit'],
    ['video', 'Trigger video generation from an image'],
  ])(
    'shows the picture a %s was made from on its message, and saves it there',
    async (_k, name) => {
      const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return jsonResponse(200, { message: { id: body['id'] } });
      });
      vi.stubGlobal('fetch', fetchMock);
      mocks.generateImage.mockResolvedValue(generatedImageResult());
      mocks.startVideoGeneration.mockReturnValue(new Promise(() => undefined));
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

      fireEvent.click(screen.getByRole('button', { name }));

      await waitFor(() =>
        expect(savedUserRow(fetchMock)?.['metadata']).toEqual({ attachments: [STORED_PICTURE] }),
      );
      expect(shownUserMessage()?.attachments).toEqual([STORED_PICTURE]);
      expect(mocks.uploadChatAttachments).toHaveBeenCalledWith(
        [SOURCE_PICTURE],
        expect.objectContaining({ conversationId: CONVERSATION_ID, temporary: false }),
        expect.anything(),
      );
    },
  );

  it.each([
    ['picture edit', 'Trigger picture edit', mocks.generateImage],
    ['video', 'Trigger video generation from an image', mocks.startVideoGeneration],
  ])(
    'saves and works on a %s while its picture still uploads, and adds the picture after',
    async (_k, name, provider) => {
      const fetchMock = savesEveryRow();
      vi.stubGlobal('fetch', fetchMock);
      provider.mockReturnValue(new Promise(() => undefined));
      const upload = uploadStillRunning();
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

      fireEvent.click(screen.getByRole('button', { name }));

      await waitFor(() => expect(provider).toHaveBeenCalledTimes(1));
      const working = useChatStore
        .getState()
        .messagesByConversation[CONVERSATION_ID]?.find((message) => message.role === 'assistant');
      expect(working?.isStreaming).toBe(true);
      expect(savedUserRow(fetchMock)?.['content']).toBe(shownUserMessage()?.content);
      expect(shownUserMessage()?.attachments).toBeUndefined();

      await upload.finish();

      await waitFor(() =>
        expect(savedUserRow(fetchMock)).toMatchObject({
          id: shownUserMessage()?.id,
          content: shownUserMessage()?.content,
          metadata: { attachments: [STORED_PICTURE] },
        }),
      );
      expect(shownUserMessage()?.attachments).toEqual([STORED_PICTURE]);
      expect(provider).toHaveBeenCalledTimes(1);
    },
  );

  describe('in a branched chat, where the row saved last is where the reader is', () => {
    const EARLIER_ID = '00000000-0000-4000-8000-000000000404';
    beforeEach(() => {
      useChatStore
        .getState()
        .setActiveConversationWithMessages(
          CONVERSATION_ID,
          [{ id: EARLIER_ID, role: 'assistant', content: 'earlier', createdAt: '2026-08-10' }],
          EARLIER_ID,
        );
      mocks.generateImage.mockResolvedValue(generatedImageResult());
    });
    const savedRoles = (fetchMock: ReturnType<typeof vi.fn>) =>
      savedRows(fetchMock).map((body) => body['role']);

    const shownIds = () => useChatStore.getState().messages.map((message) => message.id);

    it.each([
      ['picture', 'Trigger image generation', mocks.generateImage],
      ['video', 'Trigger video generation', mocks.startVideoGeneration],
    ])(
      'shows a %s request and its working card, and saves both where they show',
      async (_kind, name, provider) => {
        const fetchMock = savesEveryRow();
        vi.stubGlobal('fetch', fetchMock);
        provider.mockReturnValue(new Promise(() => undefined));
        render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

        fireEvent.click(screen.getByRole('button', { name }));

        await waitFor(() => expect(provider).toHaveBeenCalledTimes(1));
        const request = shownUserMessage();
        const working = useChatStore.getState().messages.at(-1);
        expect(shownIds()).toEqual([EARLIER_ID, request?.id, working?.id]);
        expect(working).toMatchObject({ role: 'assistant', isStreaming: true });
        expect(savedUserRow(fetchMock)?.['parentId']).toBe(EARLIER_ID);
      },
    );

    it('keeps the answer under its request when another version was opened meanwhile', async () => {
      const fetchMock = savesEveryRow();
      vi.stubGlobal('fetch', fetchMock);
      let finish!: (result: ReturnType<typeof generatedImageResult>) => void;
      mocks.generateImage.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
      fireEvent.click(screen.getByRole('button', { name: 'Trigger image generation' }));
      await waitFor(() => expect(mocks.generateImage).toHaveBeenCalledTimes(1));
      act(() => useChatStore.getState().setActiveLeaf(CONVERSATION_ID, EARLIER_ID));

      await act(async () => finish(generatedImageResult()));

      await waitFor(() => expect(savedRoles(fetchMock)).toEqual(['user', 'assistant']));
      expect(savedRows(fetchMock).at(-1)?.['parentId']).toBe(shownUserMessage()?.id);
    });

    it('retries an unsaved request while the reader is on another version, and shows it', async () => {
      let serverFails = true;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
          if (serverFails) return jsonResponse(403, { error: { message: 'refused' } });
          const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
          return jsonResponse(200, { message: { id: body['id'] } });
        }),
      );
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
      fireEvent.click(screen.getByRole('button', { name: 'Trigger image generation' }));
      const retry = await screen.findByRole('button', { name: 'Retry save and create image' });
      act(() => useChatStore.getState().setActiveLeaf(CONVERSATION_ID, EARLIER_ID));

      serverFails = false;
      fireEvent.click(retry);

      await waitFor(() => expect(mocks.generateImage).toHaveBeenCalledTimes(1));
      expect(shownIds()).toEqual([
        EARLIER_ID,
        shownUserMessage()?.id,
        useChatStore.getState().messagesByConversation[CONVERSATION_ID]?.at(-1)?.id,
      ]);
    });

    it('sends the next request after one that was never saved', async () => {
      const unsaved = '00000000-0000-4000-8000-000000000405';
      useChatStore
        .getState()
        .addMessage(
          { id: unsaved, role: 'user', content: 'never saved', createdAt: '2026-08-11' },
          CONVERSATION_ID,
        );
      const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return body['parentId'] === unsaved
          ? jsonResponse(404, { error: { message: 'Parent message not found' } })
          : jsonResponse(200, { message: { id: body['id'] } });
      });
      vi.stubGlobal('fetch', fetchMock);
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

      fireEvent.click(screen.getByRole('button', { name: 'Trigger image generation' }));

      await waitFor(() => expect(mocks.generateImage).toHaveBeenCalledTimes(1));
    });

    it('saves the answer after the picture', async () => {
      const fetchMock = savesEveryRow();
      vi.stubGlobal('fetch', fetchMock);
      const upload = uploadStillRunning();
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
      fireEvent.click(screen.getByRole('button', { name: 'Trigger picture edit' }));
      await waitFor(() => expect(mocks.generateImage).toHaveBeenCalledTimes(1));

      await upload.finish();

      await waitFor(() => expect(savedRoles(fetchMock)).toEqual(['user', 'user', 'assistant']));
    });

    it('puts the reader back on the waiting card once the picture is saved', async () => {
      const fetchMock = savesEveryRow();
      vi.stubGlobal('fetch', fetchMock);
      mocks.generateImage.mockImplementation(
        async (_prompt: string, options: { beforeRequest?: (key: string) => Promise<void> }) => {
          await options.beforeRequest?.('fixture-request-key');
          return new Promise(() => undefined);
        },
      );
      const upload = uploadStillRunning();
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
      fireEvent.click(screen.getByRole('button', { name: 'Trigger picture edit' }));
      await waitFor(() => expect(savedRoles(fetchMock)).toEqual(['user', 'assistant']));

      await upload.finish();

      await waitFor(() =>
        expect(savedRoles(fetchMock)).toEqual(['user', 'assistant', 'user', 'assistant']),
      );
      expect(savedRows(fetchMock).at(-1)).toEqual(savedRows(fetchMock).at(1));
    });

    it('stops a stalled upload, and never saves the message again after the answer', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const fetchMock = savesEveryRow();
      vi.stubGlobal('fetch', fetchMock);
      uploadStillRunning();
      const said = vi.spyOn(toast, 'error');
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
      fireEvent.click(screen.getByRole('button', { name: 'Trigger picture edit' }));
      await waitFor(() => expect(mocks.generateImage).toHaveBeenCalledTimes(1));
      expect(savedRoles(fetchMock)).toEqual(['user']);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(CHAT_MESSAGE_PERSISTENCE_TIMEOUT_MS);
      });

      await waitFor(() => expect(savedRoles(fetchMock)).toEqual(['user', 'assistant']));
      expect(said).toHaveBeenCalledTimes(1);
      said.mockRestore();
    });
  });

  it('says nothing of the picture when the request was not sent, and stores it on Retry', async () => {
    let serverFails = true;
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (serverFails) return jsonResponse(403, { error: { message: 'refused' } });
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return jsonResponse(200, { message: { id: body['id'] } });
    });
    vi.stubGlobal('fetch', fetchMock);
    mocks.uploadChatAttachments.mockImplementation(async () => {
      if (serverFails) throw new Error('The upload failed.');
      return [STORED_PICTURE];
    });
    mocks.generateImage.mockResolvedValue(generatedImageResult());
    const said = vi.spyOn(toast, 'error');
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    fireEvent.click(screen.getByRole('button', { name: 'Trigger picture edit' }));
    const retry = await screen.findByRole('button', { name: 'Retry save and create image' });
    expect(said).not.toHaveBeenCalled();
    expect(mocks.generateImage).not.toHaveBeenCalled();

    serverFails = false;
    fireEvent.click(retry);

    await waitFor(() =>
      expect(savedUserRow(fetchMock)?.['metadata']).toEqual({ attachments: [STORED_PICTURE] }),
    );
    expect(shownUserMessage()?.attachments).toEqual([STORED_PICTURE]);
    expect(mocks.generateImage).toHaveBeenCalledTimes(1);
    said.mockRestore();
  });

  it('stores the picture of a failed video with the message its retry makes', async () => {
    const fetchMock = savesEveryRow();
    vi.stubGlobal('fetch', fetchMock);
    mocks.uploadChatAttachments.mockRejectedValueOnce(new Error('The upload failed.'));
    const started = { taskId: 'fixture-task', status: 'queued', provider: 'google' };
    mocks.startVideoGeneration.mockResolvedValue({ ...started, model: mocks.modelId });
    mocks.watchVideoGeneration.mockResolvedValue({ status: 'failed', error: 'It failed.' });
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Trigger video generation from an image' }));
    const failedVideo = () =>
      useChatStore
        .getState()
        .messagesByConversation[CONVERSATION_ID]?.find(
          (message) => message.metadata?.videoRetryable === true,
        );
    await waitFor(() => expect(failedVideo()).toBeDefined());
    expect(shownUserMessage()?.attachments).toBeUndefined();

    await act(async () => mocks.retryVideo?.(failedVideo()!.id));

    await waitFor(() =>
      expect(savedUserRow(fetchMock)?.['metadata']).toEqual({ attachments: [STORED_PICTURE] }),
    );
    expect(mocks.startVideoGeneration).toHaveBeenCalledTimes(2);
  });

  it('still makes the picture when the one it is made from cannot be stored', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return jsonResponse(200, { message: { id: body['id'] } });
    });
    vi.stubGlobal('fetch', fetchMock);
    mocks.uploadChatAttachments.mockRejectedValue(new Error('Your storage is full.'));
    mocks.generateImage.mockResolvedValue(generatedImageResult());
    const said = vi.spyOn(toast, 'error');
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    fireEvent.click(screen.getByRole('button', { name: 'Trigger picture edit' }));

    await waitFor(() => expect(mocks.generateImage).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(said).toHaveBeenCalled());
    expect(said).toHaveBeenCalledWith(
      'Your picture could not be saved with your message. Your request is not affected.',
      { description: 'Your storage is full.' },
    );
    expect(shownUserMessage()?.attachments).toBeUndefined();
    said.mockRestore();
  });

  describe('an image that is still being made when the page is reloaded', () => {
    const KEY = 'fixture-request-key';
    type GenerateOptions = { beforeRequest?: (key: string) => Promise<void> };
    const savedCards = (fetchMock: ReturnType<typeof vi.fn>) =>
      savedRows(fetchMock).filter((body) => body['role'] === 'assistant') as Array<{
        id: string;
        metadata: MessageMetadata;
      }>;
    const reopenWith = (card: { id: string; metadata: MessageMetadata }) => {
      const loaded = JSON.parse(JSON.stringify(card)) as typeof card;
      useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
        {
          id: '00000000-0000-4000-8000-000000000410',
          role: 'user',
          content: 'synthetic page image prompt',
          createdAt: '2026-08-10T00:01:00.000Z',
        },
        {
          id: loaded.id,
          role: 'assistant',
          content: '\u200b',
          createdAt: '2026-08-10T00:01:01.000Z',
          isStreaming: false,
          metadata: loaded.metadata,
        },
      ]);
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    };

    async function reloadedNewImage(fetchMock: ReturnType<typeof vi.fn>) {
      mocks.generateImage.mockImplementation(async (_prompt: string, options: GenerateOptions) => {
        await options.beforeRequest?.(KEY);
        return new Promise(() => undefined);
      });
      vi.stubGlobal('fetch', fetchMock);
      const view = render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
      fireEvent.click(screen.getByRole('button', { name: 'Trigger image generation' }));
      await waitFor(() => expect(savedCards(fetchMock)).toHaveLength(1));
      const [card] = savedCards(fetchMock);
      view.unmount();
      useImageTranscriptRecoveryStore.getState().reset();
      return card!;
    }

    it('saves its card first, and shows the image there after the reload', async () => {
      const fetchMock = savesEveryRow();
      const card = await reloadedNewImage(fetchMock);
      expect(card.metadata).toMatchObject({
        toolType: 'image-generation',
        imagePending: { requestKey: KEY, prompt: 'synthetic page image prompt', aspect: 'auto' },
      });
      let finish!: (result: ReturnType<typeof generatedImageResult>) => void;
      mocks.followImage.mockReturnValue(new Promise((resolve) => (finish = resolve)));

      reopenWith(card);

      await waitFor(() => expect(mocks.followImage).toHaveBeenCalledTimes(1));
      expect(mocks.followImage).toHaveBeenCalledWith(
        KEY,
        expect.objectContaining({ cancelScope: CONVERSATION_ID }),
      );
      expect(useChatStore.getState().messages.at(-1)).toMatchObject({
        id: card.id,
        isStreaming: true,
      });

      await act(async () => finish(generatedImageResult()));

      await waitFor(() => expect(savedCards(fetchMock)).toHaveLength(2));
      const saved = savedCards(fetchMock).at(-1)!;
      expect(saved.id).toBe(card.id);
      expect(saved.metadata.imageUrl).toBe(GENERATED_ASSET_URL);
      expect(saved.metadata.imagePending).toBeUndefined();
      expect(useChatStore.getState().messages.at(-1)).toMatchObject({
        isStreaming: false,
        metadata: { imageUrl: GENERATED_ASSET_URL },
      });
      expect(mocks.generateImage).toHaveBeenCalledTimes(1);
      expect(mocks.followImage).toHaveBeenCalledTimes(1);
    });

    it('offers Try again when the image was never started, and leaves the saved card alone', async () => {
      const fetchMock = savesEveryRow();
      const card = await reloadedNewImage(fetchMock);
      mocks.followImage.mockRejectedValue(
        new MediaGenerationApiError('This image was not started. Try again.', {
          code: 'image_not_started',
        }),
      );

      reopenWith(card);

      expect(await screen.findByText(/This image was not started/)).toBeVisible();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
      expect(savedCards(fetchMock)).toHaveLength(1);
      expect(mocks.followImage).toHaveBeenCalledTimes(1);
    });

    it('keeps the image a card shows as an earlier version of the one asked for before the reload', async () => {
      const fetchMock = savesEveryRow();
      vi.stubGlobal('fetch', fetchMock);
      const shown = '/api/files/00000000-0000-4000-8000-000000000404';
      mocks.generateImage.mockImplementation(async (_prompt: string, options: GenerateOptions) => {
        await options.beforeRequest?.(KEY);
        return new Promise(() => undefined);
      });
      reopenWith({
        id: '00000000-0000-4000-8000-000000000411',
        metadata: { toolType: 'image-generation', imageUrl: shown, imageGenPrompt: 'a boat' },
      });
      act(() => {
        void mocks.regenerateImage!('00000000-0000-4000-8000-000000000411', {
          prompt: 'a red boat',
          aspectRatio: 'auto',
          modelId: mocks.modelId,
        });
      });
      await waitFor(() => expect(savedCards(fetchMock)).toHaveLength(1));
      const [card] = savedCards(fetchMock);
      expect(card?.metadata).toMatchObject({
        imageUrl: shown,
        imageGenPrompt: 'a boat',
        imagePending: { requestKey: KEY, prompt: 'a red boat' },
      });
      cleanup();
      useImageTranscriptRecoveryStore.getState().reset();
      mocks.followImage.mockResolvedValue(generatedImageResult());

      reopenWith(card!);

      await waitFor(() => expect(savedCards(fetchMock)).toHaveLength(2));
      expect(savedCards(fetchMock).at(-1)?.metadata).toMatchObject({
        imageUrl: GENERATED_ASSET_URL,
        imageGenPrompt: 'a red boat',
        imageVersions: [{ imageUrl: shown, prompt: 'a boat' }],
      });
    });
  });

  it('keeps temporary image turns local-only and lets both rows be dismissed', async () => {
    mocks.temporaryConversation = true;
    const temporaryConversation = { ...CONVERSATION, isTemporary: true };
    useChatStore.getState().setConversations([temporaryConversation]);
    useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, []);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    mocks.generateImage.mockResolvedValue(generatedImageResult());
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    fireEvent.click(screen.getByRole('button', { name: 'Trigger image generation' }));

    await waitFor(() => {
      const messages = useChatStore.getState().messagesByConversation[CONVERSATION_ID] ?? [];
      expect(messages).toHaveLength(2);
      expect(messages.find((message) => message.role === 'assistant')?.metadata?.imageUrl).toBe(
        GENERATED_ASSET_URL,
      );
    });
    await waitFor(() => expect(mocks.deleteMessage).toBeTypeOf('function'));
    expect(fetchMock).not.toHaveBeenCalled();

    const generatedMessages = useChatStore.getState().messagesByConversation[CONVERSATION_ID] ?? [];
    const assistantMessage = generatedMessages.find((message) => message.role === 'assistant');
    const userMessage = generatedMessages.find((message) => message.role === 'user');
    expect(assistantMessage).toBeDefined();
    expect(userMessage).toBeDefined();

    mocks.deleteMessage?.(assistantMessage!.id);
    await waitFor(() => {
      expect(
        useChatStore
          .getState()
          .messagesByConversation[CONVERSATION_ID]?.some(
            (message) => message.id === assistantMessage!.id,
          ),
      ).toBe(false);
    });
    mocks.deleteMessage?.(userMessage!.id);
    await waitFor(() => {
      expect(useChatStore.getState().messagesByConversation[CONVERSATION_ID]).toEqual([]);
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not show or persist raw diagnostics from an image provider failure', async () => {
    const savedBodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        savedBodies.push(body);
        return jsonResponse(200, { message: { id: body['id'] } });
      }),
    );
    mocks.generateImage.mockRejectedValue(
      new Error('HTTP 500: SELECT secret FROM customer_records trace 0xdeadbeef'),
    );
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    fireEvent.click(screen.getByRole('button', { name: 'Trigger image generation' }));

    expect(
      await screen.findByText(/Image generation failed:.*something went wrong on our side/i),
    ).toBeVisible();
    const serialized = JSON.stringify(savedBodies);
    expect(serialized).not.toMatch(/SELECT|deadbeef|customer_records/i);
  });

  it('persists server-returned catalog provenance instead of a retired requested model', async () => {
    const executableModel = IMAGE_MODELS[0];
    if (!executableModel) throw new Error('Canonical image result fixture is missing');
    mocks.modelId = 'fixture-retired-image-model';
    mocks.generateImage.mockResolvedValue(
      generatedImageResult(GENERATED_ASSET_URL, executableModel.id),
    );
    const savedBodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        savedBodies.push(body);
        return jsonResponse(200, { message: { id: body['id'] } });
      }),
    );
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    fireEvent.click(screen.getByRole('button', { name: 'Trigger image generation' }));

    await waitFor(() => expect(savedBodies).toHaveLength(2));
    const assistantBody = savedBodies.find((body) => body['role'] === 'assistant');
    expect(assistantBody).toMatchObject({
      model: executableModel.id,
      metadata: {
        imageUrl: GENERATED_ASSET_URL,
        imageGenModel: executableModel.id,
      },
    });
    expect(mocks.generateImage).toHaveBeenCalledWith(
      'synthetic page image prompt',
      expect.any(Object),
    );
    const requestOptions = mocks.generateImage.mock.calls[0]?.[1];
    expect(requestOptions).not.toHaveProperty('model');
    expect(requestOptions).not.toHaveProperty('provider');
    const assistant = useChatStore
      .getState()
      .messagesByConversation[CONVERSATION_ID]?.find((message) => message.role === 'assistant');
    expect(assistant?.metadata?.imageGenModel).toBe(executableModel.id);
  });

  it('renders a retryable no-egress notice when an intercepted prompt save fails', async () => {
    let releasePromptSave: (() => void) | undefined;
    const promptSaveGate = new Promise<void>((resolve) => {
      releasePromptSave = resolve;
    });
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      await promptSaveGate;
      return jsonResponse(403, { error: { message: 'intercepted prompt save refusal' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const initialPage = render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    fireEvent.click(screen.getByRole('button', { name: 'Trigger image generation' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    initialPage.unmount();
    mocks.deleteMessage = undefined;
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(mocks.deleteMessage).toBeTypeOf('function'));
    const pendingUserMessage = useChatStore
      .getState()
      .messagesByConversation[CONVERSATION_ID]?.find((message) => message.role === 'user');
    expect(pendingUserMessage).toBeDefined();
    capturedDeleteMessage()(pendingUserMessage!.id);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(
      useChatStore
        .getState()
        .messagesByConversation[CONVERSATION_ID]?.some(
          (message) => message.id === pendingUserMessage!.id,
        ),
    ).toBe(true);
    expect(mocks.generateImage).not.toHaveBeenCalled();

    await act(async () => {
      releasePromptSave?.();
      await promptSaveGate;
    });
    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual([
      `/api/chat/conversations/${CONVERSATION_ID}/messages`,
    ]);
    expect(await screen.findByText('Image request was not sent')).toBeVisible();
    expect(
      screen.getByText(/no credits were used and no image provider was called/i),
    ).toBeVisible();
    expect(mocks.generateImage).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('times out a half-open prompt save into explicit recovery without provider egress', async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            const signal = init?.signal;
            const rejectAbort = () =>
              reject(
                signal?.reason instanceof Error
                  ? signal.reason
                  : new DOMException('Request aborted', 'AbortError'),
              );
            if (signal?.aborted) rejectAbort();
            else signal?.addEventListener('abort', rejectAbort, { once: true });
          }),
      );
      vi.stubGlobal('fetch', fetchMock);
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

      fireEvent.click(screen.getByRole('button', { name: 'Trigger image generation' }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(CHAT_MESSAGE_PERSISTENCE_TIMEOUT_MS);
      });
      vi.useRealTimers();

      expect(await screen.findByText('Image request was not sent')).toBeVisible();
      expect(mocks.generateImage).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the asset visible for a same-row retry without calling generation twice', async () => {
    const executableModel = IMAGE_MODELS[0];
    if (!executableModel) throw new Error('Canonical image result fixture is missing');
    mocks.modelId = 'fixture-retired-image-model';
    let releaseProvider: (() => void) | undefined;
    const providerGate = new Promise<void>((resolve) => {
      releaseProvider = resolve;
    });
    let assistantSaveAttempts = 0;
    const assistantBodies: Record<string, unknown>[] = [];
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      if (body['role'] === 'user') {
        return jsonResponse(200, { message: { id: body['id'] } });
      }
      assistantSaveAttempts += 1;
      assistantBodies.push(body);
      if (assistantSaveAttempts === 1) {
        return jsonResponse(403, { error: { message: 'intercepted result save refusal' } });
      }
      return jsonResponse(200, { message: { id: body['id'] } });
    });
    vi.stubGlobal('fetch', fetchMock);
    mocks.generateImage.mockImplementation(async () => {
      await providerGate;
      return generatedImageResult(GENERATED_ASSET_URL, executableModel.id);
    });
    const initialPage = render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    fireEvent.click(screen.getByRole('button', { name: 'Trigger image generation' }));

    await waitFor(() => expect(mocks.generateImage).toHaveBeenCalled());
    initialPage.unmount();
    mocks.deleteMessage = undefined;
    const pendingPage = render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(mocks.deleteMessage).toBeTypeOf('function'));
    const pendingAssistant = useChatStore
      .getState()
      .messagesByConversation[CONVERSATION_ID]?.find(
        (message) => message.role === 'assistant' && message.isStreaming,
      );
    expect(pendingAssistant).toBeDefined();
    capturedDeleteMessage()(pendingAssistant!.id);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(
      useChatStore
        .getState()
        .messagesByConversation[CONVERSATION_ID]?.some(
          (message) => message.id === pendingAssistant!.id,
        ),
    ).toBe(true);

    pendingPage.unmount();
    mocks.deleteMessage = undefined;

    await act(async () => {
      releaseProvider?.();
      await providerGate;
    });
    await waitFor(() => {
      expect(Object.values(useImageTranscriptRecoveryStore.getState().recoveries)).toHaveLength(1);
    });
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    expect(await screen.findByText('Image saved, chat card not saved')).toBeVisible();
    expect(mocks.generateImage).toHaveBeenCalledTimes(1);
    const assistantMessageId = String(assistantBodies[0]?.['id']);
    const storedAssistant = useChatStore
      .getState()
      .messagesByConversation[CONVERSATION_ID]?.find(
        (message) => message.id === assistantMessageId,
      );
    expect(storedAssistant?.metadata?.imageUrl).toBe(GENERATED_ASSET_URL);
    expect(storedAssistant?.isStreaming).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Retry saving chat card' }));

    await waitFor(() => {
      expect(screen.queryByText('Image saved, chat card not saved')).toBeNull();
    });
    expect(mocks.generateImage).toHaveBeenCalledTimes(1);
    expect(assistantBodies).toHaveLength(2);
    expect(assistantBodies[0]?.['id']).toBe(assistantBodies[1]?.['id']);
    expect(assistantBodies[0]?.['metadata']).toEqual(assistantBodies[1]?.['metadata']);
    expect(assistantBodies[1]).toMatchObject({
      model: executableModel.id,
      metadata: {
        imageUrl: GENERATED_ASSET_URL,
        imageGenModel: executableModel.id,
      },
    });
  });

  it('awaits regeneration persistence and retries the existing assistant id only', async () => {
    const executableModel = IMAGE_MODELS[0];
    if (!executableModel) throw new Error('Canonical image result fixture is missing');
    const retiredRequestedModel = 'fixture-retired-image-model';
    const assistantMessageId = '00000000-0000-4000-8000-000000000403';
    useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
      {
        id: assistantMessageId,
        role: 'assistant',
        content: '\u200b',
        createdAt: '2026-08-10T00:01:00.000Z',
        metadata: {
          toolType: 'image-generation',
          imageUrl: '/api/files/00000000-0000-4000-8000-000000000404',
          imageGenPrompt: 'synthetic original prompt',
          imageGenAspect: 'auto',
          imageGenModel: mocks.modelId,
        },
      },
    ]);
    let saveAttempts = 0;
    let releaseRetrySave: (() => void) | undefined;
    const retrySaveGate = new Promise<void>((resolve) => {
      releaseRetrySave = resolve;
    });
    const assistantBodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        assistantBodies.push(body);
        saveAttempts += 1;
        if (saveAttempts === 1) {
          return jsonResponse(403, {
            error: { message: 'intercepted regeneration save refusal' },
          });
        }
        await retrySaveGate;
        return jsonResponse(200, { message: { id: body['id'] } });
      }),
    );
    mocks.generateImage.mockResolvedValue(generatedImageResult());
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    const regenerateImage = mocks.regenerateImage;
    expect(regenerateImage).toBeTypeOf('function');

    await act(async () => {
      await expect(
        regenerateImage!(assistantMessageId, {
          prompt: 'synthetic regenerated prompt',
          aspectRatio: 'auto',
          modelId: retiredRequestedModel,
        }),
      ).resolves.toBe(GENERATED_ASSET_URL);
    });

    expect(await screen.findByText('Image saved, chat card not saved')).toBeVisible();
    expect(mocks.generateImage).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Retry saving chat card' }));

    await waitFor(() => expect(saveAttempts).toBe(2));
    mocks.deleteMessage?.(assistantMessageId);
    expect(saveAttempts).toBe(2);
    expect(
      useChatStore
        .getState()
        .messagesByConversation[CONVERSATION_ID]?.some(
          (message) => message.id === assistantMessageId,
        ),
    ).toBe(true);
    await expect(
      regenerateImage!(assistantMessageId, {
        prompt: 'synthetic concurrent regeneration prompt',
        aspectRatio: 'auto',
        modelId: mocks.modelId,
      }),
    ).rejects.toThrow(/finish saving before generating a new version/i);
    expect(mocks.generateImage).toHaveBeenCalledTimes(1);

    await act(async () => {
      releaseRetrySave?.();
      await retrySaveGate;
    });
    await waitFor(() => expect(screen.queryByText('Image saved, chat card not saved')).toBeNull());

    expect(mocks.generateImage).toHaveBeenCalledTimes(1);
    expect(assistantBodies).toHaveLength(2);
    expect(assistantBodies[0]?.['id']).toBe(assistantMessageId);
    expect(assistantBodies[1]?.['id']).toBe(assistantMessageId);
    expect(assistantBodies[0]?.['metadata']).toEqual(assistantBodies[1]?.['metadata']);
    expect(assistantBodies[1]).toMatchObject({
      model: executableModel.id,
      metadata: {
        imageUrl: GENERATED_ASSET_URL,
        imageGenModel: executableModel.id,
      },
    });
  });

  it('persists a regeneration Retry-After across reload and blocks new provider work until an explicit post-expiry click', async () => {
    const assistantMessageId = '00000000-0000-4000-8000-000000000405';
    const originalImageUrl = '/api/files/00000000-0000-4000-8000-000000000406';
    const regeneratedImageUrl = '/api/files/00000000-0000-4000-8000-000000000407';
    const retryAt = '2026-08-10T12:00:03.000Z';
    useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
      {
        id: assistantMessageId,
        role: 'assistant',
        content: '\u200b',
        createdAt: '2026-08-10T00:01:00.000Z',
        metadata: {
          toolType: 'image-generation',
          imageUrl: originalImageUrl,
          imageGenPrompt: 'synthetic original prompt',
          imageGenAspect: 'auto',
          imageGenModel: mocks.modelId,
        },
      },
    ]);
    const assistantBodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        assistantBodies.push(body);
        return jsonResponse(200, { message: { id: body['id'] } });
      }),
    );
    mocks.generateImage
      .mockRejectedValueOnce(
        new MediaGenerationApiError('The image generation service is temporarily busy.', {
          status: 429,
          resetAt: retryAt,
        }),
      )
      .mockResolvedValueOnce(generatedImageResult(regeneratedImageUrl));
    const initialPage = render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    const regenerateImage = mocks.regenerateImage;
    expect(regenerateImage).toBeTypeOf('function');

    await act(async () => {
      await expect(
        regenerateImage!(assistantMessageId, {
          prompt: 'synthetic regenerated prompt',
          aspectRatio: 'auto',
          modelId: mocks.modelId,
        }),
      ).rejects.toMatchObject({ status: 429, resetAt: retryAt });
    });

    expect(mocks.generateImage).toHaveBeenCalledTimes(1);
    expect(assistantBodies).toHaveLength(1);
    expect(assistantBodies[0]).toMatchObject({
      id: assistantMessageId,
      content: expect.stringContaining('temporarily busy'),
      metadata: {
        imageUrl: originalImageUrl,
        imageRetryAt: retryAt,
      },
    });

    initialPage.unmount();
    useImageTranscriptRecoveryStore.getState().reset();
    useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
      {
        id: String(assistantBodies[0]?.['id']),
        role: 'assistant',
        content: String(assistantBodies[0]?.['content']),
        createdAt: '2026-08-10T00:02:00.000Z',
        metadata: assistantBodies[0]?.['metadata'] as Record<string, unknown>,
      },
    ]);
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-10T12:00:00.000Z'));
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    expect(screen.getByText(/Image generation failed:.*temporarily busy/i)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /new version/i }));
    expect(screen.getByText('Try again in 3s before generating another version.')).toBeVisible();
    const editInput = screen.getByPlaceholderText('Describe a change to generate a new version...');
    expect(editInput).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /generate a new version/i }));
    expect(mocks.generateImage).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    expect(editInput).toBeEnabled();
    fireEvent.change(editInput, { target: { value: 'add a moon' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /generate a new version/i }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mocks.generateImage).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/Image generation failed:.*temporarily busy/i)).toBeNull();
    expect(screen.getByRole('img', { name: 'Generated image' })).toHaveAttribute(
      'src',
      regeneratedImageUrl,
    );
    expect(
      useChatStore
        .getState()
        .messagesByConversation[CONVERSATION_ID]?.find(
          (message) => message.id === assistantMessageId,
        )?.content,
    ).toBe('');
  });

  it('routes an unsaved regeneration failure into transcript recovery without another provider call', async () => {
    const assistantMessageId = '00000000-0000-4000-8000-000000000408';
    const originalImageUrl = '/api/files/00000000-0000-4000-8000-000000000409';
    const retryAt = new Date(Date.now() + 3_000).toISOString();
    useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
      {
        id: assistantMessageId,
        role: 'assistant',
        content: '\u200b',
        createdAt: '2026-08-10T00:03:00.000Z',
        metadata: {
          toolType: 'image-generation',
          imageUrl: originalImageUrl,
          imageGenPrompt: 'synthetic original prompt',
          imageGenAspect: 'auto',
          imageGenModel: mocks.modelId,
        },
      },
    ]);
    let allowRecoverySave = false;
    const assistantBodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        assistantBodies.push(body);
        return allowRecoverySave
          ? jsonResponse(200, { message: { id: body['id'] } })
          : jsonResponse(403, { error: { message: 'intercepted regeneration save refusal' } });
      }),
    );
    mocks.generateImage.mockRejectedValue(
      new MediaGenerationApiError('The image generation service is temporarily busy.', {
        status: 429,
        resetAt: retryAt,
      }),
    );
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    const regenerateImage = mocks.regenerateImage;
    expect(regenerateImage).toBeTypeOf('function');

    await act(async () => {
      await expect(
        regenerateImage!(assistantMessageId, {
          prompt: 'synthetic regenerated prompt',
          aspectRatio: 'auto',
          modelId: mocks.modelId,
        }),
      ).rejects.toMatchObject({ status: 429, resetAt: retryAt });
    });

    expect(await screen.findByText('Image failure state not saved')).toBeVisible();
    expect(Object.values(useImageTranscriptRecoveryStore.getState().recoveries)[0]).toMatchObject({
      phase: 'result',
      kind: 'generation-failure',
      assistantMessageId,
      metadata: { imageUrl: originalImageUrl, imageRetryAt: retryAt },
    });
    expect(mocks.generateImage).toHaveBeenCalledTimes(1);
    expect(assistantBodies).toHaveLength(1);

    allowRecoverySave = true;
    fireEvent.click(screen.getByRole('button', { name: 'Retry saving failure state' }));
    await waitFor(() => expect(screen.queryByText('Image failure state not saved')).toBeNull());
    expect(mocks.generateImage).toHaveBeenCalledTimes(1);
    expect(assistantBodies).toHaveLength(2);
    expect(assistantBodies[1]?.['metadata']).toEqual(assistantBodies[0]?.['metadata']);
  });

  it('surfaces transcript recovery when an initial generation failure state cannot be saved', async () => {
    let allowRecoverySave = false;
    const assistantBodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (!String(input).includes('/messages')) {
          return jsonResponse(200, {});
        }
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        if (body['role'] === 'user') {
          return jsonResponse(200, { message: { id: body['id'] } });
        }
        assistantBodies.push(body);
        if (!allowRecoverySave) {
          return jsonResponse(503, { error: { message: 'intercepted failure save outage' } });
        }
        return jsonResponse(200, { message: { id: body['id'] } });
      }),
    );
    const retryAt = new Date(Date.now() + 3_000).toISOString();
    mocks.generateImage.mockRejectedValue(
      new MediaGenerationApiError('The image generation service is temporarily busy.', {
        status: 429,
        resetAt: retryAt,
      }),
    );
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    fireEvent.click(screen.getByRole('button', { name: 'Trigger image generation' }));

    await waitFor(
      () => {
        expect(Object.values(useImageTranscriptRecoveryStore.getState().recoveries)).toHaveLength(
          1,
        );
      },
      { timeout: 3_000 },
    );
    expect(await screen.findByText('Image failure state not saved')).toBeVisible();
    const recovery = Object.values(useImageTranscriptRecoveryStore.getState().recoveries)[0];
    expect(recovery).toMatchObject({
      phase: 'result',
      kind: 'generation-failure',
      metadata: { imageRetryAt: retryAt },
      content: expect.stringContaining('temporarily busy'),
    });
    expect(mocks.generateImage).toHaveBeenCalledTimes(1);
    const failedSaveAttempts = assistantBodies.length;
    expect(failedSaveAttempts).toBeGreaterThan(0);

    allowRecoverySave = true;
    fireEvent.click(screen.getByRole('button', { name: 'Retry saving failure state' }));
    await waitFor(() => expect(screen.queryByText('Image failure state not saved')).toBeNull());
    expect(mocks.generateImage).toHaveBeenCalledTimes(1);
    expect(assistantBodies).toHaveLength(failedSaveAttempts + 1);
    expect(assistantBodies.at(-1)?.['metadata']).toEqual(assistantBodies[0]?.['metadata']);
  });

  describe('at the rolling usage limit', () => {
    const LIMIT_CODE = 'rolling_five_hour_limit_reached';
    const resetAt = '2099-01-01T05:00:00.000Z';

    function limitRefusal() {
      return new MediaGenerationApiError('You have used your rolling 5-hour capacity.', {
        status: 429,
        code: LIMIT_CODE,
        resetAt,
      });
    }

    function stubSaves() {
      const assistantBodies: Record<string, unknown>[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
          const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
          if (body['role'] === 'assistant') assistantBodies.push(body);
          return jsonResponse(200, { message: { id: body['id'] } });
        }),
      );
      return assistantBodies;
    }

    function pictureRow(id: string, imageUrl: string) {
      return {
        id,
        role: 'assistant' as const,
        content: '\u200b',
        createdAt: '2026-08-10T00:03:00.000Z',
        metadata: {
          toolType: 'image-generation' as const,
          imageUrl,
          imageGenPrompt: 'synthetic original prompt',
          imageGenAspect: 'auto',
          imageGenModel: mocks.modelId,
        },
      };
    }

    it('raises the account block for a refused new image, with the reset time', async () => {
      stubSaves();
      mocks.generateImage.mockRejectedValue(limitRefusal());
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

      fireEvent.click(screen.getByRole('button', { name: 'Trigger image generation' }));

      await waitFor(() =>
        expect(useChatStore.getState().accountUsageBlock).toMatchObject({
          feature: 'rolling_capacity',
          resetAt,
        }),
      );
      const messages = useChatStore.getState().messagesByConversation[CONVERSATION_ID] ?? [];
      expect(messages.map((message) => message.role)).toEqual(['user', 'assistant']);
      expect(messages[1]?.metadata?.paywall).toMatchObject({ feature: 'rolling_capacity' });
      expect(mocks.refreshUsage).toHaveBeenCalled();
    });

    it('keeps the picture on screen and out of the stored paywall when an edit is refused', async () => {
      const assistantMessageId = '00000000-0000-4000-8000-000000000411';
      const originalImageUrl = '/api/files/00000000-0000-4000-8000-000000000412';
      const assistantBodies = stubSaves();
      useChatStore
        .getState()
        .setActiveConversationWithMessages(CONVERSATION_ID, [
          pictureRow(assistantMessageId, originalImageUrl),
        ]);
      mocks.generateImage.mockRejectedValue(limitRefusal());
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
      const regenerateImage = mocks.regenerateImage;
      expect(regenerateImage).toBeTypeOf('function');

      await act(async () => {
        await expect(
          regenerateImage!(assistantMessageId, {
            prompt: 'make the wall green',
            aspectRatio: 'auto',
            modelId: mocks.modelId,
          }),
        ).rejects.toMatchObject({ status: 429, code: LIMIT_CODE });
      });

      expect(useChatStore.getState().accountUsageBlock).toMatchObject({
        feature: 'rolling_capacity',
        resetAt,
      });
      const row = (useChatStore.getState().messagesByConversation[CONVERSATION_ID] ?? []).find(
        (message) => message.id === assistantMessageId,
      );
      expect(row?.metadata?.imageUrl).toBe(originalImageUrl);
      expect(row?.metadata?.paywall).toBeUndefined();
      expect(row?.metadata?.errorCode).toBeUndefined();
      expect(row?.content).toBe('');
      expect(assistantBodies.at(-1)?.['metadata']).toMatchObject({ imageUrl: originalImageUrl });
      expect(assistantBodies.at(-1)?.['metadata']).not.toHaveProperty('paywall');
    });

    it('clears the account block and any stored paywall after an accepted send', async () => {
      const assistantMessageId = '00000000-0000-4000-8000-000000000413';
      stubSaves();
      useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
        {
          id: assistantMessageId,
          role: 'assistant',
          content: '',
          createdAt: '2026-08-10T00:03:00.000Z',
          metadata: {
            toolType: 'image-generation',
            imageGenPrompt: 'synthetic original prompt',
            imageGenAspect: 'auto',
            imageGenModel: mocks.modelId,
            paywall: {
              feature: 'rolling_capacity',
              requiredTier: 'max',
              reason: 'You have used your rolling 5-hour capacity.',
              recoveryAction: 'upgrade',
              showUpgradeCta: true,
              showResetTime: true,
              suggestStandardModel: false,
              resetAt,
            },
          },
        },
      ]);
      useChatStore.getState().setAccountUsageBlock({
        feature: 'rolling_capacity',
        requiredTier: 'max',
        reason: 'You have used your rolling 5-hour capacity.',
        recoveryAction: 'upgrade',
        showUpgradeCta: true,
        showResetTime: true,
        suggestStandardModel: false,
        resetAt,
      });
      mocks.generateImage.mockResolvedValue(generatedImageResult());
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
      const regenerateImage = mocks.regenerateImage;

      await act(async () => {
        await regenerateImage!(assistantMessageId, {
          prompt: 'synthetic original prompt',
          aspectRatio: 'auto',
          modelId: mocks.modelId,
        });
      });

      expect(useChatStore.getState().accountUsageBlock).toBeNull();
      const row = (useChatStore.getState().messagesByConversation[CONVERSATION_ID] ?? []).find(
        (message) => message.id === assistantMessageId,
      );
      expect(row?.metadata?.imageUrl).toBe(GENERATED_ASSET_URL);
      expect(row?.metadata?.paywall).toBeUndefined();
    });
  });
});

describe('WebChatPage saved free limit cards', () => {
  const QUESTION_ID = '00000000-0000-4000-8000-000000000411';
  const CARD_ID = '00000000-0000-4000-8000-000000000412';

  beforeEach(() => {
    mocks.temporaryConversation = false;
    mocks.paywallDismiss = undefined;
    useChatStore.getState().reset();
    useChatStore.getState().setConversations([CONVERSATION]);
    useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
      {
        id: QUESTION_ID,
        role: 'user',
        content: 'Hello',
        createdAt: '2026-08-10T00:00:00.000Z',
      },
      {
        id: CARD_ID,
        role: 'assistant',
        content: 'Fixture Free Model has reached its free limit.',
        createdAt: '2026-08-10T00:00:01.000Z',
        metadata: {
          errorCode: 'free_quota_exhausted',
          paywall: {
            feature: 'model_access',
            requiredTier: 'premium',
            reason: 'Fixture Free Model has reached its free limit.',
            freeLimit: {
              modelId: 'fixture-free-model',
              modelName: 'Fixture Free Model',
              reason: 'allowance_used',
            },
          },
        },
      },
    ]);
  });

  it('removes a dismissed free limit card from the saved conversation, not just the screen', async () => {
    const requests: Array<{ url: string; method: string }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        requests.push({ url: String(input), method: init?.method ?? 'GET' });
        return jsonResponse(200, { success: true, activeLeafMessageId: QUESTION_ID });
      }),
    );
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(mocks.paywallDismiss).toBeTypeOf('function'));

    act(() => mocks.paywallDismiss?.(CARD_ID));

    await waitFor(() =>
      expect(
        useChatStore
          .getState()
          .messagesByConversation[CONVERSATION_ID]?.some((message) => message.id === CARD_ID),
      ).toBe(false),
    );
    expect(requests).toContainEqual(
      expect.objectContaining({ method: 'DELETE', url: expect.stringContaining(CARD_ID) }),
    );
  });

  it('dismisses a free limit card the conversation never saved', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
        init?.method === 'DELETE'
          ? jsonResponse(404, { error: { message: 'Message not found' } })
          : jsonResponse(200, {}),
      ),
    );
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(mocks.paywallDismiss).toBeTypeOf('function'));

    act(() => mocks.paywallDismiss?.(CARD_ID));

    await waitFor(() =>
      expect(
        useChatStore
          .getState()
          .messagesByConversation[CONVERSATION_ID]?.some((message) => message.id === CARD_ID),
      ).toBe(false),
    );
    expect(useChatStore.getState().error).toBeNull();
  });

  function cardShown(id: string): boolean {
    return (
      useChatStore
        .getState()
        .messagesByConversation[CONVERSATION_ID]?.some((message) => message.id === id) ?? false
    );
  }

  function pendingSave() {
    let resolve!: (saved: { id: string } | null) => void;
    const promise = new Promise<{ id: string } | null>((onResolve) => {
      resolve = onResolve;
    });
    return { promise, resolve };
  }

  it('waits for the card to finish saving before deleting it, so a dismissed card stays gone', async () => {
    const save = pendingSave();
    trackMessageSave(CARD_ID, save.promise);
    let rowSaved = false;
    const deletes: Array<{ url: string; rowSaved: boolean }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method !== 'DELETE') return jsonResponse(200, {});
        deletes.push({ url: String(input), rowSaved });
        return rowSaved
          ? jsonResponse(200, { success: true, activeLeafMessageId: QUESTION_ID })
          : jsonResponse(404, { error: { message: 'Message not found' } });
      }),
    );
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(mocks.paywallDismiss).toBeTypeOf('function'));

    act(() => mocks.paywallDismiss?.(CARD_ID));
    await act(async () => {
      await new Promise((settle) => setTimeout(settle, 50));
    });

    expect(deletes).toEqual([]);
    expect(cardShown(CARD_ID)).toBe(true);

    rowSaved = true;
    await act(async () => {
      save.resolve({ id: CARD_ID });
    });

    await waitFor(() => expect(cardShown(CARD_ID)).toBe(false));
    expect(deletes).toEqual([{ url: expect.stringContaining(CARD_ID), rowSaved: true }]);
    expect(useChatStore.getState().error).toBeNull();
  });

  it('deletes the row the server kept when the save gave the card another id', async () => {
    const SAVED_ID = '00000000-0000-4000-8000-000000000413';
    const save = pendingSave();
    trackMessageSave(
      CARD_ID,
      save.promise.then((saved) => {
        useChatStore.getState().updateMessage(CARD_ID, { id: SAVED_ID }, CONVERSATION_ID);
        return saved;
      }),
    );
    const deletes: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'DELETE') deletes.push(String(input));
        return jsonResponse(200, { success: true, activeLeafMessageId: QUESTION_ID });
      }),
    );
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(mocks.paywallDismiss).toBeTypeOf('function'));

    act(() => mocks.paywallDismiss?.(CARD_ID));
    await act(async () => {
      save.resolve({ id: SAVED_ID });
    });

    await waitFor(() => expect(cardShown(SAVED_ID)).toBe(false));
    expect(deletes).toEqual([expect.stringContaining(SAVED_ID)]);
  });

  it('keeps a free limit card and says so when the server could not delete it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
        init?.method === 'DELETE'
          ? jsonResponse(503, { error: { message: 'Message could not be deleted' } })
          : jsonResponse(200, {}),
      ),
    );
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(mocks.paywallDismiss).toBeTypeOf('function'));

    act(() => mocks.paywallDismiss?.(CARD_ID));

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        'chat:messageActions.notDeleted',
        expect.objectContaining({ id: `message-action:${CARD_ID}` }),
      ),
    );
    expect(useChatStore.getState().error).toBeNull();
    expect(
      useChatStore
        .getState()
        .messagesByConversation[CONVERSATION_ID]?.some((message) => message.id === CARD_ID),
    ).toBe(true);
  });
});

describe('an action on a message that does not go through', () => {
  const QUESTION_ID = '00000000-0000-4000-8000-000000000411';
  const ANSWER_ID = '00000000-0000-4000-8000-000000000412';

  beforeEach(() => {
    mocks.sessionId = 'fixture-session';
    mocks.userId = 'fixture-user';
    mocks.temporaryConversation = false;
    mocks.pinMessage = undefined;
    mocks.toastError.mockReset();
    useChatStore.getState().reset();
    useChatStore.getState().setConversations([CONVERSATION]);
    useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
      { id: QUESTION_ID, role: 'user', content: 'q', createdAt: '2026-08-10T00:00:00.000Z' },
      { id: ANSWER_ID, role: 'assistant', content: 'a', createdAt: '2026-08-10T00:01:00.000Z' },
    ]);
  });

  async function renderPage(fetchMock: typeof fetch) {
    vi.stubGlobal('fetch', fetchMock);
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await waitFor(() => expect(mocks.pinMessage).toBeTypeOf('function'));
  }

  it.each([
    ['a delete', 'notDeleted', () => mocks.deleteMessage?.(ANSWER_ID)],
    ['a version delete', 'notDeleted', () => mocks.deleteVariant?.(ANSWER_ID)],
    ['a pin', 'notPinned', () => mocks.pinMessage?.(ANSWER_ID)],
    ['a rating', 'notRated', () => mocks.reactToMessage?.(ANSWER_ID, 'up')],
  ])('names %s and offers no resend of the turn', async (_action, key, run) => {
    await renderPage(
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );

    await act(async () => run());

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(`chat:messageActions.${key}`, {
        id: `message-action:${ANSWER_ID}`,
        description: expect.any(String),
      }),
    );
    const state = useChatStore.getState();
    expect(state.error).toBeNull();
    expect(state.messages.map((row) => row.id)).toEqual([QUESTION_ID, ANSWER_ID]);
    expect(state.messages[1]?.metadata?.reaction).toBeUndefined();
  });

  it('sends a pin the message route accepts', async () => {
    const bodies: unknown[] = [];
    await renderPage(
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PATCH') bodies.push(JSON.parse(String(init.body)));
        return jsonResponse(200, { ok: true });
      }),
    );

    await act(async () => mocks.pinMessage?.(ANSWER_ID));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(ManagedCloudMessageMarkSchema.parse(bodies[0])).toEqual({ isPinned: true });
    expect(mocks.toastError).not.toHaveBeenCalled();
  });
});
