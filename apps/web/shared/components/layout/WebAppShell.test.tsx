import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { emitAppCommand } from '@shared/lib/app-commands';
import { COMPOSER_AUTOFOCUS_MEDIA_QUERY, takeTypedAhead } from '@shared/lib/typed-ahead';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUIStore } from '@shared/stores/layout-store';
import {
  conversationDeleteConfirm,
  sessionRowActionFailureMessage,
} from './sidebar-session-actions';
import { WebAppShell } from './WebAppShell';
import { ProductNoticeHost } from '@shared/components/ProductNoticeHost';
import { ProductNoticeStack } from '@shared/components/ProductNotice';
import { BOUNDED_WAIT_MS } from '@shared/hooks/use-bounded-wait';
import { PRODUCT_NAMES } from '@agiworkforce/types';

type KeyboardShortcutsDialogModule =
  typeof import('@/features/chat/components/dialogs/KeyboardShortcutsDialog');
type SettingsModalProviderModule =
  typeof import('@/features/settings/components/SettingsModalProvider');

type ChatsAndTasksListModule = typeof import('@/features/chat/components/ChatsAndTasksList');
type ClientModule = typeof import('@/lib/identity/client');
type UseConversationsModule = typeof import('@/lib/hooks/useConversations');
type UseManagedUsageSummaryModule = typeof import('@/lib/hooks/useManagedUsageSummary');
type AuthenticationStoreModule = typeof import('@shared/stores/authentication-store');
type ProjectsModule = typeof import('@/features/projects');

/**
 * WEB-APPSHELL-MOBILE-SIDEBAR-01, at narrow viewports the shell must not
 * keep the persistent ~260px sidebar beside the content (it reduced every
 * secondary route to a clipped strip on phones). Narrow viewports get a
 * compact header with an "Open list" control and a modal drawer;
 * desktop keeps the persistent sidebar.
 */

const routerState = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  pathname: '/chat/projects',
}));

const shellLogout = vi.hoisted(() => vi.fn());
const shellState = vi.hoisted(() => ({
  projectsStatus: 'ready' as 'loading' | 'ready',
  auth: {
    user: { id: 'user-1', name: 'Sid', email: 'sid@example.com' } as {
      id: string;
      name: string;
      email: string;
    } | null,
    isLoading: false,
    initialized: true,
  },
  billing: {
    user: null as {
      id: string;
      name?: string;
      email?: string;
      profile?: { display_name?: string | null };
    } | null,
    subscription: { tier: 'free' } as { tier: string } | null,
    isLoading: false,
    initialized: true,
    error: null as string | null,
    unauthenticated: false,
  },
  conversations: [] as Array<{
    id: string;
    title: string;
    updatedAt: string;
    isPinned?: boolean;
    isArchived?: boolean;
  }>,
  conversationsLoading: false,
  conversationsListError: null as string | null,
  fetchConversations: vi.fn(),
  // `useConversations` reports a refused mutation as `false` rather than by
  // throwing, which is what the shell has to notice.
  updateConversation: vi.fn<(id: string, updates: unknown) => Promise<boolean>>(),
  deleteConversation: vi.fn<(id: string) => Promise<boolean>>(),
  projects: [] as Array<{
    id: string;
    name: string;
    isArchived?: boolean;
    starred?: boolean;
    updatedAt?: string;
  }>,
  usage: null as { percent: number } | null,
}));

const providerState = vi.hoisted(() => ({
  user: null as {
    id: string;
    fullName: string | null;
    firstName: string | null;
    lastName: string | null;
    username: string | null;
    email: string | null;
    emails: string[];
  } | null,
}));

type UiModule = typeof import('@agiworkforce/ui');
type SurfaceStatusModule = typeof import('@/lib/surface-status');

const settingsModalState = vi.hoisted(() => ({
  openSettings: vi.fn(),
  prepareSettings: vi.fn(),
}));
const surfaceState = vi.hoisted(() => ({ desktopReleased: false }));

vi.mock('@/lib/surface-status', async (importOriginal) => {
  const actual = await importOriginal<SurfaceStatusModule>();
  return {
    ...actual,
    isReleased: (surface: Parameters<typeof actual.isReleased>[0]) =>
      surface === 'desktop' ? surfaceState.desktopReleased : actual.isReleased(surface),
    surfaceCta: (surface: Parameters<typeof actual.surfaceCta>[0]) =>
      surface === 'desktop' && surfaceState.desktopReleased
        ? actual.surfaceCta('desktop', {
            ...actual.SURFACE_STATUS,
            desktop: actual.AVAILABLE_NOW_LABEL,
          })
        : actual.surfaceCta(surface),
  };
});

vi.mock('@/features/chat/components/ChatsAndTasksList', async (importOriginal) => ({
  ...(await importOriginal<ChatsAndTasksListModule>()),
  CHATS_AND_TASKS_ROUTE: '/chat/chats',
}));
const upgradeFlowState = vi.hoisted(() => ({ openUpgradeDialog: vi.fn() }));

/** Stable stub for the shared `useConfirmAction` destructive-confirm hook. */
const confirmStub = vi.hoisted(() => ({
  confirm: vi.fn((request: { onConfirm: () => unknown }) => {
    void request.onConfirm();
  }),
  dialog: null as React.ReactNode,
}));

/**
 * The drawer has to be able to decline an Escape: a row-action menu open over
 * it takes that key for itself, and tearing the drawer down loses the user's
 * place. Which panels count as open is the Menu package's own test; what
 * belongs here is whether the shell wires the decision up and honours it.
 */
const menuEscape = vi.hoisted(() => ({
  keepOpenForMenuEscape: vi.fn<(event: { preventDefault: () => void }) => void>(),
  handler: null as ((event: { preventDefault: () => void }) => void) | null,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerState.push, replace: routerState.replace }),
  usePathname: () => routerState.pathname,
}));

vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<ClientModule>()),
  useCurrentUser: () => ({ user: providerState.user }),
  useSession: () => ({ isLoaded: true, isSignedIn: true, userId: 'user-1' }),
}));

vi.mock('@clerk/nextjs', () => ({
  useClerk: () => ({ signOut: vi.fn() }),
  // The rail asks whether the signed-in user is an admin before offering the
  // /admin destination; an ordinary user is the right default here.
  useUser: () => ({ isLoaded: true, user: { publicMetadata: {} } }),
}));

// Rendering the account menu's real contents (see the DropdownMenu mock below)
// pulls this in, and it needs a react-query provider the shell test does not
// stand up. Stubbed so the menu can be asserted on without dragging the whole
// workspace stack into a layout test.
vi.mock('@/features/workspaces/components/WorkspaceMenuItems', () => ({
  WorkspaceMenuItems: ({ onManage }: { onManage: () => void }) => (
    <button type="button" onClick={onManage}>
      Manage workspace
    </button>
  ),
}));

