import { useState } from 'react';
import { describe, it, onTestFinished, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import userEvent from '@testing-library/user-event';
import {
  ChatComposerNew,
  VIDEO_MODELS,
  resetSendPendingFlagForTests,
  type ComposerProjectPicker,
} from './ChatComposerNew';
import { PHONE_TOUCH_HIT_AREA_CLASS } from './touchHitArea';
import { IMAGE_MODELS } from '../../lib/imageGenerationOptions';
import { __resetComposerDraftStorageForTests } from './composer-draft-storage';
import { RESEARCH_MIN_CONTEXT_WINDOW } from '@features/chat/lib/research-capability-gate';
import {
  billingPlanCapabilityPartOfLine,
  lowestSelfServePlanWith,
  getModelMetadataById,
  getModels,
  getProviderOfferings,
  getVideoQualityOptionsForModel,
  isExecutableVideoModel,
  isModelLive,
  type VideoQualityOption,
} from '@agiworkforce/types';
import {
  getAllowedAutoModesForTier,
  getBestAutoModeForTier,
  getSelectableModels,
  isAutoModeModelId,
} from '@shared/config/llm';
import { providerSupportsWebSearch } from '@/lib/web-search-support';
import { useModelStore } from '@shared/stores/model-store';
import { getStyleInstruction, useStyleStore } from '@features/chat/stores/style-store';
import { restoreQueuedFollowUp, toStoredQueuedMessage } from '@features/chat/lib/queued-follow-ups';
import {
  estimate,
  estimateReply,
  starterConfig,
} from '@features/council/__tests__/council-fixtures';
import { councilApi } from '@features/council/lib/council-client';
import { useBillingStore, type SubscriptionPlan } from '@shared/stores/web-auth-store';
import { PENDING_CONVERSATION_KEY, useChatStore } from '@shared/stores/web-chat-store';
import { CapabilityProvider, LARGE_PASTE_THRESHOLD } from '@agiworkforce/unified-chat';
import { onePixelPng } from '@features/chat/lib/__tests__/picture-fixtures';
import { WEB_SETTINGS_NAV_GROUPS } from '@features/settings/components/web-settings-navigation';
import { hostBridgeStub } from '@/test/host-bridge-stub';

function expandPlusMenuMore(): void {
  const more = screen.queryByRole('button', { name: 'More' });
  if (more?.getAttribute('aria-expanded') === 'false') fireEvent.click(more);
}

type TypesModule = typeof import('@agiworkforce/types');

const connectorRelease = vi.hoisted(() => ({ released: true }));
const videoQualityCatalog = vi.hoisted(() => ({
  override: null as
    | ((
        modelId: string | undefined,
        aspectRatio: string | undefined,
      ) => VideoQualityOption[] | null)
    | null,
}));
vi.mock('@agiworkforce/types', async (importOriginal) => {
  const actual = await importOriginal<TypesModule>();
  return {
    ...actual,
    connectorsReleased: () => connectorRelease.released,
    connectorReleased: () => connectorRelease.released,
    hasReleasedConnectors: () => connectorRelease.released,
    getVideoQualityOptionsForModel: (modelId?: string, aspectRatio?: string) =>
      videoQualityCatalog.override?.(modelId, aspectRatio) ??
      actual.getVideoQualityOptionsForModel(modelId, aspectRatio),
  };
});

const chatComposerMocks = vi.hoisted(() => ({
  skillResult: {
    skills: [
      {
        name: 'backend-engineer',
        description: 'Backend implementation support',
        source: 'bundled',
      },
    ] as Array<{ name: string; description: string; source: string; requiredTools?: string[] }>,
    loading: false,
    error: null as string | null,
  },
  openSettings: vi.fn(),
  routerPush: vi.fn(),
  mediaAvailability: {
    status: 'ready' as 'loading' | 'ready' | 'error',
    error: null as string | null,
    admissionFor: vi.fn(),
    retry: vi.fn(),
  },
  promotionalMedia: {
    models: [] as Array<{
      key: string;
      displayName: string;
      category: 'image' | 'video';
      status: 'ready';
      outputSize?: string;
      durationSeconds?: number;
    }>,
    issuer: 'QwenCloud',
    limited: { image: null, video: null },
    availability: { image: 'not_offered', video: 'not_offered' },
    refresh: vi.fn(),
    status: 'ready' as 'loading' | 'ready' | 'error',
    retry: vi.fn(),
  },
  connectors: {
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
    loading: false,
    error: null as string | null,
  },
  memoryCapabilityEnabled: true,
  memoryCapabilityListeners: new Set<() => void>(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: chatComposerMocks.routerPush,
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
}));

vi.mock('@features/settings/components/SettingsModalProvider', () => ({
  useSettingsModal: () => ({
    isOpen: false,
    openSettings: chatComposerMocks.openSettings,
    closeSettings: vi.fn(),
  }),
}));

vi.mock('@features/chat/hooks/use-skills-list', () => ({
  useSkillsList: () => ({
    ...chatComposerMocks.skillResult,
  }),
}));

vi.mock('@features/chat/hooks/use-media-model-availability', () => ({
  useMediaModelAvailability: () => chatComposerMocks.mediaAvailability,
}));

vi.mock('@shared/hooks/use-workspace-policy', () => ({
  useWorkspacePolicy: () => ({ policy: null, source: 'none', stale: false, checkedAt: null }),
}));

vi.mock('@features/chat/hooks/use-promotional-media-models', () => ({
  usePromotionalMediaModels: () => chatComposerMocks.promotionalMedia,
}));

vi.mock('@features/connectors/hooks/use-connectors', () => ({
  useConnectors: () => chatComposerMocks.connectors,
}));

vi.mock('@/lib/runtime/memory-capability', () => ({
  isMemoryCapabilityEnabled: () => Promise.resolve(chatComposerMocks.memoryCapabilityEnabled),
  subscribeMemoryCapability: (listener: () => void) => {
    chatComposerMocks.memoryCapabilityListeners.add(listener);
    return () => {
      chatComposerMocks.memoryCapabilityListeners.delete(listener);
    };
  },
}));

vi.mock('./DragDropOverlay', () => ({
  DragDropOverlay: () => null,
}));

vi.mock('./SlashCommandMenu', () => ({
  SlashCommandMenu: () => null,
}));

vi.mock('./SendButton', () => ({
  SendButton: ({
    onClick,
    disabled,
    mode,
  }: {
    onClick: () => void;
    disabled: boolean;
    mode: string;
  }) => (
    <button onClick={onClick} disabled={disabled} data-mode={mode} aria-label="Send message">
      {mode === 'stop' ? 'Stop' : 'Send'}
    </button>
  ),
}));

vi.mock('./ComposerFooter', () => ({
  ComposerFooter: ({ showModelSelector = false }: { showModelSelector?: boolean }) => (
    <div data-testid="composer-footer" data-show-model-selector={String(showModelSelector)} />
  ),
}));

vi.mock('./VoiceInputButton', () => ({
  VoiceInputButton: ({ disabled }: { disabled?: boolean }) => (
    <button type="button" aria-label="Voice input" disabled={disabled}>
      Voice
    </button>
  ),
}));

const PREMIUM_SUBSCRIPTION: SubscriptionPlan = {
  tier: 'premium',
  display_name: 'Premium',
  status: 'active',
  current_period_end: null,
  plan_name: 'Premium',
};

const FREE_SUBSCRIPTION: SubscriptionPlan = {
  ...PREMIUM_SUBSCRIPTION,
  tier: 'free',
  display_name: 'Free',
  plan_name: 'Free',
};

function longestPromotionalOffering(protocol: 'image-sync' | 'video-async') {
  const [entry] = Object.entries(getProviderOfferings())
    .filter(([, candidate]) => candidate.quotaProbeProtocol === protocol)
    .sort(([, a], [, b]) => b.displayName.length - a.displayName.length);
  expect(entry).toBeDefined();
  return entry!;
}

const TASK_NAME = /\bwork\b|run as (a )?task/i;
const PAST_TASK = {
  constraints: 'Public sources only',
  deliverable: 'A CSV',
  excludedTools: ['web_search' as const],
};

function expectWholeModelName(menuLabel: string, name: string) {
  const menu = screen.getByRole('dialog', { name: menuLabel });
  expect(menu).toHaveClass('w-80', 'max-w-[calc(100vw-1rem)]');
  expect(menu).not.toHaveClass('w-52');
  const label = within(within(menu).getByRole('button', { name })).getByText(name);
  expect(label).not.toHaveClass('truncate');
  expect(label).toHaveClass('break-words');
}

describe('ChatComposerNew', () => {
  let originalModelId: string;
  let originalFeatureFlags: ReturnType<typeof useBillingStore.getState>['featureFlags'];
  let originalSubscription: ReturnType<typeof useBillingStore.getState>['subscription'];
  let originalBillingInitialized: ReturnType<typeof useBillingStore.getState>['initialized'];
  let originalBillingLoading: ReturnType<typeof useBillingStore.getState>['isLoading'];
  let originalBillingError: ReturnType<typeof useBillingStore.getState>['error'];
  let originalRefreshUser: ReturnType<typeof useBillingStore.getState>['refreshUser'];

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    useChatStore.setState({ queuedFollowUpsByConversation: {} });
    window.sessionStorage.clear();
    __resetComposerDraftStorageForTests();
    resetSendPendingFlagForTests();
    chatComposerMocks.skillResult.skills = [
      {
        name: 'backend-engineer',
        description: 'Backend implementation support',
        source: 'bundled',
      },
    ];
    chatComposerMocks.skillResult.loading = false;
    chatComposerMocks.skillResult.error = null;
    chatComposerMocks.mediaAvailability.status = 'ready';
    chatComposerMocks.mediaAvailability.error = null;
    chatComposerMocks.mediaAvailability.admissionFor.mockImplementation((modelId: string) => ({
      model_id: modelId,
      name: modelId,
      kind: 'image',
      provider: 'fixture',
      state: 'enabled',
    }));
    chatComposerMocks.mediaAvailability.retry.mockReset();
    chatComposerMocks.promotionalMedia.models = [];
    chatComposerMocks.promotionalMedia.status = 'ready';
    chatComposerMocks.promotionalMedia.retry.mockReset();
    chatComposerMocks.connectors.connectedIds = new Set();
    chatComposerMocks.connectors.sources = {};
    chatComposerMocks.connectors.customNames = {};
    chatComposerMocks.connectors.toolConnectorIds = {};
    chatComposerMocks.connectors.loading = false;
    chatComposerMocks.connectors.error = null;
    chatComposerMocks.memoryCapabilityEnabled = true;
    chatComposerMocks.memoryCapabilityListeners.clear();
    videoQualityCatalog.override = null;
    originalModelId = useModelStore.getState().selectedModelId;
    originalFeatureFlags = useBillingStore.getState().featureFlags;
    originalSubscription = useBillingStore.getState().subscription;
    originalBillingInitialized = useBillingStore.getState().initialized;
    originalBillingLoading = useBillingStore.getState().isLoading;
    originalBillingError = useBillingStore.getState().error;
    originalRefreshUser = useBillingStore.getState().refreshUser;
    useBillingStore.setState({ subscription: PREMIUM_SUBSCRIPTION });
    // Toggles and drafts live in the chat store, so an unmounted composer's
    // parked text outlives the render and would restore into the next case.
    useChatStore.setState({
      composerTogglesByConversation: {},
      disabledConnectorIdsByConversation: {},
      memoryDisabledByConversation: {},
      draftsByConversation: {},
      draftContent: '',
    });
  });

  afterEach(() => {
    useModelStore.getState().setSelectedModelId(originalModelId);
    useBillingStore.setState({
      featureFlags: originalFeatureFlags,
      subscription: originalSubscription,
      initialized: originalBillingInitialized,
      isLoading: originalBillingLoading,
      error: originalBillingError,
      refreshUser: originalRefreshUser,
    });
    useChatStore.setState({
      composerTogglesByConversation: {},
      disabledConnectorIdsByConversation: {},
      memoryDisabledByConversation: {},
      draftsByConversation: {},
      draftContent: '',
    });
    vi.unstubAllGlobals();
    delete window.agiHost;
  });

  it('renders the message textarea', () => {
    render(<ChatComposerNew onSend={vi.fn()} />);
    expect(screen.getByRole('textbox', { name: /message input/i })).toBeInTheDocument();
  });

  it('marks its outer box for layout checks and gives its phone icon buttons a 44px touch area', () => {
    render(<ChatComposerNew onSend={vi.fn()} />);
    const composer = screen.getByTestId('chat-composer');
    expect(composer).toHaveClass('chat-composer-container');
    expect(composer).toContainElement(screen.getByRole('textbox', { name: /message input/i }));
    const plus = screen.getByRole('button', { name: /add attachments and tools/i });
    for (const token of PHONE_TOUCH_HIT_AREA_CLASS.split(' ')) expect(plus).toHaveClass(token);
  });

  it('keeps an empty first-paint composer compact when layout reports a stale large scrollHeight', () => {
    const scrollHeight = vi
      .spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get')
      .mockReturnValue(240);
    try {
      render(<ChatComposerNew onSend={vi.fn()} />);
      const textarea = screen.getByRole('textbox', { name: /message input/i });
      // Not the empty-state (home) instance: rest height is the one-row
      // chat target, 36px content plus the compact card inset and border.
      expect(textarea).toHaveStyle({
        height: '36px',
      });
      expect(textarea.closest('.chat-composer-container')).toHaveClass('bg-[var(--chat-bg)]');
      expect(textarea.closest('.chat-composer-container')).not.toHaveClass('bg-background/95');
      expect(textarea.closest('#chat-composer')).toHaveClass('bg-[var(--chat-input-bg)]');
      expect(textarea.closest('#chat-composer')).not.toHaveClass('backdrop-blur-sm');
    } finally {
      scrollHeight.mockRestore();
    }
  });

  it('keeps the draft, +, the model, dictation and Send in the card; the footer holds the rest (R3-1)', () => {
    const { container } = render(<ChatComposerNew onSend={vi.fn()} />);
    const card = container.querySelector('#chat-composer') as HTMLElement;
    const row = container.querySelector('.chat-composer-row') as HTMLElement;
    const footer = container.querySelector('.chat-composer-footer') as HTMLElement;
    expect(row).toHaveClass('min-w-0');

    const plus = screen.getByRole('button', { name: /add attachments and tools/i });
    const send = screen.getByRole('button', { name: /send message/i });
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    const dictation = screen.getByRole('button', { name: /voice input/i });
    // Design revision 3, R3-1: the card holds the draft and a control row with
    // +, the model, dictation and the primary action; the footer is outside it.
    const controls = container.querySelector('.chat-composer-card-controls') as HTMLElement;
    expect(row.contains(textarea)).toBe(true);
    expect(card.contains(controls)).toBe(true);
    expect(controls.contains(plus)).toBe(true);
    expect(controls.contains(dictation)).toBe(true);
    expect(controls.contains(send)).toBe(true);
    expect(card.contains(footer)).toBe(false);
    expect(footer.contains(plus)).toBe(false);
    expect(footer.contains(dictation)).toBe(false);
  });

  it('keeps the Project word at every width and the approvals word down to a 20rem composer', () => {
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        projectPicker={{
          projects: [{ id: 'p1', name: 'Quarterly planning' }],
          activeProjectId: 'p1',
          onSelectProject: vi.fn(),
          onCreateProject: vi.fn(),
        }}
      />,
    );

    const project = screen.getByRole('button', { name: /Quarterly planning/ });
    expect(project).toHaveAttribute('title', 'Quarterly planning');
    expect(project.querySelector('svg')).not.toBeNull();
    const projectLabel = within(project).getByText('Quarterly planning');
    expect(projectLabel).toHaveClass('truncate');
    expect(projectLabel).not.toHaveClass('@max-md/composer:hidden');

    const approvals = screen.getByTestId('composer-approval-mode');
    expect(approvals.getAttribute('aria-label')).toMatch(/approval/i);
    expect(approvals.querySelectorAll('svg').length).toBeGreaterThanOrEqual(2);
    const label = approvals.querySelector('span.whitespace-nowrap');
    if (label) expect(label).toHaveClass('@max-xs/composer:hidden');
  });

  it('keeps the model and effort pickers in the card toolbar and Style out of the footer row', () => {
    const { container } = render(<ChatComposerNew onSend={vi.fn()} />);
    const controls = container.querySelector('.chat-composer-card-controls') as HTMLElement;
    const footer = container.querySelector('.chat-composer-footer') as HTMLElement;
    expect(controls).not.toHaveClass('flex-wrap');
    const pickers = screen.getByTestId('composer-footer');
    expect(controls.contains(pickers)).toBe(true);
    expect(footer.contains(pickers)).toBe(false);
    expect(pickers).toHaveAttribute('data-show-model-selector', 'true');
  });

  it('insets the footer row from the card padding token, not from a pixel value', () => {
    const { container } = render(<ChatComposerNew onSend={vi.fn()} />);
    const card = container.querySelector('#chat-composer') as HTMLElement;
    const footer = container.querySelector('.chat-composer-footer') as HTMLElement;
    const controls = container.querySelector('.chat-composer-controls') as HTMLElement;
    const cardContent = card.firstElementChild as HTMLElement;

    expect(cardContent).toHaveClass('px-[var(--chat-composer-pad-x)]');
    expect(card).toHaveClass('border-[length:var(--chat-composer-border-width)]');
    expect(footer).toHaveClass('ps-[var(--chat-composer-inset-x)]');
    expect(controls).toHaveClass('me-[var(--chat-composer-trailing-offset)]');
    expect(footer.className).not.toMatch(/\bpx-1\b/);
  });

  it('gives the empty first-paint composer the same padding token', () => {
    const { container } = render(<ChatComposerNew onSend={vi.fn()} emptyState />);
    expect(
      (container.querySelector('#chat-composer') as HTMLElement).firstElementChild,
    ).toHaveClass('px-[var(--chat-composer-pad-x)]');
  });

  it('gives a draft that wraps the full width while the footer row stays put', () => {
    const scrollHeight = vi
      .spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get')
      .mockReturnValue(72);
    try {
      const { container } = render(<ChatComposerNew onSend={vi.fn()} />);
      const textarea = screen.getByRole('textbox', { name: /message input/i });
      const field = container.querySelector('.chat-composer-field') as HTMLElement;
      const controls = container.querySelector('.chat-composer-card-controls') as HTMLElement;
      const plus = screen.getByRole('button', { name: /add attachments and tools/i });

      fireEvent.change(textarea, {
        target: { value: 'a draft long enough to wrap onto a second line' },
      });
      expect(field).toHaveClass('basis-full');
      expect(controls.contains(plus)).toBe(true);
      // R3-1: the primary action stays last in the card's control row.
      expect(controls.lastElementChild).toBe(container.querySelector('.chat-composer-send'));

      scrollHeight.mockReturnValue(36);
      fireEvent.change(textarea, { target: { value: '' } });
      expect(field).toHaveClass('basis-0');
      expect(controls.contains(plus)).toBe(true);
    } finally {
      scrollHeight.mockRestore();
    }
  });

  it('shows "AGI can make mistakes" only once a message has been sent (R3-3)', () => {
    const { rerender } = render(<ChatComposerNew onSend={vi.fn()} />);
    expect(screen.queryByText('AGI can make mistakes')).not.toBeInTheDocument();
    rerender(<ChatComposerNew onSend={vi.fn()} showMistakesReminder />);
    // One copy sits in the footer, the other above the card; a container query
    // shows exactly one of them for the composer's width.
    expect(screen.getByTestId('composer-mistakes-reminder')).toHaveTextContent(
      'AGI can make mistakes',
    );
    expect(screen.getByTestId('composer-mistakes-reminder')).toHaveClass(
      'hidden',
      '@md/composer:block',
    );
    expect(screen.getByTestId('composer-mistakes-reminder-above')).toHaveClass(
      '@md/composer:hidden',
    );
  });

  it('makes voice conversation the primary action until there is something to send (R3-2)', async () => {
    render(<ChatComposerNew onSend={vi.fn()} onEnterVoiceMode={vi.fn()} />);
    const controls = document.querySelector('.chat-composer-send') as HTMLElement;
    expect(within(controls).getByTestId('voice-entry-button')).toBeInTheDocument();
    expect(within(controls).queryByRole('button', { name: /send message/i })).toBeNull();
    await userEvent.type(screen.getByRole('textbox', { name: /message input/i }), 'hi');
    expect(within(controls).queryByTestId('voice-entry-button')).toBeNull();
    expect(within(controls).getByRole('button', { name: /send message/i })).toBeInTheDocument();
  });

  it('calls onSend with typed message on Cmd+Enter', async () => {
    const onSendMock = vi.fn();
    render(<ChatComposerNew onSend={onSendMock} />);

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'hello world');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

    await waitFor(() => {
      expect(onSendMock).toHaveBeenCalledWith(
        'hello world',
        undefined,
        undefined,
        expect.objectContaining({
          workMode: 'auto',
          projectId: null,
          connectorToolsEnabled: false,
        }),
      );
    });
  });

  it('does not claim the connector fast path before the account connector list settles', async () => {
    chatComposerMocks.connectors.loading = true;
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} />);

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'hello');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

    await waitFor(() => expect(onSend).toHaveBeenCalled());
    expect(onSend.mock.calls[0]?.[3]).toHaveProperty('connectorToolsEnabled', undefined);
  });

  it('reports an enabled connected tool only after the connector list settles', async () => {
    chatComposerMocks.connectors.connectedIds = new Set(['custom-abc123']);
    chatComposerMocks.connectors.sources = { 'custom-abc123': 'custom' };
    chatComposerMocks.connectors.customNames = { 'custom-abc123': 'Internal Docs MCP' };
    chatComposerMocks.connectors.toolConnectorIds = { 'custom-abc123': 'custom-abc123' };
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} />);

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'check the internal docs');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

    await waitFor(() =>
      expect(onSend).toHaveBeenCalledWith(
        'check the internal docs',
        undefined,
        undefined,
        expect.objectContaining({ connectorToolsEnabled: true }),
      ),
    );
  });

  it('offers no connector and reports no connector tools while connectors are coming soon', async () => {
    connectorRelease.released = false;
    try {
      chatComposerMocks.connectors.connectedIds = new Set(['custom-abc123']);
      chatComposerMocks.connectors.sources = { 'custom-abc123': 'custom' };
      chatComposerMocks.connectors.customNames = { 'custom-abc123': 'Internal Docs MCP' };
      chatComposerMocks.connectors.toolConnectorIds = { 'custom-abc123': 'custom-abc123' };
      const onSend = vi.fn();
      render(<ChatComposerNew onSend={onSend} />);

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      expect(screen.getByRole('button', { name: 'Connectors, Coming soon' })).toBeDisabled();
      expect(screen.queryByText('Internal Docs MCP')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
      expandPlusMenuMore();

      const textarea = screen.getByRole('textbox', { name: /message input/i });
      await userEvent.type(textarea, 'check the internal docs');
      fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

      await waitFor(() =>
        expect(onSend).toHaveBeenCalledWith(
          'check the internal docs',
          undefined,
          undefined,
          expect.objectContaining({ connectorToolsEnabled: false }),
        ),
      );
    } finally {
      connectorRelease.released = true;
    }
  });

  it('calls onSend with typed message on plain Enter (ChatGPT/Claude convention)', async () => {
    const onSendMock = vi.fn();
    render(<ChatComposerNew onSend={onSendMock} />);

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'hello world');
    fireEvent.keyDown(textarea, { key: 'Enter' });

    await waitFor(() => {
      expect(onSendMock).toHaveBeenCalledWith(
        'hello world',
        undefined,
        undefined,
        expect.objectContaining({ workMode: 'auto', projectId: null }),
      );
    });
  });

  it('keeps the submitted draft while admission is pending and after refusal', async () => {
    let finish!: (value: false) => void;
    const onSend = vi.fn(
      () =>
        new Promise<false>((resolve) => {
          finish = resolve;
        }),
    );
    render(<ChatComposerNew onSend={onSend} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'draw a landscape');
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(textarea).toHaveValue('draw a landscape');
    await act(async () => {
      finish(false);
    });
    expect(textarea).toHaveValue('draw a landscape');
  });

  it('does not clear a newer draft when asynchronous admission succeeds', async () => {
    let finish!: () => void;
    const onSend = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    render(<ChatComposerNew onSend={onSend} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'draw a landscape');
    fireEvent.keyDown(textarea, { key: 'Enter' });
    fireEvent.change(textarea, { target: { value: 'my newer draft' } });
    await act(async () => {
      finish();
    });
    expect(textarea).toHaveValue('my newer draft');
  });

  it('does not send on plain Enter while IME composing', async () => {
    const onSendMock = vi.fn();
    render(<ChatComposerNew onSend={onSendMock} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'こんにち');
    fireEvent.keyDown(textarea, { key: 'Enter', isComposing: true });
    expect(onSendMock).not.toHaveBeenCalled();
  });

  it('does not send when message is empty', async () => {
    const onSendMock = vi.fn();
    render(<ChatComposerNew onSend={onSendMock} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSendMock).not.toHaveBeenCalled();
  });

  it('starts a new line on Enter and sends on Cmd/Ctrl+Enter when Send with Enter is off', async () => {
    useSettingsStore.getState().setSendWithEnter(false);
    try {
      const onSendMock = vi.fn();
      render(<ChatComposerNew onSend={onSendMock} />);
      const textarea = screen.getByRole('textbox', { name: /message input/i });
      await userEvent.type(textarea, 'first line');

      expect(fireEvent.keyDown(textarea, { key: 'Enter' })).toBe(true);
      expect(onSendMock).not.toHaveBeenCalled();

      fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true });
      await waitFor(() => expect(onSendMock).toHaveBeenCalledTimes(1));
    } finally {
      useSettingsStore.getState().setSendWithEnter(true);
    }
  });

  it('does not send on Shift+Enter', async () => {
    const onSendMock = vi.fn();
    render(<ChatComposerNew onSend={onSendMock} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'hello');
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });
    expect(onSendMock).not.toHaveBeenCalled();
  });

  it('lets the server decide a new chat in a project, with no Chat or Work control', async () => {
    const onSendMock = vi.fn();
    render(
      <ChatComposerNew
        onSend={onSendMock}
        emptyState
        projectPicker={{
          projects: [{ id: 'proj-2', name: 'Mobile App' }],
          activeProjectId: 'proj-2',
          onSelectProject: vi.fn(),
          onCreateProject: vi.fn(),
        }}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Chat' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: TASK_NAME })).not.toBeInTheDocument();

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'What is our launch date?');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

    await waitFor(() => {
      expect(onSendMock).toHaveBeenCalledWith(
        'What is our launch date?',
        undefined,
        undefined,
        expect.objectContaining({ workMode: 'auto', projectId: 'proj-2' }),
      );
    });
  });

  it('runs a past task again with its limits once, then lets the server decide again', async () => {
    useChatStore.getState().setComposerToggles({ taskRerun: PAST_TASK }, null);
    const onSendMock = vi.fn();
    render(<ChatComposerNew onSend={onSendMock} emptyState />);

    const panel = screen.getByTestId('composer-task-rerun');
    expect(within(panel).getByRole('textbox', { name: /constraints/i })).toHaveValue(
      'Public sources only',
    );
    fireEvent.change(within(panel).getByRole('textbox', { name: /deliverable/i }), {
      target: { value: 'A spreadsheet' },
    });

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'Watch prices');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

    await waitFor(() => {
      expect(onSendMock).toHaveBeenCalledWith(
        'Watch prices',
        undefined,
        undefined,
        expect.objectContaining({
          workMode: 'agiwork',
          agiWorkGoal: {
            goal: 'Watch prices',
            constraints: 'Public sources only',
            deliverable: 'A spreadsheet',
            excludedTools: ['web_search'],
          },
        }),
      );
    });
    expect(screen.queryByTestId('composer-task-rerun')).toBeNull();

    await userEvent.type(textarea, 'next');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

    await waitFor(() => {
      expect(onSendMock).toHaveBeenLastCalledWith(
        'next',
        undefined,
        undefined,
        expect.objectContaining({ workMode: 'auto', agiWorkGoal: undefined }),
      );
    });
  });

  it('sends the draft as an ordinary message once running the past task again is cancelled', async () => {
    useChatStore.getState().setComposerToggles({ taskRerun: PAST_TASK }, null);
    const onSendMock = vi.fn();
    render(<ChatComposerNew onSend={onSendMock} emptyState />);

    fireEvent.click(
      within(screen.getByTestId('composer-task-rerun')).getByRole('button', { name: /cancel/i }),
    );
    expect(screen.queryByTestId('composer-task-rerun')).toBeNull();

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'Watch prices');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });
    await waitFor(() =>
      expect(onSendMock.mock.calls[0]?.[3]).toEqual(
        expect.objectContaining({ workMode: 'auto', agiWorkGoal: undefined }),
      ),
    );
  });

  it('turns Office files on when a skill that needs it is picked', async () => {
    const conversationId = 'skill-requirement-conversation';
    useModelStore.getState().setSelectedModelId('auto');
    chatComposerMocks.skillResult.skills = [
      {
        name: 'document-creation',
        description: 'Create documents.',
        source: 'bundled',
        requiredTools: ['create_office_file'],
      },
    ];
    render(<ChatComposerNew onSend={vi.fn()} conversationId={conversationId} />);

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, '@docu');
    fireEvent.click(await screen.findByText('document-creation'));

    await waitFor(() => {
      expect(useChatStore.getState().getComposerToggles(conversationId)).toMatchObject({
        officeCreationEnabled: true,
      });
    });
  });

  it('leaves the toggles alone for a skill that declares nothing', async () => {
    const conversationId = 'skill-no-requirement-conversation';
    render(<ChatComposerNew onSend={vi.fn()} conversationId={conversationId} />);

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, '@back');
    fireEvent.click(await screen.findByText('backend-engineer'));

    expect(
      useChatStore.getState().getComposerToggles(conversationId).officeCreationEnabled,
    ).not.toBe(true);
  });

  it('sends the exact selected skill name without downloading its body', async () => {
    const onSend = vi.fn();
    vi.stubGlobal('fetch', vi.fn());
    render(<ChatComposerNew onSend={onSend} />);

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, '@back');
    fireEvent.click(await screen.findByText('backend-engineer'));
    await userEvent.type(textarea, 'review this route');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

    await waitFor(() => {
      expect(onSend).toHaveBeenCalledWith(
        'review this route',
        undefined,
        'backend-engineer',
        expect.objectContaining({
          skillName: 'backend-engineer',
        }),
      );
    });
    expect(vi.mocked(fetch).mock.calls.map(([input]) => String(input))).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/^\/api\/skills\//)]),
    );
    const meta = onSend.mock.calls[0]?.[3] as Record<string, unknown>;
    expect(meta).not.toHaveProperty('skillBody');
  });

  it('shows honest loading, error, and empty states for the managed skill catalog', async () => {
    chatComposerMocks.skillResult.skills = [];
    chatComposerMocks.skillResult.loading = true;
    const { rerender } = render(<ChatComposerNew onSend={vi.fn()} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, '@design');
    expect(screen.getByText('Loading skills…')).toBeInTheDocument();

    chatComposerMocks.skillResult.loading = false;
    chatComposerMocks.skillResult.error = 'HTTP 503';
    rerender(<ChatComposerNew onSend={vi.fn()} />);
    expect(screen.getByText('Skills are temporarily unavailable.')).toBeInTheDocument();

    chatComposerMocks.skillResult.error = null;
    rerender(<ChatComposerNew onSend={vi.fn()} />);
    expect(screen.getByText('No matching skills.')).toBeInTheDocument();
  });

  it('opens + menu and shows Add photos and files option', async () => {
    render(<ChatComposerNew onSend={vi.fn()} />);

    const moreBtn = screen.getByRole('button', { name: /add attachments and tools/i });
    fireEvent.click(moreBtn);

    expect(screen.getByText('Add photos & files')).toBeInTheDocument();
  });

  it('opens attach files without sending the draft', () => {
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    fireEvent.change(textarea, { target: { value: 'Keep this draft' } });
    const fileInput = screen.getByLabelText('File upload') as HTMLInputElement;
    const openPicker = vi.spyOn(fileInput, 'click');

    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

    expandPlusMenuMore();
    fireEvent.click(screen.getByRole('button', { name: /Add photos & files/ }));

    expect(openPicker).toHaveBeenCalledTimes(1);
    expect(onSend).not.toHaveBeenCalled();
    expect(textarea).toHaveValue('Keep this draft');
  });

  it('keeps a chosen file on the draft without sending it', () => {
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    fireEvent.change(textarea, { target: { value: 'Keep this draft' } });
    const file = new File(['hello notes'], 'notes.txt', { type: 'text/plain' });

    fireEvent.change(screen.getByLabelText('File upload'), { target: { files: [file] } });

    expect(screen.getByRole('button', { name: 'Remove notes.txt' })).toBeInTheDocument();
    expect(onSend).not.toHaveBeenCalled();
    expect(textarea).toHaveValue('Keep this draft');
  });

  it('turns computer use off without starting a run or sending the draft', () => {
    const host = hostBridgeStub();
    const invokeRuntime = vi.spyOn(host, 'invokeRuntime');
    window.agiHost = host;
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    fireEvent.change(textarea, { target: { value: 'Keep this draft' } });

    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

    expandPlusMenuMore();
    invokeRuntime.mockClear();
    const computerUse = screen.getByRole('button', { name: 'Use this computer' });
    expect(computerUse).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(computerUse);

    expect(computerUse).toHaveAttribute('aria-pressed', 'false');
    expect(invokeRuntime).not.toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
    expect(textarea).toHaveValue('Keep this draft');
  });

  it('turns computer use back on without starting a run or sending the draft', () => {
    const host = hostBridgeStub();
    const invokeRuntime = vi.spyOn(host, 'invokeRuntime');
    window.agiHost = host;
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    fireEvent.change(textarea, { target: { value: 'Keep this draft' } });

    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

    expandPlusMenuMore();
    invokeRuntime.mockClear();
    const computerUse = screen.getByRole('button', { name: 'Use this computer' });
    fireEvent.click(computerUse);
    expect(computerUse).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(computerUse);

    expect(computerUse).toHaveAttribute('aria-pressed', 'true');
    expect(invokeRuntime).not.toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
    expect(textarea).toHaveValue('Keep this draft');
  });

  it('offers the cross-provider file types and rejects executables before send', () => {
    const onSend = vi.fn();
    const { container } = render(<ChatComposerNew onSend={onSend} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input).toHaveAttribute('accept', expect.stringContaining('application/pdf'));
    expect(input).toHaveAttribute('aria-label', 'File upload');

    const unsupportedFile = new File(['binary'], 'installer.exe', {
      type: 'application/x-msdownload',
    });
    fireEvent.change(input!, { target: { files: [unsupportedFile] } });

    expect(screen.getByRole('alert')).toHaveTextContent('unsupported file type');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('attaches a PDF and sends it without an upgrade gate', async () => {
    const onSend = vi.fn();
    const { container } = render(<ChatComposerNew onSend={onSend} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const pdf = new File(['%PDF'], 'brief.pdf', { type: 'application/pdf' });

    fireEvent.change(input, { target: { files: [pdf] } });
    await userEvent.type(screen.getByRole('textbox', { name: /message input/i }), 'Summarize it');
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() =>
      expect(onSend).toHaveBeenCalledWith('Summarize it', [pdf], undefined, expect.any(Object)),
    );
  });

  it('blocks an exhausted Free Auto search before send but still permits ordinary Free chat', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ status: 'exhausted', used: 20, limit: 20, windowDays: 30 }),
          ),
      ),
    );
    useBillingStore.setState({ subscription: FREE_SUBSCRIPTION });
    useBillingStore.setState({
      featureFlags: { advanced_model_access: false, generic_web_search: true },
    });
    act(() => useModelStore.getState().setSelectedModelId(getAllowedAutoModesForTier('free')[0]!));
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} />);
    const textbox = screen.getByRole('textbox', { name: /message input/i });
    fireEvent.change(textbox, { target: { value: 'Search the web for the IANA page.' } });

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('20 web searches'));
    expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    expect(onSend).not.toHaveBeenCalled();

    fireEvent.change(textbox, { target: { value: 'Hello, answer from your own knowledge.' } });
    await waitFor(() => expect(screen.queryByText(/20 web searches/i)).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled();
  });

  it('holds a send made during the Free search check and sends it once the check allows', async () => {
    let resolveCheck!: (response: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (resolveCheck = resolve))),
    );
    useBillingStore.setState({
      subscription: FREE_SUBSCRIPTION,
      featureFlags: { advanced_model_access: false, generic_web_search: true },
    });
    act(() => useModelStore.getState().setSelectedModelId(getAllowedAutoModesForTier('free')[0]!));
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} />);
    fireEvent.change(screen.getByRole('textbox', { name: /message input/i }), {
      target: { value: 'Search the web for the IANA page.' },
    });

    expect(screen.getByText('Checking Free web-search availability…')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    expect(onSend).not.toHaveBeenCalled();
    await act(async () => {
      resolveCheck(
        new Response(JSON.stringify({ status: 'available', used: 19, limit: 20, windowDays: 30 })),
      );
    });
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[0]).toBe('Search the web for the IANA page.');
  });

  it('does not strand a Free search draft when the allowance preflight fails', async () => {
    const check = vi
      .fn()
      .mockRejectedValueOnce(new Error('temporary network failure'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 'available', used: 19, limit: 20, windowDays: 30 })),
      );
    vi.stubGlobal('fetch', check);
    useBillingStore.setState({
      subscription: FREE_SUBSCRIPTION,
      featureFlags: { advanced_model_access: false, generic_web_search: true },
    });
    act(() => useModelStore.getState().setSelectedModelId(getAllowedAutoModesForTier('free')[0]!));
    render(<ChatComposerNew onSend={vi.fn()} />);
    const textbox = screen.getByRole('textbox', { name: /message input/i });
    fireEvent.change(textbox, { target: { value: 'Search the web for the IANA page.' } });

    await waitFor(() =>
      expect(screen.getByText(/Search availability could not be checked/)).toBeInTheDocument(),
    );
    expect(textbox).toHaveValue('Search the web for the IANA page.');
    expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() => expect(check).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(
        screen.queryByText(/Search availability could not be checked/),
      ).not.toBeInTheDocument(),
    );
    expect(textbox).toHaveValue('Search the web for the IANA page.');
  });

  describe('a free quota chat model', () => {
    const freeQuotaOfferings = Object.entries(getProviderOfferings()).filter(
      ([, offering]) =>
        offering.provider === 'qwen' &&
        offering.quotaProbeProtocol === 'chat' &&
        offering.identityStatus === 'exact',
    );
    const [textModel, textOffering] = freeQuotaOfferings.find(
      ([, offering]) => offering.quotaChatImageInput !== true && !offering.quotaThinkingRequired,
    )!;
    const [visionModel] = freeQuotaOfferings.find(
      ([, offering]) => offering.quotaChatImageInput === true,
    )!;
    const freeAutoName = getModelMetadataById(getBestAutoModeForTier('free'))!.name;

    function selectFreeModel(modelId = textModel, flags: { search: boolean } = { search: true }) {
      useBillingStore.setState({
        subscription: FREE_SUBSCRIPTION,
        featureFlags: { advanced_model_access: false, generic_web_search: flags.search },
      });
      act(() => useModelStore.getState().setSelectedModelId(modelId));
    }

    function renderFreeModel(props: Partial<Parameters<typeof ChatComposerNew>[0]> = {}) {
      const onSend = vi.fn();
      const onModelChange = vi.fn(async () => true);
      const view = render(
        <ChatComposerNew onSend={onSend} onModelChange={onModelChange} {...props} />,
      );
      return { onSend, onModelChange, ...view };
    }

    it('attaches a long paste with Put it back, as text mode does, since the file goes to Free Auto (WEB-LONG-PASTE-LOST-IN-MEDIA-MODE-01)', async () => {
      selectFreeModel();
      renderFreeModel();
      const textbox = screen.getByRole('textbox', { name: /message input/i });
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', {
        value: {
          items: [],
          getData: (type: string) =>
            type === 'text/plain' ? 'q'.repeat(LARGE_PASTE_THRESHOLD + 3) : '',
        },
      });

      fireEvent(textbox, event);

      expect(event.defaultPrevented).toBe(true);
      expect(await screen.findByTestId('pasted-text-undo')).toBeInTheDocument();
      expect(screen.getByText('Pasted text.txt')).toBeInTheDocument();
    });

    it.each([
      'What is the latest version of React?',
      'Search the web for the official IANA Example Domains page.',
      'Summarize https://www.iana.org/help/example-domains.',
      'Write a Python script to parse a CSV.',
      'Run Python to calculate 17 * 19.',
    ])('sends "%s" with no warning, no search check and no model change', async (question) => {
      const check = vi.fn();
      vi.stubGlobal('fetch', check);
      selectFreeModel();
      const { onSend, onModelChange } = renderFreeModel();
      const textbox = screen.getByRole('textbox', { name: /message input/i });
      fireEvent.change(textbox, { target: { value: question } });

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.queryByText('Checking Free web-search availability…')).not.toBeInTheDocument();
      expect(screen.queryByTestId('free-model-turn-notes')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled();
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

      expect(onSend).toHaveBeenCalledOnce();
      const [content, , , meta] = onSend.mock.calls[0]!;
      expect(content).toBe(question);
      expect(meta).toMatchObject({ webSearchEnabled: false, codeExecutionEnabled: false });
      expect(meta).not.toHaveProperty('searchRequested');
      expect(check).not.toHaveBeenCalled();
      expect(onModelChange).not.toHaveBeenCalled();
      expect(useModelStore.getState().selectedModelId).toBe(textModel);
    });

    it('sends a typed /search as a requested search and says Free Auto will answer it', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            new Response(
              JSON.stringify({ status: 'available', used: 1, limit: 20, windowDays: 30 }),
            ),
        ),
      );
      selectFreeModel();
      const { onSend, onModelChange } = renderFreeModel();
      fireEvent.change(screen.getByRole('textbox', { name: /message input/i }), {
        target: { value: '/search IANA example domains' },
      });

      expect(screen.getByTestId('free-model-turn-note-handoff')).toHaveTextContent(
        `${freeAutoName} will answer this message because it asks for a web search. ${textOffering.displayName} stays selected.`,
      );
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled(),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

      expect(onSend).toHaveBeenCalledWith(
        'IANA example domains',
        undefined,
        undefined,
        expect.objectContaining({ searchRequested: true, webSearchEnabled: true }),
      );
      expect(onModelChange).not.toHaveBeenCalled();
      expect(useModelStore.getState().selectedModelId).toBe(textModel);
    });

    it('holds a typed /search while the Free search allowance is used up, as it would with Free Auto picked', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            new Response(
              JSON.stringify({ status: 'exhausted', used: 20, limit: 20, windowDays: 30 }),
            ),
        ),
      );
      selectFreeModel();
      const { onSend } = renderFreeModel();
      const textbox = screen.getByRole('textbox', { name: /message input/i });
      fireEvent.change(textbox, { target: { value: '/search IANA example domains' } });

      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('20 web searches'));
      expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled();

      fireEvent.change(textbox, { target: { value: 'IANA example domains' } });
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled(),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      expect(onSend).toHaveBeenCalledOnce();
    });

    it('says /search is unavailable, and sends nothing, on an account with no web search', () => {
      selectFreeModel(textModel, { search: false });
      const { onSend } = renderFreeModel();
      const textbox = screen.getByRole('textbox', { name: /message input/i });
      fireEvent.change(textbox, { target: { value: '/search IANA example domains' } });

      expect(screen.queryByTestId('free-model-turn-notes')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

      expect(onSend).not.toHaveBeenCalled();
      expect(
        screen.getAllByText(/\/search needs a model that can search the web/).length,
      ).toBeGreaterThan(0);
      expect(textbox).toHaveValue('/search IANA example domains');
    });

    it('offers attachments and sends a file, saying Free Auto will answer it', async () => {
      selectFreeModel();
      const { onSend, container } = renderFreeModel();
      const input = container.querySelector('input[type="file"]') as HTMLInputElement;
      expect(input).not.toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
      expandPlusMenuMore();
      expect(screen.getByRole('button', { name: /Add photos & files/ })).toBeEnabled();

      const pdf = new File(['%PDF-1.4'], 'report.pdf', { type: 'application/pdf' });
      fireEvent.change(input, { target: { files: [pdf] } });
      await userEvent.type(screen.getByRole('textbox', { name: /message input/i }), 'Summarize it');

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByTestId('free-model-turn-note-handoff')).toHaveTextContent(
        `${freeAutoName} will answer this message because it has a file this free model cannot read.`,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

      await waitFor(() =>
        expect(onSend).toHaveBeenCalledWith('Summarize it', [pdf], undefined, expect.any(Object)),
      );
    });

    it('lets a free model that reads images keep an image, with no hand-over', () => {
      selectFreeModel(visionModel);
      const { container } = renderFreeModel();
      fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
        target: { files: [onePixelPng('diagram.png')] },
      });

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.queryByTestId('free-model-turn-note-handoff')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled();
    });

    it('runs a typed /code for that one message, says Free Auto will answer it, and leaves no switch on', () => {
      selectFreeModel();
      const { onSend } = renderFreeModel();
      const textbox = screen.getByRole('textbox', { name: /message input/i });
      fireEvent.change(textbox, { target: { value: '/code Plot these numbers.' } });

      expect(screen.getByTestId('free-model-turn-note-handoff')).toHaveTextContent(
        `${freeAutoName} will answer this message because it asks to run code.`,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      fireEvent.change(textbox, { target: { value: 'And now explain the plot.' } });
      expect(screen.queryByTestId('free-model-turn-notes')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

      expect(
        onSend.mock.calls.map(([content, , , meta]) => [content, meta.codeExecutionEnabled]),
      ).toEqual([
        ['Plot these numbers.', true],
        ['And now explain the plot.', false],
      ]);
    });

    it('keeps the Office output row available', () => {
      selectFreeModel();
      renderFreeModel();
      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
      expandPlusMenuMore();

      expect(screen.getByRole('button', { name: /^output/i })).toBeEnabled();
    });

    it.each(['search', 'code'])(
      'keeps a typed /%s with nothing after it in the draft and asks for the request, since no switch shows it was typed',
      async (command) => {
        vi.stubGlobal(
          'fetch',
          vi.fn(
            async () =>
              new Response(
                JSON.stringify({ status: 'available', used: 1, limit: 20, windowDays: 30 }),
              ),
          ),
        );
        selectFreeModel();
        const { onSend } = renderFreeModel();
        const textbox = screen.getByRole('textbox', { name: /message input/i });
        fireEvent.change(textbox, { target: { value: `/${command} ` } });

        await waitFor(() =>
          expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled(),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

        expect(onSend).not.toHaveBeenCalled();
        expect(textbox).toHaveValue(`/${command} `);
        expect(
          screen.getAllByText(
            `Type what you want after /${command}, then send. The command applies to that one message.`,
          ).length,
        ).toBeGreaterThan(0);
      },
    );

    it('says files on earlier messages are not read, and stops saying it for a message Auto will answer', () => {
      const conversationId = 'conversation-with-a-file';
      selectFreeModel();
      useChatStore.setState({
        activeConversationId: conversationId,
        messages: [
          {
            id: 'earlier-user-message',
            role: 'user',
            content: 'Summarize this report.',
            createdAt: '2026-10-05T09:00:00.000Z',
            attachments: [
              { id: 'attachment-1', type: 'file', name: 'report.pdf', mimeType: 'application/pdf' },
            ],
          },
        ],
      });
      try {
        renderFreeModel({ conversationId });
        const textbox = screen.getByRole('textbox', { name: /message input/i });
        fireEvent.change(textbox, { target: { value: 'What does section 2 say?' } });

        expect(screen.getByTestId('free-model-turn-note-attachments')).toHaveTextContent(
          `Free models do not read the files or images on earlier messages in this chat. Attach one again with your message, or choose ${freeAutoName} to keep working with them.`,
        );

        fireEvent.change(textbox, { target: { value: '/code Count the rows in it.' } });
        expect(screen.getByTestId('free-model-turn-note-handoff')).toBeInTheDocument();
        expect(screen.queryByTestId('free-model-turn-note-attachments')).not.toBeInTheDocument();
      } finally {
        useChatStore.setState({ activeConversationId: null, messages: [] });
      }
    });

    it('says nothing about earlier files in a chat that has none', () => {
      selectFreeModel();
      renderFreeModel();

      expect(screen.queryByTestId('free-model-turn-note-attachments')).not.toBeInTheDocument();
    });

    it('says what of a project is sent, without denying its past-chat excerpts', () => {
      selectFreeModel();
      renderFreeModel({
        projectPicker: {
          projects: [{ id: 'project-1', name: 'Orbital survey' }],
          activeProjectId: 'project-1',
          onSelectProject: vi.fn(),
          onCreateProject: vi.fn(),
        },
      });

      expect(screen.getByTestId('free-model-turn-note-project')).toHaveTextContent(
        "Free models can use this project's instructions and relevant file excerpts. Excerpts from its other chats are sent only when Search past chats is on in Settings > Personalization.",
      );
    });

    it('says connected apps that are switched on are not used, and stops saying it once they are off', () => {
      chatComposerMocks.connectors.connectedIds = new Set(['gmail']);
      selectFreeModel();
      const { unmount } = renderFreeModel();

      expect(screen.getByTestId('free-model-turn-note-connectors')).toHaveTextContent(
        'Free models do not use connected apps, so the ones switched on here are not used for this message.',
      );
      unmount();

      chatComposerMocks.connectors.connectedIds = new Set();
      renderFreeModel();
      expect(screen.queryByTestId('free-model-turn-note-connectors')).not.toBeInTheDocument();
    });

    it('shows none of these lines with Auto selected', () => {
      chatComposerMocks.connectors.connectedIds = new Set(['gmail']);
      useBillingStore.setState({ subscription: FREE_SUBSCRIPTION });
      act(() =>
        useModelStore.getState().setSelectedModelId(getAllowedAutoModesForTier('free')[0]!),
      );
      render(<ChatComposerNew onSend={vi.fn()} />);

      expect(screen.queryByTestId('free-model-turn-notes')).not.toBeInTheDocument();
    });
  });

  it('offers explicit recovery choices when an image conflicts with the selected model', async () => {
    // The catalog offers no text-only model, so one model plays the part for this test.
    const textOnlyModel = getSelectableModels()[0]!;
    const { vision } = textOnlyModel.capabilities;
    onTestFinished(() => {
      textOnlyModel.capabilities.vision = vision;
    });
    textOnlyModel.capabilities.vision = false;
    act(() => useModelStore.getState().setSelectedModelId(textOnlyModel.id));

    const { container } = render(<ChatComposerNew onSend={vi.fn()} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input).not.toBeDisabled();

    fireEvent.change(input!, {
      target: { files: [onePixelPng('diagram.png')] },
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("can't read the attached image");
    expect(screen.getByRole('button', { name: 'Use Auto' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove attachments' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a compatible model' }));
    expect(screen.getAllByRole('button', { name: /^Use / }).length).toBeGreaterThan(1);
    expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Use Auto' }));
    expect(isAutoModeModelId(useModelStore.getState().selectedModelId)).toBe(true);
    expect(screen.queryByText(/can't read the attached image/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send message' })).not.toBeDisabled();
  });

  it('keeps free chat image upload, voice, and skills available', async () => {
    const visionModel = getSelectableModels().find((model) => model.capabilities.vision === true);
    expect(visionModel, 'the canonical registry must expose a vision model').toBeDefined();
    useModelStore.getState().setSelectedModelId(visionModel!.id);

    const { container } = render(
      <ChatComposerNew onSend={vi.fn()} freeTrial={{ enabled: true, limitReached: false }} />,
    );

    const fileInput = container.querySelector('input[type="file"]');
    expect(fileInput).not.toBeDisabled();
    expect(screen.getByRole('button', { name: 'Voice input' })).not.toBeDisabled();

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, '@back');
    expect(await screen.findByText('backend-engineer')).toBeInTheDocument();
    expect(screen.queryByText(/free web chat accepts plain text/i)).not.toBeInTheDocument();
  });

  it('mounts the model selector on the public composer outside image and video mode', () => {
    render(<ChatComposerNew onSend={vi.fn()} />);

    expect(screen.getByTestId('composer-footer')).toHaveAttribute(
      'data-show-model-selector',
      'true',
    );
  });

  it('offers the response style picker on Free and sends the chosen style', async () => {
    const onSend = vi.fn();
    useStyleStore.setState({ style: 'concise' });
    render(<ChatComposerNew onSend={onSend} freeTrial={{ enabled: true, limitReached: false }} />);

    await userEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getByRole('button', { name: 'Style: Concise' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');

    await userEvent.type(screen.getByRole('textbox', { name: /message input/i }), 'hello');
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }));

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]?.[3]).toMatchObject({
      styleInstruction: getStyleInstruction('concise', null, useStyleStore.getState().length),
    });
    expect(getStyleInstruction('concise', null, useStyleStore.getState().length)).toBeTruthy();
  });

  it('keeps Projects on free chat with Work locked behind the plan', async () => {
    const onSend = vi.fn();
    render(
      <ChatComposerNew
        onSend={onSend}
        freeTrial={{ enabled: true, limitReached: false }}
        projectPicker={{
          projects: [{ id: 'proj-free', name: 'Free Project' }],
          activeProjectId: 'proj-free',
          onSelectProject: vi.fn(),
          onCreateProject: vi.fn(),
        }}
      />,
    );

    expect(screen.queryByRole('button', { name: TASK_NAME })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Project: Free Project' })).toHaveTextContent(
      'Free Project',
    );
    const tab = screen.getByTestId('composer-project-tab');
    expect(within(tab).getByRole('button', { name: 'Project: Free Project' })).toBeInTheDocument();
    expect(
      within(tab).getByRole('button', { name: 'Clear project or folder selection' }),
    ).toBeInTheDocument();
    expect(within(tab).queryByRole('button', { name: 'Files' })).not.toBeInTheDocument();
    expect(within(tab).queryByRole('button', { name: 'Connectors' })).not.toBeInTheDocument();

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'Project chat');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

    await waitFor(() =>
      expect(onSend).toHaveBeenCalledWith(
        'Project chat',
        undefined,
        undefined,
        expect.objectContaining({ workMode: 'auto', projectId: 'proj-free' }),
      ),
    );
  });

  it('shows the project control in the footer even with no project selected (R3-3)', () => {
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        freeTrial={{ enabled: true, limitReached: false }}
        projectPicker={{
          projects: [{ id: 'proj-free', name: 'Free Project' }],
          activeProjectId: null,
          onSelectProject: vi.fn(),
          onCreateProject: vi.fn(),
        }}
      />,
    );

    const footer = document.querySelector('.chat-composer-footer') as HTMLElement;
    expect(footer.contains(screen.getByTestId('composer-project-tab'))).toBe(true);
  });

  it('keeps the draft when a free project is cleared from the tab', async () => {
    const onSelectProject = vi.fn();
    function FreeComposerWithProjectState() {
      const [activeProjectId, setActiveProjectId] = useState<string | null>('proj-free');
      return (
        <ChatComposerNew
          onSend={vi.fn()}
          freeTrial={{ enabled: true, limitReached: false }}
          projectPicker={{
            projects: [{ id: 'proj-free', name: 'Free Project' }],
            activeProjectId,
            onSelectProject: (projectId) => {
              onSelectProject(projectId);
              setActiveProjectId(projectId);
            },
            onCreateProject: vi.fn(),
          }}
        />
      );
    }
    render(<FreeComposerWithProjectState />);

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'Keep this draft');

    const tab = screen.getByTestId('composer-project-tab');
    fireEvent.click(within(tab).getByRole('button', { name: 'Clear project or folder selection' }));

    expect(onSelectProject).toHaveBeenCalledWith(null);
    expect(screen.getByTestId('composer-project-tab')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Clear project or folder selection' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /message input/i })).toHaveValue('Keep this draft');
  });

  it('does not erase paid composer modes while account billing is still hydrating', async () => {
    const conversationId = 'billing-hydration-conversation';
    useBillingStore.setState({
      subscription: null,
      featureFlags: null,
      initialized: false,
      isLoading: true,
      error: null,
    });
    useChatStore.getState().setComposerToggles(
      {
        taskRerun: PAST_TASK,
        researchEnabled: true,
        codeExecutionEnabled: true,
        officeCreationEnabled: true,
        imageMode: true,
      },
      conversationId,
    );

    render(
      <ChatComposerNew
        onSend={vi.fn()}
        onGenerateImage={vi.fn()}
        conversationId={conversationId}
      />,
    );

    await waitFor(() => {
      expect(useChatStore.getState().getComposerToggles(conversationId)).toMatchObject({
        taskRerun: PAST_TASK,
        researchEnabled: true,
        codeExecutionEnabled: true,
        officeCreationEnabled: true,
        imageMode: true,
      });
    });
  });

  it('does not open a false media upgrade while account billing is still hydrating', async () => {
    useBillingStore.setState({
      subscription: null,
      featureFlags: null,
      initialized: false,
      isLoading: true,
      error: null,
    });
    const onUpgradeRequest = vi.fn();

    render(
      <ChatComposerNew
        onSend={vi.fn()}
        onGenerateImage={vi.fn()}
        onGenerateVideo={vi.fn()}
        onUpgradeRequest={onUpgradeRequest}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

    expandPlusMenuMore();
    const imageButton = screen.getByText('Create image').closest('button')!;
    const videoButton = screen.getByText('Create video').closest('button')!;
    expect(imageButton).toHaveTextContent('Checking');
    expect(videoButton).toHaveTextContent('Checking');
    expect(imageButton).not.toHaveTextContent('Upgrade');
    expect(videoButton).not.toHaveTextContent('Upgrade');

    const research = screen.getByRole('button', { name: /deep research/i });
    expect(research).not.toHaveTextContent('Upgrade');

    await userEvent.click(imageButton);
    expect(onUpgradeRequest).not.toHaveBeenCalled();
    expect(screen.getByText('Checking your plan…')).toBeVisible();
  });

  describe('Council', () => {
    const CHAT = 'council-conversation';
    const toggles = () => useChatStore.getState().getComposerToggles(CHAT);
    const composer = (props: Partial<Parameters<typeof ChatComposerNew>[0]> = {}) => (
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId={CHAT}
        councilBlockedReason={null}
        {...props}
      />
    );
    const write = (text: string) =>
      fireEvent.change(screen.getByRole('textbox', { name: /message input/i }), {
        target: { value: text },
      });

    it('is off until it is chosen, answers one message and turns itself off', async () => {
      const onSend = vi.fn();
      render(composer({ onSend }));
      expect(screen.queryByTestId('composer-council-pill')).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
      await userEvent.click(screen.getByRole('button', { name: /^Council/ }));
      expect(screen.getByTestId('composer-council-pill')).toHaveTextContent('Council');
      expect(await screen.findByTestId('council-composer-cost')).toHaveTextContent(
        'Very high cost',
      );
      // The council chooses its models, so none is named beside it.
      expect(screen.queryByTestId('composer-footer')).not.toBeInTheDocument();

      write('Merge the ledgers?');
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      expect(onSend.mock.calls[0]![3]).toMatchObject({
        council: { config: null },
        researchEnabled: false,
      });
      await waitFor(() =>
        expect(screen.queryByTestId('composer-council-pill')).not.toBeInTheDocument(),
      );
    });

    it('sends the limit that was shown, and none that was shown for another council', async () => {
      const { suggestedLimit } = estimate();
      const ask = vi
        .spyOn(councilApi, 'estimate')
        .mockResolvedValue(estimateReply(starterConfig()));
      const onSend = vi.fn<Parameters<typeof ChatComposerNew>[0]['onSend']>(() => false);
      const sent = () => onSend.mock.calls.at(-1)![3]?.council;
      act(() => useChatStore.getState().setComposerToggles({ councilEnabled: true }, CHAT));
      render(composer({ onSend }));
      await screen.findByText(/at most 12% of your week/);
      write('Merge the ledgers?');
      const send = () => fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      send();
      expect(sent()).toEqual({ config: null, limit: suggestedLimit });

      ask.mockReturnValue(new Promise(() => {}));
      const other = starterConfig('deep-reasoning');
      act(() => useChatStore.getState().setComposerToggles({ councilConfig: other }, CHAT));
      write('Merge the ledgers?');
      send();
      expect(sent()).toEqual({ config: other });
      ask.mockRestore();
    });

    it('keeps each phone hit area on its own control', () => {
      // The enlarged area is an absolute layer: unpositioned, the one of "Turn
      // off" spread over the chip and the + button and took their taps.
      const { unmount } = render(composer());
      act(() => useChatStore.getState().setComposerToggles({ councilEnabled: true }, CHAT));
      const buttons = within(screen.getByTestId('composer-council-pill')).getAllByRole('button');
      expect(buttons).toHaveLength(2);
      for (const button of buttons) {
        expect(button).toHaveClass('relative', ...PHONE_TOUCH_HIT_AREA_CLASS.split(' '));
      }
      act(() => useChatStore.getState().setComposerToggles({ researchEnabled: true }, CHAT));
      expect(screen.getByTestId('composer-research-pill')).toHaveClass('relative');
      unmount();
    });

    it('never stands beside Deep Research or a media mode', () => {
      const store = useChatStore.getState();
      store.setComposerToggles({ researchEnabled: true }, CHAT);
      store.setComposerToggles({ councilEnabled: true }, CHAT);
      expect(toggles()).toMatchObject({ councilEnabled: true, researchEnabled: false });
      store.setComposerToggles({ imageMode: true }, CHAT);
      expect(toggles()).toMatchObject({ councilEnabled: false, imageMode: true });
      store.setComposerToggles({ councilEnabled: true }, CHAT);
      expect(toggles()).toMatchObject({ councilEnabled: true, imageMode: false });
    });

    it('holds the send while files are attached and says why', async () => {
      const onSend = vi.fn();
      useChatStore.getState().setComposerToggles({ councilEnabled: true }, CHAT);
      render(
        composer({ onSend, droppedFiles: [new File(['a'], 'notes.txt', { type: 'text/plain' })] }),
      );
      write('Merge the ledgers?');
      const notice = await screen.findByTestId('council-attachment-conflict');
      expect(notice).toHaveTextContent('Council reads the text of this chat, not attached files.');
      expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled();
      fireEvent.keyDown(screen.getByRole('textbox', { name: /message input/i }), { key: 'Enter' });
      expect(onSend).not.toHaveBeenCalled();
      await userEvent.click(within(notice).getByRole('button', { name: 'Remove attachment' }));
      expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled();
    });

    it('waits for the reply on its way instead of queueing a costly one', () => {
      const onSend = vi.fn();
      useChatStore.getState().setComposerToggles({ councilEnabled: true }, CHAT);
      render(composer({ onSend, isGenerating: true }));
      write('Merge the ledgers?');
      fireEvent.keyDown(screen.getByRole('textbox', { name: /message input/i }), { key: 'Enter' });
      expect(
        screen.getByText('Wait for this reply to finish, then start the council.'),
      ).toBeVisible();
      expect(useChatStore.getState().queuedFollowUpsByConversation[CHAT] ?? []).toHaveLength(0);
      expect(onSend).not.toHaveBeenCalled();
    });

    describe('what is queued', () => {
      const COUNCIL = 'council-message';
      const enter = (text: string) => {
        write(text);
        fireEvent.keyDown(screen.getByRole('textbox', { name: /message input/i }), {
          key: 'Enter',
        });
      };
      const sent = (onSend: { mock: { calls: unknown[][] } }) =>
        onSend.mock.calls.map(([text]) => text);

      it('waits behind a council until that council has settled', async () => {
        const onSend = vi.fn();
        const { rerender } = render(
          composer({
            onSend,
            isGenerating: true,
            councilAtWork: COUNCIL,
            unsettledCouncils: [COUNCIL],
          }),
        );
        enter('Turn that answer into an email');
        rerender(composer({ onSend, unsettledCouncils: [COUNCIL] }));
        expect(screen.getByTestId('queued-followup')).toBeInTheDocument();

        // Something else is asked and answered while the council is held.
        rerender(composer({ onSend, isGenerating: true, unsettledCouncils: [COUNCIL] }));
        rerender(composer({ onSend, unsettledCouncils: [COUNCIL] }));
        expect(onSend).not.toHaveBeenCalled();

        rerender(composer({ onSend, unsettledCouncils: [] }));
        await waitFor(() => expect(sent(onSend)).toEqual(['Turn that answer into an email']));
      });

      it('goes out behind an ordinary reply, whatever council is held', async () => {
        const onSend = vi.fn();
        const { rerender } = render(
          composer({ onSend, isGenerating: true, unsettledCouncils: [COUNCIL] }),
        );
        enter('And give an example of it');
        rerender(composer({ onSend, unsettledCouncils: [COUNCIL] }));
        await waitFor(() => expect(sent(onSend)).toEqual(['And give an example of it']));
      });

      it('remembers over a reload which council it waits for', () => {
        const stored = toStoredQueuedMessage({
          id: 'q',
          args: ['Turn it into an email', undefined, undefined, undefined],
          toolsLabel: null,
          invertFollowUp: false,
          awaits: COUNCIL,
        });
        expect(restoreQueuedFollowUp(JSON.parse(JSON.stringify(stored)))).toMatchObject({
          awaits: COUNCIL,
        });
      });
    });

    it('offers the upgrade on Free and stays absent where the page cannot start one', async () => {
      useBillingStore.setState({ subscription: FREE_SUBSCRIPTION });
      const onUpgradeRequest = vi.fn();
      const { unmount } = render(
        composer({ onUpgradeRequest, freeTrial: { enabled: true, limitReached: false } }),
      );
      await userEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
      await userEvent.click(screen.getByRole('button', { name: /^Council.*Upgrade/ }));
      expect(onUpgradeRequest).toHaveBeenCalledWith(lowestSelfServePlanWith('council'), {
        reason: billingPlanCapabilityPartOfLine('council'),
      });
      unmount();

      render(<ChatComposerNew onSend={vi.fn()} conversationId={CHAT} />);
      await userEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
      expect(screen.queryByRole('button', { name: /^Council/ })).not.toBeInTheDocument();
    });
  });

  it.each([
    ['Create image', /exit image generation mode/i],
    ['Create video', /exit video generation mode/i],
  ])('answers %s pressed before the plan was known, once it is', async (row, exitMode) => {
    useBillingStore.setState({
      subscription: null,
      featureFlags: null,
      initialized: false,
      isLoading: true,
      error: null,
    });
    render(
      <ChatComposerNew onSend={vi.fn()} onGenerateImage={vi.fn()} onGenerateVideo={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
    expandPlusMenuMore();
    await userEvent.click(screen.getByText(row).closest('button')!);
    expect(screen.getByText('Checking your plan…')).toBeVisible();
    expect(screen.queryByRole('button', { name: exitMode })).toBeNull();

    act(() =>
      useBillingStore.setState({
        subscription: {
          tier: 'ultra',
          display_name: 'Ultra',
          status: 'active',
          current_period_end: null,
          plan_name: 'Ultra',
        },
        featureFlags: { generic_web_search: true, advanced_model_access: true },
        initialized: true,
        isLoading: false,
      }),
    );

    expect(await screen.findByRole('button', { name: exitMode })).toBeVisible();
    expect(screen.queryByText('Checking your plan…')).toBeNull();
  });

  it.each([
    ['Create image', /exit image generation mode/i],
    ['Create video', /exit video generation mode/i],
    ['Deep Research', null],
  ])('says the plan could not be read when the retry from %s fails too', async (row, exitMode) => {
    const refreshUser = vi.fn().mockResolvedValue(undefined);
    const failed = {
      subscription: null,
      featureFlags: null,
      initialized: true,
      isLoading: false,
      error: '/api/me returned 500',
      refreshUser,
    };
    useBillingStore.setState(failed);
    render(
      <ChatComposerNew onSend={vi.fn()} onGenerateImage={vi.fn()} onGenerateVideo={vi.fn()} />,
    );
    const press = async () => {
      await userEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
      expandPlusMenuMore();
      await userEvent.click(screen.getByText(new RegExp(`^${row}$`, 'i')).closest('button')!);
    };
    // The failure stands while the plan is read again, as `refreshUser` leaves it.
    const readFailsAgain = () => {
      act(() => useBillingStore.setState({ isLoading: true }));
      act(() => useBillingStore.setState(failed));
    };

    await press();
    readFailsAgain();
    expect(screen.getByText("Couldn't verify your plan.")).toBeVisible();
    expect(refreshUser).toHaveBeenCalledTimes(1);

    await press();
    expect(refreshUser).toHaveBeenCalledTimes(2);
    readFailsAgain();

    // Nobody is waiting any more, so a later answer does not change what is being typed.
    act(() =>
      useBillingStore.setState({
        subscription: {
          tier: 'ultra',
          display_name: 'Ultra',
          status: 'active',
          current_period_end: null,
          plan_name: 'Ultra',
        },
        featureFlags: { generic_web_search: true, advanced_model_access: true },
        isLoading: false,
        error: null,
      }),
    );
    expect(screen.queryByText("Couldn't verify your plan.")).toBeNull();
    if (exitMode) expect(screen.queryByRole('button', { name: exitMode })).toBeNull();
  });

  it('retries a failed account lookup instead of showing a false media upgrade', async () => {
    const refreshUser = vi.fn().mockResolvedValue(undefined);
    useBillingStore.setState({
      subscription: null,
      featureFlags: null,
      initialized: true,
      isLoading: false,
      error: '/api/me returned 500',
      refreshUser,
    });
    const onUpgradeRequest = vi.fn();

    render(
      <ChatComposerNew
        onSend={vi.fn()}
        onGenerateImage={vi.fn()}
        onGenerateVideo={vi.fn()}
        onUpgradeRequest={onUpgradeRequest}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

    expandPlusMenuMore();
    const imageButton = screen.getByText('Create image').closest('button')!;
    const videoButton = screen.getByText('Create video').closest('button')!;
    expect(imageButton).toHaveTextContent('Retry');
    expect(videoButton).toHaveTextContent('Retry');
    expect(imageButton).not.toHaveTextContent('Upgrade');
    expect(videoButton).not.toHaveTextContent('Upgrade');

    const research = screen.getByRole('button', { name: /deep research/i });
    expect(research).not.toHaveTextContent('Upgrade');

    await userEvent.click(imageButton);
    expect(refreshUser).toHaveBeenCalledTimes(1);
    expect(onUpgradeRequest).not.toHaveBeenCalled();
    expect(screen.getByText("Couldn't verify your plan. Retrying…")).toBeVisible();
  });

  it('retries a failed plan lookup from Deep Research instead of leaving it checking', async () => {
    const refreshUser = vi.fn().mockResolvedValue(undefined);
    useBillingStore.setState({
      subscription: null,
      featureFlags: null,
      initialized: true,
      isLoading: false,
      error: '/api/me returned 500',
      refreshUser,
    });
    const onUpgradeRequest = vi.fn();

    render(<ChatComposerNew onSend={vi.fn()} onUpgradeRequest={onUpgradeRequest} />);

    await userEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

    expandPlusMenuMore();
    const research = screen.getByRole('button', { name: /deep research/i });
    expect(research).toBeEnabled();
    expect(research).toHaveTextContent('Retry');
    expect(screen.queryByText('Checking your plan…')).toBeNull();

    await userEvent.click(research);
    expect(refreshUser).toHaveBeenCalledTimes(1);
    expect(onUpgradeRequest).not.toHaveBeenCalled();
    expect(screen.queryByTestId('composer-research-pill')).toBeNull();
    expect(screen.getByText("Couldn't verify your plan. Retrying…")).toBeVisible();
  });

  it('shows a non-numeric upgrade gate only after the server reports usage exhaustion', async () => {
    const onSend = vi.fn();
    const onUpgradeRequest = vi.fn();
    render(
      <ChatComposerNew
        onSend={onSend}
        onUpgradeRequest={onUpgradeRequest}
        freeTrial={{ enabled: true, limitReached: true }}
      />,
    );

    expect(screen.getByText('Free limit reached.')).toBeInTheDocument();
    expect(screen.queryByText(/\d[\d,.]*\s*(tokens?|prompts?)/i)).not.toBeInTheDocument();

    const usageAlert = screen.getByRole('alert');
    expect(usageAlert).toHaveClass('border-border', 'bg-card');
    expect(document.getElementById('chat-composer')?.contains(usageAlert)).toBe(false);

    expect(screen.getByRole('textbox', { name: /message input/i })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Upgrade' }));

    expect(onSend).not.toHaveBeenCalled();
    expect(onUpgradeRequest).toHaveBeenCalledTimes(1);
  });

  it('keeps automatic Web search and reasoning effort out of the + menu', () => {
    render(<ChatComposerNew onSend={vi.fn()} />);

    const moreBtn = screen.getByRole('button', { name: /add attachments and tools/i });
    fireEvent.click(moreBtn);

    expect(screen.queryByRole('button', { name: /web search/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/extended thinking/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /toggle research mode/i })).not.toBeInTheDocument();
  });

  it('automatically sends Web search for a tools-capable generic backend', async () => {
    const genericSearchModel = getSelectableModels().find(
      (model) =>
        model.capabilities.tools === true && providerSupportsWebSearch(model.provider) === false,
    );
    expect(genericSearchModel, 'registry must keep a generic-search test model').toBeDefined();
    useModelStore.getState().setSelectedModelId(genericSearchModel!.id);
    useBillingStore.setState({
      featureFlags: {
        advanced_model_access: originalFeatureFlags?.advanced_model_access ?? false,
        ...originalFeatureFlags,
        generic_web_search: true,
      },
    });

    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'Find the latest release');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

    await waitFor(() =>
      expect(onSend).toHaveBeenCalledWith(
        'Find the latest release',
        undefined,
        undefined,
        expect.objectContaining({ webSearchEnabled: true }),
      ),
    );
  });

  it('keeps ambient Web search enabled for Auto when the managed backend is available', async () => {
    useModelStore.getState().setSelectedModelId('auto');
    useBillingStore.setState({
      featureFlags: {
        advanced_model_access: originalFeatureFlags?.advanced_model_access ?? false,
        ...originalFeatureFlags,
        generic_web_search: true,
      },
    });

    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'What changed today?');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

    await waitFor(() =>
      expect(onSend).toHaveBeenCalledWith(
        'What changed today?',
        undefined,
        undefined,
        expect.objectContaining({ webSearchEnabled: true }),
      ),
    );
  });

  it('honestly disables ambient generic search when the backend is unavailable', async () => {
    const genericSearchModel = getSelectableModels().find(
      (model) =>
        model.capabilities.tools === true && providerSupportsWebSearch(model.provider) === false,
    );
    expect(genericSearchModel, 'registry must keep a generic-search test model').toBeDefined();
    useModelStore.getState().setSelectedModelId(genericSearchModel!.id);
    useBillingStore.setState({
      featureFlags: {
        advanced_model_access: originalFeatureFlags?.advanced_model_access ?? false,
        ...originalFeatureFlags,
        generic_web_search: false,
      },
    });

    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'Hello');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

    await waitFor(() =>
      expect(onSend).toHaveBeenCalledWith(
        'Hello',
        undefined,
        undefined,
        expect.objectContaining({ webSearchEnabled: false }),
      ),
    );
  });

  it('does not show incognito when no active conversation can be made temporary', () => {
    render(<ChatComposerNew onSend={vi.fn()} />);

    expect(
      screen.queryByRole('button', { name: /enable incognito mode/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTitle(/start an incognito conversation/i)).not.toBeInTheDocument();
  });

  it('clears the textarea after sending', async () => {
    render(<ChatComposerNew onSend={vi.fn()} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'hello');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });
    await waitFor(() => {
      expect(textarea).toHaveValue('');
    });
  });

  it('does not start hidden per-keystroke managed completion work', () => {
    render(<ChatComposerNew onSend={vi.fn()} />);
    expect(screen.queryByTestId('ghost-text-overlay')).not.toBeInTheDocument();
  });

  it('renders Skills, Connectors, and Plugins entries in the overflow menu', () => {
    render(<ChatComposerNew onSend={vi.fn()} />);

    const moreBtn = screen.getByRole('button', { name: /add attachments and tools/i });
    fireEvent.click(moreBtn);
    expandPlusMenuMore();

    expect(screen.getByText('Skills')).toBeInTheDocument();
    expect(screen.getByText('Connectors')).toBeInTheDocument();
    expect(screen.getByText('Plugins')).toBeInTheDocument();
  });

  it('the Skills and Plugins rows expand submenus whose Manage rows open the settings pane', async () => {
    chatComposerMocks.openSettings.mockClear();
    render(<ChatComposerNew onSend={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

    expandPlusMenuMore();
    fireEvent.click(screen.getByText('Skills'));
    expect(chatComposerMocks.openSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Manage skills' }));
    expect(chatComposerMocks.openSettings).toHaveBeenLastCalledWith('skills');

    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

    expandPlusMenuMore();
    fireEvent.click(screen.getByText('Plugins'));
    expect(chatComposerMocks.openSettings).toHaveBeenLastCalledWith('skills');
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Manage plugins' }));
    expect(chatComposerMocks.openSettings).toHaveBeenLastCalledWith('plugins');

    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

    expandPlusMenuMore();
    expect(screen.getByText('Plugins').closest('a')).toBeNull();
    expect(screen.queryByRole('textbox', { name: /search skills/i })).toBeNull();
    expect(screen.queryByRole('switch', { name: /toggle/i })).toBeNull();
  });

  it('opens the connectors list without calling a connector or sending the draft', () => {
    const onSend = vi.fn();
    chatComposerMocks.connectors.connectedIds = new Set(['custom-abc123']);
    chatComposerMocks.connectors.sources = { 'custom-abc123': 'custom' };
    chatComposerMocks.connectors.customNames = { 'custom-abc123': 'Internal Docs MCP' };

    render(<ChatComposerNew onSend={onSend} />);
    fireEvent.change(screen.getByRole('textbox', { name: /message input/i }), {
      target: { value: 'Keep this draft' },
    });
    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
    expandPlusMenuMore();
    fireEvent.click(screen.getByText('Connectors'));

    expect(screen.getByRole('menuitemcheckbox', { name: 'Internal Docs MCP' })).toBeInTheDocument();
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: /message input/i })).toHaveValue('Keep this draft');
  });

  it('the Connectors row expands a submenu instead of navigating straight to Settings', () => {
    chatComposerMocks.openSettings.mockClear();
    render(<ChatComposerNew onSend={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

    expandPlusMenuMore();
    expect(screen.getByText('Connectors').closest('a')).toBeNull();
    fireEvent.click(screen.getByText('Connectors'));

    expect(chatComposerMocks.openSettings).not.toHaveBeenCalled();
    expect(screen.getByRole('group', { name: 'Connectors' })).toBeInTheDocument();
    expect(screen.queryByRole('menu', { name: 'Connectors' })).not.toBeInTheDocument();
    expect(screen.getByText('No connectors connected yet.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('menuitem', { name: 'Manage connectors' }));
    expect(chatComposerMocks.openSettings).toHaveBeenLastCalledWith('connectors');

    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

    expandPlusMenuMore();
    fireEvent.click(screen.getByText('Connectors'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add custom connector' }));
    expect(chatComposerMocks.openSettings).toHaveBeenLastCalledWith('connectors');
    expect(window.location.hash).toBe('#settings/customize-connectors/new');
    window.location.hash = '';
  });

  it('lists a connected connector with a checkbox that disables it for this conversation only', () => {
    chatComposerMocks.connectors.connectedIds = new Set(['custom-abc123']);
    chatComposerMocks.connectors.sources = { 'custom-abc123': 'custom' };
    chatComposerMocks.connectors.customNames = { 'custom-abc123': 'Internal Docs MCP' };

    render(<ChatComposerNew onSend={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

    expandPlusMenuMore();
    fireEvent.click(screen.getByText('Connectors'));

    const checkbox = screen.getByRole('menuitemcheckbox', { name: 'Internal Docs MCP' });
    expect(checkbox).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(checkbox);
    expect(checkbox).toHaveAttribute('aria-checked', 'false');
    expect(useChatStore.getState().getDisabledConnectorIds(null)).toEqual(['custom-abc123']);

    fireEvent.click(checkbox);
    expect(checkbox).toHaveAttribute('aria-checked', 'true');
    expect(useChatStore.getState().getDisabledConnectorIds(null)).toEqual([]);
  });

  it('disables Send button when loading', () => {
    render(<ChatComposerNew onSend={vi.fn()} isLoading />);
    const stopButton = screen.getByRole('button', { name: /send message/i });
    expect(stopButton).toHaveAttribute('data-mode', 'stop');
  });

  it('keeps Stop available for an active stream after the loading phase clears', () => {
    const onStop = vi.fn();
    render(<ChatComposerNew onSend={vi.fn()} onStop={onStop} isGenerating />);

    const stopButton = screen.getByRole('button', { name: /send message/i });
    expect(stopButton).toHaveAttribute('data-mode', 'stop');
    expect(stopButton).not.toBeDisabled();

    fireEvent.click(stopButton);
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('stops an active stream when Escape reaches the composer with no menu open', () => {
    const onStop = vi.fn();
    render(<ChatComposerNew onSend={vi.fn()} onStop={onStop} isGenerating />);

    fireEvent.keyDown(screen.getByRole('textbox', { name: /message input/i }), { key: 'Escape' });

    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('leaves an idle composer alone on Escape', () => {
    const onStop = vi.fn();
    render(<ChatComposerNew onSend={vi.fn()} onStop={onStop} />);

    fireEvent.keyDown(screen.getByRole('textbox', { name: /message input/i }), { key: 'Escape' });

    expect(onStop).not.toHaveBeenCalled();
  });

  it.each(['free', 'premium', 'max'] as const)(
    'offers no way to choose a task on %s, on the face or in the + menu',
    (tier) => {
      useBillingStore.setState({ subscription: { ...PREMIUM_SUBSCRIPTION, tier } });
      render(
        <ChatComposerNew
          onSend={vi.fn()}
          emptyState
          onUpgradeRequest={vi.fn()}
          projectPicker={{
            projects: [{ id: 'proj-1', name: 'Website Redesign' }],
            activeProjectId: null,
            onSelectProject: vi.fn(),
            onCreateProject: vi.fn(),
          }}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
      expandPlusMenuMore();

      expect(screen.queryByRole('button', { name: 'Chat' })).toBeNull();
      expect(screen.queryByRole('button', { name: TASK_NAME })).toBeNull();
      expect(screen.queryByRole('menuitem', { name: TASK_NAME })).toBeNull();
      expect(screen.queryByTestId('composer-task-rerun')).toBeNull();
    },
  );

  it('asks the surface to edit the last message on ArrowUp in an empty composer', () => {
    const onEditLastMessage = vi.fn();
    render(<ChatComposerNew onSend={vi.fn()} onEditLastMessage={onEditLastMessage} />);

    fireEvent.keyDown(screen.getByRole('textbox', { name: /message input/i }), { key: 'ArrowUp' });

    expect(onEditLastMessage).toHaveBeenCalledTimes(1);
  });

  it('leaves ArrowUp to the caret once the composer has text', () => {
    const onEditLastMessage = vi.fn();
    render(<ChatComposerNew onSend={vi.fn()} onEditLastMessage={onEditLastMessage} />);

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    fireEvent.change(textarea, { target: { value: 'a draft' } });
    fireEvent.keyDown(textarea, { key: 'ArrowUp' });

    expect(onEditLastMessage).not.toHaveBeenCalled();
  });

  it('disables textarea when disabled prop is set', () => {
    render(<ChatComposerNew onSend={vi.fn()} disabled />);
    expect(screen.getByRole('textbox', { name: /message input/i })).toBeDisabled();
  });

  it('sends the typed draft from the public composer', async () => {
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    fireEvent.change(textarea, { target: { value: 'Send this draft' } });

    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

    await waitFor(() => {
      expect(onSend).toHaveBeenCalled();
    });
    expect(onSend.mock.calls[0]?.[0]).toBe('Send this draft');
    expect(textarea).toHaveValue('');
  });

  describe('a project page composer keeps its own choices (WEB-PROJECT-COMPOSER-MODE-CARRYOVER-01)', () => {
    const PROJECT_SCOPE = 'project-new-chat:proj-1';

    it('sends with its own connector opt-outs and Memory, not the home composer ones', async () => {
      act(() => {
        useChatStore.getState().setConnectorEnabled('home-connector', false, null);
        useChatStore.getState().setMemoryEnabled(false, null);
        useChatStore.getState().setConnectorEnabled('project-connector', false, PROJECT_SCOPE);
      });
      const onSend = vi.fn();
      render(
        <ChatComposerNew
          onSend={onSend}
          emptyState
          projectId="proj-1"
          toggleScope={PROJECT_SCOPE}
        />,
      );
      const textarea = screen.getByRole('textbox', { name: /message input/i });
      fireEvent.change(textarea, { target: { value: 'summarise the brief' } });
      fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

      await waitFor(() => expect(onSend).toHaveBeenCalled());
      expect(onSend.mock.calls[0]?.[3]).toEqual(
        expect.objectContaining({
          disabledConnectorIds: ['project-connector'],
          memoryEnabled: true,
        }),
      );
      expect(
        useChatStore.getState().disabledConnectorIdsByConversation[PENDING_CONVERSATION_KEY],
      ).toEqual(['home-connector']);
    });

    it('keeps Memory and style apart from the home composer', async () => {
      chatComposerMocks.memoryCapabilityEnabled = true;
      act(() => {
        useChatStore.getState().setMemoryEnabled(false, null);
      });
      render(
        <ChatComposerNew
          onSend={vi.fn()}
          emptyState
          projectId="proj-1"
          toggleScope={PROJECT_SCOPE}
        />,
      );

      await waitFor(() => {
        expect(chatComposerMocks.memoryCapabilityListeners.size).toBe(1);
      });
      expect(screen.queryByTestId('memory-indicator')).not.toBeInTheDocument();
      expect(useStyleStore.getState().selectionKey).toBe(PROJECT_SCOPE);

      act(() => {
        useChatStore.getState().setMemoryEnabled(false, PROJECT_SCOPE);
      });
      expect(await screen.findByTestId('memory-indicator')).toHaveTextContent('Memory off');
    });

    it('does not take a past task loaded in the home composer', async () => {
      useChatStore.getState().setComposerToggles({ taskRerun: PAST_TASK }, null);
      const onSend = vi.fn();
      render(
        <ChatComposerNew
          onSend={onSend}
          emptyState
          projectId="proj-1"
          toggleScope={PROJECT_SCOPE}
        />,
      );

      expect(screen.queryByRole('status', { name: /active options/i })).toBeNull();
      const textarea = screen.getByRole('textbox', { name: /message input/i });
      fireEvent.change(textarea, { target: { value: 'summarise the brief' } });
      fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

      await waitFor(() => expect(onSend).toHaveBeenCalled());
      expect(onSend.mock.calls[0]?.[3]).toEqual(expect.objectContaining({ workMode: 'auto' }));
    });
  });

  it('puts the text field on a row of its own above the control row at every width', () => {
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        emptyState
        projectPicker={{
          projects: [{ id: 'proj-1', name: 'Website Redesign' }],
          activeProjectId: null,
          onSelectProject: vi.fn(),
          onCreateProject: vi.fn(),
        }}
      />,
    );

    const row = document.querySelector('.chat-composer-row');
    expect(row).not.toBeNull();
    expect(row).not.toHaveClass('flex-nowrap');

    const field = document.querySelector('.chat-composer-field');
    expect(field).not.toBeNull();
    expect(field?.contains(screen.getByRole('textbox', { name: /message input/i }))).toBe(true);

    const plusButton = screen.getByRole('button', { name: /add attachments and tools/i });
    const controls = plusButton.closest('.chat-composer-card-controls');
    expect(controls).not.toBeNull();
    expect(
      field!.compareDocumentPosition(controls!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('keeps the control row on one line, shrinking the model picker instead of wrapping the send button', () => {
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        emptyState
        onEnterVoiceMode={vi.fn()}
        projectPicker={{
          projects: [{ id: 'proj-1', name: 'Website Redesign' }],
          activeProjectId: null,
          onSelectProject: vi.fn(),
          onCreateProject: vi.fn(),
        }}
      />,
    );

    const controls = document.querySelector('.chat-composer-controls');
    expect(controls).not.toBeNull();
    expect(controls).toHaveClass('flex-nowrap');
    expect(controls).not.toHaveClass('flex-wrap');
    expect(controls).toHaveClass('flex-row');
    const cardControls = document.querySelector('.chat-composer-card-controls');
    expect(
      cardControls?.contains(screen.getByRole('button', { name: /add attachments and tools/i })),
    ).toBe(true);
    expect(cardControls?.contains(screen.getByRole('button', { name: /voice input/i }))).toBe(true);
    expect(cardControls?.lastElementChild).toBe(document.querySelector('.chat-composer-send'));
  });

  it('shows no Chat or Work control inside an existing chat', () => {
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId="conv-1"
        projectPicker={{
          projects: [{ id: 'proj-1', name: 'Website Redesign' }],
          activeProjectId: null,
          onSelectProject: vi.fn(),
          onCreateProject: vi.fn(),
        }}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Chat' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: TASK_NAME })).not.toBeInTheDocument();
  });

  it('keeps one plain project control in the footer, with no attached bar', () => {
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        emptyState
        projectPicker={{
          projects: [{ id: 'proj-1', name: 'Website Redesign' }],
          activeProjectId: null,
          onSelectProject: vi.fn(),
          onCreateProject: vi.fn(),
        }}
      />,
    );

    const footer = document.querySelector('.chat-composer-footer') as HTMLElement;
    expect(footer.contains(screen.getByRole('button', { name: /project or folder/i }))).toBe(true);

    // R3-3: files and connectors come from +; no permanent row beside Project.
    expect(screen.queryByRole('button', { name: 'Files' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connectors' })).not.toBeInTheDocument();
  });

  it('never turns an open project conversation into a task on its own', async () => {
    const onSend = vi.fn();
    render(
      <ChatComposerNew
        onSend={onSend}
        conversationId="conv-project-chat"
        projectPicker={{
          projects: [{ id: 'proj-1', name: 'Website Redesign' }],
          activeProjectId: 'proj-1',
          onSelectProject: vi.fn(),
          onCreateProject: vi.fn(),
        }}
      />,
    );

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    fireEvent.change(textarea, { target: { value: 'summarise the brief' } });
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });
    await waitFor(() =>
      expect(onSend.mock.calls[0]?.[3]).toEqual(expect.objectContaining({ workMode: 'auto' })),
    );
  });

  it('names the picked project on the bar and still sends it in the meta', () => {
    const onSend = vi.fn();
    render(
      <ChatComposerNew
        onSend={onSend}
        emptyState
        projectPicker={{
          projects: [{ id: 'proj-1', name: 'Website Redesign' }],
          activeProjectId: 'proj-1',
          onSelectProject: vi.fn(),
          onCreateProject: vi.fn(),
        }}
      />,
    );

    const tab = screen.getByTestId('composer-project-tab');
    expect(within(tab).getByText('Website Redesign')).toBeInTheDocument();

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    fireEvent.change(textarea, { target: { value: 'ship the redesign' } });
    fireEvent.click(screen.getByRole('button', { name: /send message/i }));

    expect(onSend).toHaveBeenCalledWith(
      'ship the redesign',
      undefined,
      undefined,
      expect.objectContaining({ workMode: 'auto', projectId: 'proj-1' }),
    );
  });

  it('keeps only explicit task modes inside the + menu', () => {
    render(<ChatComposerNew onSend={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
    expandPlusMenuMore();
    expect(screen.queryByRole('button', { name: /web search/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/extended thinking/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /use style/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /deep research/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^output/i })).toBeInTheDocument();
  });

  it('keeps routed Auto capabilities actionable for a paid plan', () => {
    useModelStore.getState().setSelectedModelId('auto');

    render(<ChatComposerNew onSend={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
    expandPlusMenuMore();

    expect(screen.getByRole('button', { name: /deep research/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /^output/i })).toBeEnabled();
  });

  it('enables Deep Research for a tool-capable model the catalog marks research false', () => {
    const toolsOnlyResearchModel = useModelStore
      .getState()
      .availableModels.map((model) => getModelMetadataById(model.id))
      .filter((model): model is NonNullable<typeof model> => Boolean(model))
      .find(
        (model) =>
          model.capabilities.research !== true &&
          model.capabilities.tools === true &&
          (model.contextWindow ?? 0) >= RESEARCH_MIN_CONTEXT_WINDOW,
      );
    expect(
      toolsOnlyResearchModel,
      'catalog must expose a reachable tool-capable model',
    ).toBeDefined();
    useModelStore.getState().setSelectedModelId(toolsOnlyResearchModel!.id);

    render(<ChatComposerNew onSend={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
    expandPlusMenuMore();

    expect(screen.getByRole('button', { name: /deep research/i })).toBeEnabled();
  });

  it('opens Upgrade from Deep Research on Free, as Create image does', () => {
    useModelStore.getState().setSelectedModelId('auto');
    const onUpgradeRequest = vi.fn();

    render(
      <ChatComposerNew
        onSend={vi.fn()}
        onUpgradeRequest={onUpgradeRequest}
        freeTrial={{ enabled: true, limitReached: false }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
    expandPlusMenuMore();
    const research = screen.getByRole('button', { name: /deep research/i });
    expect(research).toBeEnabled();
    expect(research).toHaveTextContent('Upgrade');

    fireEvent.click(research);
    expect(onUpgradeRequest).toHaveBeenCalledTimes(1);
    expect(onUpgradeRequest).toHaveBeenCalledWith(lowestSelfServePlanWith('deep_research'), {
      reason: billingPlanCapabilityPartOfLine('deep_research'),
    });
    expect(screen.queryByTestId('composer-research-pill')).toBeNull();
  });

  it('shows Deep research as one removable pill in the composer, with no count badge', () => {
    useModelStore.getState().setSelectedModelId('auto');

    render(<ChatComposerNew onSend={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
    expandPlusMenuMore();
    fireEvent.click(screen.getByRole('button', { name: /deep research/i }));

    const pill = screen.getByTestId('composer-research-pill');
    expect(pill).toHaveTextContent('Deep Research');
    expect(screen.queryByRole('status', { name: /Active options/ })).toBeNull();
    const plus = screen.getByRole('button', { name: 'Add attachments and tools' });
    expect(pill.parentElement).toBe(plus.parentElement);
    expect(pill.parentElement?.className).toMatch(/(^|\s)flex(\s|$)/);
    expect(pill.parentElement?.className).toContain('items-center');

    fireEvent.click(pill);
    expect(screen.queryByTestId('composer-research-pill')).toBeNull();
  });

  it('shows the enabled + menu option beside the menu button', () => {
    useModelStore.getState().setSelectedModelId('auto');

    render(<ChatComposerNew onSend={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
    expandPlusMenuMore();
    fireEvent.click(screen.getByRole('button', { name: /^output/i }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Presentation' }));

    expect(screen.getByRole('status', { name: 'Active options: Presentation' })).toBeVisible();
  });

  it('exposes the toggle state of + menu rows to assistive technology', () => {
    useModelStore.getState().setSelectedModelId('auto');

    render(<ChatComposerNew onSend={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
    expandPlusMenuMore();

    fireEvent.click(screen.getByRole('button', { name: /^output/i }));
    const documentOutput = screen.getByRole('menuitemradio', { name: 'Document' });
    expect(documentOutput).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(documentOutput);
    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
    expandPlusMenuMore();
    fireEvent.click(screen.getByRole('button', { name: /^output/i }));

    expect(screen.getByRole('menuitemradio', { name: 'Document' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('shows a Memory off footer indicator only once Memory is turned off for the conversation', async () => {
    const conversationId = 'memory-indicator-conversation';
    render(<ChatComposerNew onSend={vi.fn()} conversationId={conversationId} />);

    await waitFor(() => {
      expect(screen.queryByTestId('memory-indicator')).not.toBeInTheDocument();
    });

    act(() => {
      useChatStore.getState().setMemoryEnabled(false, conversationId);
    });

    expect(await screen.findByTestId('memory-indicator')).toHaveTextContent('Memory off');
  });

  it('follows a memory capability change without being remounted', async () => {
    const conversationId = 'memory-capability-change-conversation';
    chatComposerMocks.memoryCapabilityEnabled = false;
    render(<ChatComposerNew onSend={vi.fn()} conversationId={conversationId} />);

    act(() => {
      useChatStore.getState().setMemoryEnabled(false, conversationId);
    });
    await waitFor(() => {
      expect(chatComposerMocks.memoryCapabilityListeners.size).toBe(1);
    });
    expect(screen.queryByTestId('memory-indicator')).not.toBeInTheDocument();

    chatComposerMocks.memoryCapabilityEnabled = true;
    act(() => {
      for (const listener of chatComposerMocks.memoryCapabilityListeners) listener();
    });

    expect(await screen.findByTestId('memory-indicator')).toHaveTextContent('Memory off');
  });

  it('points the disabled Memory row at the Personalization settings tab, where its switch lives', async () => {
    chatComposerMocks.memoryCapabilityEnabled = false;
    render(<ChatComposerNew onSend={vi.fn()} conversationId="memory-setup-guidance" />);
    await waitFor(() => {
      expect(chatComposerMocks.memoryCapabilityListeners.size).toBe(1);
    });

    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

    expandPlusMenuMore();

    const row = screen.getByRole('button', { name: 'Memory' });
    expect(row).toBeDisabled();
    expect(row).toHaveAttribute(
      'title',
      'Turn on Memory in Settings > Personalization to use it here.',
    );

    const namedTab = /Settings > (.+) to use it here\.$/.exec(row.getAttribute('title') ?? '')?.[1];
    const settingsTab = WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).find(
      (item) => item.label === namedTab,
    );
    expect(settingsTab?.key).toBe('personalization');
  });

  it('sends the persistent Office file-creation selection to the server', async () => {
    const toolModel = getSelectableModels().find((model) => model.capabilities.tools === true);
    expect(toolModel, 'the canonical registry must expose a tool-capable model').toBeDefined();
    useModelStore.getState().setSelectedModelId(toolModel!.id);

    const onSendMock = vi.fn();
    render(<ChatComposerNew onSend={onSendMock} />);

    fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

    expandPlusMenuMore();
    fireEvent.click(screen.getByRole('button', { name: /^output/i }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Presentation' }));

    const textarea = screen.getByRole('textbox', { name: /message input/i });
    await userEvent.type(textarea, 'Create a release plan deck');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

    await waitFor(() =>
      expect(onSendMock).toHaveBeenLastCalledWith(
        'Create a release plan deck',
        undefined,
        undefined,
        expect.objectContaining({ officeCreationEnabled: true, officeOutputFormat: 'pptx' }),
      ),
    );
  });

  it('does not expose an inert work-project selector', () => {
    render(<ChatComposerNew onSend={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /choose a project/i })).not.toBeInTheDocument();
  });

  it('ambient web search stays on across sends', async () => {
    const searchModel = getSelectableModels().find(
      (model) =>
        model.capabilities.search === true && providerSupportsWebSearch(model.provider) === true,
    );
    expect(
      searchModel,
      'the canonical registry must expose a wired web-search model',
    ).toBeDefined();
    useModelStore.getState().setSelectedModelId(searchModel!.id);

    const onSendMock = vi.fn();
    render(<ChatComposerNew onSend={onSendMock} />);

    const textarea = screen.getByRole('textbox', { name: /message input/i });

    await userEvent.type(textarea, 'first');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });
    await waitFor(() =>
      expect(onSendMock).toHaveBeenLastCalledWith(
        'first',
        undefined,
        undefined,
        expect.objectContaining({ webSearchEnabled: true }),
      ),
    );

    await userEvent.type(textarea, 'second');
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });
    await waitFor(() =>
      expect(onSendMock).toHaveBeenLastCalledWith(
        'second',
        undefined,
        undefined,
        expect.objectContaining({ webSearchEnabled: true }),
      ),
    );
  });

  describe('Project or folder picker', () => {
    const pickerProjects = [
      { id: 'proj-1', name: 'Website Redesign' },
      { id: 'proj-2', name: 'Mobile App' },
    ];

    function makePicker(overrides: Partial<ComposerProjectPicker> = {}): ComposerProjectPicker {
      return {
        projects: pickerProjects,
        activeProjectId: null,
        onSelectProject: vi.fn(),
        onCreateProject: vi.fn(),
        ...overrides,
      };
    }

    it('is absent when the host provides no project data (no cosmetic control)', () => {
      render(<ChatComposerNew onSend={vi.fn()} />);
      expect(screen.queryByRole('button', { name: 'Project or folder' })).not.toBeInTheDocument();
    });

    it('opens a searchable popover listing the real projects', () => {
      render(<ChatComposerNew onSend={vi.fn()} emptyState projectPicker={makePicker()} />);
      fireEvent.click(screen.getByRole('button', { name: 'Project or folder' }));
      expect(screen.getByRole('textbox', { name: /search projects/i })).toBeInTheDocument();
      expect(screen.getByText('Website Redesign')).toBeInTheDocument();
      expect(screen.getByText('Mobile App')).toBeInTheDocument();
    });

    it('filters the project list as the user searches', async () => {
      render(<ChatComposerNew onSend={vi.fn()} emptyState projectPicker={makePicker()} />);
      fireEvent.click(screen.getByRole('button', { name: 'Project or folder' }));
      await userEvent.type(screen.getByRole('textbox', { name: /search projects/i }), 'mobile');
      expect(screen.queryByText('Website Redesign')).not.toBeInTheDocument();
      expect(screen.getByText('Mobile App')).toBeInTheDocument();
    });

    it('selecting a project reports its projectId to the host (the value threaded into createConversation)', () => {
      const picker = makePicker();
      const onSend = vi.fn();
      render(<ChatComposerNew onSend={onSend} emptyState projectPicker={picker} />);
      fireEvent.click(screen.getByRole('button', { name: 'Project or folder' }));
      fireEvent.click(screen.getByText('Mobile App'));
      expect(picker.onSelectProject).toHaveBeenCalledWith('proj-2');
      expect(onSend).not.toHaveBeenCalled();
    });

    it('a preselected project (URL entry) shows on the chip', () => {
      const picker = makePicker({ activeProjectId: 'proj-1' });
      const onSend = vi.fn();
      render(<ChatComposerNew onSend={onSend} emptyState projectPicker={picker} />);
      // WCAG 2.5.3: the accessible name carries the visible chip text, so a
      // voice-control user can say what they can read and a screen reader
      // announces WHICH project is scoped, not just that a picker exists.
      expect(
        screen.getByRole('button', { name: 'Project or folder: Website Redesign' }),
      ).toHaveTextContent('Website Redesign');
      fireEvent.click(screen.getByRole('button', { name: /clear project or folder selection/i }));
      expect(picker.onSelectProject).toHaveBeenCalledWith(null);
      expect(onSend).not.toHaveBeenCalled();
    });

    it('offers Create new project (opens the host CreateProjectDialog)', () => {
      const picker = makePicker();
      render(<ChatComposerNew onSend={vi.fn()} emptyState projectPicker={picker} />);
      fireEvent.click(screen.getByRole('button', { name: 'Project or folder' }));
      fireEvent.click(screen.getByText('Create new project'));
      expect(picker.onCreateProject).toHaveBeenCalledTimes(1);
    });

    it('does NOT offer local-folder selection on web (working-directory is a desktop capability)', () => {
      render(<ChatComposerNew onSend={vi.fn()} emptyState projectPicker={makePicker()} />);
      fireEvent.click(screen.getByRole('button', { name: 'Project or folder' }));
      expect(screen.queryByText('Choose a different folder')).not.toBeInTheDocument();
    });

    it('offers "Choose a different folder" only on working-directory surfaces (desktop)', () => {
      render(
        <CapabilityProvider platform="desktop">
          <ChatComposerNew onSend={vi.fn()} emptyState projectPicker={makePicker()} />
        </CapabilityProvider>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Project or folder' }));
      expect(screen.getByText('Choose a different folder')).toBeInTheDocument();
    });
  });

  describe('follow-up queue while streaming', () => {
    it('queues a follow-up typed during streaming and auto-sends it when the turn finishes', async () => {
      const onSendMock = vi.fn();
      const { rerender } = render(<ChatComposerNew onSend={onSendMock} isLoading isGenerating />);

      const textarea = screen.getByRole('textbox', { name: /message input/i });
      expect(textarea).not.toBeDisabled();
      await userEvent.type(textarea, 'follow up question');
      fireEvent.keyDown(textarea, { key: 'Enter' });

      expect(onSendMock).not.toHaveBeenCalled();
      expect(screen.getByTestId('queued-followup')).toBeInTheDocument();

      rerender(<ChatComposerNew onSend={onSendMock} isLoading={false} isGenerating={false} />);
      await waitFor(() => {
        expect(onSendMock).toHaveBeenCalledWith(
          'follow up question',
          undefined,
          undefined,
          expect.objectContaining({ workMode: expect.anything() }),
          expect.any(Function),
        );
      });
      expect(screen.queryByTestId('queued-followup')).not.toBeInTheDocument();
    });

    it.each(['Cancel', 'Edit'])('revokes pending queued admission on %s', async (action) => {
      let eligible!: () => boolean;
      let finish!: (value: false) => void;
      const onSend = vi.fn(
        (
          _content: string,
          _files?: File[],
          _skill?: string,
          _meta?: unknown,
          isCurrent?: () => boolean,
        ) => {
          eligible = isCurrent!;
          return new Promise<false>((resolve) => {
            finish = resolve;
          });
        },
      );
      const { rerender } = render(<ChatComposerNew onSend={onSend} isLoading isGenerating />);
      const textarea = screen.getByRole('textbox', { name: /message input/i });
      await userEvent.type(textarea, 'draw a queued landscape');
      fireEvent.keyDown(textarea, { key: 'Enter' });
      rerender(<ChatComposerNew onSend={onSend} isLoading={false} isGenerating={false} />);
      await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
      expect(eligible()).toBe(true);
      fireEvent.click(
        screen.getByRole('button', { name: new RegExp(`${action} queued message`, 'i') }),
      );
      expect(eligible()).toBe(false);
      await act(async () => {
        finish(false);
      });
      if (action === 'Edit') expect(textarea).toHaveValue('draw a queued landscape');
      else expect(screen.queryByTestId('queued-followup')).not.toBeInTheDocument();
    });

    it('revokes an edited queued resend when cancelled during admission', async () => {
      let eligible!: () => boolean;
      let finish!: (value: false) => void;
      const onSend = vi.fn(
        (
          _content: string,
          _files?: File[],
          _skill?: string,
          _meta?: unknown,
          isCurrent?: () => boolean,
        ) => {
          eligible = isCurrent!;
          return new Promise<false>((resolve) => {
            finish = resolve;
          });
        },
      );
      const { rerender } = render(<ChatComposerNew onSend={onSend} isLoading isGenerating />);
      const textarea = screen.getByRole('textbox', { name: /message input/i });
      await userEvent.type(textarea, 'draw a queued landscape');
      fireEvent.keyDown(textarea, { key: 'Enter' });
      rerender(<ChatComposerNew onSend={onSend} isLoading={false} isGenerating={false} />);
      await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
      await act(async () => {
        finish(false);
      });
      fireEvent.click(screen.getByRole('button', { name: /edit queued message/i }));
      fireEvent.keyDown(textarea, { key: 'Enter' });
      await waitFor(() => expect(onSend).toHaveBeenCalledTimes(2));
      expect(eligible()).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: /cancel queued message/i }));
      expect(eligible()).toBe(false);
      await act(async () => {
        finish(false);
      });
      expect(textarea).toHaveValue('draw a queued landscape');
    });

    it('cancels a queued follow-up so it is not sent when the turn finishes', async () => {
      const onSendMock = vi.fn();
      const { rerender } = render(<ChatComposerNew onSend={onSendMock} isLoading isGenerating />);

      const textarea = screen.getByRole('textbox', { name: /message input/i });
      await userEvent.type(textarea, 'to cancel');
      fireEvent.keyDown(textarea, { key: 'Enter' });
      expect(screen.getByTestId('queued-followup')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /cancel queued message/i }));
      expect(screen.queryByTestId('queued-followup')).not.toBeInTheDocument();

      rerender(<ChatComposerNew onSend={onSendMock} isLoading={false} isGenerating={false} />);
      await act(async () => {
        await Promise.resolve();
      });
      expect(onSendMock).not.toHaveBeenCalled();
    });
  });

  describe('narrow composer', () => {
    it('gives the textbox its own row when the chips leave it too little room, and back once the card grows', () => {
      let report: ResizeObserverCallback = () => undefined;
      const original = globalThis.ResizeObserver;
      const originalRect = HTMLElement.prototype.getBoundingClientRect;
      const widths = { card: 736, field: 120 };
      globalThis.ResizeObserver = class {
        constructor(callback: ResizeObserverCallback) {
          report = callback;
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;
      HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
        const width =
          this.id === 'chat-composer'
            ? widths.card
            : this.classList.contains('chat-composer-field')
              ? widths.field
              : 0;
        return {
          width,
          height: 0,
          top: 0,
          left: 0,
          right: width,
          bottom: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        };
      };
      try {
        const { container } = render(<ChatComposerNew onSend={vi.fn()} />);
        const row = container.querySelector('.chat-composer-row') as HTMLElement;
        const field = container.querySelector('.chat-composer-field') as HTMLElement;
        expect(row).toHaveClass('flex-nowrap');

        act(() => report([], {} as ResizeObserver));
        expect(row).toHaveClass('flex-wrap');
        expect(field).toHaveClass('basis-full');

        widths.field = 736;
        act(() => report([], {} as ResizeObserver));
        expect(row).toHaveClass('flex-wrap');

        widths.card = 900;
        act(() => report([], {} as ResizeObserver));
        expect(row).toHaveClass('flex-nowrap');
      } finally {
        globalThis.ResizeObserver = original;
        HTMLElement.prototype.getBoundingClientRect = originalRect;
      }
    });
  });

  describe('Create image model and aspect honesty', () => {
    it('renders media actions only when the host owns their generation callbacks', () => {
      const onSend = vi.fn();
      const { rerender } = render(<ChatComposerNew onSend={onSend} />);
      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
      expandPlusMenuMore();
      expect(screen.queryByText('Create image')).toBeNull();
      expect(screen.queryByText('Create video')).toBeNull();

      rerender(
        <ChatComposerNew onSend={onSend} onGenerateImage={vi.fn()} onGenerateVideo={vi.fn()} />,
      );
      expect(screen.getByText('Create image')).toBeInTheDocument();
      expect(screen.getByText('Create video')).toBeInTheDocument();
    });

    it('keeps the image model in the card toolbar and the other image chips on one row below it', () => {
      const { container } = render(<ChatComposerNew onSend={vi.fn()} onGenerateImage={vi.fn()} />);
      const controls = container.querySelector('.chat-composer-controls') as HTMLElement;
      const toolbar = container.querySelector('.chat-composer-card-controls') as HTMLElement;
      const footer = container.querySelector('.chat-composer-footer') as HTMLElement;
      expect(controls).not.toHaveClass('max-sm:flex-wrap');

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create image'));

      expect(controls).not.toHaveClass('max-sm:flex-wrap');
      const modelPicker = screen.getByRole('button', { name: /select image model/i });
      expect(toolbar.contains(modelPicker)).toBe(true);
      expect(footer.contains(modelPicker)).toBe(false);
      for (const name of [/exit image generation mode/i, /add a style to the prompt/i]) {
        const chip = screen.getByRole('button', { name });
        expect(footer.contains(chip)).toBe(true);
        expect(toolbar.contains(chip)).toBe(false);
        expect(chip.closest('.max-sm\\:contents')).toBeNull();
      }
      const style = screen.getByRole('button', { name: /add a style to the prompt/i });
      expect(style).toHaveAttribute('title', 'Add a style to the prompt');
      expect(within(style).getByText('Style')).toHaveClass('@max-2xl/composer:hidden');
      expect(screen.getByRole('button', { name: /select aspect ratio: /i })).toHaveAttribute(
        'title',
        expect.stringMatching(/^Aspect ratio: /),
      );
    });

    it('keeps Project and the approvals control on the footer row in Image mode', () => {
      const { container } = render(
        <ChatComposerNew
          onSend={vi.fn()}
          onGenerateImage={vi.fn()}
          projectPicker={{
            projects: [{ id: 'p1', name: 'Planning' }],
            activeProjectId: null,
            onSelectProject: vi.fn(),
            onCreateProject: vi.fn(),
          }}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create image'));
      const footer = container.querySelector('.chat-composer-footer') as HTMLElement;
      expect(footer.contains(screen.getByTestId('composer-project-tab'))).toBe(true);
      expect(footer.contains(screen.getByTestId('composer-approval-mode'))).toBe(true);
    });

    it('does not consume a typed /image prompt when this host has no image turn owner', async () => {
      const onSend = vi.fn();
      render(<ChatComposerNew onSend={onSend} />);
      const textarea = screen.getByRole('textbox', { name: /message input/i });

      await userEvent.type(textarea, '/image a lighthouse in a storm');
      expect(screen.queryByText(/\/image runs on send/i)).toBeNull();
      expect(screen.getByText('Image generation is not available from this chat.')).toBeVisible();
      fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });

      expect(onSend).not.toHaveBeenCalled();
      expect(textarea).toHaveValue('/image a lighthouse in a storm');
    });

    it('offers exact Google ratios and sends the selected 3:4 value unchanged', async () => {
      const googleModel = IMAGE_MODELS.find((model) => model.provider === 'google');
      expect(googleModel).toBeDefined();
      const onGenerateImage = vi.fn();
      render(<ChatComposerNew onSend={vi.fn()} onGenerateImage={onGenerateImage} />);

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create image'));
      fireEvent.click(screen.getByRole('button', { name: /select image model/i }));
      fireEvent.click(screen.getByRole('button', { name: googleModel!.label }));
      fireEvent.click(screen.getByRole('button', { name: /select aspect ratio/i }));
      expect(screen.getByRole('button', { name: /^\S+ 3:4$/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^\S+ 4:3$/ })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /^\S+ 3:4$/ }));

      const textarea = screen.getByRole('textbox', { name: /message input/i });
      await userEvent.type(textarea, 'a studio portrait');
      fireEvent.keyDown(textarea, { key: 'Enter' });

      await waitFor(() => {
        expect(onGenerateImage).toHaveBeenCalledWith('a studio portrait', {
          aspectRatio: '3:4',
          modelId: googleModel!.id,
        });
      });
    });

    it('shows a long image model name whole in a menu wide enough for it', () => {
      const [key, offering] = longestPromotionalOffering('image-sync');
      chatComposerMocks.promotionalMedia.models = [
        {
          key,
          displayName: offering.displayName,
          category: 'image',
          status: 'ready',
          outputSize: offering.quotaImageSize ?? '1024*1024',
        },
      ];
      render(<ChatComposerNew onSend={vi.fn()} onGenerateImage={vi.fn()} />);

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create image'));
      fireEvent.click(screen.getByRole('button', { name: /select image model/i }));

      expectWholeModelName('Image model', offering.displayName);
    });

    it('puts an available promotional image route ahead of paid models and sends through the free offering', async () => {
      const [key, offering] = Object.entries(getProviderOfferings()).find(
        ([, candidate]) => candidate.quotaProbeProtocol === 'image-sync',
      )!;
      chatComposerMocks.promotionalMedia.models = [
        {
          key,
          displayName: offering.displayName,
          category: 'image',
          status: 'ready',
          outputSize: offering.quotaImageSize ?? '1024*1024',
        },
      ];
      const onSend = vi.fn();
      const onGenerateImage = vi.fn();
      render(<ChatComposerNew onSend={onSend} onGenerateImage={onGenerateImage} />);

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create image'));
      fireEvent.click(screen.getByRole('button', { name: /select image model/i }));
      const promotional = screen.getByRole('button', { name: offering.displayName });
      const paid = screen.getByRole('button', { name: IMAGE_MODELS[0]!.label });
      expect(
        promotional.compareDocumentPosition(paid) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(promotional).toHaveTextContent('Free, QwenCloud quota');
      expect(paid).toHaveTextContent('Paid');
      fireEvent.click(promotional);
      expect(screen.queryByRole('button', { name: /select aspect ratio/i })).toBeNull();
      expect(screen.queryByText(/Free quota/)).toBeNull();

      const textarea = screen.getByRole('textbox', { name: /message input/i });
      fireEvent.change(textarea, { target: { value: 'a blue paper boat' } });
      fireEvent.keyDown(textarea, { key: 'Enter' });

      expect(onSend).toHaveBeenCalledWith(
        'a blue paper boat',
        undefined,
        undefined,
        expect.objectContaining({ modelOverrideId: key, webSearchEnabled: false }),
      );
      expect(onGenerateImage).not.toHaveBeenCalled();
    });

    it('removes unsupported ratios and resets a stale choice when OpenAI is selected', () => {
      const googleModel = IMAGE_MODELS.find((model) => model.provider === 'google');
      const openAiModel = IMAGE_MODELS.find((model) => model.provider === 'openai');
      expect(googleModel).toBeDefined();
      expect(openAiModel).toBeDefined();
      render(<ChatComposerNew onSend={vi.fn()} onGenerateImage={vi.fn()} />);

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create image'));
      fireEvent.click(screen.getByRole('button', { name: /select image model/i }));
      fireEvent.click(screen.getByRole('button', { name: googleModel!.label }));
      fireEvent.click(screen.getByRole('button', { name: /select aspect ratio/i }));
      fireEvent.click(screen.getByRole('button', { name: /^\S+ 3:4$/ }));

      fireEvent.click(screen.getByRole('button', { name: /select image model/i }));
      fireEvent.click(screen.getByRole('button', { name: openAiModel!.label }));

      expect(screen.getByRole('button', { name: /select aspect ratio/i })).toHaveTextContent(
        'Auto',
      );
      fireEvent.click(screen.getByRole('button', { name: /select aspect ratio/i }));
      expect(screen.queryByRole('button', { name: /^\S+ 3:4$/ })).toBeNull();
      expect(screen.getByRole('button', { name: /^\S+ 2:3$/ })).toBeInTheDocument();
    });

    it('projects only live, nondeprecated, capability-backed media catalog entries', () => {
      for (const imageModel of IMAGE_MODELS) {
        const metadata = getModelMetadataById(imageModel.id);
        expect(metadata).toBeDefined();
        expect(metadata?.modelType).toBe('image');
        expect(metadata?.capabilities.imageGen).toBe(true);
        expect(metadata?.deprecated).not.toBe(true);
        expect(metadata?.status).not.toBe('deprecated');
        expect(metadata && isModelLive(metadata)).toBe(true);
      }
      for (const videoModel of VIDEO_MODELS) {
        const metadata = getModelMetadataById(videoModel.id);
        expect(metadata).toBeDefined();
        expect(metadata?.modelType).toBe('video');
        expect(metadata?.capabilities.videoGen).toBe(true);
        expect(metadata?.deprecated).not.toBe(true);
        expect(metadata?.status).not.toBe('deprecated');
        expect(metadata && isModelLive(metadata)).toBe(true);
      }
    });

    it('does not offer a catalog-live image model whose provider is not configured here', () => {
      const googleModel = IMAGE_MODELS.find((model) => model.provider === 'google');
      const unavailableModel = IMAGE_MODELS.find((model) => model.provider === 'openai');
      expect(googleModel).toBeDefined();
      expect(unavailableModel).toBeDefined();
      chatComposerMocks.mediaAvailability.admissionFor.mockImplementation((modelId: string) => ({
        model_id: modelId,
        name: modelId,
        kind: 'image',
        provider: modelId === unavailableModel!.id ? 'openai' : 'google',
        state: modelId === unavailableModel!.id ? 'provider_not_configured' : 'enabled',
      }));

      render(<ChatComposerNew onSend={vi.fn()} onGenerateImage={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create image'));
      fireEvent.click(screen.getByRole('button', { name: /select image model/i }));

      expect(screen.getByRole('button', { name: googleModel!.label })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: unavailableModel!.label })).toBeNull();
    });

    it('does not upsell an image entitlement when this deployment has no executable image path', () => {
      useBillingStore.setState({
        subscription: null,
        initialized: true,
        isLoading: false,
        error: null,
      });
      chatComposerMocks.mediaAvailability.admissionFor.mockImplementation((modelId: string) => ({
        model_id: modelId,
        name: modelId,
        kind: 'image',
        provider: 'fixture',
        state: 'storage_not_configured',
      }));
      const onUpgradeRequest = vi.fn();

      render(
        <ChatComposerNew
          onSend={vi.fn()}
          onGenerateImage={vi.fn()}
          onUpgradeRequest={onUpgradeRequest}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
      expandPlusMenuMore();

      const button = screen.getByText('Create image').closest('button')!;
      expect(button).toHaveTextContent('Unavailable');
      expect(button).not.toHaveTextContent('Upgrade');
      fireEvent.click(button);

      expect(onUpgradeRequest).not.toHaveBeenCalled();
      expect(screen.getByText('This deployment is not ready for image generation.')).toBeVisible();
    });
  });

  describe('Create video', () => {
    const ULTRA_SUBSCRIPTION: SubscriptionPlan = {
      tier: 'ultra',
      display_name: 'Ultra',
      status: 'active',
      current_period_end: null,
      plan_name: 'Ultra',
    };

    it('offers Create video to an entitled tier and routes the prompt to onGenerateVideo', async () => {
      useBillingStore.setState({ subscription: ULTRA_SUBSCRIPTION });
      const onGenerateVideo = vi.fn();
      const onSend = vi.fn();
      render(<ChatComposerNew onSend={onSend} onGenerateVideo={onGenerateVideo} />);

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      const item = screen.getByText('Create video');
      expect(item).toBeInTheDocument();
      expect(item.closest('button')).not.toHaveTextContent(/upgrade/i);

      fireEvent.click(item);

      expect(
        screen.getByRole('button', { name: /exit video generation mode/i }),
      ).toBeInTheDocument();
      const textarea = screen.getByRole('textbox', { name: /message input/i });
      expect(textarea).toHaveAttribute('placeholder', 'Describe the video you want');

      await userEvent.type(textarea, 'a cat surfing');
      fireEvent.keyDown(textarea, { key: 'Enter' });

      await waitFor(() => {
        expect(onGenerateVideo).toHaveBeenCalledWith('a cat surfing', {
          modelId: VIDEO_MODELS[0]!.id,
          aspectRatio: '16:9',
          resolution: '720p',
          durationSecs: expect.any(Number),
        });
      });
      expect(onSend).not.toHaveBeenCalled();
    });

    it('explains that the deployment is not ready when video storage is not configured', () => {
      useBillingStore.setState({ subscription: ULTRA_SUBSCRIPTION });
      chatComposerMocks.mediaAvailability.admissionFor.mockImplementation((modelId: string) => ({
        model_id: modelId,
        name: modelId,
        kind: 'video',
        provider: 'google',
        state: 'storage_not_configured',
      }));

      render(<ChatComposerNew onSend={vi.fn()} onGenerateVideo={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
      expandPlusMenuMore();

      const button = screen.getByText('Create video').closest('button')!;
      expect(button).toHaveTextContent('Unavailable');
      expect(button).toHaveAttribute('title', 'This deployment is not ready for video generation.');

      fireEvent.click(button);

      expect(screen.getByText('This deployment is not ready for video generation.')).toBeVisible();
      expect(
        screen.queryByRole('button', { name: /exit video generation mode/i }),
      ).not.toBeInTheDocument();
    });

    it('sends a non-entitled tier to the upgrade path instead of into video mode', () => {
      useBillingStore.setState({ subscription: PREMIUM_SUBSCRIPTION });
      const onUpgradeRequest = vi.fn();
      const onGenerateVideo = vi.fn();
      render(
        <ChatComposerNew
          onSend={vi.fn()}
          onUpgradeRequest={onUpgradeRequest}
          onGenerateVideo={onGenerateVideo}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      const button = screen.getByText('Create video').closest('button')!;
      expect(button).toHaveTextContent(/upgrade/i);

      fireEvent.click(button);

      expect(onUpgradeRequest).toHaveBeenCalledTimes(1);
      expect(
        screen.queryByRole('button', { name: /exit video generation mode/i }),
      ).not.toBeInTheDocument();
    });

    it('shows a video model picker instead of the text model selector', async () => {
      useBillingStore.setState({ subscription: ULTRA_SUBSCRIPTION });
      render(<ChatComposerNew onSend={vi.fn()} onGenerateVideo={vi.fn()} />);

      expect(screen.getByTestId('composer-footer')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create video'));

      expect(screen.queryByTestId('composer-footer')).not.toBeInTheDocument();
      const picker = screen.getByRole('button', { name: /select video model/i });
      expect(picker).toBeInTheDocument();
      expect(picker).not.toHaveTextContent(/no video model available/i);
    });

    it('shows a long video model name whole in a menu wide enough for it', () => {
      const [key, offering] = longestPromotionalOffering('video-async');
      chatComposerMocks.promotionalMedia.models = [
        {
          key,
          displayName: offering.displayName,
          category: 'video',
          status: 'ready',
          outputSize: '1280*720',
          durationSeconds: 2,
        },
      ];
      useBillingStore.setState({ subscription: ULTRA_SUBSCRIPTION });
      render(<ChatComposerNew onSend={vi.fn()} onGenerateVideo={vi.fn()} />);

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create video'));
      fireEvent.click(screen.getByRole('button', { name: /select video model/i }));

      expectWholeModelName('Video model', offering.displayName);
    });

    it('offers a ready promotional video before paid video models with fixed settings', () => {
      const [key, offering] = Object.entries(getProviderOfferings()).find(
        ([, candidate]) => candidate.quotaProbeProtocol === 'video-async',
      )!;
      chatComposerMocks.promotionalMedia.models = [
        {
          key,
          displayName: offering.displayName,
          category: 'video',
          status: 'ready',
          outputSize: '1280*720',
          durationSeconds: 2,
        },
      ];
      useBillingStore.setState({ subscription: ULTRA_SUBSCRIPTION });
      const onSend = vi.fn();
      const onGenerateVideo = vi.fn();
      render(<ChatComposerNew onSend={onSend} onGenerateVideo={onGenerateVideo} />);

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create video'));
      fireEvent.click(screen.getByRole('button', { name: /select video model/i }));
      const promotional = screen.getByRole('button', { name: offering.displayName });
      const paid = screen.getByRole('button', { name: VIDEO_MODELS[0]!.label });
      expect(
        promotional.compareDocumentPosition(paid) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      fireEvent.click(promotional);
      expect(screen.queryByRole('button', { name: /select video aspect ratio/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /select video quality/i })).toBeNull();
      expect(screen.queryByText(/Free quota/)).toBeNull();

      const textarea = screen.getByRole('textbox', { name: /message input/i });
      fireEvent.change(textarea, { target: { value: 'a paper boat moving across water' } });
      fireEvent.keyDown(textarea, { key: 'Enter' });

      expect(onSend).toHaveBeenCalledWith(
        'a paper boat moving across water',
        undefined,
        undefined,
        expect.objectContaining({ modelOverrideId: key, webSearchEnabled: false }),
      );
      expect(onGenerateVideo).not.toHaveBeenCalled();
    });

    it('derives every executable video candidate from the catalog without a provider allowlist', () => {
      const executableCatalogIds = getModels({ modelTypes: ['video'] })
        .filter(isExecutableVideoModel)
        .map((model) => model.id);

      expect(executableCatalogIds.length).toBeGreaterThan(0);
      expect(VIDEO_MODELS.map((model) => model.id)).toEqual(executableCatalogIds);
    });

    it('sends the picked video model to the generation handler', async () => {
      useBillingStore.setState({ subscription: ULTRA_SUBSCRIPTION });
      const onGenerateVideo = vi.fn();
      render(<ChatComposerNew onSend={vi.fn()} onGenerateVideo={onGenerateVideo} />);

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create video'));

      const textarea = screen.getByRole('textbox', { name: /message input/i });
      await userEvent.type(textarea, 'a cat surfing');
      fireEvent.keyDown(textarea, { key: 'Enter' });

      await waitFor(() => {
        expect(onGenerateVideo).toHaveBeenCalledWith('a cat surfing', {
          modelId: VIDEO_MODELS[0]!.id,
          aspectRatio: '16:9',
          resolution: '720p',
          durationSecs: expect.any(Number),
        });
      });
    });

    it('sends the visible video aspect and quality selections to the generation handler', async () => {
      useBillingStore.setState({ subscription: ULTRA_SUBSCRIPTION });
      const onGenerateVideo = vi.fn();
      render(<ChatComposerNew onSend={vi.fn()} onGenerateVideo={onGenerateVideo} />);

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create video'));

      const textarea = screen.getByRole('textbox', { name: /message input/i });
      await userEvent.type(textarea, 'a portrait travel clip');
      fireEvent.click(screen.getByRole('button', { name: 'Select video aspect ratio' }));
      fireEvent.click(screen.getByRole('button', { name: 'Portrait 9:16' }));
      fireEvent.click(screen.getByRole('button', { name: 'Select video quality' }));
      fireEvent.click(screen.getByRole('button', { name: '480p' }));

      fireEvent.keyDown(textarea, { key: 'Enter' });

      await waitFor(() => {
        expect(onGenerateVideo).toHaveBeenCalledWith('a portrait travel clip', {
          modelId: VIDEO_MODELS[0]!.id,
          aspectRatio: '9:16',
          resolution: '480p',
          durationSecs: expect.any(Number),
        });
      });
    });

    it('carries a catalog-required duration for a restricted video quality', async () => {
      useBillingStore.setState({ subscription: ULTRA_SUBSCRIPTION });
      const model = VIDEO_MODELS[0]!;
      const catalogQualities = getVideoQualityOptionsForModel(model.id, '16:9');
      const restrictedQuality = { id: '4k', label: '4K', durationSecs: [8] };
      expect(catalogQualities.some((option) => option.id === restrictedQuality.id)).toBe(false);
      videoQualityCatalog.override = (modelId, aspectRatio) =>
        modelId === model.id && aspectRatio === '16:9'
          ? [...catalogQualities, restrictedQuality]
          : null;

      const onGenerateVideo = vi.fn();
      render(<ChatComposerNew onSend={vi.fn()} onGenerateVideo={onGenerateVideo} />);
      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create video'));

      const textarea = screen.getByRole('textbox', { name: /message input/i });
      await userEvent.type(textarea, 'a high resolution mountain clip');
      fireEvent.click(screen.getByRole('button', { name: 'Select video quality' }));
      fireEvent.click(screen.getByText(restrictedQuality.label));
      fireEvent.keyDown(textarea, { key: 'Enter' });

      await waitFor(() => {
        expect(onGenerateVideo).toHaveBeenCalledWith('a high resolution mountain clip', {
          modelId: model.id,
          aspectRatio: '16:9',
          resolution: restrictedQuality.id,
          durationSecs: restrictedQuality.durationSecs[0],
        });
      });
    });

    it('leaves image mode when video mode is entered so one send path owns the prompt', () => {
      useBillingStore.setState({ subscription: ULTRA_SUBSCRIPTION });
      render(
        <ChatComposerNew onSend={vi.fn()} onGenerateImage={vi.fn()} onGenerateVideo={vi.fn()} />,
      );

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create image'));
      expect(
        screen.getByRole('button', { name: /exit image generation mode/i }),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create video'));

      expect(
        screen.getByRole('button', { name: /exit video generation mode/i }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /exit image generation mode/i }),
      ).not.toBeInTheDocument();
    });
  });

  describe('image and video generation on a plan without it', () => {
    const [imageKey, imageOffering] = Object.entries(getProviderOfferings()).find(
      ([, candidate]) => candidate.quotaProbeProtocol === 'image-sync',
    )!;
    const [videoKey, videoOffering] = Object.entries(getProviderOfferings()).find(
      ([, candidate]) => candidate.quotaProbeProtocol === 'video-async',
    )!;

    function listReadyFreeMedia() {
      chatComposerMocks.promotionalMedia.models = [
        {
          key: imageKey,
          displayName: imageOffering.displayName,
          category: 'image',
          status: 'ready',
          outputSize: imageOffering.quotaImageSize ?? '1024*1024',
        },
        {
          key: videoKey,
          displayName: videoOffering.displayName,
          category: 'video',
          status: 'ready',
          outputSize: '1280*720',
          durationSeconds: 2,
        },
      ];
    }

    function renderFree(handlers: { onSend?: Mock; onUpgradeRequest?: Mock }) {
      useBillingStore.setState({ subscription: FREE_SUBSCRIPTION });
      return render(
        <ChatComposerNew
          onSend={handlers.onSend ?? vi.fn()}
          onUpgradeRequest={handlers.onUpgradeRequest ?? vi.fn()}
          onGenerateImage={vi.fn()}
          onGenerateVideo={vi.fn()}
          freeTrial={{ enabled: true, limitReached: false }}
        />,
      );
    }

    it.each([
      ['Create image', /exit image generation mode/i],
      ['Create video', /exit video generation mode/i],
    ])(
      'says Upgrade on %s for a Free account and opens the upgrade path, never a free mode',
      (label, modeButton) => {
        const onSend = vi.fn();
        const onUpgradeRequest = vi.fn();
        renderFree({ onSend, onUpgradeRequest });

        fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

        expandPlusMenuMore();
        const row = screen.getByText(label).closest('button')!;
        expect(row).toHaveTextContent(/upgrade/i);
        expect(row).not.toHaveTextContent(/limited|free/i);
        expect(screen.queryByText(/Today's free limit/)).toBeNull();

        fireEvent.click(row);
        expect(onUpgradeRequest).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('button', { name: modeButton })).toBeNull();
        expect(onSend).not.toHaveBeenCalled();
      },
    );

    it('keeps a Free account out of image mode even when a free image model is listed', () => {
      listReadyFreeMedia();
      const onUpgradeRequest = vi.fn();
      renderFree({ onUpgradeRequest });

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      const row = screen.getByText('Create image').closest('button')!;
      expect(row).toHaveTextContent(/upgrade/i);

      fireEvent.click(row);
      expect(onUpgradeRequest).toHaveBeenCalledTimes(1);
      expect(onUpgradeRequest).toHaveBeenCalledWith(lowestSelfServePlanWith('image_generation'), {
        reason: billingPlanCapabilityPartOfLine('image_generation'),
      });
      expect(screen.queryByRole('button', { name: /exit image generation mode/i })).toBeNull();
    });

    it('answers a typed /image on a Free account with the plan answer, not a free send', () => {
      listReadyFreeMedia();
      const onSend = vi.fn();
      renderFree({ onSend });

      const textarea = screen.getByRole('textbox', { name: /message input/i });
      fireEvent.change(textarea, { target: { value: '/image a blue paper boat' } });
      fireEvent.keyDown(textarea, { key: 'Enter' });

      expect(onSend).not.toHaveBeenCalledWith(
        expect.anything(),
        undefined,
        undefined,
        expect.objectContaining({ modelOverrideId: imageKey }),
      );
    });

    it('asks a plan without paid video to upgrade even when a free video model is listed', () => {
      listReadyFreeMedia();
      useBillingStore.setState({ subscription: PREMIUM_SUBSCRIPTION });
      const onSend = vi.fn();
      const onUpgradeRequest = vi.fn();
      render(
        <ChatComposerNew
          onSend={onSend}
          onUpgradeRequest={onUpgradeRequest}
          onGenerateVideo={vi.fn()}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      const row = screen.getByText('Create video').closest('button')!;
      expect(row).toHaveTextContent(/upgrade/i);
      expect(row).not.toHaveTextContent('Limited');
      fireEvent.click(row);

      expect(onUpgradeRequest).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('button', { name: /exit video generation mode/i })).toBeNull();
      expect(onSend).not.toHaveBeenCalled();
    });

    it('leaves a plan that includes images on its paid models, with no Limited label', () => {
      useBillingStore.setState({ subscription: PREMIUM_SUBSCRIPTION });
      render(<ChatComposerNew onSend={vi.fn()} onGenerateImage={vi.fn()} />);

      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));

      expandPlusMenuMore();
      const row = screen.getByText('Create image').closest('button')!;
      expect(row).not.toHaveTextContent(/limited|upgrade/i);
      fireEvent.click(row);
      fireEvent.click(screen.getByRole('button', { name: /select image model/i }));
      expect(screen.getByRole('button', { name: IMAGE_MODELS[0]!.label })).toBeInTheDocument();
    });
  });

  describe('editing an attached image from the composer', () => {
    const openAiModel = IMAGE_MODELS.find((model) => model.provider === 'openai');

    function admissionWith(supportsEdit: boolean) {
      chatComposerMocks.mediaAvailability.admissionFor.mockImplementation((modelId: string) => ({
        model_id: modelId,
        name: modelId,
        kind: 'image',
        provider: 'fixture',
        state: 'enabled',
        supports_edit: supportsEdit,
      }));
    }

    function pngFile(name: string): File {
      return onePixelPng(name);
    }

    async function enterImageMode(): Promise<void> {
      fireEvent.click(screen.getByRole('button', { name: /add attachments and tools/i }));
      expandPlusMenuMore();
      fireEvent.click(screen.getByText('Create image'));
      await waitFor(() =>
        expect(screen.getByLabelText(/exit image generation mode/i)).toBeVisible(),
      );
    }

    function attach(file: File): void {
      fireEvent.change(screen.getByLabelText('File upload'), { target: { files: [file] } });
    }

    const operationTrigger = /what to do with the attached image/i;

    it('keeps the image attached instead of refusing it', async () => {
      admissionWith(true);
      render(<ChatComposerNew onSend={vi.fn()} onGenerateImage={vi.fn()} />);
      await enterImageMode();

      attach(pngFile('portrait.png'));

      await waitFor(() =>
        expect(screen.getByRole('button', { name: operationTrigger })).toBeVisible(),
      );
      expect(screen.queryByTestId('media-attachment-conflict')).toBeNull();
    });

    it('sends the attached image as an edit the media route already serves', async () => {
      admissionWith(true);
      const onGenerateImage = vi.fn();
      render(<ChatComposerNew onSend={vi.fn()} onGenerateImage={onGenerateImage} />);
      await enterImageMode();
      attach(pngFile('portrait.png'));
      await waitFor(() =>
        expect(screen.getByRole('button', { name: operationTrigger })).toBeVisible(),
      );

      const textarea = screen.getByRole('textbox', { name: /message input/i });
      await userEvent.type(textarea, 'put it on a beach');
      fireEvent.keyDown(textarea, { key: 'Enter' });

      await waitFor(() => expect(onGenerateImage).toHaveBeenCalled());
      const [prompt, options] = onGenerateImage.mock.calls[0] as [
        string,
        { edit?: { operation: string; sourceImage: Blob } },
      ];
      expect(prompt).toBe('put it on a beach');
      expect(options.edit?.operation).toBe('edit');
      // The file itself travels to the request builder, which uploads it when
      // it is too large to send inline; it is no longer read into base64 here.
      expect(options.edit?.sourceImage).toBeInstanceOf(File);
      expect((options.edit?.sourceImage as File).name).toBe('portrait.png');
    });

    it('offers the mask edit only once a second image is attached', async () => {
      admissionWith(true);
      render(<ChatComposerNew onSend={vi.fn()} onGenerateImage={vi.fn()} />);
      await enterImageMode();
      attach(pngFile('portrait.png'));
      await waitFor(() =>
        expect(screen.getByRole('button', { name: operationTrigger })).toBeVisible(),
      );

      fireEvent.click(screen.getByRole('button', { name: operationTrigger }));
      expect(screen.getByText('Variation')).toBeVisible();
      expect(screen.queryByText('Mask edit')).toBeNull();

      attach(pngFile('mask.png'));
      await waitFor(() => expect(screen.getByText('Mask edit')).toBeVisible());
    });

    it('refuses the send when the chosen image model reports no edit support', async () => {
      admissionWith(false);
      const onGenerateImage = vi.fn();
      render(<ChatComposerNew onSend={vi.fn()} onGenerateImage={onGenerateImage} />);
      await enterImageMode();
      if (openAiModel) {
        fireEvent.click(screen.getByRole('button', { name: /select image model/i }));
        fireEvent.click(screen.getByRole('button', { name: openAiModel.label }));
      }
      attach(pngFile('portrait.png'));

      const textarea = screen.getByRole('textbox', { name: /message input/i });
      await userEvent.type(textarea, 'put it on a beach');
      fireEvent.keyDown(textarea, { key: 'Enter' });

      await waitFor(() =>
        expect(screen.getByText(/cannot edit an attached picture/i)).toBeVisible(),
      );
      expect(onGenerateImage).not.toHaveBeenCalled();
    });

    function admissionEditableOnly(editableId: string) {
      chatComposerMocks.mediaAvailability.admissionFor.mockImplementation((modelId: string) => ({
        model_id: modelId,
        name: modelId,
        kind: 'image',
        provider: 'fixture',
        state: 'enabled',
        supports_edit: modelId === editableId,
      }));
    }

    it('offers the model that can edit when the chosen one cannot, and holds the send until then', async () => {
      const googleModel = IMAGE_MODELS.find((model) => model.provider === 'google');
      expect(openAiModel).toBeDefined();
      expect(googleModel).toBeDefined();
      admissionEditableOnly(openAiModel!.id);
      render(<ChatComposerNew onSend={vi.fn()} onGenerateImage={vi.fn()} />);
      await enterImageMode();
      fireEvent.click(screen.getByRole('button', { name: /select image model/i }));
      fireEvent.click(screen.getByRole('button', { name: googleModel!.label }));
      attach(pngFile('portrait.png'));

      const conflict = await screen.findByTestId('image-edit-conflict');
      expect(conflict).toHaveTextContent(`${googleModel!.label} cannot edit an attached image.`);
      await userEvent.type(
        screen.getByRole('textbox', { name: /message input/i }),
        'put it on a beach',
      );
      expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled();

      fireEvent.click(within(conflict).getByRole('button', { name: `Use ${openAiModel!.label}` }));

      await waitFor(() => expect(screen.queryByTestId('image-edit-conflict')).toBeNull());
      expect(screen.getByRole('button', { name: operationTrigger })).toBeVisible();
    });

    it('offers only removing the image when no available model can edit', async () => {
      admissionWith(false);
      render(<ChatComposerNew onSend={vi.fn()} onGenerateImage={vi.fn()} />);
      await enterImageMode();
      attach(pngFile('portrait.png'));

      const conflict = await screen.findByTestId('image-edit-conflict');
      expect(within(conflict).queryByRole('button', { name: /^Use / })).toBeNull();

      fireEvent.click(within(conflict).getByRole('button', { name: 'Remove attachment' }));

      await waitFor(() => expect(screen.queryByTestId('image-edit-conflict')).toBeNull());
    });

    it('starts a remix on a model that can edit when the original one cannot', async () => {
      const googleModel = IMAGE_MODELS.find((model) => model.provider === 'google');
      expect(openAiModel).toBeDefined();
      expect(googleModel).toBeDefined();
      admissionEditableOnly(openAiModel!.id);
      useChatStore.getState().setComposerToggles(
        {
          imageMode: true,
          pendingImageSettings: { modelId: googleModel!.id, aspectRatio: null },
        },
        PENDING_CONVERSATION_KEY,
      );
      render(<ChatComposerNew onSend={vi.fn()} onGenerateImage={vi.fn()} />);

      await waitFor(() =>
        expect(screen.getByRole('button', { name: /select image model/i })).toHaveTextContent(
          openAiModel!.label,
        ),
      );
    });
  });
});

type ReadonlyIdentityModule = typeof import('@/lib/identity/useSessionSnapshot');

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => {
  const lifetime = { isCurrent: () => true };
  const capture = () => lifetime;
  return {
    ...(await importOriginal<ReadonlyIdentityModule>()),
    useSessionSnapshot: () => () => null,
    useReadonlyIdentityLifetime: () => capture,
  };
});
