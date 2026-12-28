import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type SessionSnapshotModule = typeof import('@/lib/identity/useSessionSnapshot');
type ScanModule0 = typeof import('@/features/projects');
type ArtifactIndexModule = typeof import('@/features/chat/hooks/use-artifact-index');

const push = vi.fn();
const router = { push };
const schedulePageProps = vi.fn();
const composerProps = vi.fn();
const billing = vi.hoisted(() => ({
  state: {
    subscription: { tier: 'enterprise' },
    isLoading: false,
    initialized: true,
  },
}));
const projectFixture = {
  id: 'project-1',
  name: 'Marketing launch',
  createdAt: '2026-07-01T00:00:00.000Z',
  updatedAt: '2026-07-01T00:00:00.000Z',
};
const projectApi = vi.hoisted(() => ({
  getProject: vi.fn(),
  updateProject: vi.fn().mockResolvedValue(undefined),
  deleteProject: vi.fn(),
  duplicateProject: vi.fn(),
}));
const retryProjects = vi.hoisted(() => vi.fn());
const projectsSession = vi.hoisted(() => ({
  accountId: 'user-1',
  projects: [] as Array<typeof projectFixture>,
  status: 'ready' as 'idle' | 'loading' | 'ready' | 'error' | 'signed-out',
  error: null as string | null,
  isReady: true,
  hasMore: false,
  isLoadingMore: false,
  loadMore: vi.fn(),
  retry: retryProjects,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useParams: () => ({ id: 'project-1' }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@shared/components/layout/WebAppShell', () => ({
  WebAppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/features/projects', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    useManagedCloudProjects: () => ({
      ...projectsSession,
      projects: actual.useProjectStore((state) => state.projects),
    }),
  };
});

vi.mock('@/lib/hooks/useConversations', async (importOriginal) => ({
  ...(await importOriginal()),
  useProjectConversations: () => ({
    conversations: [],
    isLoading: false,
    error: null,
    hasMore: false,
    isLoadingMore: false,
    retry: vi.fn(),
    loadMore: vi.fn(),
  }),
}));

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => ({
  ...(await importOriginal<SessionSnapshotModule>()),
  useSessionSnapshot: () => () => ({
    userId: 'user-1',
    sessionId: 'session-1',
    isCurrent: () => true,
    getToken: async () => 'token',
  }),
}));

vi.mock('@shared/lib/get-auth-token', () => ({ getAuthToken: async () => null }));

vi.mock('@/features/chat/hooks/use-artifact-index', async (importOriginal) => ({
  ...(await importOriginal<ArtifactIndexModule>()),
  useArtifactIndex: () => ({ artifacts: [], loaded: true, error: null }),
}));

vi.mock('@/features/chat/components/Composer/ChatComposerNew', () => ({
  ChatComposerNew: (props: { onUpgradeRequest?: () => void }) => {
    composerProps(props);
    return <div data-testid="project-composer-stub" />;
  },
}));

vi.mock('@/features/schedules', () => ({
  SchedulesPage: (props: {
    scope: { projectId: string; projectName: string };
    subscriptionTier: string;
  }) => {
    schedulePageProps(props);
    return (
      <div data-testid="project-schedules-section">
        Scheduled for {props.scope.projectName} ({props.scope.projectId})
      </div>
    );
  },
  SchedulesEntitlementLoading: () => <div role="status" aria-label="Loading schedule access" />,
}));

vi.mock('@/shared/stores/web-auth-store', () => ({
  useBillingStore: (selector: (state: typeof billing.state) => unknown) => selector(billing.state),
}));

vi.mock('@/features/projects/components/ProjectMemoryPanel', () => ({
  ProjectMemoryPanel: () => null,
}));
vi.mock('@/features/projects/components/KnowledgeFilesPanel', () => ({
  KnowledgeFilesPanel: () => null,
}));
vi.mock('@/features/projects/components/ProjectDefaultModelField', () => ({
  ProjectDefaultModelField: () => null,
}));
vi.mock('@/features/projects/components/ProjectChatDefaultsField', () => ({
  ProjectChatDefaultsField: () => null,
}));