// The account menu's Upgrade item drives the same upgrade flow as
// WebChatPage (dialog, mid-cycle confirm, real Stripe checkout call) via
// this shared hook. Stubbed for the same reason WorkspaceMenuItems is: this
// is a layout test, not a billing-flow one.
vi.mock('@features/billing/hooks/useUpgradePlanFlow', () => ({
  useUpgradePlanFlow: () => ({
    openUpgradeDialog: upgradeFlowState.openUpgradeDialog,
    upgradeDialogs: null,
  }),
}));

// Same reasoning as the upgrade flow above, the shortcuts reference dialog
// pulls in the settings store's shortcut-preference wiring, which this
// layout test has no reason to stand up.
vi.mock('@/features/chat/components/dialogs/KeyboardShortcutsDialog', async (importOriginal) => ({
  ...(await importOriginal<KeyboardShortcutsDialogModule>()),
  KeyboardShortcutsDialog: ({ open }: { open: boolean }) =>
    open ? <div data-testid="keyboard-shortcuts-dialog" /> : null,
}));

// The overlay itself is Radix; the stub keeps the one part the shell owns,
// that dismissing it is reported back and the shell closes it.
vi.mock('@/features/chat/components/dialogs/GlobalSearchDialog', () => ({
  GlobalSearchDialog: ({
    open,
    onOpenChange,
  }: {
    open: boolean;
    onOpenChange: (next: boolean) => void;
  }) =>
    open ? (
      <div data-testid="global-search-dialog">
        <button type="button" onClick={() => onOpenChange(false)}>
          Dismiss search
        </button>
      </div>
    ) : null,
}));

