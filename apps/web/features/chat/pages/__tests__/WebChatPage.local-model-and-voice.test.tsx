import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import type { ReactNode } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type ScanModule5 = typeof import('@agiworkforce/ui');
type ScanModule6 = typeof import('@agiworkforce/unified-chat');
type ResearchFollowUpHandler =
  import('../../components/research/ResearchReportView').ResearchFollowUpHandler;
type ScanModule7 = typeof import('../../components/ConversationTitleMenu');

const mocks = vi.hoisted(() => ({
  composerProps: null as null | Record<string, unknown>,
  messageListProps: null as null | Record<string, unknown>,
  voiceSurfaceProps: null as null | Record<string, unknown>,
  freeModelPromotion: null as null | { modelId: string; endsAt: string },
  openUpgradeDialog: vi.fn(),
  continueGeneration: vi.fn(async () => undefined),
  updateConversation: vi.fn(async () => true),
  sendMessage: vi.fn(async () => true),
  askAboutReport: null as null | ResearchFollowUpHandler,
}));

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000921';
const ASSISTANT_MESSAGE_ID = '00000000-0000-4000-8000-0000000009c2';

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
      deleteConversation: vi.fn(async () => true),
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

vi.mock('@features/billing/hooks/useUpgradePlanFlow', () => ({
  useUpgradePlanFlow: () => ({ openUpgradeDialog: mocks.openUpgradeDialog, upgradeDialogs: null }),
}));
vi.mock('../../hooks/use-free-model-promotion', () => ({
  useFreeModelPromotion: () => ({ ready: true, promotion: mocks.freeModelPromotion }),
}));

vi.mock('../../components/Composer/ChatComposerNew', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ChatComposerNew: (props: Record<string, unknown>) => {
    mocks.composerProps = props;
    return null;
  },
  SEND_GUARD_BLOCKED: 'fixture-send-guard-blocked',
}));
vi.mock('../../components/Voice/VoiceModeSurface', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  VoiceModeSurface: (props: Record<string, unknown>) => {
    mocks.voiceSurfaceProps = props;
    return <div data-testid="voice-surface" />;
  },
}));
vi.mock('../../components/Voice/VoiceHeaderLabel', () => ({ VoiceHeaderLabel: () => null }));
vi.mock('../../components/messages/ChatMessageList', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ChatMessageList: (props: Record<string, unknown>) => {
    mocks.messageListProps = props;
    return <div data-testid="message-list" />;
  },
}));
vi.mock('../../components/GreetingBanner/GreetingBanner', () => ({
  GreetingBanner: () => null,
}));
vi.mock('../../components/ChatStreamRuntimeProvider', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useChatStreamRuntime: () => ({
    sendMessage: mocks.sendMessage,
    stopGeneration: vi.fn(),
    continueGeneration: mocks.continueGeneration,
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
  useKeyboardShortcuts: vi.fn(),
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
  const actual = await importOriginal<ScanModule5>();
  return { ...actual, Sidebar: () => null };
});
vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<ScanModule6>();
  return {
    ...actual,
    LocalByokHandoffDialog: () => null,
    UsageWarningBanner: () => null,
  };
});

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
  ResearchPanel: ({
    children,
    onAskFollowUp,
  }: {
    children?: ReactNode;
    onAskFollowUp?: ResearchFollowUpHandler;
  }) => {
    mocks.askAboutReport = onAskFollowUp ?? null;
    return <>{children}</>;
  },
  ResearchToggleButton: () => null,
}));
vi.mock('@shared/components/agi/SidebarWordmark', () => ({ SidebarWordmark: () => null }));