vi.mock('@/features/projects/services/managed-cloud-projects', () => ({
  webManagedCloudProjects: projectApi,
}));

import ProjectDetailPage from './page';
import { useChatProjectStore } from '@agiworkforce/unified-chat';
import { onAppCommand, PLANS_PAGE_PATH, upgradeCommandDetailFrom } from '@shared/lib/app-commands';
import { PENDING_CONVERSATION_KEY, useChatStore } from '@shared/stores/web-chat-store';
import { useStyleStore } from '@features/chat/stores/style-store';
import { useThinkingStore } from '@shared/stores/thinking-store';
import { tabClass } from '@agiworkforce/ui';
import { useLocalModelSelection } from '@/features/desktop-host';
import type { ResolveChatAttachmentStaging } from '@/features/chat/hooks/use-staged-chat-attachments';

type LocalModelState = ReturnType<typeof useLocalModelSelection.getState>;

beforeEach(() => {
  projectsSession.accountId = 'user-1';
  projectsSession.status = 'ready';
  projectsSession.error = null;
  projectsSession.isReady = true;
  projectsSession.hasMore = false;
  projectsSession.isLoadingMore = false;
  projectApi.getProject.mockReset();
  projectApi.updateProject.mockClear();
  projectApi.deleteProject.mockClear();
  retryProjects.mockClear();
  billing.state = {
    subscription: { tier: 'enterprise' },
    isLoading: false,
    initialized: true,
  };
  schedulePageProps.mockClear();
  composerProps.mockClear();
  push.mockClear();
  useChatProjectStore.setState({ projects: [projectFixture], activeProjectId: null });
});

describe('project detail hydration', () => {
  it('resolves a project omitted from the first list page before presenting not found', async () => {
    useChatProjectStore.setState({ projects: [], activeProjectId: null });
    projectApi.getProject.mockResolvedValue(projectFixture);
    render(<ProjectDetailPage />);

    expect(screen.getByRole('status', { name: 'Loading project' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Project not found' })).toBeNull();
    expect(await screen.findByRole('heading', { name: 'Marketing launch' })).toBeInTheDocument();
    expect(projectApi.getProject).toHaveBeenCalledWith('project-1');
  });

  it('presents not found only after the project detail endpoint confirms it', async () => {
    useChatProjectStore.setState({ projects: [], activeProjectId: null });
    projectApi.getProject.mockRejectedValue({ status: 404 });
    render(<ProjectDetailPage />);

    expect(screen.getByRole('status', { name: 'Loading project' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Project not found' })).toBeInTheDocument();
  });

  it('retries a failed project detail lookup without exposing the raw error', async () => {
    const user = userEvent.setup();
    useChatProjectStore.setState({ projects: [], activeProjectId: null });
    projectApi.getProject
      .mockRejectedValueOnce(new Error('connect ECONNRESET db.internal.example'))
      .mockResolvedValueOnce(projectFixture);
    render(<ProjectDetailPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Project could not be loaded.');
    expect(screen.queryByText(/ECONNRESET|internal\.example/)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('heading', { name: 'Marketing launch' })).toBeInTheDocument();
    expect(projectApi.getProject).toHaveBeenCalledTimes(2);
  });
});

describe('a project whose name is one long word', () => {
  const longName = 'a'.repeat(200);

  afterEach(() => vi.unstubAllGlobals());

  it('breaks the name where the page ends, in the title and in the empty lists', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ runs: [] })),
    );
    useChatProjectStore.setState({
      projects: [{ ...projectFixture, name: longName }],
      activeProjectId: null,
    });
    const user = userEvent.setup();
    render(<ProjectDetailPage />);

    expect(screen.getByRole('heading', { name: longName })).toHaveClass(
      'max-w-full',
      'wrap-break-word',
    );
    expect(screen.getByText(`Chats in ${longName} will live here.`)).toHaveStyle({
      overflowWrap: 'break-word',
    });
    await user.click(screen.getByTestId('project-detail-tab-artifacts'));
    expect(await screen.findByText(/^Documents, diagrams and code that chats in a/)).toHaveStyle({
      overflowWrap: 'break-word',
    });
    await user.click(screen.getByTestId('project-detail-tab-work'));
    expect(await screen.findByText(/^Tasks in a/)).toHaveStyle({ overflowWrap: 'break-word' });
  });
});

describe('project detail page scheduled tab', () => {
  it('opens a project-scoped schedules section preselected to this project', async () => {
    const user = userEvent.setup();
    render(<ProjectDetailPage />);

    await user.click(screen.getByTestId('project-detail-tab-scheduled'));

    const section = await screen.findByTestId('project-schedules-section');
    expect(section).toHaveTextContent('Scheduled for Marketing launch (project-1)');
    expect(schedulePageProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ subscriptionTier: 'enterprise' }),
    );
  });

  it('waits for billing hydration before rendering project schedule entitlements', async () => {
    billing.state = {
      subscription: { tier: 'enterprise' },
      isLoading: true,
      initialized: false,
    };
    const user = userEvent.setup();
    render(<ProjectDetailPage />);

    await user.click(screen.getByTestId('project-detail-tab-scheduled'));

    expect(screen.getByRole('status', { name: 'Loading schedule access' })).toBeInTheDocument();
    expect(screen.queryByTestId('project-schedules-section')).toBeNull();
    expect(schedulePageProps).not.toHaveBeenCalled();
  });
});

