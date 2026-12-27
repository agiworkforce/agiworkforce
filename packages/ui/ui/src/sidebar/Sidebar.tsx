'use client';

import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Archive,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Folder,
  List,
  MoreHorizontal,
  PanelLeft,
  Pencil,
  Pin,
  Plus,
  Search,
  Settings,
  Share2,
  SlidersHorizontal,
  SquarePen,
  Trash2,
} from '@agiworkforce/icons';
import { cn } from '../cn';
import { useUiTranslation, type UiTranslate, type UiTranslatePlural } from '../i18n';
import { isApplePlatform, useApplePlatform } from '../platformKeys';
import { Spinner } from '../primitives/Spinner';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../primitives/Tooltip';
import { isBehindModalLayer } from './escape-guard';
import { isMenuPanelOpen, Menu, MenuItem, MenuSeparator } from './Menu';
import { RunningState, SessionItem, type SessionItemHandlers } from './SessionItem';
import { newestFirst } from './order';
import { useWaitingRename, waitingRename, type WaitingRename } from './rename-draft';
import { SurfaceSwitch, type ProductSurface } from './SurfaceSwitch';
import { useShortViewport } from './useShortViewport';
import {
  SIDEBAR_EXPANDED_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_RAIL_WIDTH,
  clampSidebarWidth,
} from './width';
import { OPEN_SEARCH_SHORTCUT, TOGGLE_SIDEBAR_SHORTCUT } from './searchShortcut';
import type {
  SidebarIconComponent,
  SidebarMode,
  SidebarNavItem,
  SidebarProject,
  SidebarSession,
} from './types';

/** The phone drawer both web hosts open the sidebar in. */
export const MOBILE_NAV_DRAWER_WIDTH = 280;

/** The plan windows the usage widget can name; the same four the managed usage vocabulary has. */
export type SidebarBudgetWindow = 'session' | 'weekly' | 'weeklyFlagship' | 'period';

const BUDGET_WINDOW_KEYS: Readonly<Record<SidebarBudgetWindow, string>> = {
  session: 'sidebar.budgetWindowSession',
  weekly: 'sidebar.budgetWindowWeekly',
  weeklyFlagship: 'sidebar.budgetWindowWeeklyFlagship',
  period: 'sidebar.budgetWindowPeriod',
};

/**
 * How long until the plan window resets, as parts so the sidebar words it in
 * the reader's language. The same shape as the managed usage vocabulary's
 * `UsageResetIn`.
 */
export type SidebarBudgetReset =
  | { unit: 'minutes'; minutes: number }
  | { unit: 'hours'; hours: number }
  | { unit: 'hoursMinutes'; hours: number; minutes: number }
  | { unit: 'days'; days: number };

function wordBudgetReset(
  reset: SidebarBudgetReset,
  t: UiTranslate,
  plural: UiTranslatePlural,
): string {
  switch (reset.unit) {
    case 'minutes':
      return t('sidebar.budgetResetMinutes', 'Resets in {{minutes}} min', {
        minutes: reset.minutes,
      });
    case 'hoursMinutes':
      return t('sidebar.budgetResetHoursMinutes', 'Resets in {{hours}} hr {{minutes}} min', {
        hours: reset.hours,
        minutes: reset.minutes,
      });
    case 'hours':
      return plural('sidebar.budgetResetHours', reset.hours, {
        one: 'Resets in {{count}} hour',
        other: 'Resets in {{count}} hours',
      });
    case 'days':
      return plural('sidebar.budgetResetDays', reset.days, {
        one: 'Resets in {{count}} day',
        other: 'Resets in {{count}} days',
      });
  }
}

export interface SidebarProps extends SessionItemHandlers {
  sessions: SidebarSession[];
  activeSessionId?: string;
  projects?: SidebarProject[];
  isLoading?: boolean;
  error?: string | null;
  onRetryLoad?: () => void;

  /**
   * More conversations exist beyond the page already handed to `sessions`.
   * Omitted by a host that loads the whole list, and the control never renders.
   */
  hasMoreSessions?: boolean;
  isLoadingMoreSessions?: boolean;
  onLoadMoreSessions?: () => void;

  className?: string;
  collapsed?: boolean;
  width?: number;
  /** Lets the person drag the edge of the list. Omitted, the width is the host's alone. */
  onWidthChange?: (width: number) => void;
  isSimpleMode?: boolean;

  mode?: SidebarMode;
  budgetPercent?: number;
  /** Names the plan window the percentage belongs to, such as "Current session". */
  budgetWindowLabel?: string | undefined;
  /**
   * Which plan window that is, so the name is shown in the reader's language. The
   * label is the host's English wording and is used when this is absent.
   */
  budgetWindow?: SidebarBudgetWindow | undefined;
  /** When that window resets, as parts; the sidebar words it, so it reads in the reader's language. */
  budgetResetLabel?: SidebarBudgetReset | null | undefined;
  showUsageWidget?: boolean;

  onNewChat: () => void;
  /**
   * Opens the Code surface. The route belongs to the host surface, so a caller
   * that has no Code destination omits this and the control does not render.
   */
  onOpenCode?: () => void;
  /**
   * Opens the full list of chats and tasks. A host with no such page omits it
   * and the Recents header carries no link.
   */
  onOpenAllChats?: () => void;
  allChatsHref?: string;
  onToggleCollapse?: () => void;
  /**
   * A conversation is unread. Marks the collapsed rail's toggle with a dot so
   * the unread state stays visible while the list is hidden.
   */
  hasUnreadConversations?: boolean;
  onOpenSearch: () => void;
  onOpenUsage?: () => void;

  onProjectOpen?: (projectId: string) => void;
  onProjectNewChat?: (projectId: string) => void;
  onProjectRename?: (projectId: string) => void;
  onProjectShare?: (projectId: string) => void;
  onProjectSettings?: (projectId: string) => void;
  onProjectPin?: (projectId: string) => void;
  onProjectDelete?: (projectId: string) => void;
  onProjectCreate?: () => void;

  getSessionHref?: (session: SidebarSession) => string;

  navItems?: SidebarNavItem[];
  /** Ids of `group: 'more'` destinations the person pinned to the main list. */
  pinnedNavIds?: readonly string[];
  /** Renders a pin control on each row under More. Omitted, the rows carry none. */
  onToggleNavPin?: (id: string, pinned: boolean) => void;
  navMoreOpen?: boolean;
  onNavMoreOpenChange?: (open: boolean) => void;
  renderNavLink?: (item: SidebarNavItem) => React.ReactNode;
  navExtraSlot?: React.ReactNode;
  footerSlot?: React.ReactNode;
  collapsedFooterSlot?: React.ReactNode;
  headerSlot?: React.ReactNode;
}

const SIDEBAR_WIDTH_KEY_STEP = 16;
const ROW_FOCUSABLE_SELECTOR = 'a, button';
const LIST_KEY_OWNERS: ReadonlySet<string> = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/** The room the chat keeps beside a dragged list, as it does in Code; the list's own class says the same. */
const CHAT_KEEPS_WIDTH = 640;

/** A button pressed with Enter or Space reports no click count. */
function isKeyPress(event: React.MouseEvent): boolean {
  return event.detail === 0;
}