import WebChatPage from '../WebChatPage';
import {
  conversationModelForRoutingChoice,
  getAutoRoutingProfileTiers,
  getDefaultAutoRoutingProfile,
  getProviderOfferings,
  isAutoModeModelId,
  MODEL_FAMILY_REGISTRY,
  ROUTING_PROFILE_CHOICES,
} from '@agiworkforce/types';
import type { LocalModel } from '@agiworkforce/local-runtime-contract';
import { VOICE_SESSION_EVENT } from '@agiworkforce/unified-chat';
import { useLocalModelSelection } from '@features/desktop-host';
import promotionConfig from '@/config/free-model-promotion.json';
import { FREE_TRIAL_MODEL } from '@/lib/free-trial-config';
import { useChatStore } from '@shared/stores/web-chat-store';
import { getLastPick } from '@features/chat/lib/last-picked-model';
import { AVAILABLE_MODELS, useModelStore } from '@shared/stores/model-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { getProviderModeForModel } from '@shared/lib/provider-mode-for-model';
import { freeQuotaSelection } from '../../lib/free-quota-selection';
import { useFreeTrialStore } from '../../stores/freeTrialStore';
import {
  isMessageHeld,
  isMessageUnsent,
  noteMessageHeld,
  noteMessageUnsent,
} from '../../lib/cached-transcript';
import { useVoiceSessionStore } from '../../stores/voice-session-store';
import { useResearchPanelStore } from '../../stores/research-panel-store';

const workspaceFixture = createWebChatWorkspaceFixture();

const LOCAL_MODEL: LocalModel = {
  id: 'local:ollama/qwen2.5:1.5b',
  serverId: 'ollama',
  serverLabel: 'Ollama',
  name: 'qwen2.5:1.5b',
};

const AUTO_MODEL_ID = getDefaultAutoRoutingProfile().id;
const PINNED_MODEL_ID = AVAILABLE_MODELS.find((model) => !isAutoModeModelId(model.id))?.id;
const PROMOTED_MODEL = Object.values(MODEL_FAMILY_REGISTRY).find(
  (family) =>
    family.provider === promotionConfig.provider && family.tier === promotionConfig.modelFamilyTier,
)?.activeModelId;
const FREE_QUOTA_OFFERING = Object.keys(getProviderOfferings()).find(
  (key) => freeQuotaSelection(key) !== null,
);
const INTELLIGENCE_CHOICES = [
  ...ROUTING_PROFILE_CHOICES,
  ...getAutoRoutingProfileTiers().map((tier) => tier.profile),
];
const UNMANAGED_FREE_OFFERING = Object.keys(getProviderOfferings()).find((key) => {
  const mode = getProviderModeForModel(key);
  return freeQuotaSelection(key) !== null && mode !== 'ManagedGateway' && mode !== 'ManagedNative';
});

function signIn(tier: string): void {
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

function openConversation(): void {
  useChatStore.getState().reset();
  useChatStore.getState().setConversations([
    {
      id: CONVERSATION_ID,
      title: 'Local chat',
      createdAt: '2026-11-18T00:00:00.000Z',
      updatedAt: '2026-11-18T00:00:00.000Z',
    },
  ]);
  useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
    {
      id: '00000000-0000-4000-8000-0000000009c1',
      role: 'user',
      content: 'Summarise this',
      createdAt: '2026-11-18T00:00:01.000Z',
    },
    {
      id: ASSISTANT_MESSAGE_ID,
      role: 'assistant',
      content: 'A partial answer',
      createdAt: '2026-11-18T00:00:02.000Z',
    },
  ]);
}

function spendCloudAllowance(): void {
  useFreeTrialStore.getState().markLimitReached();
  useChatStore.getState().setAccountUsageBlock({
    feature: 'rolling_capacity',
    requiredTier: 'premium',
    reason: 'You have used this window.',
    recoveryAction: 'upgrade',
  });
}

async function renderPage(): Promise<void> {
  render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
  await screen.findByTestId('message-list');
  await waitFor(() => expect(mocks.composerProps).not.toBeNull());
}

function composerUsageBlock(): unknown {
  return mocks.composerProps?.['usageBlock'];
}

function composerFreeTrial(): { enabled: boolean; limitReached: boolean } | undefined {
  return mocks.composerProps?.['freeTrial'] as
    { enabled: boolean; limitReached: boolean } | undefined;
}