vi.mock('@agiworkforce/ui', async (importOriginal) => {
  const React = await import('react');
  const actual = await importOriginal<UiModule>();
  return {
    ...actual,
    confirmNavigation: (proceed: () => void) => proceed(),
    MOBILE_NAV_DRAWER_WIDTH: 280,
    OPEN_SEARCH_SHORTCUT: { key: 'F', ctrl: true, meta: true, shift: true },
    Sidebar: (props: {
      collapsed?: boolean;
      sheet?: { open: boolean; id: string };
      isLoading?: boolean;
      isLoadingProjects?: boolean;
      error?: string | null;
      onRetryLoad?: () => void;
      onNewChat?: () => void;
      onOpenCode?: () => void;
      onOpenAllChats?: () => void;
      allChatsHref?: string;
      onOpenSearch?: () => void;
      onToggleCollapse?: () => void;
      onRename?: (id: string, title: string) => void;
      onDelete?: (id: string) => void;
      onTogglePin?: (id: string) => void;
      onArchive?: (id: string) => void;
      onMoveToProject?: (id: string, projectId: string) => void;
      onProjectRename?: (id: string) => void;
      onProjectSettings?: (id: string) => void;
      onProjectCreate?: () => void;
      showUsageWidget?: boolean;
      budgetPercent?: number;
      budgetWindowLabel?: string;
      budgetWindow?: string;
      sessions?: unknown[];
      projects?: Array<{ name: string }>;
      navItems?: Array<{ id: string }>;
      footerSlot?: React.ReactNode;
    }) =>
      props.collapsed ? (
        <div data-testid="folded-list" data-folded-list="">
          <button
            type="button"
            aria-expanded={props.sheet?.open ?? false}
            onClick={props.onToggleCollapse}
          >
            Open list
          </button>
        </div>
      ) : (
        <div
          data-testid="app-sidebar"
          data-loading={String(props.isLoading ?? false)}
          data-loading-projects={String(props.isLoadingProjects ?? false)}
          data-list-error={props.error ?? ''}
          data-sessions={String(props.sessions?.length ?? 0)}
          data-projects={String(props.projects?.length ?? 0)}
          data-project-names={(props.projects ?? []).map((project) => project.name).join(',')}
          data-nav-items={(props.navItems ?? []).map((item) => item.id).join(',')}
        >
          <button type="button" onClick={props.onNewChat}>
            New chat
          </button>
          <button type="button" onClick={props.onProjectCreate}>
            New project
          </button>
          {props.onRetryLoad && (
            <button type="button" onClick={props.onRetryLoad}>
              Retry
            </button>
          )}
          {props.onOpenCode && (
            <button type="button" onClick={props.onOpenCode}>
              Code
            </button>
          )}
          {props.onOpenAllChats && (
            <button
              type="button"
              data-href={props.allChatsHref ?? ''}
              onClick={props.onOpenAllChats}
            >
              View all chats and tasks
            </button>
          )}
          <button type="button" onClick={props.onOpenSearch}>
            Search
          </button>
          <button type="button" onClick={props.onToggleCollapse}>
            Close list
          </button>
          {/* The row menu's own entries are the sidebar package's test. What the
            shell owes each of them is an answer when the mutation is refused. */}
          <button type="button" onClick={() => props.onRename?.('c1', 'Renamed')}>
            Row rename
          </button>
          <button type="button" onClick={() => props.onTogglePin?.('c1')}>
            Row pin
          </button>
          <button type="button" onClick={() => props.onArchive?.('c1')}>
            Row archive
          </button>
          <button type="button" onClick={() => props.onMoveToProject?.('c1', 'p1')}>
            Row move
          </button>
          <button type="button" onClick={() => props.onDelete?.('c1')}>
            Row delete
          </button>
          <button type="button" onClick={() => props.onProjectRename?.('p1')}>
            Rename project
          </button>
          <button type="button" onClick={() => props.onProjectSettings?.('p1')}>
            Project settings
          </button>
          <button type="button" onClick={() => props.onProjectCreate?.()}>
            Create a project
          </button>
          <span
            data-testid="app-sidebar-usage"
            data-shown={String(props.showUsageWidget ?? false)}
            data-window={props.budgetWindowLabel ?? ''}
            data-window-bucket={props.budgetWindow ?? ''}
          >
            {props.budgetPercent ?? 0}
          </span>
          {props.footerSlot}
        </div>
      ),
    // The mobile drawer is the shared Sheet. The stub keeps the parts the shell
    // depends on - open gating, Escape, focus restoration - so the drawer
    // assertions below still exercise real behaviour rather than the stub.
    Sheet: ({
      open,
      onOpenChange,
      children,
    }: {
      open?: boolean;
      onOpenChange?: (next: boolean) => void;
      children?: React.ReactNode;
    }) => {
      React.useEffect(() => {
        if (!open) return;
        const onKeyDown = (event: KeyboardEvent) => {
          if (event.key !== 'Escape') return;
          let declined = false;
          menuEscape.handler?.({
            preventDefault: () => {
              declined = true;
            },
          });
          if (!declined) onOpenChange?.(false);
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
      }, [open, onOpenChange]);
      if (!open) return null;
      return (
        <div>
          <div data-testid="mobile-nav-backdrop" onClick={() => onOpenChange?.(false)} />
          {children}
        </div>
      );
    },
    SheetContent: ({
      children,
      onCloseAutoFocus,
      onEscapeKeyDown,
      ...rest
    }: {
      children?: React.ReactNode;
      onCloseAutoFocus?: (event: { preventDefault: () => void }) => void;
      onEscapeKeyDown?: (event: { preventDefault: () => void }) => void;
      [key: string]: unknown;
    }) => {
      menuEscape.handler = onEscapeKeyDown ?? null;
      const ref = React.useRef<HTMLDivElement>(null);
      React.useEffect(() => {
        ref.current?.focus();
        return () => onCloseAutoFocus?.({ preventDefault: () => {} });
      }, [onCloseAutoFocus]);
      const { id, className, 'data-testid': testId } = rest as Record<string, string>;
      return (
        <div
          ref={ref}
          id={id}
          className={className}
          data-testid={testId}
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
          tabIndex={-1}
        >
          {children}
        </div>
      );
    },
    SheetTitle: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    DropdownMenu: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    DropdownMenuTrigger: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    // Content and items render their children rather than returning null. The
    // stub used to swallow both, which meant nothing inside the account menu
    // could be asserted on, including whether the product offers any route to
    // its own policies. `asChild` is accepted and ignored; the child is already
    // the element we want in the tree.
    DropdownMenuContent: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    DropdownMenuItem: ({
      asChild,
      children,
      onClick,
    }: {
      asChild?: boolean;
      children?: React.ReactNode;
      onClick?: () => void;
    }) =>
      asChild ? (
        <>{children}</>
      ) : (
        <button type="button" onClick={onClick}>
          {children}
        </button>
      ),
    DropdownMenuLabel: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    DropdownMenuSeparator: () => null,
    DropdownMenuSub: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    DropdownMenuSubTrigger: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    DropdownMenuSubContent: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    // The collapsed rail's account trigger wraps itself in a Tooltip so a
    // hovered avatar-only button still names itself; passthrough fragments
    // keep that trigger and its menu in the tree without pulling in Radix.
    Tooltip: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    TooltipTrigger: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    TooltipContent: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    TooltipProvider: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    // The account menu's feedback dialog mounts closed with its trigger hidden;
    // the stub renders its content only while open so nothing leaks into the
    // menu assertions.
    Dialog: ({ open, children }: { open?: boolean; children?: React.ReactNode }) =>
      open ? <>{children}</> : null,
    DialogContent: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    DialogHeader: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    DialogTitle: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    DialogDescription: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    Button: ({
      children,
      ...rest
    }: React.ButtonHTMLAttributes<HTMLButtonElement> & { children?: React.ReactNode }) => (
      <button {...rest}>{children}</button>
    ),
    Label: ({ children, ...rest }: React.LabelHTMLAttributes<HTMLLabelElement>) => (
      <label {...rest}>{children}</label>
    ),
    // Stable identity so the shell's useCallback deps do not churn on every
    // render, matching the real hook.
    useConfirmAction: () => confirmStub,
    keepOpenForMenuEscape: menuEscape.keepOpenForMenuEscape,
    shortcutLabel: (key: string) => key,
  };
});

vi.mock('@/lib/hooks/useConversations', async (importOriginal) => ({
  ...(await importOriginal<UseConversationsModule>()),
  useConversations: () => ({
    conversations: shellState.conversations,
    deleteConversation: shellState.deleteConversation,
    updateConversation: shellState.updateConversation,
    isLoading: shellState.conversationsLoading,
    listError: shellState.conversationsListError,
    fetchConversations: shellState.fetchConversations,
  }),
}));

vi.mock('@/lib/hooks/useManagedUsageSummary', async (importOriginal) => ({
  ...(await importOriginal<UseManagedUsageSummaryModule>()),
  useManagedUsageSummary: () => ({ usage: shellState.usage }),
  getWorstUsagePercent: (usage: { percent: number } | null) => usage?.percent ?? 0,
  getWorstUsageWindow: (usage: { percent: number } | null) =>
    usage ? { bucket: 'session', percentUsed: usage.percent, resetAt: null } : null,
}));

const temporaryChatState = vi.hoisted(() => ({
  setPendingTemporaryChat: vi.fn(),
  setActiveProject: vi.fn(),
}));

vi.mock('@shared/stores/web-chat-store', () => {
  const state = {
    updateConversation: vi.fn(),
    conversations: [],
    loadingConversationIds: [],
    streamingConversationIds: [],
    workModeByConversation: {},
    messagesByConversation: {},
    setPendingTemporaryChat: temporaryChatState.setPendingTemporaryChat,
  };
  return {
    AGI_WORK_MODE: 'agiwork',
    useChatStore: Object.assign((selector: (value: typeof state) => unknown) => selector(state), {
      getState: () => state,
    }),
  };
});

vi.mock('@shared/stores/authentication-store', async (importOriginal) => ({
  ...(await importOriginal<AuthenticationStoreModule>()),
  useAuthStore: () => ({
    ...shellState.auth,
    logout: shellLogout,
  }),
}));

vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (selector: (state: typeof shellState.billing) => unknown) =>
    selector(shellState.billing),
}));

vi.mock('@/features/settings/components/SettingsModalProvider', async (importOriginal) => ({
  ...(await importOriginal<SettingsModalProviderModule>()),
  useSettingsModal: () => ({
    isOpen: false,
    openSettings: settingsModalState.openSettings,
    closeSettings: vi.fn(),
    prepareSettings: settingsModalState.prepareSettings,
  }),
}));

vi.mock('@/features/projects', async (importOriginal) => ({
  ...(await importOriginal<ProjectsModule>()),
  useManagedCloudProjects: () => ({
    projects: shellState.projects,
    status: shellState.projectsStatus,
  }),
  useProjectStore: Object.assign(
    (selector: (state: Record<string, () => void>) => unknown) =>
      selector({ toggleStar: vi.fn(), removeProject: vi.fn() }),
    { getState: () => ({ setActiveProject: temporaryChatState.setActiveProject }) },
  ),
}));

vi.mock('@/features/projects/services/managed-cloud-projects', () => ({
  webManagedCloudProjects: { deleteProject: vi.fn() },
}));

vi.mock('@/features/projects/components/ProjectSettingsDialog', () => ({
  ProjectSettingsDialog: ({
    project,
    onOpenChange,
  }: {
    project: { name: string };
    onOpenChange: (open: boolean) => void;
  }) => (
    <div role="dialog" aria-label={`Settings of ${project.name}`}>
      <button type="button" onClick={() => onOpenChange(false)}>
        Close settings
      </button>
    </div>
  ),
}));