function useWidestList(): number {
  const [widest, setWidest] = useState(SIDEBAR_MAX_WIDTH);
  useEffect(() => {
    const measure = () => {
      const room = Math.max(SIDEBAR_EXPANDED_WIDTH, window.innerWidth - CHAT_KEEPS_WIDTH);
      setWidest(Math.min(SIDEBAR_MAX_WIDTH, room));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return widest;
}

// Long enough not to flash on a sweep across the rail, short enough to read.
export const SIDEBAR_TOOLTIP_DELAY_MS = 200;

// Every control gets the ring: an unlabelled rail icon with no ring is
// indistinguishable from its neighbours under keyboard focus.
const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]';

/** One row of the column: 32 high, its words 44 from the edge of the list and its icon 18. */
const COLUMN_ROW = cn(
  'flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-start text-sm text-foreground transition-colors hover:bg-accent pointer-coarse:min-h-11',
  FOCUS_RING,
);
const COLUMN_ICON = 'h-4 w-4 shrink-0 text-muted-foreground';
const SELECTED_ROW = 'bg-[var(--chat-surface-selected)] hover:bg-[var(--chat-surface-selected)]';

/** A grey line of the list that is no chat: Show more, New project. */
const QUIET_ROW = cn(COLUMN_ROW, 'text-muted-foreground hover:text-foreground');

const HEADING_ACTION = cn(
  'flex h-6 w-6 shrink-0 items-center justify-center rounded-compact text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11',
  FOCUS_RING,
);

/** The buttons of a heading take no room until they are asked for, and stay in the tab order. */
const HEADING_ACTIONS_AT_REST =
  'flex w-0 shrink-0 items-center gap-0.5 overflow-hidden opacity-0 [@media(hover:none)]:w-auto [@media(hover:none)]:overflow-visible [@media(hover:none)]:opacity-100';

export { OPEN_SEARCH_SHORTCUT, TOGGLE_SIDEBAR_SHORTCUT };

export function openSearchShortcutLabel(isMac: boolean = isApplePlatform()): string {
  const { key, shift } = OPEN_SEARCH_SHORTCUT;
  return isMac ? `${shift ? '⇧' : ''}⌘${key}` : `${shift ? 'Shift+' : ''}Ctrl+${key}`;
}

function ariaChords(isMac: boolean | null, chord: string): string {
  if (isMac === null) return `Meta+${chord} Control+${chord}`;
  return `${isMac ? 'Meta' : 'Control'}+${chord}`;
}

export function openSearchAriaKeyShortcuts(isMac: boolean | null = isApplePlatform()): string {
  const { key, shift } = OPEN_SEARCH_SHORTCUT;
  return ariaChords(isMac, `${shift ? 'Shift+' : ''}${key}`);
}

export function toggleSidebarShortcutLabel(isMac: boolean = isApplePlatform()): string {
  return isMac ? `⌘${TOGGLE_SIDEBAR_SHORTCUT.key}` : `Ctrl+${TOGGLE_SIDEBAR_SHORTCUT.key}`;
}

export function toggleSidebarAriaKeyShortcuts(isMac: boolean | null = isApplePlatform()): string {
  return ariaChords(isMac, TOGGLE_SIDEBAR_SHORTCUT.key);
}

export function Sidebar(props: SidebarProps) {
  const {
    sessions,
    activeSessionId,
    projects = [],
    isLoading = false,
    error = null,
    onRetryLoad,
    hasMoreSessions = false,
    isLoadingMoreSessions = false,
    onLoadMoreSessions,
    className,
    collapsed = false,
    width = SIDEBAR_EXPANDED_WIDTH,
    onWidthChange,
    isSimpleMode = false,
    budgetPercent = 0,
    budgetWindowLabel,
    budgetWindow,
    budgetResetLabel,
    showUsageWidget = false,
    onNewChat,
    onOpenCode,
    onOpenAllChats,
    allChatsHref,
    onToggleCollapse,
    hasUnreadConversations = false,
    onOpenSearch,
    onOpenUsage,
    onProjectOpen,
    onProjectNewChat,
    onProjectRename,
    onProjectShare,
    onProjectSettings,
    onProjectPin,
    onProjectDelete,
    onProjectCreate,
    getSessionHref,
    navItems,
    pinnedNavIds,
    onToggleNavPin,
    navMoreOpen,
    onNavMoreOpenChange,
    renderNavLink,
    navExtraSlot,
    footerSlot,
    collapsedFooterSlot,
    headerSlot,
    onSelect,
    onRename,
    onDelete,
    onTogglePin,
    onArchive,
    onRestore,
    onShare,
    onMoveToProject,
    onMarkUnread,
  } = props;

  const { t } = useUiTranslation('chat');
  const { t: tCommon } = useUiTranslation('common');
  const isMac = useApplePlatform();
  const codeLabel = t('sidebar.codeAction', 'Code');

  const [archivedViewRequested, setArchivedViewRequested] = useState(false);
  const [pinnedFolded, setPinnedFolded] = useState(false);
  const [recentsFolded, setRecentsFolded] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [showAllProjects, setShowAllProjects] = useState(false);
  const shortViewport = useShortViewport();
  const [projectsToggled, setProjectsToggled] = useState<boolean | null>(null);
  const projectsSectionCollapsed = projectsToggled ?? shortViewport;
  const [projectOpenById, setProjectOpenById] = useState<Record<string, boolean>>({});
  const [projectShowAllChats, setProjectShowAllChats] = useState<Set<string>>(new Set());
  const [organizeMode, setOrganizeMode] = useState<'by-project' | 'one-list'>('by-project');

  const projectListEnabled = Boolean(
    onProjectOpen || onProjectNewChat || onProjectRename || onProjectSettings || onProjectDelete,
  );

  const pinnedProjects = useMemo(
    () => (projectListEnabled ? projects.filter((p) => p.pinned) : []),
    [projects, projectListEnabled],
  );

  const unpinnedProjects = useMemo(
    () => (projectListEnabled ? projects.filter((p) => !p.pinned) : []),
    [projects, projectListEnabled],
  );

  const visibleUnpinnedProjects = showAllProjects
    ? unpinnedProjects
    : unpinnedProjects.slice(0, PROJECTS_SHOW_LIMIT);

  const projectNameById = useMemo(() => {
    const map = new Map<string, string>();
    projects.forEach((p) => map.set(p.id, p.name));
    return map;
  }, [projects]);

  const archivedCount = useMemo(
    () => sessions.filter((s) => s.archived === true).length,
    [sessions],
  );

  const showArchived = archivedViewRequested && archivedCount > 0;
  const showOrganizeMenu =
    projectListEnabled &&
    !showArchived &&
    (pinnedProjects.length > 0 || unpinnedProjects.length > 0);

  useEffect(() => {
    if (archivedViewRequested && archivedCount === 0) setArchivedViewRequested(false);
  }, [archivedViewRequested, archivedCount]);

  const filtered = useMemo(() => {
    const base = showArchived
      ? sessions.filter((s) => s.archived === true)
      : sessions.filter((s) => !s.archived);
    if (organizeMode === 'by-project' && projectListEnabled && !showArchived) {
      return base.filter((s) => !s.projectId);
    }
    return base;
  }, [sessions, showArchived, organizeMode, projectListEnabled]);

  const pinned = useMemo(() => filtered.filter((s) => s.pinned).sort(newestFirst), [filtered]);

  const recent = useMemo(() => filtered.filter((s) => !s.pinned).sort(newestFirst), [filtered]);

  const visible = useMemo(
    () => [...(pinnedFolded ? [] : pinned), ...(recentsFolded ? [] : recent)],
    [pinned, recent, pinnedFolded, recentsFolded],
  );

  // The project of the open chat is open until the person says otherwise, so the open chat is in view.
  const activeProjectId = useMemo(
    () => sessions.find((s) => s.id === activeSessionId)?.projectId,
    [sessions, activeSessionId],
  );
  const setProjectOpen = useCallback((projectId: string, open: boolean) => {
    setProjectOpenById((current) => ({ ...current, [projectId]: open }));
  }, []);

  const bringIntoView = (chat: SidebarSession) => {
    setArchivedViewRequested(chat.archived === true);
    const project = chat.archived ? undefined : projects.find(({ id }) => id === chat.projectId);
    if (!project || !projectListEnabled || organizeMode !== 'by-project') {
      if (chat.pinned) setPinnedFolded(false);
      else setRecentsFolded(false);
      return;
    }
    if (projectsSectionCollapsed) setProjectsToggled(false);
    if (!project.pinned && !visibleUnpinnedProjects.includes(project)) setShowAllProjects(true);
    setProjectOpen(project.id, true);
    if (chatsOfProject(sessions, project.id).indexOf(chat) >= PROJECT_CHATS_SHOW_LIMIT) {
      setProjectShowAllChats((current) => new Set(current).add(project.id));
    }
  };

  // A name still being written goes on in its chat's row, so the list opens where that row is.
  // It never waits for a row that will not come: the unseen field would keep the keyboard.
  const waiting = useWaitingRename();
  const [shownFor, setShownFor] = useState<WaitingRename | null>(null);
  const placeWaitingRename = () => {
    // A row mounted in this same pass has taken the name since the render.
    if (!waiting || waiting !== waitingRename()) return;
    const chat = sessions.find(({ id }) => id === waiting.sessionId);
    if (!chat && isLoading) return;
    if (!chat || collapsed || shownFor === waiting) {
      waiting.finish();
      return;
    }
    setShownFor(waiting);
    bringIntoView(chat);
  };
  const placeWaitingRenameRef = useRef(placeWaitingRename);
  useLayoutEffect(() => {
    placeWaitingRenameRef.current = placeWaitingRename;
  });
  useLayoutEffect(() => {
    if (waiting) placeWaitingRenameRef.current();
  }, [waiting, shownFor, sessions, isLoading, collapsed]);

  /*
   * `visible` counts RENDERED rows, so folding every heading emptied it and the
   * list claimed "No chats yet" under a heading with 50 chats in it.
   * Emptiness is a property of the filtered set, not of which headings are open.
   */
  const hasMatchingConversations = filtered.length > 0 || pinned.length > 0;
  const showLoadMore =
    hasMoreSessions &&
    Boolean(onLoadMoreSessions) &&
    (hasMatchingConversations || sessions.length > 0);

  /*
   * A failed list is not an empty account. Emptiness is only claimable when
   * nothing was ever loaded AND nothing failed: a 429 on the recents fetch told
   * an account with 50 chats to "Start a new chat", and a later refresh failing
   * over an already-populated rail must leave those rows alone.
   */
  const showLoadFailure = sessions.length === 0 && !isLoading && Boolean(error);

  const listRef = useRef<HTMLDivElement>(null);
  const pendingFocusRef = useRef(false);

  const activeRowIndex = useMemo(() => {
    if (focusedIndex >= 0 && focusedIndex < visible.length) return focusedIndex;
    const activeIdx = visible.findIndex((s) => s.id === activeSessionId);
    return activeIdx >= 0 ? activeIdx : 0;
  }, [focusedIndex, visible, activeSessionId]);

  const rowButtonAt = useCallback((index: number): HTMLElement | null => {
    const row = listRef.current?.querySelector<HTMLElement>(
      `[data-sidebar-session-index="${index}"]`,
    );
    return row?.querySelector<HTMLElement>(ROW_FOCUSABLE_SELECTOR) ?? null;
  }, []);

  useEffect(() => {
    const container = listRef.current;
    if (!container) return;
    const rows = container.querySelectorAll<HTMLElement>('[data-sidebar-session-index]');
    rows.forEach((row) => {
      const index = Number(row.dataset['sidebarSessionIndex']);
      // Every control in the row follows the row: otherwise each inactive
      // row's "More options" stays a tab stop and Tab walks the whole list.
      const tabIndex = index === activeRowIndex ? 0 : -1;
      row.querySelectorAll<HTMLElement>(ROW_FOCUSABLE_SELECTOR).forEach((control) => {
        control.tabIndex = tabIndex;
      });
    });
    if (pendingFocusRef.current) {
      pendingFocusRef.current = false;
      rowButtonAt(activeRowIndex)?.focus();
    }
    // `focusedIndex` is a dependency even though `activeRowIndex` is derived
    // from it: -1 -> 0 leaves `activeRowIndex` at 0 (its no-selection default),
    // so without it the FIRST ArrowDown would update the highlight but never
    // move real focus, exactly the divergence this fix exists to remove.
  }, [activeRowIndex, focusedIndex, visible, rowButtonAt]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      if (LIST_KEY_OWNERS.has(target.tagName) || target.isContentEditable) return;
      // The page, or the drawer that holds the list: nothing in it has been chosen yet.
      const nowhere = !(target instanceof HTMLElement) || target.contains(listRef.current);
      if (!nowhere && !listRef.current?.contains(target)) return;
      if (visible.length === 0 || isBehindModalLayer(listRef.current)) return;
      // A row's own "..." menu owns arrow/home/end navigation while it is
      // open (see Menu.tsx) - without this guard, this bubble-phase list
      // handler can still act on the same keystroke, moving list focus out
      // from under the open menu and taking real DOM focus with it.
      if (isMenuPanelOpen()) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        pendingFocusRef.current = true;
        setFocusedIndex((p) => (p + 1 >= visible.length ? 0 : p + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        pendingFocusRef.current = true;
        setFocusedIndex((p) => (p - 1 < 0 ? visible.length - 1 : p - 1));
      } else if (e.key === 'Home' && focusedIndex >= 0) {
        e.preventDefault();
        pendingFocusRef.current = true;
        setFocusedIndex(0);
      } else if (e.key === 'End' && focusedIndex >= 0) {
        e.preventDefault();
        pendingFocusRef.current = true;
        setFocusedIndex(visible.length - 1);
      } else if (e.key === 'Escape' && focusedIndex >= 0) {
        e.preventDefault();
        rowButtonAt(focusedIndex)?.blur();
        setFocusedIndex(-1);
      } else if (e.key === 'Enter' && focusedIndex >= 0) {
        const button = rowButtonAt(focusedIndex);
        if (button && button.contains(target)) return;
        // Focus inside a row also sets the index, so Enter on the row's own
        // "..." button opened the chat and cancelled the menu it asked for.
        if (target.closest(ROW_CONTROL_SELECTOR)) return;
        e.preventDefault();
        const conv = visible[focusedIndex];
        if (conv) {
          onSelect(conv.id);
          setFocusedIndex(-1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, focusedIndex, onSelect, rowButtonAt]);

  const handleListFocus = useCallback((event: React.FocusEvent<HTMLDivElement>) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-sidebar-session-index]');
    if (!row) return;
    const index = Number(row.dataset['sidebarSessionIndex']);
    if (Number.isNaN(index)) return;
    setFocusedIndex(index);
  }, []);

  const handleListBlur = useCallback((event: React.FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as HTMLElement | null;
    if (next && event.currentTarget.contains(next)) return;
    setFocusedIndex(-1);
  }, []);

  const renderSessionItem = useCallback(
    (session: SidebarSession) => (
      <SessionItem
        session={session}
        isActive={session.id === activeSessionId}
        projectName={session.projectId ? projectNameById.get(session.projectId) : undefined}
        projects={projects}
        simple={isSimpleMode}
        href={getSessionHref?.(session)}
        onSelect={onSelect}
        onRename={onRename}
        onDelete={onDelete}
        onTogglePin={onTogglePin}
        onArchive={onArchive}
        onRestore={onRestore}
        onShare={onShare}
        onMoveToProject={onMoveToProject}
        onMarkUnread={onMarkUnread}
      />
    ),
    [
      activeSessionId,
      projectNameById,
      projects,
      isSimpleMode,
      getSessionHref,
      onSelect,
      onRename,
      onDelete,
      onTogglePin,
      onArchive,
      onRestore,
      onShare,
      onMoveToProject,
      onMarkUnread,
    ],
  );

  const renderSessionRow = useCallback(
    (session: SidebarSession) => {
      const globalIndex = visible.findIndex((c) => c.id === session.id);
      return (
        <div key={session.id} data-sidebar-session-index={globalIndex}>
          {renderSessionItem(session)}
        </div>
      );
    },
    [visible, renderSessionItem],
  );

  // A project's chats are not in `visible`, the list the arrow keys walk, so
  // they carry no session index; they still get the full row and its menu.
  const renderProjectSessionRow = useCallback(
    (session: SidebarSession) => (
      <React.Fragment key={session.id}>{renderSessionItem(session)}</React.Fragment>
    ),
    [renderSessionItem],
  );

  const defaultRenderNavLink = useCallback((item: SidebarNavItem) => {
    const Icon = item.icon;
    return (
      <button
        key={item.id}
        type="button"
        onClick={item.onClick}
        aria-current={item.isActive ? 'page' : undefined}
        className={cn(COLUMN_ROW, item.isActive && SELECTED_ROW)}
      >
        <Icon className={cn(COLUMN_ICON, item.isActive && 'text-foreground')} aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-start">{item.label}</span>
        {item.indicator ? (
          <span
            data-testid="nav-item-indicator"
            data-tone={item.indicator.tone}
            className={cn(
              'shrink-0 text-xs',
              item.indicator.tone === 'attention' ? 'text-foreground' : 'text-muted-foreground',
            )}
          >
            {item.indicator.label}
          </span>
        ) : null}
        {item.badge != null && <span className="text-xs text-muted-foreground">{item.badge}</span>}
      </button>
    );
  }, []);

  const resolvedNavItems = navItems ?? EMPTY_NAV_ITEMS;
  const [localNavMoreOpen, setLocalNavMoreOpen] = useState(false);
  const navMoreListId = useId();
  const moreOpen = navMoreOpen ?? localNavMoreOpen;
  const setMoreOpen = (open: boolean) => {
    setLocalNavMoreOpen(open);
    onNavMoreOpenChange?.(open);
  };
  const pinnedNavSet = useMemo(() => new Set(pinnedNavIds ?? []), [pinnedNavIds]);
  const moreNavItems = resolvedNavItems.filter((item) => item.group === 'more');
  const directNavItems = resolvedNavItems.filter(
    (item) => item.group !== 'more' || item.isActive || pinnedNavSet.has(item.id),
  );
  const directNavIds = new Set(directNavItems.map((item) => item.id));
  const moreHasBadge = moreNavItems.some(
    (item) => item.badge != null && !directNavIds.has(item.id),
  );
  const moreLabel = t('sidebar.navMore', 'More');

  const archivedLabel = showArchived
    ? t('sidebar.showActive', 'Show active')
    : t('sidebar.archivedCount', 'Archived ({{count}})', { count: archivedCount });
  // Like any destination of More, the archive leaves it while the person is there.
  const archivedInMore = moreNavItems.length > 0 && !showArchived;
  const archivedRow =
    !isSimpleMode && archivedCount > 0 ? (
      <button
        type="button"
        onClick={() => setArchivedViewRequested((v) => !v)}
        aria-pressed={showArchived}
        className={cn(COLUMN_ROW, showArchived && SELECTED_ROW)}
      >
        <Archive
          className={cn(COLUMN_ICON, showArchived && 'text-foreground')}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1 truncate">{archivedLabel}</span>
      </button>
    ) : null;

  const navRef = useRef<HTMLElement>(null);
  const foldedByKeyRef = useRef(false);
  useLayoutEffect(() => {
    if (!foldedByKeyRef.current) return;
    foldedByKeyRef.current = false;
    navRef.current?.querySelector<HTMLElement>('[data-sidebar-fold]')?.focus();
  }, [collapsed]);
  const handleFold = (event: React.MouseEvent) => {
    foldedByKeyRef.current = isKeyPress(event);
    onToggleCollapse?.();
  };

  const loadedBeforeRef = useRef<number | null>(null);
  const loadMore = (event: React.MouseEvent) => {
    if (isLoadingMoreSessions) return;
    loadedBeforeRef.current = isKeyPress(event) ? visible.length : null;
    onLoadMoreSessions?.();
  };
  useEffect(() => {
    const before = loadedBeforeRef.current;
    if (before === null || visible.length <= before) return;
    loadedBeforeRef.current = null;
    pendingFocusRef.current = true;
    setFocusedIndex(before);
  }, [visible.length]);

  if (collapsed) {
    const toggleLabel = t('sidebar.toggleSidebar', 'Toggle sidebar');
    return (
      <TooltipProvider delayDuration={SIDEBAR_TOOLTIP_DELAY_MS}>
        <nav
          ref={navRef}
          aria-label={t('sidebar.navLabel', 'Chat history')}
          className="flex flex-col border-e border-[var(--chat-border-subtle)] bg-[var(--chat-sidebar-bg)] transition-[width] duration-moved ease-standard"
          style={{ width: SIDEBAR_RAIL_WIDTH }}
        >
          <div data-sidebar-region="rail" className="flex min-h-0 flex-1 flex-col">
            {onToggleCollapse && (
              <div
                data-sidebar-region="rail-top"
                className="flex h-12 shrink-0 items-center justify-center border-b border-[var(--chat-border-subtle)]"
              >
                <RailButton
                  label={toggleLabel}
                  accessibleName={
                    hasUnreadConversations
                      ? `${toggleLabel}, ${t('sidebar.unread', 'Unread')}`
                      : undefined
                  }
                  icon={PanelLeft}
                  onClick={handleFold}
                  folds
                  showsDot={hasUnreadConversations}
                  shortcut={toggleSidebarShortcutLabel(isMac === true)}
                  ariaKeyShortcuts={toggleSidebarAriaKeyShortcuts(isMac)}
                />
              </div>
            )}
            <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto py-2 [scrollbar-width:none]">
              <RailButton
                label={t('sidebar.newChatAction', 'New chat')}
                icon={SquarePen}
                onClick={onNewChat}
              />
              {onOpenCode && <RailButton label={codeLabel} icon={Code2} onClick={onOpenCode} />}
              <RailButton
                label={tCommon('search', 'Search')}
                icon={Search}
                onClick={onOpenSearch}
              />
              {directNavItems.map((item) => (
                <RailButton
                  key={item.id}
                  label={item.label}
                  icon={item.icon}
                  isActive={item.isActive}
                  onClick={item.onClick}
                />
              ))}
              {moreNavItems.length > 0 && (
                <RailButton
                  label={moreLabel}
                  accessibleName={
                    moreHasBadge
                      ? `${moreLabel}, ${t('sidebar.navMoreUpdates', 'Updates')}`
                      : undefined
                  }
                  icon={MoreHorizontal}
                  onClick={() => setMoreOpen(!moreOpen)}
                  showsDot={moreHasBadge && !moreOpen}
                  expanded={moreOpen}
                  controls={navMoreListId}
                />
              )}
              {moreNavItems.length > 0 && moreOpen && (
                <div id={navMoreListId} className="flex flex-col items-center">
                  {moreNavItems
                    .filter((item) => !directNavIds.has(item.id))
                    .map((item) => (
                      <RailButton
                        key={item.id}
                        label={item.label}
                        icon={item.icon}
                        onClick={item.onClick}
                      />
                    ))}
                </div>
              )}
            </div>
          </div>
          {collapsedFooterSlot && (
            <div className="flex shrink-0 flex-col items-center gap-1 border-t border-[var(--chat-border-subtle)] py-2">
              {collapsedFooterSlot}
            </div>
          )}
        </nav>
      </TooltipProvider>
    );
  }

  const hasProjects = pinnedProjects.length + unpinnedProjects.length > 0;
  const showRecentsHeading =
    recent.length > 0 || showOrganizeMenu || (pinned.length > 0 && !showArchived);

  return (
    <nav
      ref={navRef}
      aria-label={t('sidebar.navLabel', 'Chat history')}
      className={cn(
        // inset-auto is load-bearing: the root is positioned only so its own
        // descendants can anchor to it, and it is never itself offset. Without
        // saying so, a narrow container resolved its inline end to 100% and
        // pushed the whole sidebar exactly one container-width off-canvas,
        // which is what left the mobile drawer rendering as an empty panel.
        'relative inset-auto flex shrink-0 flex-col border-e border-[var(--chat-border-subtle)] bg-[var(--chat-sidebar-bg)] transition-[width] duration-moved ease-standard',
        // The chat keeps 640 beside a dragged list, as it does in Code.
        onWidthChange && 'max-w-[max(272px,calc(100vw-640px))]',
        className,
      )}
      style={{ width }}
    >
      <div data-sidebar-region="header" className="shrink-0">
        {(headerSlot || onOpenCode || onToggleCollapse) && (
          <SidebarTopRow
            brand={headerSlot}
            {...(onToggleCollapse ? { onFold: handleFold } : {})}
            {...(onOpenCode
              ? { surface: 'home' as const, onHome: onNewChat, onCode: onOpenCode }
              : {})}
          />
        )}
        <div className="px-2 pt-2">
          <SidebarRow
            icon={SquarePen}
            label={t('sidebar.newChatAction', 'New chat')}
            onClick={onNewChat}
          />
          <TooltipProvider delayDuration={SIDEBAR_TOOLTIP_DELAY_MS}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={onOpenSearch}
                  aria-label={tCommon('search', 'Search')}
                  aria-keyshortcuts={openSearchAriaKeyShortcuts(isMac)}
                  className={COLUMN_ROW}
                >
                  <Search className={COLUMN_ICON} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{tCommon('search', 'Search')}</span>
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">
                <TooltipLabel
                  label={tCommon('search', 'Search')}
                  shortcut={openSearchShortcutLabel(isMac === true)}
                />
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      </div>

      {/* The destinations and the chats share one scroll region. They used to be
          siblings of the pinned footer, so on a short viewport (1280x600) the
          fixed header, nav and footer left the `flex-1` list a 20px window that
          could not fit even its own heading. */}
      <div
        data-sidebar-region="list"
        className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-2 [scrollbar-width:thin]"
      >
        {!isSimpleMode && (directNavItems.length + moreNavItems.length > 0 || archivedRow) && (
          <div className="shrink-0 px-2">
            {directNavItems.map((item) => (renderNavLink ?? defaultRenderNavLink)(item))}
            {moreNavItems.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setMoreOpen(!moreOpen)}
                  aria-expanded={moreOpen}
                  aria-controls={navMoreListId}
                  className={COLUMN_ROW}
                >
                  <MoreHorizontal className={COLUMN_ICON} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{moreLabel}</span>
                  {moreHasBadge && !moreOpen && (
                    <span
                      data-testid="nav-more-badge"
                      className="h-2 w-2 shrink-0 rounded-full bg-foreground"
                    >
                      <span className="sr-only">{t('sidebar.navMoreUpdates', 'Updates')}</span>
                    </span>
                  )}
                  <ChevronRight
                    className={cn(
                      'h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform rtl:rotate-180',
                      moreOpen && 'rotate-90 rtl:rotate-90',
                    )}
                    aria-hidden="true"
                  />
                </button>
                {moreOpen && (
                  <div id={navMoreListId}>
                    {moreNavItems.map((item) => {
                      const pinnedItem = pinnedNavSet.has(item.id);
                      const shownDirectly = directNavIds.has(item.id);
                      if (shownDirectly && !pinnedItem) return null;
                      return (
                        <div key={item.id} className="group/navmore flex items-center gap-0.5">
                          <div className="min-w-0 flex-1">
                            {(renderNavLink ?? defaultRenderNavLink)(
                              shownDirectly ? { ...item, isActive: false } : item,
                            )}
                          </div>
                          {onToggleNavPin && (
                            <button
                              type="button"
                              aria-pressed={pinnedItem}
                              aria-label={
                                pinnedItem
                                  ? t('sidebar.unpinNavItem', 'Unpin {{label}}', {
                                      label: item.label,
                                    })
                                  : t('sidebar.pinNavItem', 'Pin {{label}}', {
                                      label: item.label,
                                    })
                              }
                              onClick={() => onToggleNavPin(item.id, !pinnedItem)}
                              className={cn(
                                'flex h-6 w-6 shrink-0 items-center justify-center rounded-compact text-muted-foreground transition-opacity hover:bg-accent hover:text-foreground focus-visible:opacity-100 group-hover/navmore:opacity-100 pointer-coarse:h-11 pointer-coarse:w-11 [@media(hover:none)]:opacity-100',
                                FOCUS_RING,
                                pinnedItem ? 'text-foreground opacity-100' : 'opacity-0',
                              )}
                            >
                              <Pin className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {archivedInMore && archivedRow}
                  </div>
                )}
              </>
            )}
            {!archivedInMore && archivedRow}
          </div>
        )}

        {/* AUDIT-FIX GOV-31: the roving-tabindex container, it owns the row refs,
            syncs the highlight with real focus, and releases it on blur. */}
        <div
          ref={listRef}
          className="flex flex-1 flex-col gap-2 px-2 pt-2"
          onFocus={handleListFocus}
          onBlur={handleListBlur}
        >
          {projectListEnabled && hasProjects && !showArchived && (
            <div>
              {projectsSectionCollapsed ? (
                <FoldHeading
                  label={t('sidebar.projects', 'Projects')}
                  open={false}
                  onToggle={() => setProjectsToggled(false)}
                />
              ) : (
                <>
                  {[...pinnedProjects, ...visibleUnpinnedProjects].map((project) => (
                    <ProjectSection
                      key={project.id}
                      project={project}
                      sessions={sessions}
                      open={projectOpenById[project.id] ?? project.id === activeProjectId}
                      onOpenChange={setProjectOpen}
                      projectShowAllChats={projectShowAllChats}
                      setProjectShowAllChats={setProjectShowAllChats}
                      onOpen={onProjectOpen}
                      onNewChat={onProjectNewChat}
                      onRename={onProjectRename}
                      onShare={onProjectShare}
                      onSettings={onProjectSettings}
                      onPin={onProjectPin}
                      onDelete={onProjectDelete}
                      renderSession={renderProjectSessionRow}
                    />
                  ))}
                  {(unpinnedProjects.length > PROJECTS_SHOW_LIMIT || onProjectCreate) && (
                    <div>
                      {unpinnedProjects.length > PROJECTS_SHOW_LIMIT && (
                        <button
                          type="button"
                          onClick={() => setShowAllProjects(!showAllProjects)}
                          className={QUIET_ROW}
                        >
                          {showAllProjects
                            ? t('showLess', 'Show less')
                            : t('showMore', 'Show more')}
                        </button>
                      )}
                      {onProjectCreate && (
                        <button type="button" onClick={onProjectCreate} className={QUIET_ROW}>
                          <Plus className="-me-1 h-4 w-4 shrink-0" aria-hidden="true" />
                          {t('sidebar.newProject', 'New project')}
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {pinned.length > 0 && (
            <div data-sidebar-region="pinned">
              <FoldHeading
                label={t('sidebar.pinned', 'Pinned')}
                open={!pinnedFolded}
                onToggle={() => setPinnedFolded(!pinnedFolded)}
              />
              {!pinnedFolded && pinned.map(renderSessionRow)}
            </div>
          )}

          <div data-sidebar-region="recents">
            {showRecentsHeading && (
              <FoldHeading
                region="recents-header"
                group="recents"
                label={t('sidebar.recents', 'Recents')}
                open={!recentsFolded}
                onToggle={() => setRecentsFolded(!recentsFolded)}
                actions={
                  showOrganizeMenu
                    ? (setMenuOpen) => (
                        <Menu
                          align="end"
                          onOpenChange={setMenuOpen}
                          trigger={({ toggle }) => (
                            <button
                              type="button"
                              aria-label={t('sidebar.organizeChats', 'Organize chats')}
                              title={t('sidebar.organizeChats', 'Organize chats')}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggle();
                              }}
                              className={HEADING_ACTION}
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                          menuClassName="w-52"
                        >
                          {({ close }) => (
                            <>
                              <MenuItem
                                close={close}
                                onSelect={() => setOrganizeMode('one-list')}
                                icon={<List className="h-4 w-4" />}
                                trailing={
                                  organizeMode === 'one-list' ? (
                                    <Check className="h-3.5 w-3.5 text-foreground" />
                                  ) : undefined
                                }
                              >
                                {t('sidebar.organizeOneList', 'In one list')}
                              </MenuItem>
                              <MenuItem
                                close={close}
                                onSelect={() => setOrganizeMode('by-project')}
                                icon={<Folder className="h-4 w-4" />}
                                trailing={
                                  organizeMode === 'by-project' ? (
                                    <Check className="h-3.5 w-3.5 text-foreground" />
                                  ) : undefined
                                }
                              >
                                {t('sidebar.organizeByProject', 'By project')}
                              </MenuItem>
                              <MenuSeparator />
                              <MenuItem
                                close={close}
                                onSelect={() => setProjectsToggled(!projectsSectionCollapsed)}
                                icon={
                                  projectsSectionCollapsed ? (
                                    <ChevronDown className="h-4 w-4" />
                                  ) : (
                                    <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                                  )
                                }
                              >
                                {projectsSectionCollapsed
                                  ? t('sidebar.expandProjects', 'Expand projects')
                                  : t('sidebar.collapseProjects', 'Collapse projects')}
                              </MenuItem>
                            </>
                          )}
                        </Menu>
                      )
                    : undefined
                }
              >
                {onOpenAllChats && (
                  <AllChatsLink
                    href={allChatsHref}
                    onOpen={onOpenAllChats}
                    label={t('sidebar.viewAllChats', 'View all')}
                    accessibleLabel={t('sidebar.viewAllChatsLabel', 'View all chats and tasks')}
                  />
                )}
              </FoldHeading>
            )}

            {!recentsFolded && recent.map(renderSessionRow)}

            {/* The list is one page of a longer history. Without this the rest of
                it was unreachable: the route has always returned `hasMore` and
                `nextOffset` and nothing rendered them. Archived is its own
                filtered view, so it pages through the same control rather than a
                second one. */}
            {showLoadMore && !recentsFolded && (
              <button
                type="button"
                onClick={loadMore}
                onBlur={() => {
                  loadedBeforeRef.current = null;
                }}
                aria-disabled={isLoadingMoreSessions || undefined}
                className={cn(QUIET_ROW, 'aria-disabled:cursor-default')}
              >
                {isLoadingMoreSessions && <Spinner size="sm" />}
                {isLoadingMoreSessions
                  ? t('sidebar.loadingConversations', 'Loading chats')
                  : t('showMore', 'Show more')}
              </button>
            )}

            {/* Only while the list is genuinely empty so far, so a background
                refetch on an already-populated list never replaces real rows with
                placeholders. */}
            {!hasMatchingConversations && isLoading && (
              <div role="status" aria-label={t('sidebar.loadingConversations', 'Loading chats')}>
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="flex h-8 items-center px-2.5">
                    <div
                      className="h-3.5 animate-pulse rounded-compact bg-muted"
                      style={{ width: `${72 - i * 8}%`, animationDelay: `${i * 75}ms` }}
                    />
                  </div>
                ))}
              </div>
            )}

            {showLoadFailure && (
              <div className="px-2.5 py-2">
                <p className="text-sm text-foreground">
                  {t('sidebar.loadFailed', "Couldn't load chats")}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{error}</p>
                {onRetryLoad && (
                  <button
                    type="button"
                    onClick={onRetryLoad}
                    className={cn(
                      'mt-1 inline-flex min-h-6 items-center text-sm font-medium text-foreground hover:underline pointer-coarse:min-h-11',
                      FOCUS_RING,
                    )}
                  >
                    {tCommon('retry', 'Retry')}
                  </button>
                )}
              </div>
            )}

            {!hasMatchingConversations && !isLoading && !showLoadFailure && !showLoadMore && (
              <div className="px-2.5 py-2">
                <p className="text-sm text-muted-foreground">
                  {showArchived
                    ? t('sidebar.noArchivedConversations', 'No archived chats')
                    : t('sidebar.noConversations', 'No chats yet')}
                </p>
                {!showArchived && (
                  <button
                    type="button"
                    onClick={onNewChat}
                    className={cn(
                      'mt-1 inline-flex min-h-6 items-center text-sm font-medium text-foreground hover:underline pointer-coarse:min-h-11',
                      FOCUS_RING,
                    )}
                  >
                    {t('sidebar.startNewChat', 'Start a new chat')}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Extra slot above footer */}
      {navExtraSlot}

      {(footerSlot || showUsageWidget) && (
        <div
          data-sidebar-region="footer"
          className="flex h-13.25 shrink-0 items-center gap-0.5 border-t border-[var(--chat-border-subtle)] px-2 pointer-coarse:h-14"
        >
          <div className="min-w-0 flex-1">{footerSlot}</div>
          {showUsageWidget && (
            <SidebarUsage
              budgetPercent={budgetPercent}
              budgetWindowLabel={budgetWindowLabel}
              budgetWindow={budgetWindow}
              budgetResetLabel={budgetResetLabel}
              onOpenUsage={onOpenUsage}
            />
          )}
        </div>
      )}

      {onWidthChange && (
        <WidthHandle
          listRef={navRef}
          width={width}
          label={t('sidebar.resize', 'Width of the list')}
          onWidthChange={onWidthChange}
        />
      )}
    </nav>
  );
}

/** The first row of a list on Home and on Code: mark, fold, and the switch between the two. */
export function SidebarTopRow({
  brand,
  onFold,
  foldRef,
  surface,
  onHome,
  onCode,
}: {
  brand?: React.ReactNode;
  onFold?: (event: React.MouseEvent) => void;
  foldRef?: React.Ref<HTMLButtonElement> | undefined;
  surface?: ProductSurface;
  onHome?: () => void;
  onCode?: () => void;
}) {
  const { t } = useUiTranslation('chat');
  const isMac = useApplePlatform();
  const foldLabel = t('sidebar.toggleSidebar', 'Toggle sidebar');
  return (
    <div
      data-sidebar-region="header-first-row"
      className="flex h-12 shrink-0 items-center gap-1 border-b border-[var(--chat-border-subtle)] px-2.5"
    >
      {brand && (
        <div data-sidebar-brand="" className="shrink-0">
          {brand}
        </div>
      )}
      {onFold && (
        <TooltipProvider delayDuration={SIDEBAR_TOOLTIP_DELAY_MS}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                ref={foldRef}
                type="button"
                data-sidebar-fold=""
                onClick={onFold}
                aria-label={foldLabel}
                aria-keyshortcuts={toggleSidebarAriaKeyShortcuts(isMac)}
                className={cn(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11',
                  FOCUS_RING,
                )}
              >
                <PanelLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" align="start">
              <TooltipLabel
                label={foldLabel}
                shortcut={toggleSidebarShortcutLabel(isMac === true)}
              />
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
      {surface && onHome && onCode && (
        <SurfaceSwitch current={surface} onHome={onHome} onCode={onCode} className="ms-auto" />
      )}
    </div>
  );
}

/** One row of the column, an icon and a word. */
export function SidebarRow({
  icon: Icon,
  label,
  className,
  children,
  ref,
  ...props
}: React.ComponentProps<'button'> & { icon: SidebarIconComponent; label: string }) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      className={cn(COLUMN_ROW, className)}
      {...props}
    >
      <Icon className={COLUMN_ICON} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {children}
    </button>
  );
}

export type SidebarUsageProps = Pick<
  SidebarProps,
  'budgetPercent' | 'budgetWindowLabel' | 'budgetWindow' | 'budgetResetLabel' | 'onOpenUsage'
>;

/** The ring at the foot of the list, for a list a surface draws itself. */
export function SidebarUsage({
  budgetPercent = 0,
  budgetWindowLabel,
  budgetWindow,
  budgetResetLabel,
  onOpenUsage,
}: SidebarUsageProps) {
  const { t, plural } = useUiTranslation('chat');
  const usagePercent = Math.round(budgetPercent);
  const windowName = budgetWindowLabel
    ? budgetWindow
      ? t(BUDGET_WINDOW_KEYS[budgetWindow], budgetWindowLabel)
      : budgetWindowLabel
    : null;
  const usageLabel = windowName
    ? t('sidebar.budgetWindowUsed', '{{window}}: {{percent}}% used', {
        window: windowName,
        percent: usagePercent,
      })
    : t('sidebar.budgetUsed', '{{percent}}% of your usage limit used', { percent: usagePercent });
  const resetPhrase = budgetResetLabel ? wordBudgetReset(budgetResetLabel, t, plural) : null;
  const usageTooltip = resetPhrase
    ? t('sidebar.budgetUsageWithReset', '{{usage}}. {{reset}}', {
        usage: usageLabel,
        reset: resetPhrase,
      })
    : usageLabel;
  return (
    <TooltipProvider delayDuration={SIDEBAR_TOOLTIP_DELAY_MS}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onOpenUsage}
            aria-label={usageTooltip}
            className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-accent pointer-coarse:h-11 pointer-coarse:w-11',
              FOCUS_RING,
            )}
          >
            <UsageRing percent={usagePercent} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" align="end">
          {usageTooltip}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

const RING_RADIUS = 6.5;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/** How much of the plan is used: blue, red once little is left. */
function UsageRing({ percent }: { percent: number }) {
  const used = Math.min(Math.max(percent, 0), 100);
  return (
    <svg
      viewBox="0 0 16 16"
      className="h-4 w-4 -rotate-90"
      fill="none"
      strokeWidth={2.5}
      aria-hidden="true"
      data-testid="sidebar-usage-ring"
    >
      <circle cx="8" cy="8" r={RING_RADIUS} className="stroke-[var(--chat-border-strong)]" />
      {used > 0 && (
        <circle
          cx="8"
          cy="8"
          r={RING_RADIUS}
          strokeDasharray={`${(used / 100) * RING_LENGTH} ${RING_LENGTH}`}
          className={used >= 95 ? 'stroke-danger-fill' : 'stroke-[var(--chat-accent-primary)]'}
        />
      )}
    </svg>
  );
}

function WidthHandle({
  listRef,
  width,
  label,
  onWidthChange,
}: {
  listRef: React.RefObject<HTMLElement | null>;
  width: number;
  label: string;
  onWidthChange: (width: number) => void;
}) {
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);
  const widest = useWidestList();
  const shownWidth = Math.min(width, widest);
  const fit = (value: number) => Math.min(clampSidebarWidth(value), widest);

  // The list follows the pointer through its own style and the host hears the
  // result once, so a drag never renders the whole page for every pixel.
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const list = listRef.current;
    if (event.button !== 0 || !list) return;
    event.preventDefault();
    const start = event.clientX;
    const from = list.getBoundingClientRect().width || shownWidth;
    const direction = getComputedStyle(list).direction === 'rtl' ? -1 : 1;
    const before = list.style.width;
    let next = fit(from);
    const move = (moved: PointerEvent) => {
      next = fit(from + (moved.clientX - start) * direction);
      list.style.width = `${next}px`;
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', cancel);
      list.style.removeProperty('transition');
      document.body.style.removeProperty('user-select');
      document.body.style.removeProperty('cursor');
      stopRef.current = null;
    };
    const finish = () => {
      stop();
      if (next !== width) onWidthChange(next);
    };
    const cancel = () => {
      stop();
      list.style.width = before;
    };
    stopRef.current = stop;
    list.style.transition = 'none';
    document.body.style.setProperty('user-select', 'none');
    document.body.style.setProperty('cursor', 'col-resize');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', cancel);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const list = listRef.current;
    const direction = list && getComputedStyle(list).direction === 'rtl' ? -1 : 1;
    const next = {
      ArrowLeft: shownWidth - SIDEBAR_WIDTH_KEY_STEP * direction,
      ArrowRight: shownWidth + SIDEBAR_WIDTH_KEY_STEP * direction,
      Home: SIDEBAR_MIN_WIDTH,
      End: widest,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    onWidthChange(fit(next));
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={shownWidth}
      aria-valuemin={SIDEBAR_MIN_WIDTH}
      aria-valuemax={widest}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onDoubleClick={() => onWidthChange(SIDEBAR_EXPANDED_WIDTH)}
      onKeyDown={onKeyDown}
      className="absolute inset-y-0 -end-1.75 z-[var(--z-control)] w-3 cursor-col-resize touch-none outline-none after:absolute after:inset-y-0 after:end-1.5 after:w-px after:transition-colors hover:after:bg-[var(--chat-border-strong)] focus-visible:after:w-0.5 focus-visible:after:bg-[var(--focus-ring)] motion-reduce:after:transition-none"
    />
  );
}

function FoldHeading({
  label,
  open,
  onToggle,
  region,
  group,
  state,
  actions,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  region?: string;
  group?: 'recents' | 'project';
  state?: React.ReactNode;
  actions?: (setMenuOpen: (open: boolean) => void) => React.ReactNode;
  children?: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const titleTruncation = useTitleTruncated<HTMLSpanElement>(label);
  return (
    <div
      data-sidebar-region={region}
      className={cn(
        'flex min-h-8 items-center px-2.5',
        group === 'recents' && 'group/recentshdr',
        group === 'project' && 'group/projrow',
      )}
    >
      <h2 className="flex min-w-0 flex-1">
        <TooltipProvider delayDuration={300}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={onToggle}
                aria-expanded={open}
                className={cn(
                  'flex h-8 min-w-0 items-center gap-1.5 rounded-md text-start text-sm font-normal text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11',
                  FOCUS_RING,
                )}
              >
                <span ref={titleTruncation.ref} className="truncate">
                  {label}
                </span>
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 shrink-0 transition-transform',
                    !open && '-rotate-90 rtl:rotate-90',
                  )}
                  aria-hidden="true"
                />
              </button>
            </TooltipTrigger>
            {titleTruncation.truncated && <TooltipContent side="bottom">{label}</TooltipContent>}
          </Tooltip>
        </TooltipProvider>
      </h2>
      {state}
      {actions && (
        <div
          className={cn(
            HEADING_ACTIONS_AT_REST,
            group === 'recents' &&
              'group-hover/recentshdr:w-auto group-hover/recentshdr:overflow-visible group-hover/recentshdr:opacity-100 group-focus-within/recentshdr:w-auto group-focus-within/recentshdr:overflow-visible group-focus-within/recentshdr:opacity-100',
            group === 'project' &&
              'group-hover/projrow:w-auto group-hover/projrow:overflow-visible group-hover/projrow:opacity-100 group-focus-within/projrow:w-auto group-focus-within/projrow:overflow-visible group-focus-within/projrow:opacity-100',
            menuOpen && 'w-auto overflow-visible opacity-100',
          )}
        >
          {actions(setMenuOpen)}
        </div>
      )}
      {children}
    </div>
  );
}

function useTitleTruncated<T extends HTMLElement>(
  dependency: unknown,
): {
  ref: (node: T | null) => void;
  truncated: boolean;
} {
  const [node, setNode] = useState<T | null>(null);
  const [truncated, setTruncated] = useState(false);

  useEffect(() => {
    if (!node) return;
    const measure = () => setTruncated(node.scrollWidth > node.clientWidth);
    measure();
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(node);
    window.addEventListener('resize', measure);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [node, dependency]);

  return { ref: setNode, truncated };
}

function AllChatsLink({
  href,
  onOpen,
  label,
  accessibleLabel,
}: {
  href?: string;
  onOpen: () => void;
  label: string;
  accessibleLabel: string;
}) {
  const className = cn(
    '-me-1.5 ms-1 inline-flex min-h-6 shrink-0 items-center rounded-compact px-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground pointer-coarse:min-h-11',
    FOCUS_RING,
  );
  if (!href) {
    return (
      <button type="button" onClick={onOpen} aria-label={accessibleLabel} className={className}>
        {label}
      </button>
    );
  }
  return (
    <a
      href={href}
      aria-label={accessibleLabel}
      onClick={(event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        event.preventDefault();
        onOpen();
      }}
      className={className}
    >
      {label}
    </a>
  );
}

function TooltipLabel({ label, shortcut }: { label: string; shortcut?: string }) {
  if (!shortcut) return <>{label}</>;
  return (
    <span className="flex items-center gap-2">
      <span>{label}</span>
      <kbd className="font-sans text-sm leading-none text-muted-foreground">{shortcut}</kbd>
    </span>
  );
}

function RailButton({
  label,
  accessibleName,
  icon: Icon,
  onClick,
  isActive = false,
  showsDot = false,
  shortcut,
  ariaKeyShortcuts,
  expanded,
  controls,
  folds = false,
}: {
  label: string;
  accessibleName?: string;
  /** The button that opens the folded list again. */
  folds?: boolean;
  showsDot?: boolean;
  icon: SidebarNavItem['icon'];
  onClick?: (event: React.MouseEvent) => void;
  isActive?: boolean;
  shortcut?: string;
  ariaKeyShortcuts?: string;
  expanded?: boolean;
  controls?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-sidebar-fold={folds ? '' : undefined}
          onClick={onClick}
          aria-label={accessibleName ?? label}
          aria-keyshortcuts={ariaKeyShortcuts}
          aria-current={isActive ? 'page' : undefined}
          aria-expanded={expanded}
          aria-controls={controls}
          className={cn(
            'relative flex h-8 w-9 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-accent hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11',
            folds && 'h-7 w-7',
            FOCUS_RING,
            isActive
              ? 'bg-[var(--chat-surface-selected)] text-foreground'
              : 'text-muted-foreground',
          )}
        >
          <Icon className="h-4 w-4" />
          {showsDot && (
            <span
              data-testid="rail-unread-dot"
              className="pointer-events-none absolute end-1 top-1 h-2 w-2 rounded-full bg-foreground ring-2 ring-[var(--chat-sidebar-bg)]"
              aria-hidden="true"
            />
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">
        <TooltipLabel label={label} shortcut={shortcut} />
      </TooltipContent>
    </Tooltip>
  );
}

const EMPTY_NAV_ITEMS: SidebarNavItem[] = [];

const PROJECTS_SHOW_LIMIT = 3;
const PROJECT_CHATS_SHOW_LIMIT = 5;
const ROW_CONTROL_SELECTOR = 'button, a[href], [role="button"], [role="menuitem"]';

function chatsOfProject(sessions: readonly SidebarSession[], projectId: string): SidebarSession[] {
  return sessions.filter((s) => s.projectId === projectId && !s.archived).sort(newestFirst);
}

interface ProjectSectionProps {
  project: SidebarProject;
  sessions: SidebarSession[];
  open: boolean;
  onOpenChange: (projectId: string, open: boolean) => void;
  projectShowAllChats: Set<string>;
  setProjectShowAllChats: React.Dispatch<React.SetStateAction<Set<string>>>;
  onOpen?: (id: string) => void;
  onNewChat?: (id: string) => void;
  onRename?: (id: string) => void;
  onShare?: (id: string) => void;
  onSettings?: (id: string) => void;
  onPin?: (id: string) => void;
  onDelete?: (id: string) => void;
  renderSession: (session: SidebarSession) => React.ReactNode;
}

function ProjectSection({
  project,
  sessions,
  open,
  onOpenChange,
  projectShowAllChats,
  setProjectShowAllChats,
  onOpen,
  onNewChat,
  onRename: onRenameProject,
  onShare,
  onSettings: onProjectSettings,
  onPin: onPinProject,
  onDelete: onDeleteProject,
  renderSession,
}: ProjectSectionProps) {
  const { t } = useUiTranslation('chat');
  const isOwner = (project.access ?? 'owner') === 'owner';
  const canEdit = project.access !== 'viewer';
  const onRename = canEdit ? onRenameProject : undefined;
  const onSettings = canEdit ? onProjectSettings : undefined;
  const onPin = isOwner ? onPinProject : undefined;
  const onDelete = isOwner ? onDeleteProject : undefined;
  const showAllChats = projectShowAllChats.has(project.id);

  const projectSessions = useMemo(
    () => chatsOfProject(sessions, project.id),
    [sessions, project.id],
  );
  const shownCount = !open ? 0 : showAllChats ? projectSessions.length : PROJECT_CHATS_SHOW_LIMIT;
  const hidden = projectSessions.slice(shownCount);

  const toggleShowAll = () =>
    setProjectShowAllChats((prev) => {
      const next = new Set(prev);
      if (!next.delete(project.id)) next.add(project.id);
      return next;
    });

  return (
    <div className={open ? 'pb-2' : undefined}>
      <FoldHeading
        group="project"
        label={project.name}
        open={open}
        onToggle={() => onOpenChange(project.id, !open)}
        state={<HiddenChatsState sessions={hidden} />}
        actions={(setMenuOpen) => (
          <>
            {onNewChat && (
              <button
                type="button"
                aria-label={t('sidebar.newChatInProjectNamed', 'New chat in {{name}}', {
                  name: project.name,
                })}
                title={t('sidebar.newChatInProject', 'New chat in project')}
                onClick={() => onNewChat(project.id)}
                className={HEADING_ACTION}
              >
                <SquarePen className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <Menu
              align="end"
              onOpenChange={setMenuOpen}
              trigger={({ toggle }) => (
                <button
                  type="button"
                  aria-label={t('sidebar.moreOptionsFor', 'More options for {{name}}', {
                    name: project.name,
                  })}
                  title={t('sidebar.moreOptions', 'More options')}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle();
                  }}
                  className={HEADING_ACTION}
                >
                  <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              menuClassName="w-52"
              className="relative"
            >
              {({ close }) => (
                <>
                  {onShare && (
                    <MenuItem
                      close={close}
                      onSelect={() => onShare(project.id)}
                      icon={<Share2 className="h-4 w-4" />}
                    >
                      {t('sidebar.shareProject', 'Share project')}
                    </MenuItem>
                  )}
                  {onRename && (
                    <MenuItem
                      close={close}
                      onSelect={() => onRename(project.id)}
                      icon={<Pencil className="h-4 w-4" />}
                    >
                      {t('sidebar.renameProject', 'Rename project')}
                    </MenuItem>
                  )}
                  {onSettings && (
                    <MenuItem
                      close={close}
                      onSelect={() => onSettings(project.id)}
                      icon={<Settings className="h-4 w-4" />}
                    >
                      {t('sidebar.projectSettings', 'Project settings')}
                    </MenuItem>
                  )}
                  {onOpen && (
                    <MenuItem
                      close={close}
                      onSelect={() => onOpen(project.id)}
                      icon={<Folder className="h-4 w-4" />}
                    >
                      {t('sidebar.projectHome', 'Project home')}
                    </MenuItem>
                  )}
                  {(onShare || onRename || onSettings || onOpen) && onPin && <MenuSeparator />}
                  {onPin && (
                    <MenuItem
                      close={close}
                      onSelect={() => onPin(project.id)}
                      icon={<Pin className="h-4 w-4" />}
                    >
                      {project.pinned
                        ? t('sidebar.unpinProject', 'Unpin project')
                        : t('sidebar.pinProject', 'Pin project')}
                    </MenuItem>
                  )}
                  {onDelete && (onShare || onRename || onSettings || onOpen || onPin) && (
                    <MenuSeparator />
                  )}
                  {onDelete && (
                    <MenuItem
                      close={close}
                      onSelect={() => onDelete(project.id)}
                      icon={<Trash2 className="h-4 w-4" />}
                      destructive
                    >
                      {t('sidebar.deleteProject', 'Delete project')}
                    </MenuItem>
                  )}
                </>
              )}
            </Menu>
          </>
        )}
      />
      {open && projectSessions.length === 0 && (
        <p className="flex h-8 items-center px-2.5 text-sm text-muted-foreground">
          {t('noChats', 'No chats yet')}
        </p>
      )}
      {open && projectSessions.slice(0, shownCount).map(renderSession)}
      {open && projectSessions.length > PROJECT_CHATS_SHOW_LIMIT && (
        <button type="button" onClick={toggleShowAll} className={QUIET_ROW}>
          {showAllChats ? t('showLess', 'Show less') : t('showMore', 'Show more')}
        </button>
      )}
    </div>
  );
}

/** What a chat asks for stays in view on its project while the chat itself is folded away. */
function HiddenChatsState({ sessions }: { sessions: readonly SidebarSession[] }) {
  const { t } = useUiTranslation('chat');
  const className = 'ms-auto shrink-0 text-xs text-foreground group-hover/projrow:hidden';
  if (sessions.some((s) => s.needsYou)) {
    return <span className={className}>{t('sidebar.needsYou', 'Needs you')}</span>;
  }
  if (sessions.some((s) => s.runState === 'running')) return <RunningState className={className} />;
  if (sessions.some((s) => s.unread)) {
    return <span className={className}>{t('sidebar.unread', 'Unread')}</span>;
  }
  return null;
}