beforeEach(() => {
  mocks.composerProps = null;
  mocks.messageListProps = null;
  mocks.voiceSurfaceProps = null;
  mocks.freeModelPromotion = null;
  mocks.openUpgradeDialog.mockClear();
  mocks.continueGeneration.mockClear();
  mocks.updateConversation.mockClear();
  mocks.sendMessage.mockClear();
  mocks.askAboutReport = null;
  useModelStore.getState().setRoutingProfile('auto');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 200 })),
  );
  openConversation();
});

afterEach(() => {
  useVoiceSessionStore.getState().dispatch({ type: VOICE_SESSION_EVENT.exit });
  useLocalModelSelection.getState().select(null);
  useFreeTrialStore.getState().clearLimitReached();
  useChatStore.getState().setAccountUsageBlock(null);
  useModelStore.getState().setRoutingProfile('auto');
  useBillingStore.setState({
    user: null,
    subscription: null,
    initialized: false,
    isLoading: true,
  });
  vi.unstubAllGlobals();
});

describe('cloud usage while a model on this device answers the chat', () => {
  beforeEach(() => {
    signIn('free');
    useModelStore.getState().setSelectedModelId(FREE_TRIAL_MODEL);
    spendCloudAllowance();
  });

  it('leaves the composer able to send locally', async () => {
    useLocalModelSelection.getState().select(LOCAL_MODEL);
    await renderPage();

    expect(composerUsageBlock()).toBeUndefined();
    expect(composerFreeTrial()?.limitReached).toBe(false);
  });

  it('still holds a cloud model to the spent allowance', async () => {
    await renderPage();

    expect(composerUsageBlock()).toBeDefined();
    expect(composerFreeTrial()?.limitReached).toBe(true);
  });

  it('continues a local answer instead of opening the upgrade dialog', async () => {
    useLocalModelSelection.getState().select(LOCAL_MODEL);
    await renderPage();

    await act(async () => {
      await (mocks.messageListProps?.['onContinue'] as (id: string) => Promise<void>)(
        ASSISTANT_MESSAGE_ID,
      );
    });

    expect(mocks.continueGeneration).toHaveBeenCalledWith(ASSISTANT_MESSAGE_ID);
    expect(mocks.openUpgradeDialog).not.toHaveBeenCalled();
  });

  it('opens the upgrade dialog instead of continuing on a cloud model', async () => {
    await renderPage();

    await act(async () => {
      await (mocks.messageListProps?.['onContinue'] as (id: string) => Promise<void>)(
        ASSISTANT_MESSAGE_ID,
      );
    });

    expect(mocks.openUpgradeDialog).toHaveBeenCalledTimes(1);
    expect(mocks.continueGeneration).not.toHaveBeenCalled();
  });
});

describe('where voice mode is offered', () => {
  it('offers voice on the Free default model', async () => {
    signIn('free');
    useModelStore.getState().setSelectedModelId(FREE_TRIAL_MODEL);
    await renderPage();

    expect(mocks.composerProps?.['onEnterVoiceMode']).toEqual(expect.any(Function));
  });

  it('does not offer voice while a model on this device answers the chat', async () => {
    signIn('free');
    useModelStore.getState().setSelectedModelId(FREE_TRIAL_MODEL);
    useLocalModelSelection.getState().select(LOCAL_MODEL);
    await renderPage();

    expect(mocks.composerProps?.['onEnterVoiceMode']).toBeUndefined();
  });

  // llm-guardrail-allow: catalog-derived fixture, runs only while the catalog has a free-quota offering outside the managed routes
  it.skipIf(!UNMANAGED_FREE_OFFERING)(
    'does not offer voice on a free quota model that live voice cannot serve',
    async () => {
      signIn('free');
      useModelStore.getState().setSelectedModelId(UNMANAGED_FREE_OFFERING!);
      await renderPage();

      expect(useModelStore.getState().selectedModelId).toBe(UNMANAGED_FREE_OFFERING);
      expect(mocks.composerProps?.['onEnterVoiceMode']).toBeUndefined();
    },
  );
});