vi.mock('@/features/chat/components/dialogs/CreateProjectDialog', () => ({
  CreateProjectDialog: ({
    open,
    onOpenChange,
  }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
  }) =>
    open ? (
      <div role="dialog" aria-label="New project">
        <button type="button" onClick={() => onOpenChange(false)}>
          Close new project
        </button>
      </div>
    ) : null,
}));

vi.mock('@shared/components/agi/SidebarWordmark', () => ({
  SidebarWordmark: () => <div data-testid="wordmark" />,
}));

const toastState = vi.hoisted(() =>
  Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }),
);

vi.mock('sonner', () => ({ toast: toastState }));
vi.mock('@/features/agents/hooks/use-agent-nav-pins', () => ({ useAgentNavPins: () => [] }));

const mediaState = vi.hoisted(() => ({
  matches: false,
  listeners: new Set<(event: { matches: boolean }) => void>(),
}));

function setNarrowViewport(narrow: boolean) {
  mediaState.matches = narrow;
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: narrow ? 640 : 1280,
  });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
  for (const listener of mediaState.listeners) listener({ matches: narrow });
  window.dispatchEvent(new Event('resize'));
}

beforeEach(() => {
  routerState.push = vi.fn();
  routerState.pathname = '/chat/projects';
  mediaState.listeners.clear();
  setNarrowViewport(false);
  shellState.auth.user = { id: 'user-1', name: 'Sid', email: 'sid@example.com' };
  shellState.auth.isLoading = false;
  shellState.auth.initialized = true;
  shellState.billing.subscription = { tier: 'free' };
  shellState.billing.user = null;
  shellState.billing.isLoading = false;
  shellState.billing.initialized = true;
  shellState.billing.error = null;
  shellState.projectsStatus = 'ready';
  shellState.billing.unauthenticated = false;
  providerState.user = null;
  shellState.conversations = [];
  shellState.conversationsLoading = false;
  shellState.conversationsListError = null;
  shellState.fetchConversations = vi.fn();
  shellState.updateConversation = vi.fn().mockResolvedValue(true);
  shellState.deleteConversation = vi.fn().mockResolvedValue(true);
  shellState.projects = [];
  shellState.usage = null;
  surfaceState.desktopReleased = false;
  toastState.error.mockReset();
  confirmStub.confirm.mockClear();
  useUIStore.getState().setSidebarCollapsed(false);
  settingsModalState.openSettings = vi.fn();
  settingsModalState.prepareSettings = vi.fn();
  upgradeFlowState.openUpgradeDialog = vi.fn();
  menuEscape.keepOpenForMenuEscape.mockReset();
  menuEscape.handler = null;
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    get matches() {
      return mediaState.matches;
    },
    media: query,
    onchange: null,
    addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => {
      mediaState.listeners.add(listener);
    },
    removeEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => {
      mediaState.listeners.delete(listener);
    },
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

const LIST_FAILURE = 'Too many requests. Please wait before trying again.';

describe('WebAppShell responsive navigation', () => {
  it('leaves an archived project out of the sidebar, starred or not', () => {
    shellState.projects = [
      { id: 'p1', name: 'Atlas' },
      { id: 'p2', name: 'Beta', isArchived: true, starred: true },
    ];
    render(
      <WebAppShell>
        <p>content</p>
      </WebAppShell>,
    );
    expect(screen.getByTestId('app-sidebar')).toHaveAttribute('data-project-names', 'Atlas');
  });

  it('puts a project made last first in the sidebar, before any reload', () => {
    shellState.projects = [
      { id: 'p1', name: 'Atlas', updatedAt: '2026-12-25T09:00:00.000Z' },
      { id: 'p2', name: 'Beta', updatedAt: '2026-12-24T09:00:00.000Z' },
      { id: 'p3', name: 'Made now', updatedAt: '2026-12-26T09:00:00.000Z' },
    ];
    render(
      <WebAppShell>
        <p>content</p>
      </WebAppShell>,
    );
    expect(screen.getByTestId('app-sidebar')).toHaveAttribute(
      'data-project-names',
      'Made now,Atlas,Beta',
    );
  });

  it('settles the account footer from canonical profile and provider email', () => {
    shellState.auth.user = { id: 'user-1', name: 'User', email: '' };
    shellState.billing.user = {
      id: 'user-1',
      name: 'User',
      profile: { display_name: 'demo' },
    };
    providerState.user = {
      id: 'user-1',
      fullName: 'Provider Name',
      firstName: 'Provider',
      lastName: 'Name',
      username: null,
      email: 'signed-in@example.com',
      emails: ['signed-in@example.com'],
    };

    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    expect(screen.getByRole('button', { name: 'Account menu for Demo, Free' })).toBeInTheDocument();
    expect(screen.getByText('signed-in@example.com')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Account menu for User' })).toBeNull();
  });

  it('keeps the name of a known account while its plan is read again', () => {
    shellState.auth.user = null;
    providerState.user = {
      id: 'user-1',
      fullName: 'Ada Lovelace',
      firstName: 'Ada',
      lastName: 'Lovelace',
      username: null,
      email: 'signed-in@example.com',
      emails: ['signed-in@example.com'],
    };
    shellState.billing.isLoading = true;

    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    expect(screen.getByRole('button', { name: /^Account menu for Ada Lovelace/ })).toBeVisible();
    expect(screen.queryByRole('status', { name: 'Loading account' })).toBeNull();
  });

  it('renders honest loading chrome while account and conversations hydrate', () => {
    shellState.auth.user = null;
    shellState.auth.isLoading = true;
    shellState.auth.initialized = false;
    shellState.billing.subscription = null;
    shellState.billing.isLoading = true;
    shellState.billing.initialized = false;
    // Even before the conversations hook begins fetching, unresolved auth
    // must keep the sidebar out of its genuine-empty state.
    shellState.conversationsLoading = false;

    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    expect(screen.getByRole('status', { name: 'Loading account' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Account menu for User' })).toBeNull();
    expect(screen.getByTestId('app-sidebar')).toHaveAttribute('data-loading', 'true');
  });

  /**
   * A 429 on the conversation list painted "No conversations yet · Start a new
   * chat" on every shell route: the shell read the hook's list failure and
   * dropped it on the floor, so the rail told an account with 50 chats that it
   * had none. What the rail then draws is Sidebar's own test.
   */
  it('hands the sidebar the conversation-list failure instead of dropping it', () => {
    shellState.conversationsListError = LIST_FAILURE;

    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    expect(screen.getByTestId('app-sidebar')).toHaveAttribute('data-list-error', LIST_FAILURE);
  });

  it('hosts product notices inside the shell, where its own panels and dialogs cover them', () => {
    render(
      <>
        <ProductNoticeStack>
          <p>Incident</p>
        </ProductNoticeStack>
        <WebAppShell>
          <main>content</main>
        </WebAppShell>
      </>,
    );

    const shellRoot = document.getElementById('main-content')?.closest('div.fixed');
    expect(shellRoot).toBeTruthy();
    expect(shellRoot).toContainElement(screen.getByText('Incident'));
  });

  it('leaves the place of a notice to a page with a list of its own, so its first row stays at the top', () => {
    render(
      <>
        <ProductNoticeStack>
          <p>Incident</p>
        </ProductNoticeStack>
        <WebAppShell rail={false}>
          <main>content</main>
          <ProductNoticeHost atTheBox />
        </WebAppShell>
      </>,
    );
    const page = screen.getByText('content');
    expect(page.compareDocumentPosition(screen.getByText('Incident'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  // Scroll chaining out of the content region moves the fixed shell wrapper
  // underneath it, which on touch rubber-bands the page background into view.
  it('contains the content region overscroll', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    const content = document.getElementById('main-content');
    expect(content?.className).toContain('overscroll-contain');
    expect(content?.className).toContain('overflow-auto');
  });

  it('claims no list failure when the fetch succeeded', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    expect(screen.getByTestId('app-sidebar')).toHaveAttribute('data-list-error', '');
  });

  it('gives the sidebar a retry that re-runs the list fetch', () => {
    shellState.conversationsListError = LIST_FAILURE;

    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(shellState.fetchConversations).toHaveBeenCalledTimes(1);
  });

  it('desktop: renders the persistent sidebar and no mobile navigation trigger', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );
    expect(screen.getByTestId('app-sidebar')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open list' })).toBeNull();
  });

  // The Code surface renders its own left column, so the shell that hosts it
  // must be able to drop the app navigation and keep everything else it mounts.
  // Two sidebars side by side is what shipped before this prop existed.
  it('rail=false: renders no app navigation on either viewport', () => {
    render(
      <WebAppShell rail={false}>
        <main>content</main>
      </WebAppShell>,
    );
    expect(screen.queryByTestId('app-sidebar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open list' })).toBeNull();

    cleanup();
    setNarrowViewport(true);

    render(
      <WebAppShell rail={false}>
        <main>content</main>
      </WebAppShell>,
    );
    expect(screen.queryByTestId('app-sidebar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open list' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull();
  });

  it('hands the sidebar a Code destination beside its New chat control', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Code' }));

    expect(routerState.push).toHaveBeenCalledWith('/code');
  });

  it('links the Recents header to the chats and tasks page', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    const viewAll = screen.getByRole('button', { name: 'View all chats and tasks' });
    expect(viewAll).toHaveAttribute('data-href', '/chat/chats');
    fireEvent.click(viewAll);
    expect(routerState.push).toHaveBeenCalledWith('/chat/chats');
  });

  it('offers no desktop download in the account row while the desktop app is unreleased', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    expect(screen.queryByRole('link', { name: /AGI Desktop/ })).toBeNull();
  });

  it('puts the desktop download beside the account menu once the desktop app is released', () => {
    surfaceState.desktopReleased = true;
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    const download = screen.getByRole('link', { name: `Get ${PRODUCT_NAMES.desktop}` });
    expect(download).toHaveAttribute('href', '/download#desktop-downloads');
    const account = screen.getByRole('button', { name: /^Account menu for/ });
    expect(account.parentElement).toBe(download.parentElement);
  });

  it('narrow: hides the persistent sidebar behind an Open list control', () => {
    setNarrowViewport(true);
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );
    expect(screen.queryByTestId('app-sidebar')).toBeNull();
    const trigger = screen.getByRole('button', { name: 'Open list' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('narrow: opens a modal navigation drawer and closes it with Escape, restoring focus', () => {
    setNarrowViewport(true);
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );
    const trigger = screen.getByRole('button', { name: 'Open list' });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Navigation' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByTestId('app-sidebar')).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(trigger);
  });

  it('narrow: keeps the drawer open when a row-action menu claims the Escape', () => {
    setNarrowViewport(true);
    menuEscape.keepOpenForMenuEscape.mockImplementation((event) => event.preventDefault());
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );
    const trigger = screen.getByRole('button', { name: 'Open list' });
    fireEvent.click(trigger);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(menuEscape.keepOpenForMenuEscape).toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Navigation' })).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });

  it('narrow: the next Escape closes the drawer once no menu claims it', () => {
    setNarrowViewport(true);
    menuEscape.keepOpenForMenuEscape.mockImplementation((event) => event.preventDefault());
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );
    const trigger = screen.getByRole('button', { name: 'Open list' });
    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: 'Escape' });

    menuEscape.keepOpenForMenuEscape.mockImplementation(() => {});
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('narrow: takes the page behind the open drawer out of the tab order', () => {
    setNarrowViewport(true);
    render(
      <WebAppShell>
        <main>
          <button type="button">behind the drawer</button>
        </main>
      </WebAppShell>,
    );
    const behind = screen.getByRole('button', { name: 'behind the drawer' });
    const content = behind.closest('[inert]');
    expect(content, 'background content is focusable while the drawer is open').toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Open list' }));
    expect(behind.closest('[inert]')).not.toBeNull();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(behind.closest('[inert]')).toBeNull();
  });

  it('narrow: closes the drawer when the backdrop is clicked', () => {
    setNarrowViewport(true);
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open list' }));
    fireEvent.click(screen.getByTestId('mobile-nav-backdrop'));
    expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull();
  });

  it('narrow: closes the drawer after navigation (pathname change)', () => {
    setNarrowViewport(true);
    const { rerender } = render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open list' }));
    expect(screen.getByRole('dialog', { name: 'Navigation' })).toBeInTheDocument();

    routerState.pathname = '/chat/library';
    rerender(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );
    expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull();
  });

  it.each([
    ['common:settings', 'general'],
    ['Manage workspace', 'team'],
  ])('narrow: closes navigation before opening %s in place', (label, section) => {
    setNarrowViewport(true);
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );
    const trigger = screen.getByRole('button', { name: 'Open list' });
    fireEvent.click(trigger);

    fireEvent.click(screen.getByRole('button', { name: label }));

    expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull();
    expect(settingsModalState.openSettings).toHaveBeenCalledWith(section);
    expect(document.activeElement).not.toBe(trigger);
  });

  it('narrow: closes navigation before opening feedback', () => {
    setNarrowViewport(true);
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open list' }));

    fireEvent.click(screen.getByRole('button', { name: 'common:navSendFeedback' }));

    expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull();
    expect(document.body.textContent).toContain('Share feedback');
  });

  it('narrow: closes navigation before opening keyboard shortcuts', () => {
    setNarrowViewport(true);
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open list' }));

    fireEvent.click(screen.getByRole('button', { name: 'common:navKeyboardShortcuts /' }));

    expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull();
    expect(screen.getByTestId('keyboard-shortcuts-dialog')).toBeInTheDocument();
  });

  it('opens the upgrade flow with the reason an open-upgrade command carries', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    act(() => {
      emitAppCommand('open-upgrade', { reason: 'Work handles long tasks.' });
    });

    expect(upgradeFlowState.openUpgradeDialog).toHaveBeenCalledWith(null, {
      reason: 'Work handles long tasks.',
    });
  });

  it('opens the upgrade flow on the plan an open-upgrade command targets', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    act(() => {
      emitAppCommand('open-upgrade', { reason: 'Work handles long tasks.', targetTier: 'premium' });
    });

    expect(upgradeFlowState.openUpgradeDialog).toHaveBeenCalledWith('premium', {
      reason: 'Work handles long tasks.',
    });
  });

  it('ignores a target tier that is not a known paid plan', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    act(() => {
      window.dispatchEvent(
        new CustomEvent('agi:open-upgrade', { cancelable: true, detail: { targetTier: 'free' } }),
      );
    });

    expect(upgradeFlowState.openUpgradeDialog).toHaveBeenCalledWith(null, undefined);
  });

  it('opens the upgrade flow with no reason for a bare open-upgrade command', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    act(() => {
      emitAppCommand('open-upgrade');
    });

    expect(upgradeFlowState.openUpgradeDialog).toHaveBeenCalledWith(null, undefined);
  });

  it('ignores a reason that is not a bounded string', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    act(() => {
      window.dispatchEvent(
        new CustomEvent('agi:open-upgrade', { cancelable: true, detail: { reason: 12 } }),
      );
    });

    expect(upgradeFlowState.openUpgradeDialog).toHaveBeenCalledWith(null, undefined);
  });

  it('narrow: closes navigation before opening the upgrade flow', () => {
    setNarrowViewport(true);
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open list' }));
    fireEvent.click(screen.getByRole('button', { name: 'common:navUpgrade' }));

    expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull();
    expect(upgradeFlowState.openUpgradeDialog).toHaveBeenCalledOnce();
  });

  /**
   * Legal reachability from inside the product.
   *
   * An audit found the signed-in shell rendered NO route to any policy: every
   * legal link lived on the marketing footer, which a signed-in user never
   * sees. A privacy notice you can only reach by signing out is not accessible,
   * and the DPDP grievance route in particular has to be reachable from the
   * page that made someone want to use it.
   *
   * Asserted by href against the canonical route constants rather than by label,
   * so renaming a menu item is allowed and dropping the route is not.
   */
  it('says so when a log out from the account menu left the session alive', async () => {
    shellLogout.mockRejectedValueOnce(new Error('still active'));
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    fireEvent.click(screen.getAllByRole('button', { name: /navLogOut/ })[0]!);

    await waitFor(() =>
      expect(toastState.error).toHaveBeenCalledWith(
        'We could not log you out. Check your connection and try again.',
        expect.objectContaining({ action: expect.anything() }),
      ),
    );
  });

  it('reaches the policy set from the account menu', async () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    const { CANONICAL_POLICY_ROUTES } = await import('@/lib/legal-constants');
    for (const route of [
      CANONICAL_POLICY_ROUTES.dataUse,
      CANONICAL_POLICY_ROUTES.dataRights,
      CANONICAL_POLICY_ROUTES.legalIndex,
    ]) {
      expect(
        document.querySelector(`a[href="${route}"]`),
        `the signed-in account menu must link ${route}`,
      ).not.toBeNull();
    }
  });

  /**
   * SHELL-NAV-IA-006: the chat shell offered free-tier users an Upgrade
   * in the account footer; this lighter
   * shell (/tasks, /chat/library, /chat/projects, /chat/schedules) rendered
   * neither, so leaving /chat removed the only in-product upgrade route.
   */
  it('free tier: names the plan and offers one Upgrade beside it, which opens the plans as on a chat', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    expect(screen.getByRole('button', { name: /^Account menu for/ })).toHaveTextContent('Free');
    expect(screen.getAllByText('Upgrade')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));
    expect(upgradeFlowState.openUpgradeDialog).toHaveBeenCalledTimes(1);
    expect(settingsModalState.openSettings).not.toHaveBeenCalled();
  });

  it('opens the window for a new project over the page the person is on', () => {
    render(
      <WebAppShell>
        <div>Library</div>
      </WebAppShell>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Create a project' }));
    expect(screen.getByRole('dialog', { name: 'New project' })).toBeInTheDocument();
    expect(routerState.push).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Close new project' }));
    expect(screen.queryByRole('dialog', { name: 'New project' })).toBeNull();
    expect(screen.getByText('Library')).toBeInTheDocument();
  });

  it.each(['Rename project', 'Project settings'])(
    '%s opens the settings window of the project and stays on the page, as on a chat',
    async (row) => {
      shellState.projects = [{ id: 'p1', name: 'Invoices' }];
      render(
        <WebAppShell>
          <main>content</main>
        </WebAppShell>,
      );

      fireEvent.click(screen.getByRole('button', { name: row }));
      expect(await screen.findByRole('dialog', { name: 'Settings of Invoices' })).toBeVisible();
      expect(routerState.push).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Close settings' }));
      expect(screen.queryByRole('dialog', { name: 'Settings of Invoices' })).toBeNull();
    },
  );

  it('prepares the Settings window as the account menu shows', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    expect(settingsModalState.prepareSettings).toHaveBeenCalled();
    expect(settingsModalState.openSettings).not.toHaveBeenCalled();
  });

  it('free tier: does not render an account usage meter', () => {
    shellState.usage = { percent: 68 };

    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    expect(screen.getByTestId('app-sidebar-usage')).toHaveAttribute('data-shown', 'false');
  });

  it('paid tier: shows the catalog plan label and no upgrade nudge', async () => {
    shellState.billing.subscription = { tier: 'premium' };
    shellState.usage = { percent: 68 };
    const { getBillingPlanPricing } = await import('@agiworkforce/types');

    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    expect(screen.queryByText('Free plan')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Upgrade' })).toBeNull();
    expect(screen.getByText(getBillingPlanPricing('premium').label)).toBeInTheDocument();
    expect(screen.getByTestId('app-sidebar-usage')).toHaveAttribute('data-shown', 'true');
    expect(screen.getByTestId('app-sidebar-usage')).toHaveAttribute(
      'data-window',
      'Current session',
    );
    // The bucket goes beside the English name so the sidebar words it in the reader's language.
    expect(screen.getByTestId('app-sidebar-usage')).toHaveAttribute(
      'data-window-bucket',
      'session',
    );
  });

  it('unknown plan (401 from /api/me): claims no tier and sells no upgrade', async () => {
    // The 401 path clears `subscription`, sets `initialized` and records no
    // error, the exact state a `?? 'free'` fallback turns into an upgrade
    // pitch aimed at a paying subscriber.
    shellState.billing.subscription = null;
    shellState.billing.unauthenticated = true;
    shellState.usage = { percent: 68 };
    const { getBillingPlanPricing } = await import('@agiworkforce/types');

    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    expect(screen.queryByText('Free plan')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Upgrade' })).toBeNull();
    expect(screen.queryByText(getBillingPlanPricing('free').label)).toBeNull();
    expect(screen.getByTestId('app-sidebar-usage')).toHaveAttribute('data-shown', 'false');
  });

  it('keeps a first row free for the buttons of a folded list, and none where the page has its own', () => {
    const { container, unmount } = render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );
    const content = container.querySelector('#main-content')!;
    expect(content.parentElement!.querySelector('[data-shell-first-row]')).not.toBeNull();
    unmount();
    const { container: code } = render(
      <WebAppShell rail={false}>
        <main>content</main>
      </WebAppShell>,
    );
    expect(code.querySelector('[data-shell-first-row]')).toBeNull();
  });

  it('resize from desktop to narrow swaps the persistent sidebar for the trigger', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );
    expect(screen.getByTestId('app-sidebar')).toBeInTheDocument();

    act(() => setNarrowViewport(true));
    expect(screen.queryByTestId('app-sidebar')).toBeNull();
    expect(screen.getByRole('button', { name: 'Open list' })).toBeInTheDocument();
  });
  /**
   * This shell used to pass no onOpenSearch, so the shared Sidebar fell back to
   * its own client-only overlay: Projects, Library and Schedules searched the
   * loaded page of conversations while chat searched the server.
   */
  it('searches through the same dialog the chat page uses', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    expect(screen.queryByTestId('global-search-dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(screen.getByTestId('global-search-dialog')).toBeInTheDocument();
  });

  it('hands the sidebar the usage meter props', () => {
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    expect(screen.getByTestId('app-sidebar-usage')).toBeInTheDocument();
  });
});

