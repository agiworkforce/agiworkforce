import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type ScanModule3 = typeof import('@agiworkforce/ui');
type ScanModule4 = typeof import('@agiworkforce/unified-chat');
type ScanModule5 = typeof import('../../components/ConversationTitleMenu');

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
      deleteConversation: vi.fn(),
      updateConversation: vi.fn(async () => true),
      setActiveConversation: vi.fn(),
    }),
  };
});

const usageFixture = vi.hoisted(() => ({
  usage: null as Record<string, unknown> | null,
  error: null as string | null,
  buckets: [] as Record<string, unknown>[],
}));

vi.mock('@/lib/hooks/useManagedUsageSummary', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getWorstUsagePercent: () => 0,
  readManagedUsageBuckets: () => usageFixture.buckets,
  useManagedUsageSummary: () => ({ usage: usageFixture.usage, error: usageFixture.error }),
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

const composerProps = vi.hoisted(() => ({
  latest: {} as {
    prefillText?: string;
    onPrefillConsumed?: () => void;
    starterRequest?: { id: number; kind: string };
    onTypingChange?: (typing: boolean) => void;
    noticeSlot?: HTMLElement | null;
  },
}));

vi.mock('../../components/Composer/ChatComposerNew', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ChatComposerNew: (props: typeof composerProps.latest) => {
    composerProps.latest = props;
    return <div data-testid="chat-composer" />;
  },
  SEND_GUARD_BLOCKED: 'fixture-send-guard-blocked',
}));
vi.mock('../../components/messages/ChatMessageList', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ChatMessageList: () => <div data-testid="message-list" />,
}));
vi.mock('../../components/GreetingBanner/GreetingBanner', () => ({
  GreetingBanner: () => <div data-testid="greeting" />,
}));
vi.mock('../../components/HomeActiveTasks', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  HomeActiveTasks: () => <section data-testid="home-active-tasks" />,
}));
vi.mock('../../components/HomeStarters/HomeStarters', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  HomeStarters: ({
    onPrefill,
    onRequest,
    composerNoticesSettled,
    held,
  }: {
    onPrefill: (text: string) => void;
    onRequest: (kind: 'image' | 'attach') => void;
    composerNoticesSettled?: boolean;
    held?: boolean;
  }) => (
    <div
      data-testid="home-starters"
      data-notices-settled={String(composerNoticesSettled ?? true)}
      data-held={String(held ?? false)}
    >
      <button onClick={() => onPrefill('Help me write ')}>write</button>
      <button onClick={() => onRequest('image')}>image</button>
    </div>
  ),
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
    UsageWarningBanner: ({ warning }: { warning: unknown }) =>
      warning ? <div data-testid="usage-warning-banner" /> : null,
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
vi.mock('../../components/work-session/WorkSessionPanel', () => ({
  WorkSessionPanel: () => null,
}));
vi.mock('../../components/artifacts/ArtifactsPanel', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ArtifactsPanel: () => null,
}));
vi.mock('../../components/research/ResearchPanel', async (importOriginal) => ({
  ...(await importOriginal()),
  ResearchPanel: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock('@shared/components/agi/SidebarWordmark', () => ({ SidebarWordmark: () => null }));

import WebChatPage from '../WebChatPage';
import { useChatStore } from '@shared/stores/web-chat-store';

const workspaceFixture = createWebChatWorkspaceFixture();
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

function setViewport({ width, height }: { width: number; height: number }): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
}

function follows(earlier: HTMLElement, later: HTMLElement): boolean {
  return Boolean(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING);
}

describe('WebChatPage empty state on a new account', () => {
  const initialWidth = window.innerWidth;
  const initialHeight = window.innerHeight;

  beforeEach(() => {
    useChatStore.getState().reset();
    composerProps.latest = {};
    usageFixture.usage = null;
    usageFixture.error = null;
    usageFixture.buckets = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setViewport({ width: initialWidth, height: initialHeight });
  });

  async function renderAt(viewport: { width: number; height: number }) {
    setViewport(viewport);
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    await act(async () => {
      window.dispatchEvent(new Event('resize'));
    });
  }

  it('puts the starters between the greeting and the composer on a phone, so the composer stays last', async () => {
    await renderAt(PHONE);

    const greeting = await screen.findByTestId('greeting');
    const starters = await screen.findByTestId('home-starters');
    const composer = screen.getByTestId('chat-composer');
    expect(follows(greeting, starters)).toBe(true);
    expect(follows(starters, composer)).toBe(true);
  });

  it('shows unfinished work in place of the starters to somebody who already has chats', async () => {
    useChatStore.getState().setConversations([
      {
        id: '00000000-0000-4000-8000-0000000009c1',
        title: 'Morning brief',
        createdAt: '2026-12-07T00:00:00.000Z',
        updatedAt: '2026-12-07T00:00:00.000Z',
      },
    ]);
    await renderAt(DESKTOP);

    const unfinished = await screen.findByTestId('home-active-tasks');
    expect(follows(screen.getByTestId('chat-composer'), unfinished)).toBe(true);
    expect(screen.queryByTestId('home-starters')).toBeNull();
  });

  it('never shows starters and unfinished work together', async () => {
    await renderAt(DESKTOP);

    await screen.findByTestId('home-starters');
    expect(screen.queryByTestId('home-active-tasks')).toBeNull();
  });

  it('holds the phone rows until the usage read has answered, and never holds the wide ones', async () => {
    await renderAt(PHONE);
    expect((await screen.findByTestId('home-starters')).dataset['noticesSettled']).toBe('false');
    cleanup();

    usageFixture.error = 'Could not load usage';
    await renderAt(PHONE);
    expect((await screen.findByTestId('home-starters')).dataset['noticesSettled']).toBe('true');
    cleanup();

    usageFixture.error = null;
    await renderAt(DESKTOP);
    expect((await screen.findByTestId('home-starters')).dataset['noticesSettled']).toBe('true');
  });

  it('gives a notice the room above the box under the greeting, so the box never moves on a wide screen', async () => {
    await renderAt(DESKTOP);
    const composer = await screen.findByTestId('chat-composer');
    const notices = document.querySelector('.chat-notices');
    if (!notices) throw new Error('the page has no place for notices');
    expect(notices.closest('.chat-box-column')).not.toContainElement(composer);
    expect(follows(notices as HTMLElement, composer)).toBe(true);
  });

  it('keeps a notice right above the box on a phone, below the starters', async () => {
    await renderAt(PHONE);
    const composer = await screen.findByTestId('chat-composer');
    const starters = await screen.findByTestId('home-starters');
    const notices = document.querySelector<HTMLElement>('.chat-notices')!;
    expect(follows(starters, notices)).toBe(true);
    expect(follows(notices, composer)).toBe(true);
  });

  it('keeps the starters under the composer on a wide screen', async () => {
    await renderAt(DESKTOP);

    const starters = await screen.findByTestId('home-starters');
    expect(follows(screen.getByTestId('chat-composer'), starters)).toBe(true);
  });

  it('hides the starters while there is a draft and brings them back when it is cleared', async () => {
    await renderAt(PHONE);
    await screen.findByTestId('home-starters');

    await act(async () => composerProps.latest.onTypingChange?.(true));
    expect(screen.queryByTestId('home-starters')).toBeNull();

    await act(async () => composerProps.latest.onTypingChange?.(false));
    expect(screen.getByTestId('home-starters')).toBeInTheDocument();
  });

  it('keeps the place of the pills under a draft, so the first letter does not move the composer', async () => {
    await renderAt(DESKTOP);
    expect((await screen.findByTestId('home-starters')).dataset['held']).toBe('false');

    await act(async () => composerProps.latest.onTypingChange?.(true));
    expect(screen.getByTestId('home-starters').dataset['held']).toBe('true');
  });

  const usageRunsLow = () => {
    usageFixture.usage = {};
    usageFixture.buckets = [
      { bucket: 'session', percentRemaining: 5, percentUsed: 95, resetAt: null },
    ];
  };

  it.each([
    ['a wide screen', DESKTOP],
    ['a phone', PHONE],
  ])('shows the usage line above the composer on %s', async (_name, viewport) => {
    usageRunsLow();
    await renderAt(viewport);
    const composer = await screen.findByTestId('chat-composer');
    const line = screen.getByTestId('usage-warning-banner');
    expect(follows(line, composer)).toBe(true);

    await act(async () => composerProps.latest.onTypingChange?.(true));
    expect(follows(screen.getByTestId('usage-warning-banner'), composer)).toBe(true);
  });

  it.each([
    ['a wide screen', DESKTOP],
    ['a phone', PHONE],
  ])(
    'gives a usage line that arrives the room of the greeting on %s, so the composer stays still',
    async (_name, viewport) => {
      await renderAt(viewport);
      const composer = await screen.findByTestId('chat-composer');
      const area = screen.getByTestId('start-above-box');
      expect(area).toContainElement(screen.getByTestId('greeting'));
      expect(area).not.toContainElement(composer);
      expect(screen.queryByTestId('usage-warning-banner')).toBeNull();

      await act(async () => composerProps.latest.onTypingChange?.(true));
      usageRunsLow();
      await act(async () => useChatStore.getState().setComposerToggles({}, null));

      const line = screen.getByTestId('usage-warning-banner');
      expect(area).toContainElement(line);
      expect(follows(screen.getByTestId('greeting'), line)).toBe(true);
      expect(follows(line, composer)).toBe(true);
      expect(screen.getByTestId('chat-composer')).toBe(composer);
    },
  );

  it('hands the composer a place above the box for the notice about a used-up limit', async () => {
    await renderAt(DESKTOP);
    const composer = await screen.findByTestId('chat-composer');
    const slot = composerProps.latest.noticeSlot;
    expect(slot).toBeInstanceOf(HTMLElement);
    expect(follows(slot!, composer)).toBe(true);
    expect(screen.getByTestId('start-above-box')).toContainElement(slot!);
  });

  it('hides the starters while a past task is loaded to run again', async () => {
    useChatStore
      .getState()
      .setComposerToggles(
        { taskRerun: { constraints: '', deliverable: '', excludedTools: [] } },
        null,
      );
    await renderAt(DESKTOP);

    await screen.findByTestId('chat-composer');
    expect(screen.queryByTestId('home-starters')).toBeNull();
  });

  it('hands a starter prompt to the composer as a fresh prefill each time, and a request with a new id each time', async () => {
    await renderAt(DESKTOP);
    const starters = await screen.findByTestId('home-starters');

    fireEvent.click(within(starters).getByText('write'));
    expect(composerProps.latest.prefillText).toBe('Help me write ');
    await act(async () => composerProps.latest.onPrefillConsumed?.());
    expect(composerProps.latest.prefillText).toBeUndefined();
    fireEvent.click(within(starters).getByText('write'));
    expect(composerProps.latest.prefillText).toBe('Help me write ');

    expect(composerProps.latest.starterRequest).toBeUndefined();
    fireEvent.click(within(starters).getByText('image'));
    expect(composerProps.latest.starterRequest).toEqual({ id: 1, kind: 'image' });
    fireEvent.click(within(starters).getByText('image'));
    expect(composerProps.latest.starterRequest).toEqual({ id: 2, kind: 'image' });
  });
});