describe('the chat intelligence control in voice settings', () => {
  async function renderVoiceSurface(): Promise<void> {
    await renderPage();
    act(() => {
      useVoiceSessionStore.getState().dispatch({ type: VOICE_SESSION_EVENT.enter });
    });
    await screen.findByTestId('voice-surface');
  }

  function chatIntelligence() {
    return mocks.voiceSurfaceProps?.['chatIntelligence'] as
      { choice: string; onChange: (choice: string) => void } | undefined;
  }

  function intelligenceControls(): Array<(choice: string) => unknown> {
    return Object.entries(mocks.voiceSurfaceProps ?? {}).flatMap(([key, value]) => {
      if (!/intelligence/i.test(key)) return [];
      if (typeof value === 'function') return [value as (choice: string) => unknown];
      const onChange = (value as { onChange?: unknown } | undefined)?.onChange;
      return typeof onChange === 'function' ? [onChange as (choice: string) => unknown] : [];
    });
  }

  async function expectFreeChoiceKept(freeChoice: string): Promise<void> {
    signIn('free');
    useModelStore.getState().setSelectedModelId(freeChoice);
    await renderVoiceSurface();

    expect(chatIntelligence()).toBeUndefined();
    await act(async () => {
      for (const control of intelligenceControls()) {
        for (const choice of INTELLIGENCE_CHOICES) control(choice);
      }
    });

    expect(useModelStore.getState().selectedModelId).toBe(freeChoice);
    expect(mocks.updateConversation).not.toHaveBeenCalled();
  }

  it('is not offered on Free, so it never replaces the promoted free model', async () => {
    expect(PROMOTED_MODEL).toBeDefined();
    expect(PROMOTED_MODEL).not.toBe(FREE_TRIAL_MODEL);
    mocks.freeModelPromotion = {
      modelId: PROMOTED_MODEL!,
      endsAt: new Date(Date.now() + 86_400_000).toISOString(),
    };

    await expectFreeChoiceKept(PROMOTED_MODEL!);
  });

  it('is not offered on Free, so it never replaces a chosen free quota model', async () => {
    expect(FREE_QUOTA_OFFERING).toBeDefined();

    await expectFreeChoiceKept(FREE_QUOTA_OFFERING!);
  });

  it('saves Fast with the chat as its model, then applies it, and leaves the picked model on Auto', async () => {
    signIn('premium');
    useModelStore.getState().setSelectedModelId(AUTO_MODEL_ID);
    await renderVoiceSurface();

    expect(chatIntelligence()?.choice).toBe('auto');
    act(() => {
      chatIntelligence()?.onChange('speed');
    });

    await waitFor(() =>
      expect(mocks.updateConversation).toHaveBeenCalledWith(CONVERSATION_ID, {
        model: conversationModelForRoutingChoice('speed'),
      }),
    );
    await waitFor(() => expect(chatIntelligence()?.choice).toBe('speed'));
    expect(useModelStore.getState().selectedModelId).toBe(AUTO_MODEL_ID);
    expect(getLastPick()).toEqual({ modelId: AUTO_MODEL_ID, routingProfile: 'speed' });
  });

  it('saves a chat that was on Best as plain Auto when Auto is chosen in voice settings', async () => {
    signIn('premium');
    useModelStore.getState().setSelectedModelId(AUTO_MODEL_ID);
    const best = conversationModelForRoutingChoice('quality');
    useChatStore.getState().updateConversation(CONVERSATION_ID, { model: best });
    await renderVoiceSurface();
    await waitFor(() => expect(chatIntelligence()?.choice).toBe('quality'));

    act(() => {
      chatIntelligence()?.onChange('auto');
    });

    await waitFor(() =>
      expect(mocks.updateConversation).toHaveBeenCalledWith(CONVERSATION_ID, {
        model: AUTO_MODEL_ID,
      }),
    );
    await waitFor(() => expect(chatIntelligence()?.choice).toBe('auto'));
  });

  it('is not offered when the chat is pinned to one model', async () => {
    expect(PINNED_MODEL_ID).toBeDefined();
    signIn('premium');
    useModelStore.getState().setSelectedModelId(PINNED_MODEL_ID!);
    await renderVoiceSurface();

    expect(chatIntelligence()).toBeUndefined();
  });
});