describe('project detail composer upgrade entry', () => {
  function latestUpgradeRequest(): () => void {
    const props = composerProps.mock.lastCall?.[0] as { onUpgradeRequest?: () => void };
    if (!props?.onUpgradeRequest) throw new Error('the project composer has no upgrade entry');
    return props.onUpgradeRequest;
  }

  it('opens the in-app plan dialog from the project composer', () => {
    const openDialog = vi.fn();
    const stopListening = onAppCommand('open-upgrade', openDialog);
    try {
      render(<ProjectDetailPage />);
      latestUpgradeRequest()();
    } finally {
      stopListening();
    }

    expect(openDialog).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it('carries the reason a project surface gives to the plan dialog', () => {
    const openDialog = vi.fn();
    const stopListening = onAppCommand('open-upgrade', openDialog);
    try {
      render(<ProjectDetailPage />);
      (latestUpgradeRequest() as (tier: 'premium' | null, context: { reason: string }) => void)(
        'premium',
        {
          reason: 'Work handles long tasks.',
        },
      );
    } finally {
      stopListening();
    }

    expect(openDialog).toHaveBeenCalledTimes(1);
    expect(upgradeCommandDetailFrom(openDialog.mock.calls[0]?.[0])).toEqual({
      reason: 'Work handles long tasks.',
      targetTier: 'premium',
    });
    expect(push).not.toHaveBeenCalled();
  });

  it('opens with no reason from a bare request', () => {
    const openDialog = vi.fn();
    const stopListening = onAppCommand('open-upgrade', openDialog);
    try {
      render(<ProjectDetailPage />);
      latestUpgradeRequest()();
    } finally {
      stopListening();
    }

    expect(openDialog).toHaveBeenCalledWith();
  });

  it('falls back to the plans page where no plan dialog is listening', () => {
    render(<ProjectDetailPage />);
    latestUpgradeRequest()();

    expect(push).toHaveBeenCalledWith(PLANS_PAGE_PATH);
  });

  it('keeps the same upgrade entry across renders so the composer stays memoised', async () => {
    const user = userEvent.setup();
    render(<ProjectDetailPage />);
    await user.click(screen.getByTestId('project-detail-tab-scheduled'));

    const entries = new Set(
      composerProps.mock.calls.map(
        ([props]) => (props as { onUpgradeRequest?: () => void }).onUpgradeRequest,
      ),
    );
    expect(composerProps.mock.calls.length).toBeGreaterThan(1);
    expect(entries.size).toBe(1);
  });
});

describe('project detail composer mode (WEB-PROJECT-COMPOSER-MODE-CARRYOVER-01)', () => {
  type ScopedComposerProps = {
    resolveAttachmentStaging?: ResolveChatAttachmentStaging;
    toggleScope?: string;
    onSend: (content: string, attachments?: File[], skillId?: string, meta?: unknown) => unknown;
  };
  function latestComposer(): ScopedComposerProps {
    const props = composerProps.mock.lastCall?.[0] as ScopedComposerProps | undefined;
    if (!props) throw new Error('the project composer did not render');
    return props;
  }

  beforeEach(() => {
    useChatStore.setState({ composerTogglesByConversation: {} });
    window.sessionStorage.clear();
  });

  it('gives the project composer choices of its own, apart from the home composer', () => {
    useChatStore.getState().setComposerToggles({ researchEnabled: true }, null);
    render(<ProjectDetailPage />);

    const scope = latestComposer().toggleScope;
    expect(scope).toBeTruthy();
    expect(useChatStore.getState().getComposerToggles(scope).researchEnabled).toBe(false);
  });

  it('sends a file as soon as it is attached, as a chat does, and none for a local model', () => {
    const select = (selected: LocalModelState['selected']) =>
      act(() => useLocalModelSelection.setState({ selected }));
    render(<ProjectDetailPage />);
    expect(latestComposer().resolveAttachmentStaging?.()).toMatchObject({
      context: { temporary: false },
      authority: { session: { userId: 'user-1' } },
    });

    select({ id: 'local-model', name: 'Local model' } as LocalModelState['selected']);
    try {
      expect(latestComposer().resolveAttachmentStaging?.()).toBeNull();
    } finally {
      select(null);
    }
  });

  it('leaves Council off in the new chat, because it was armed for this one send', () => {
    render(<ProjectDetailPage />);
    const { toggleScope, onSend } = latestComposer();
    useChatStore.getState().setComposerToggles({ councilEnabled: true }, toggleScope);
    onSend('merge the ledgers?', undefined, undefined, {
      workMode: 'auto',
      projectId: projectFixture.id,
      council: { config: null },
    });
    expect(useChatStore.getState().getComposerToggles(null).councilEnabled).toBe(false);
  });

  it("hands the tools chosen here to the new chat, but not this send's own skill or research", () => {
    useChatStore.getState().setComposerToggles({ codeExecutionEnabled: false }, null);
    render(<ProjectDetailPage />);
    const { toggleScope, onSend } = latestComposer();
    useChatStore.getState().setComposerToggles(
      {
        codeExecutionEnabled: true,
        selectedSkillName: 'fixture-skill',
        researchEnabled: true,
      },
      toggleScope,
    );

    onSend('plan the launch', undefined, undefined, {
      workMode: 'auto',
      projectId: projectFixture.id,
    });

    const handed = useChatStore.getState().getComposerToggles(null);
    expect(handed.codeExecutionEnabled).toBe(true);
    expect(handed.selectedSkillName).toBeNull();
    expect(handed.researchEnabled).toBe(false);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("starts the project composer from the project's chat defaults", () => {
    useChatProjectStore.setState({
      projects: [{ ...projectFixture, chatDefaults: { codeExecution: true, research: true } }],
      activeProjectId: null,
    });
    render(<ProjectDetailPage />);

    const scoped = useChatStore.getState().getComposerToggles(latestComposer().toggleScope);
    expect(scoped.codeExecutionEnabled).toBe(true);
    expect(scoped.researchEnabled).toBe(true);
    expect(useChatStore.getState().getComposerToggles(null).codeExecutionEnabled).not.toBe(true);
  });

  it('hands Memory, connectors, style and thinking chosen here to the new chat, and drops the home ones', () => {
    useChatStore.setState({
      disabledConnectorIdsByConversation: { [PENDING_CONVERSATION_KEY]: ['home-off'] },
      memoryDisabledByConversation: {},
    });
    useThinkingStore.setState((state) => {
      state.byConversation[PENDING_CONVERSATION_KEY] = { enabled: true, effort: null };
    });
    render(<ProjectDetailPage />);
    const { toggleScope, onSend } = latestComposer();
    if (!toggleScope) throw new Error('the project composer has no scope');
    useChatStore.getState().setMemoryEnabled(false, toggleScope);
    useChatStore.getState().setConnectorEnabled('project-off', false, toggleScope);
    useStyleStore.setState((state) => ({
      selectionsByConversation: {
        ...state.selectionsByConversation,
        [toggleScope]: { style: 'concise', length: 'standard', activeCustomStyleId: null },
      },
    }));

    onSend('plan the launch', undefined, undefined, {
      workMode: 'auto',
      projectId: projectFixture.id,
    });

    const chat = useChatStore.getState();
    expect(chat.memoryDisabledByConversation[PENDING_CONVERSATION_KEY]).toBe(true);
    expect(chat.disabledConnectorIdsByConversation[PENDING_CONVERSATION_KEY]).toEqual([
      'project-off',
    ]);
    expect(useStyleStore.getState().selectionsByConversation[PENDING_CONVERSATION_KEY]?.style).toBe(
      'concise',
    );
    expect(useThinkingStore.getState().byConversation[PENDING_CONVERSATION_KEY]).toBeUndefined();
    expect(chat.memoryDisabledByConversation[toggleScope]).toBe(true);
  });

  it('gives the home composer its own choices back when the person goes back before the chat starts', () => {
    useChatStore.getState().setComposerToggles({ webSearchEnabled: false }, null);
    useChatStore.setState({
      disabledConnectorIdsByConversation: { [PENDING_CONVERSATION_KEY]: ['home-off'] },
      memoryDisabledByConversation: {},
    });
    const first = render(<ProjectDetailPage />);
    const { toggleScope, onSend } = latestComposer();
    if (!toggleScope) throw new Error('the project composer has no scope');
    useChatStore.getState().setComposerToggles({ codeExecutionEnabled: true }, toggleScope);
    useChatStore.getState().setMemoryEnabled(false, toggleScope);
    onSend('plan the launch', undefined, undefined, {
      workMode: 'auto',
      projectId: projectFixture.id,
    });
    expect(useChatStore.getState().memoryDisabledByConversation[PENDING_CONVERSATION_KEY]).toBe(
      true,
    );
    first.unmount();

    render(<ProjectDetailPage />);

    const chat = useChatStore.getState();
    expect(chat.getComposerToggles(null).codeExecutionEnabled).not.toBe(true);
    expect(chat.getComposerToggles(null).webSearchEnabled).toBe(false);
    expect(chat.memoryDisabledByConversation[PENDING_CONVERSATION_KEY]).toBeUndefined();
    expect(chat.disabledConnectorIdsByConversation[PENDING_CONVERSATION_KEY]).toEqual(['home-off']);
  });

  it('leaves the choices alone once the new chat took them', () => {
    const first = render(<ProjectDetailPage />);
    const { toggleScope, onSend } = latestComposer();
    if (!toggleScope) throw new Error('the project composer has no scope');
    useChatStore.getState().setMemoryEnabled(false, toggleScope);
    onSend('plan the launch', undefined, undefined, {
      workMode: 'auto',
      projectId: projectFixture.id,
    });
    useChatStore.getState().adoptPendingComposerToggles('conversation-1');
    first.unmount();

    render(<ProjectDetailPage />);

    expect(useChatStore.getState().memoryDisabledByConversation['conversation-1']).toBe(true);
    expect(
      useChatStore.getState().memoryDisabledByConversation[PENDING_CONVERSATION_KEY],
    ).toBeUndefined();
  });
});

describe('project detail page header', () => {
  it('keeps the folder glyph and title without a provenance chip cluster', () => {
    render(<ProjectDetailPage />);

    expect(screen.getByRole('heading', { name: 'Marketing launch' })).toBeInTheDocument();
    expect(screen.queryByTestId('project-header-imported-from')).toBeNull();
    expect(screen.queryByTestId('project-header-privacy-chip')).toBeNull();
    expect(screen.queryByTestId('project-header-provider-chip')).toBeNull();
    expect(screen.queryByTestId('project-header-surface-chips')).toBeNull();
  });

  it('marks the chosen tab with the grey fill every row of tabs has', async () => {
    const user = userEvent.setup();
    render(<ProjectDetailPage />);

    const chatsTab = screen.getByTestId('project-detail-tab-chats');
    expect(chatsTab).toHaveClass(...tabClass(true).split(' '));

    await user.click(screen.getByTestId('project-detail-tab-scheduled'));
    expect(screen.getByTestId('project-detail-tab-scheduled')).toHaveClass(
      ...tabClass(true).split(' '),
    );
    expect(chatsTab).toHaveClass(...tabClass(false).split(' '));
  });

  it('moves between the tabs with the arrow keys, Home and End, and is one stop for Tab', async () => {
    const user = userEvent.setup();
    render(<ProjectDetailPage />);
    const tab = (id: string) => screen.getByTestId(`project-detail-tab-${id}`);
    const stops = () => screen.getAllByRole('tab').filter((stop) => stop.tabIndex === 0);

    tab('chats').focus();
    for (const [key, opened] of [
      ['{End}', 'scheduled'],
      ['{ArrowRight}', 'chats'],
      ['{ArrowLeft}', 'scheduled'],
      ['{ArrowLeft}', 'sources'],
      ['{Home}', 'chats'],
    ] as const) {
      await user.keyboard(key);
      expect(tab(opened)).toHaveFocus();
      expect(tab(opened)).toHaveAttribute('aria-selected', 'true');
      expect(stops()).toEqual([tab(opened)]);
    }
  });
});

describe('project detail page icon and colour picker', () => {
  it('opens the picker from the title, colour first, then a line-icon grid of at least 24', async () => {
    const user = userEvent.setup();
    render(<ProjectDetailPage />);

    await user.click(screen.getByTestId('project-appearance-trigger'));

    const picker = await screen.findByTestId('project-appearance-picker');
    const colourList = within(picker).getByRole('listbox', { name: 'Project colour' });
    const iconList = within(picker).getByRole('listbox', { name: 'Project icon' });
    expect(
      colourList.compareDocumentPosition(iconList) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(colourList).getAllByRole('option').length).toBe(6);
    expect(within(picker).getByLabelText('Custom colour')).toBeInTheDocument();
    expect(within(iconList).getAllByRole('option').length).toBeGreaterThanOrEqual(24);
    expect(within(iconList).getByRole('option', { name: 'Folder' })).toBeInTheDocument();
  });

  it('has no uppercase-tracked section labels', async () => {
    const user = userEvent.setup();
    render(<ProjectDetailPage />);

    await user.click(screen.getByTestId('project-appearance-trigger'));
    const picker = await screen.findByTestId('project-appearance-picker');

    expect(within(picker).getByText('Colour')).toBeInTheDocument();
    expect(within(picker).getByText('Icon')).toBeInTheDocument();
    expect(within(picker).queryByText('COLOUR')).toBeNull();
    expect(within(picker).queryByText('ICON')).toBeNull();
  });

  it('persists the chosen icon and keeps the picker open for further choices', async () => {
    const user = userEvent.setup();
    render(<ProjectDetailPage />);

    await user.click(screen.getByTestId('project-appearance-trigger'));
    const picker = await screen.findByTestId('project-appearance-picker');
    await user.click(within(picker).getByRole('option', { name: 'Terminal' }));

    await waitFor(() =>
      expect(projectApi.updateProject).toHaveBeenCalledWith('project-1', {
        iconEmoji: 'terminal',
      }),
    );
    expect(screen.getByTestId('project-appearance-picker')).toBeInTheDocument();
  });

  it('persists the chosen colour', async () => {
    const user = userEvent.setup();
    render(<ProjectDetailPage />);

    await user.click(screen.getByTestId('project-appearance-trigger'));
    const picker = await screen.findByTestId('project-appearance-picker');
    await user.click(within(picker).getByRole('option', { name: 'Sky' }));

    await waitFor(() =>
      expect(projectApi.updateProject).toHaveBeenCalledWith('project-1', { accentColor: 'sky' }),
    );
  });

  it('puts an icon that could not be saved back without a new time', async () => {
    projectApi.updateProject.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = userEvent.setup();
    render(<ProjectDetailPage />);

    await user.click(screen.getByTestId('project-appearance-trigger'));
    const picker = await screen.findByTestId('project-appearance-picker');
    await user.click(within(picker).getByRole('option', { name: 'Terminal' }));

    const stored = () => useChatProjectStore.getState().projects[0];
    await waitFor(() => expect(projectApi.updateProject).toHaveBeenCalled());
    await waitFor(() => expect(stored()?.iconEmoji).not.toBe('terminal'));
    expect(stored()?.updatedAt).toBe(projectFixture.updatedAt);
  });

  it('closes via the Close row and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    render(<ProjectDetailPage />);

    const trigger = screen.getByTestId('project-appearance-trigger');
    await user.click(trigger);
    await screen.findByTestId('project-appearance-picker');

    await user.click(screen.getByTestId('project-appearance-close'));
    expect(screen.queryByTestId('project-appearance-picker')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    render(<ProjectDetailPage />);

    const trigger = screen.getByTestId('project-appearance-trigger');
    await user.click(trigger);
    await screen.findByTestId('project-appearance-picker');

    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('project-appearance-picker')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe('project pin', () => {
  const pinProject = async () => {
    const user = userEvent.setup();
    await user.click(screen.getByTestId('project-detail-menu-btn'));
    await user.click(screen.getByTestId('project-detail-menu-pin'));
  };

  it('saves the pin to the account, not only to this page', async () => {
    render(<ProjectDetailPage />);
    await pinProject();

    expect(projectApi.updateProject).toHaveBeenCalledWith('project-1', { starred: true });
    expect(useChatProjectStore.getState().projects[0]?.starred).toBe(true);
  });

  it('takes the pin back when it could not be saved', async () => {
    projectApi.updateProject.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(<ProjectDetailPage />);
    await pinProject();

    await waitFor(() => expect(useChatProjectStore.getState().projects[0]?.starred).toBe(false));
    expect(useChatProjectStore.getState().projects[0]?.updatedAt).toBe(projectFixture.updatedAt);
  });
});

describe('duplicating a project from its settings', () => {
  it('adds the copy to the list and keeps the unsaved edits on screen', async () => {
    projectApi.duplicateProject.mockResolvedValueOnce({
      project: { ...projectFixture, id: 'project-2', name: 'Marketing launch (copy)' },
      copiedKnowledgeFiles: 0,
    });
    const user = userEvent.setup();
    render(<ProjectDetailPage />);
    await user.click(screen.getByTestId('project-detail-menu-btn'));
    await user.click(screen.getByTestId('project-detail-menu-settings'));
    const name = await screen.findByLabelText('Project name');
    await user.clear(name);
    await user.type(name, 'Unsaved name');

    await user.click(screen.getByRole('button', { name: 'Duplicate' }));

    await waitFor(() =>
      expect(useChatProjectStore.getState().projects.map((project) => project.id)).toEqual([
        'project-1',
        'project-2',
      ]),
    );
    expect(retryProjects).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Project name')).toHaveValue('Unsaved name');
  });
});