/**
 * Bootstrap independence: the shell is chrome plus several independent
 * fetches, and the account, recents, projects and usage calls all resolve at
 * different times. Each of them failing or staying in flight must cost the
 * user only that region.
 */
describe('WebAppShell bootstrap independence', () => {
  const renderShell = () =>
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

  it('paints the shell and its route before any secondary call has answered', () => {
    shellState.auth.initialized = false;
    shellState.auth.isLoading = true;
    shellState.billing.initialized = false;
    shellState.billing.isLoading = true;
    shellState.conversationsLoading = true;

    renderShell();

    expect(screen.getByText('content')).toBeInTheDocument();
    expect(screen.getByTestId('app-sidebar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New chat' })).toBeInTheDocument();
  });

  it('keeps New chat working while the recents list is still loading', () => {
    shellState.conversationsLoading = true;

    renderShell();
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));

    expect(routerState.push).toHaveBeenCalledWith('/chat');
  });

  it('keeps what is written after New chat for the message box that is on its way', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === COMPOSER_AUTOFOCUS_MEDIA_QUERY,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      renderShell();
      fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
      await userEvent.keyboard('Plan the week');
      expect(takeTypedAhead()).toBe('Plan the week');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps New chat working when the recents list failed outright', () => {
    shellState.conversationsListError = LIST_FAILURE;

    renderShell();

    expect(screen.getByTestId('app-sidebar')).toHaveAttribute('data-list-error', LIST_FAILURE);
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(routerState.push).toHaveBeenCalledWith('/chat');
  });

  it('renders the rail and the route before the project list arrives', () => {
    renderShell();
    expect(screen.getByTestId('app-sidebar')).toHaveAttribute('data-projects', '0');
    expect(screen.getByText('content')).toBeInTheDocument();
    cleanup();

    shellState.projects = [{ id: 'p1', name: 'Atlas' }];
    renderShell();
    expect(screen.getByTestId('app-sidebar')).toHaveAttribute('data-projects', '1');
  });

  it('lets the chats wait for the projects among them, for three seconds at most', () => {
    vi.useFakeTimers();
    try {
      shellState.projectsStatus = 'loading';
      renderShell();
      const list = screen.getByTestId('app-sidebar');
      expect(list).toHaveAttribute('data-loading-projects', 'true');
      act(() => vi.advanceTimersByTime(BOUNDED_WAIT_MS));
      expect(list).toHaveAttribute('data-loading-projects', 'false');
    } finally {
      vi.useRealTimers();
    }
  });

  it('holds the usage meter back until its summary arrives, and shows the shell anyway', () => {
    renderShell();

    expect(screen.getByTestId('app-sidebar-usage')).toHaveAttribute('data-shown', 'false');
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('keeps the account footer when the profile carries neither name nor email', () => {
    shellState.auth.user = { id: 'user-1', name: '', email: '' };
    shellState.billing.user = null;
    providerState.user = null;

    renderShell();

    expect(screen.getByTestId('app-sidebar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Account menu for/ })).toBeInTheDocument();
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('carries the rail across a route change rather than rebuilding it', () => {
    const { rerender } = renderShell();
    const railBefore = screen.getByTestId('app-sidebar').getAttribute('data-nav-items');

    routerState.pathname = '/chat/library';
    rerender(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    expect(screen.getByTestId('app-sidebar')).toBeInTheDocument();
    expect(screen.getByTestId('app-sidebar').getAttribute('data-nav-items')).toBe(railBefore);
  });
});

/**
 * Every route on this shell mounts the keyboard-shortcuts reference dialog,
 * which lists New conversation, Open search, Show shortcuts and Toggle
 * sidebar. None of the four fired here: the bindings were read only by the
 * chat page, so the dialog advertised four chords that did nothing on
 * Projects, Library, Tasks, Schedules, Models and Study.
 */
describe('WebAppShell honours the shortcuts it advertises', () => {
  const renderShell = (props: Partial<React.ComponentProps<typeof WebAppShell>> = {}) =>
    render(
      <WebAppShell {...props}>
        <main>content</main>
      </WebAppShell>,
    );

  const press = (key: string, modifiers: Partial<KeyboardEventInit> = {}) =>
    fireEvent.keyDown(window, { key, ctrlKey: true, ...modifiers });

  it('collapses and re-expands the sidebar on the documented chord', () => {
    renderShell();
    expect(screen.getByTestId('app-sidebar')).toBeInTheDocument();

    press('b');
    expect(screen.getByTestId('folded-list')).toBeInTheDocument();

    press('b');
    expect(screen.getByTestId('app-sidebar')).toBeInTheDocument();
  });

  it('reaches the same state the collapse control does, so the two cannot disagree', () => {
    renderShell();

    fireEvent.click(screen.getByRole('button', { name: 'Close list' }));
    expect(screen.getByTestId('folded-list')).toBeInTheDocument();

    press('b');
    expect(screen.getByTestId('app-sidebar')).toBeInTheDocument();
  });

  it('opens search and the shortcuts reference from their chords', () => {
    renderShell();

    press('F', { shiftKey: true, metaKey: true });
    expect(screen.getByTestId('global-search-dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss search' }));
    expect(screen.queryByTestId('global-search-dialog')).toBeNull();

    press('/');
    expect(screen.getByTestId('keyboard-shortcuts-dialog')).toBeInTheDocument();
  });

  it('starts a new conversation from its chord', () => {
    renderShell();

    press('o', { shiftKey: true });

    expect(routerState.push).toHaveBeenCalledWith('/chat');
  });

  it('starts a chat of the page that has a list of its own, which shows the same keys', () => {
    const onNewChat = vi.fn();
    renderShell({ rail: false, onNewChat });

    press('o', { shiftKey: true });

    expect(onNewChat).toHaveBeenCalledTimes(1);
    expect(routerState.push).not.toHaveBeenCalled();
  });

  // CloudCodePage mounts this shell with its own left column. Claiming
  // Cmd/Ctrl+B there would swallow the key from whatever does own a sidebar.
  it('leaves the collapse chord free on a surface with no rail of its own', () => {
    renderShell({ rail: false });

    press('b');

    expect(useUIStore.getState().sidebarCollapsed).toBe(false);
  });
});

/**
 * The row menu closes the instant an item is chosen. `useConversations`
 * answers a refused mutation with `false` and files the reason in the chat
 * store, which no route on this shell renders, so a failed rename, pin,
 * archive, move or delete left the row unchanged and said nothing at all.
 */
describe('WebAppShell answers a row action the server refused', () => {
  const renderShell = () =>
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

  beforeEach(() => {
    shellState.conversations = [
      { id: 'c1', title: 'Quarterly revenue model', updatedAt: new Date().toISOString() },
    ];
  });

  it.each([
    ['Row rename', 'rename'],
    ['Row pin', 'pin'],
    ['Row archive', 'archive'],
    ['Row move', 'moveToProject'],
  ] as const)('says so when %s is refused', async (control, action) => {
    shellState.updateConversation = vi.fn().mockResolvedValue(false);
    renderShell();

    fireEvent.click(screen.getByRole('button', { name: control }));

    await waitFor(() =>
      expect(toastState.error).toHaveBeenCalledWith(sessionRowActionFailureMessage(action)),
    );
  });

  it('asks before deleting, naming the conversation and what survives it', () => {
    renderShell();

    fireEvent.click(screen.getByRole('button', { name: 'Row delete' }));

    expect(confirmStub.confirm).toHaveBeenCalledWith(
      expect.objectContaining(conversationDeleteConfirm('Quarterly revenue model')),
    );
  });

  it('says so when a confirmed delete is refused', async () => {
    shellState.deleteConversation = vi.fn().mockResolvedValue(false);
    renderShell();

    fireEvent.click(screen.getByRole('button', { name: 'Row delete' }));

    await waitFor(() =>
      expect(toastState.error).toHaveBeenCalledWith(sessionRowActionFailureMessage('delete')),
    );
  });

  it('names the action that failed rather than one generic apology', async () => {
    shellState.conversations = [
      {
        id: 'c1',
        title: 'Quarterly revenue model',
        updatedAt: new Date().toISOString(),
        isPinned: true,
        isArchived: true,
      },
    ];
    shellState.updateConversation = vi.fn().mockResolvedValue(false);
    renderShell();

    fireEvent.click(screen.getByRole('button', { name: 'Row pin' }));
    await waitFor(() =>
      expect(toastState.error).toHaveBeenCalledWith(sessionRowActionFailureMessage('unpin')),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Row archive' }));
    await waitFor(() =>
      expect(toastState.error).toHaveBeenCalledWith(sessionRowActionFailureMessage('restore')),
    );
  });

  it.each([
    [true, { archived: false, pinned: true }],
    [false, { archived: false }],
  ] as const)(
    'Undo after archiving a chat with pinned %s restores it as it was',
    async (isPinned, restored) => {
      shellState.conversations = [
        {
          id: 'c1',
          title: 'Quarterly revenue model',
          updatedAt: new Date().toISOString(),
          isPinned,
        },
      ];
      toastState.mockClear();
      renderShell();

      fireEvent.click(screen.getByRole('button', { name: 'Row archive' }));
      await waitFor(() =>
        expect(toastState).toHaveBeenCalledWith('Chat archived', expect.anything()),
      );
      const options = toastState.mock.lastCall?.[1] as {
        action: { label: string; onClick: () => void };
      };
      expect(options.action.label).toBe('Undo');
      options.action.onClick();

      await waitFor(() => expect(shellState.updateConversation).toHaveBeenCalledTimes(2));
      expect(shellState.updateConversation).toHaveBeenNthCalledWith(1, 'c1', { archived: true });
      expect(shellState.updateConversation).toHaveBeenNthCalledWith(2, 'c1', restored);
    },
  );

  it('stays quiet when the server accepts the change', async () => {
    renderShell();

    fireEvent.click(screen.getByRole('button', { name: 'Row rename' }));

    await waitFor(() => expect(shellState.updateConversation).toHaveBeenCalled());
    expect(toastState.error).not.toHaveBeenCalled();
  });
});

describe('WebAppShell and the desktop menu', () => {
  it('starts a temporary chat outside any project from New Temporary Chat', () => {
    temporaryChatState.setActiveProject.mockClear();
    temporaryChatState.setPendingTemporaryChat.mockClear();
    routerState.push.mockClear();
    render(
      <WebAppShell>
        <main>content</main>
      </WebAppShell>,
    );

    act(() => {
      emitAppCommand('new-temporary-chat');
    });

    expect(temporaryChatState.setActiveProject).toHaveBeenCalledWith(null);
    expect(temporaryChatState.setPendingTemporaryChat).toHaveBeenCalledWith(true);
    expect(routerState.push).toHaveBeenCalledWith('/chat');
    expect(temporaryChatState.setActiveProject.mock.invocationCallOrder[0]!).toBeLessThan(
      routerState.push.mock.invocationCallOrder[0]!,
    );
  });
});