describe('a spoken turn', () => {
  async function speak(id: string, status: number, final = true): Promise<void> {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = init?.body ? (JSON.parse(String(init.body)) as { id?: string }) : {};
        return Response.json({ message: { id: body.id } }, { status });
      }),
    );
    signIn('premium');
    await renderPage();
    act(() => useVoiceSessionStore.getState().dispatch({ type: VOICE_SESSION_EVENT.enter }));
    await screen.findByTestId('voice-surface');
    const onTranscript = mocks.voiceSurfaceProps?.['onTranscript'] as (
      conversationId: string,
      turn: Record<string, unknown>,
      authority: Record<string, unknown>,
    ) => void;
    const authority = {
      isCurrent: () => true,
      assertCurrent: () => undefined,
      getToken: async () => 'fixture-token',
      fetch: (input: string, init?: RequestInit) => fetch(input, init),
    };
    await act(async () => {
      onTranscript(CONVERSATION_ID, { turnId: id, role: 'user', text: 'spoken', final }, authority);
    });
  }

  it('is known to be unsent when its save was refused, so no later message names it', async () => {
    const id = crypto.randomUUID();
    await speak(id, 400);

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(isMessageUnsent(id)).toBe(true);
    expect(useChatStore.getState().messages.at(-1)?.id).toBe(id);
  });

  it('is unsent while it is still being spoken', async () => {
    const id = crypto.randomUUID();
    await speak(id, 200, false);

    expect(isMessageUnsent(id)).toBe(true);
  });

  it('is named as a parent once it was saved', async () => {
    const id = crypto.randomUUID();
    await speak(id, 200);

    await waitFor(() => expect(isMessageHeld(id)).toBe(true));
    expect(isMessageUnsent(id)).toBe(false);
  });
});

describe('a spoken turn in a chat with versions', () => {
  type Reply = { status: number } | Promise<{ status: number }>;
  type Speak = (id: string, role: 'user' | 'assistant', final?: boolean) => Promise<void>;
  const OPENING = '00000000-0000-4000-8000-0000000009c1';

  async function startCall(reply: (body: Record<string, unknown>) => Reply): Promise<{
    speak: Speak;
    saves: Array<Record<string, unknown>>;
  }> {
    const saves: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (!String(url).includes('/messages')) return new Response('{}', { status: 200 });
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        saves.push(body);
        const { status } = await reply(body);
        return Response.json({ message: { id: body['id'] } }, { status });
      }),
    );
    signIn('premium');
    await renderPage();
    act(() => useVoiceSessionStore.getState().dispatch({ type: VOICE_SESSION_EVENT.enter }));
    await screen.findByTestId('voice-surface');
    const authority = {
      isCurrent: () => true,
      assertCurrent: () => undefined,
      getToken: async () => 'fixture-token',
      fetch: (input: string, init?: RequestInit) => fetch(input, init),
    };
    const speak: Speak = async (id, role, final = true) => {
      const onTranscript = mocks.voiceSurfaceProps?.['onTranscript'] as (
        conversationId: string,
        turn: Record<string, unknown>,
        authority: Record<string, unknown>,
      ) => void;
      await act(async () => {
        onTranscript(
          CONVERSATION_ID,
          { turnId: id, role, text: `spoken ${role}`, final },
          authority,
        );
      });
    };
    return { speak, saves };
  }

  function giveVersions(): void {
    const [question, answer] = useChatStore.getState().messages;
    useChatStore.getState().setActiveConversationWithMessages(
      CONVERSATION_ID,
      [
        { ...question!, parentId: null },
        { ...answer!, id: crypto.randomUUID(), parentId: OPENING },
        { ...answer!, parentId: OPENING },
      ],
      ASSISTANT_MESSAGE_ID,
    );
  }

  /** What a typed message puts on the page while its answer is being written. */
  function type(): string {
    const [question, answer] = [crypto.randomUUID(), crypto.randomUUID()];
    act(() => {
      const row = { content: 'typed', createdAt: new Date().toISOString() };
      useChatStore.getState().addMessage({ ...row, id: question, role: 'user' }, CONVERSATION_ID);
      useChatStore
        .getState()
        .addMessage({ ...row, id: answer, role: 'assistant', isStreaming: true }, CONVERSATION_ID);
      noteMessageHeld(question);
      noteMessageUnsent(answer);
    });
    return question;
  }

  const saveOf = (saves: Array<Record<string, unknown>>, id: string) =>
    waitFor(() => {
      const save = saves.findLast((body) => body['id'] === id);
      expect(save).toBeDefined();
      return save!;
    });

  it.each([
    ['had begun before the message was typed', true],
    ['began after the message was typed', false],
  ])('answers the spoken question when it %s', async (_when, begun) => {
    giveVersions();
    const { speak, saves } = await startCall(() => ({ status: 200 }));
    const [question, answer] = [crypto.randomUUID(), crypto.randomUUID()];
    await speak(question, 'user');
    expect(await saveOf(saves, question)).toMatchObject({ parentId: ASSISTANT_MESSAGE_ID });
    if (begun) await speak(answer, 'assistant', false);
    type();
    await speak(answer, 'assistant');

    expect(await saveOf(saves, answer)).toMatchObject({ parentId: question });
  });

  it('is saved after the question it answers, when that save has to be repeated', async () => {
    giveVersions();
    let land = (_reply: { status: number }): void => undefined;
    const { speak, saves } = await startCall(({ role }) =>
      role === 'user'
        ? new Promise<{ status: number }>((resolve) => {
            land = resolve;
          })
        : { status: 200 },
    );
    const [question, answer] = [crypto.randomUUID(), crypto.randomUUID()];
    await speak(question, 'user');
    await saveOf(saves, question);
    await speak(answer, 'assistant');
    expect(saves.map((body) => body['id'])).toEqual([question]);

    await act(async () => land({ status: 200 }));
    expect(await saveOf(saves, answer)).toMatchObject({ parentId: question });
  });

  it('is kept when the server no longer has the message it stands under', async () => {
    giveVersions();
    const { speak, saves } = await startCall(({ parentId }) => ({ status: parentId ? 404 : 200 }));
    const question = crypto.randomUUID();
    await speak(question, 'user');

    await waitFor(() => expect(isMessageHeld(question)).toBe(true));
    expect(saves.at(-1)).not.toHaveProperty('parentId');
  });

  it('names no parent in a chat without versions', async () => {
    const { speak, saves } = await startCall(() => ({ status: 200 }));
    const question = crypto.randomUUID();
    await speak(question, 'user');

    expect(await saveOf(saves, question)).not.toHaveProperty('parentId');
  });
});

describe('a question about a report from another chat', () => {
  afterEach(() => {
    act(() => useResearchPanelStore.getState().closePanel());
  });

  it('gives a model on this device the text of the report and uploads no file', async () => {
    signIn('premium');
    useLocalModelSelection.getState().select(LOCAL_MODEL);
    await renderPage();
    act(() => useResearchPanelStore.getState().togglePanel());
    await waitFor(() => expect(mocks.askAboutReport).not.toBeNull());

    await act(async () =>
      mocks.askAboutReport!('Which line is current?', {
        title: 'Node.js release status',
        summary: '',
        content: 'Node 24 is LTS.',
        citations: [],
      }),
    );

    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(1));
    const [content, options] = mocks.sendMessage.mock.calls[0] as unknown as [
      string,
      { attachments?: unknown; localReference?: string },
    ];
    expect(content).toBe('Which line is current?');
    expect(options.attachments).toBeUndefined();
    expect(options.localReference).toContain('Node 24 is LTS.');
  });
});
