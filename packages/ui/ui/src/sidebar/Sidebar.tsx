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
  ChevronRight,
  Folder,
  List,
  MoreHorizontal,
  Pin,
  Plus,
  Search,
  SlidersHorizontal,
  SquarePen,
} from '@agiworkforce/icons';
import { cn } from '../cn';
import { useUiTranslation, type UiTranslate, type UiTranslatePlural } from '../i18n';
import { isApplePlatform, useApplePlatform } from '../platformKeys';
import { Spinner } from '../primitives/Spinner';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../primitives/Tooltip';
import { isBehindModalLayer } from './escape-guard';
import {
  FoldedListRow,
  SIDEBAR_TOOLTIP_DELAY_MS,
  SidebarTopRow,
  ariaChords,
  chatsWaiting,
} from './SidebarHead';
import {
  COLUMN_ICON,
  COLUMN_ROW,
  FOCUS_RING,
  HEADING_ACTION,
  ListSection,
  ProjectRows,
  QUIET_ROW,
  chatsOfProject,
  firstChatsOfProject,
  useSectionMoves,
} from './SidebarSections';
import { isMenuPanelOpen, Menu, MenuItem } from './Menu';
import { RowLink } from './RowLink';
import { SessionItem, type SessionItemHandlers } from './SessionItem';
import { newestFirst, staysListed } from './order';
import { isRenameWaiting, useWaitingRename } from './rename-draft';
import { sectionOrderFrom, type SidebarSectionId } from './section-order';
import { useShortViewport } from './useShortViewport';
import {
  SIDEBAR_EXPANDED_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  clampSidebarWidth,
} from './width';
import { NEW_CHAT_SHORTCUT, OPEN_SEARCH_SHORTCUT } from './searchShortcut';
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
  /** Projects stand among the chats, so no row is drawn until both are there and none is pushed down. */
  isLoadingProjects?: boolean;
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
  /** The narrowest the list may be dragged, where its first row holds more than on the web. */
  narrowest?: number;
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
  /** The keys that start a new chat here, where they are not the ones of the web page. */
  newChatShortcut?: string | undefined;
  /**
   * Opens the Code surface. The route belongs to the host surface, so a caller
   * that has no Code destination omits this and the control does not render.
   */
  onOpenCode?: () => void;
  /**
   * Opens the full list of chats and tasks, the last row of Recents. A host with
   * no such page omits it and Recents pages through the history itself.
   */
  onOpenAllChats?: () => void;
  allChatsHref?: string;
  onToggleCollapse?: () => void;
  /** Set where the list opens over the page: whether it is open, and the id of that sheet. */
  sheet?: { open: boolean; id: string } | undefined;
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
  /** The person's order of Pinned, Projects and Recents. */
  sectionOrder?: readonly string[];
  onSectionOrderChange?: (order: SidebarSectionId[]) => void;
  navExtraSlot?: React.ReactNode;
  footerSlot?: React.ReactNode;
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

const NO_SESSIONS: SidebarSession[] = [];

const SELECTED_ROW = 'bg-[var(--chat-surface-selected)] hover:bg-[var(--chat-surface-selected)]';

/** The newest chats Recents lists before the way to all of them. */
const RECENTS_SHOWN = 20;

/** Every page builds the list anew, so the place the person scrolled to is kept outside it. */
let listScrollTop = 0;
const restoreListScroll = (list: HTMLDivElement | null) => {
  if (list) list.scrollTop = listScrollTop;
};

function shiftedShortcutLabel({ key }: { key: string }, isMac: boolean): string {
  return isMac ? `⇧⌘${key}` : `Shift+Ctrl+${key}`;
}

export function openSearchShortcutLabel(isMac: boolean = isApplePlatform()): string {
  return shiftedShortcutLabel(OPEN_SEARCH_SHORTCUT, isMac);
}

export function newChatShortcutLabel(isMac: boolean = isApplePlatform()): string {
  return shiftedShortcutLabel(NEW_CHAT_SHORTCUT, isMac);
}

export function openSearchAriaKeyShortcuts(isMac: boolean | null = isApplePlatform()): string {
  return ariaChords(isMac, `Shift+${OPEN_SEARCH_SHORTCUT.key}`);
}

export function Sidebar(props: SidebarProps) {
  const {
    sessions: loadedSessions,
    activeSessionId,
    projects = [],
    isLoading: isLoadingSessions = false,
    isLoadingProjects = false,
    error = null,
    onRetryLoad,
    hasMoreSessions = false,
    isLoadingMoreSessions = false,
    onLoadMoreSessions,
    className,
    collapsed = false,
    width = SIDEBAR_EXPANDED_WIDTH,
    narrowest = SIDEBAR_MIN_WIDTH,
    onWidthChange,
    isSimpleMode = false,
    budgetPercent = 0,
    budgetWindowLabel,
    budgetWindow,
    budgetResetLabel,
    showUsageWidget = false,
    onNewChat,
    newChatShortcut,
    onOpenCode,
    onOpenAllChats,
    allChatsHref,
    onToggleCollapse,
    sheet,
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
    sectionOrder,
    onSectionOrderChange,
    navExtraSlot,
    footerSlot,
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

  const sessions = isLoadingProjects ? NO_SESSIONS : loadedSessions;
  const isLoading = isLoadingSessions || isLoadingProjects;

  const { t } = useUiTranslation('chat');
  const { t: tCommon } = useUiTranslation('common');
  const isMac = useApplePlatform();

  const [archivedViewRequested, setArchivedViewRequested] = useState(false);
  const [pinnedFolded, setPinnedFolded] = useState(false);
  const [recentsFolded, setRecentsFolded] = useState(false);
  const [focusedRow, setFocusedRow] = useState<{ id: string; index: number } | null>(null);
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

  const firstUnpinnedProjects = useMemo(() => {
    const holdsListed = new Set(
      sessions
        .filter((s) => !s.archived && staysListed(s, activeSessionId))
        .map((s) => s.projectId),
    );
    return unpinnedProjects.filter(
      (project, index) => index < PROJECTS_SHOW_LIMIT || holdsListed.has(project.id),
    );
  }, [unpinnedProjects, sessions, activeSessionId]);
  const visibleUnpinnedProjects = showAllProjects ? unpinnedProjects : firstUnpinnedProjects;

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

  const listsAllElsewhere = Boolean(onOpenAllChats) && !showArchived;
  const shownRecent = useMemo(
    () =>
      listsAllElsewhere
        ? recent.filter((s, index) => index < RECENTS_SHOWN || staysListed(s, activeSessionId))
        : recent,
    [listsAllElsewhere, recent, activeSessionId],
  );

  const [localOrder, setLocalOrder] = useState<readonly string[] | undefined>(undefined);
  const savedOrder = sectionOrder ?? localOrder;
  const order = useMemo(() => sectionOrderFrom(savedOrder), [savedOrder]);
  const pinnedFirst = order.indexOf('pinned') < order.indexOf('recents');

  const visible = useMemo(() => {
    const shownPinned = pinnedFolded ? [] : pinned;
    const listed = recentsFolded ? [] : shownRecent;
    return pinnedFirst ? [...shownPinned, ...listed] : [...listed, ...shownPinned];
  }, [pinned, shownRecent, pinnedFolded, recentsFolded, pinnedFirst]);

  // The keyboard stays with its chat when the list is ordered anew; its old place counts
  // only once the chat has left the list.
  const focusedIndex = useMemo(() => {
    if (!focusedRow) return -1;
    const index = visible.findIndex((session) => session.id === focusedRow.id);
    if (index >= 0) return index;
    return focusedRow.index < visible.length ? focusedRow.index : -1;
  }, [focusedRow, visible]);
  const focusRow = useCallback(
    (index: number) => {
      const session = visible[index];
      if (session) setFocusedRow({ id: session.id, index });
    },
    [visible],
  );

  // The project of the open chat is open until the person says otherwise, so the open chat is in view.
  const activeProjectId = useMemo(
    () => sessions.find((s) => s.id === activeSessionId)?.projectId,
    [sessions, activeSessionId],
  );
  const toggleAllChats = useCallback((projectId: string) => {
    setProjectShowAllChats((shown) => {
      const next = new Set(shown);
      if (!next.delete(projectId)) next.add(projectId);
      return next;
    });
  }, []);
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
    if (
      !firstChatsOfProject(chatsOfProject(sessions, project.id), activeSessionId).includes(chat)
    ) {
      setProjectShowAllChats((current) => new Set(current).add(project.id));
    }
  };

  // A name still being written goes on in its chat's row, so the list opens where that row is.
  // Until the row is there the name waits: it may be on its way with the chats or the projects.
  const waitingFor = useWaitingRename();
  const sheetOpen = sheet?.open;
  const placeWaitingRename = () => {
    // A row that came with this same pass has taken the name since the render.
    if (!waitingFor || !isRenameWaiting(waitingFor)) return;
    const chat = sessions.find(({ id }) => id === waitingFor);
    if (!chat) return;
    if (!collapsed) bringIntoView(chat);
    else if (!sheetOpen) onToggleCollapse?.();
  };
  const placeWaitingRenameRef = useRef(placeWaitingRename);
  useLayoutEffect(() => {
    placeWaitingRenameRef.current = placeWaitingRename;
  });
  useLayoutEffect(() => {
    if (waitingFor) placeWaitingRenameRef.current();
  }, [waitingFor, sessions, projects, collapsed, sheetOpen]);

  /*
   * `visible` counts RENDERED rows, so folding every heading emptied it and the
   * list claimed "No chats yet" under a heading with 50 chats in it.
   * Emptiness is a property of the filtered set, not of which headings are open.
   */
  const hasMatchingConversations = filtered.length > 0 || pinned.length > 0;
  const moreExist =
    hasMoreSessions &&
    Boolean(onLoadMoreSessions) &&
    (hasMatchingConversations || sessions.length > 0);
  const showLoadMore = moreExist && !listsAllElsewhere;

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
    if (focusedIndex >= 0) return focusedIndex;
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
        focusRow(focusedIndex + 1 >= visible.length ? 0 : focusedIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        pendingFocusRef.current = true;
        focusRow(focusedIndex - 1 < 0 ? visible.length - 1 : focusedIndex - 1);
      } else if (e.key === 'Home' && focusedIndex >= 0) {
        e.preventDefault();
        pendingFocusRef.current = true;
        focusRow(0);
      } else if (e.key === 'End' && focusedIndex >= 0) {
        e.preventDefault();
        pendingFocusRef.current = true;
        focusRow(visible.length - 1);
      } else if (e.key === 'Escape' && focusedIndex >= 0) {
        e.preventDefault();
        rowButtonAt(focusedIndex)?.blur();
        setFocusedRow(null);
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
          setFocusedRow(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, focusedIndex, focusRow, onSelect, rowButtonAt]);

  const handleListFocus = useCallback(
    (event: React.FocusEvent<HTMLDivElement>) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>(
        '[data-sidebar-session-index]',
      );
      if (!row) return;
      const index = Number(row.dataset['sidebarSessionIndex']);
      if (Number.isNaN(index)) return;
      focusRow(index);
    },
    [focusRow],
  );

  const handleListBlur = useCallback((event: React.FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as HTMLElement | null;
    if (next && event.currentTarget.contains(next)) return;
    setFocusedRow(null);
  }, []);

  const renderSessionItem = useCallback(
    (session: SidebarSession, underProject = false) => (
      <SessionItem
        session={session}
        underProject={underProject}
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
      <React.Fragment key={session.id}>{renderSessionItem(session, true)}</React.Fragment>
    ),
    [renderSessionItem],
  );

  const defaultRenderNavLink = useCallback((item: SidebarNavItem) => {
    const Icon = item.icon;
    const row = {
      'aria-current': item.isActive ? ('page' as const) : undefined,
      className: cn(COLUMN_ROW, item.isActive && SELECTED_ROW),
    };
    const words = (
      <>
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
      </>
    );
    return item.href ? (
      <RowLink key={item.id} href={item.href} onOpen={item.onClick} {...row}>
        {words}
      </RowLink>
    ) : (
      <button key={item.id} type="button" onClick={item.onClick} {...row}>
        {words}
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
  // Folding puts another button in the place of this one, so the keyboard moves on to that one.
  const foldFocusedRef = useRef(false);
  useLayoutEffect(() => {
    if (foldFocusedRef.current)
      navRef.current?.querySelector<HTMLElement>('[data-sidebar-fold]')?.focus();
  }, [collapsed]);
  const foldFocus = {
    onFocus: (event: React.FocusEvent) => {
      foldFocusedRef.current = (event.target as Element).matches('[data-sidebar-fold]');
    },
    onBlur: () => {
      foldFocusedRef.current = false;
    },
  };
  const handleFold = (event: React.MouseEvent) => {
    if (!isKeyPress(event)) foldFocusedRef.current = false;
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
    focusRow(before);
  }, [focusRow, visible.length]);

  const setOrder = onSectionOrderChange ?? setLocalOrder;
  const projectsShown = projectListEnabled && !showArchived;
  const pinnedCount = pinned.length + (projectsShown ? pinnedProjects.length : 0);
  const showRecentsHeading =
    recent.length > 0 || showOrganizeMenu || (pinned.length > 0 && !showArchived);
  const shownSections = order.filter(
    (id) =>
      (id === 'pinned' && pinnedCount > 0) ||
      (id === 'projects' && projectsShown && unpinnedProjects.length > 0) ||
      (id === 'recents' && showRecentsHeading),
  );
  const moves = useSectionMoves(order, shownSections, setOrder);

  if (collapsed) {
    return (
      <nav
        ref={navRef}
        aria-label={t('sidebar.navLabel', 'Chat history')}
        {...foldFocus}
        data-sidebar-folded=""
        className="w-0 shrink-0"
      >
        {onToggleCollapse && (
          <FoldedListRow
            onOpen={handleFold}
            waiting={chatsWaiting(loadedSessions, activeSessionId)}
            onNewChat={onNewChat}
            expanded={sheet?.open ?? false}
            {...(sheet ? { controls: sheet.id } : {})}
          />
        )}
        {/* The foot counts what is new for the person, so it lives on while the list is folded. */}
        {footerSlot && <div hidden>{footerSlot}</div>}
      </nav>
    );
  }

  const newProjectLabel = t('sidebar.newProject', 'New project');
  const newProjectButton = (
    <button
      type="button"
      aria-label={newProjectLabel}
      title={newProjectLabel}
      onClick={onProjectCreate}
      className={HEADING_ACTION}
    >
      <Plus className="h-4 w-4" aria-hidden="true" />
    </button>
  );
  const organizeMenu = (setMenuOpen: (open: boolean) => void) => (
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
        </>
      )}
    </Menu>
  );
  const renderProject = (project: SidebarProject) => (
    <ProjectRows
      key={project.id}
      project={project}
      sessions={sessions}
      activeSessionId={activeSessionId}
      open={projectOpenById[project.id] ?? project.id === activeProjectId}
      onOpenChange={setProjectOpen}
      showsAllChats={projectShowAllChats.has(project.id)}
      onToggleAllChats={toggleAllChats}
      onOpen={onProjectOpen}
      onNewChat={onProjectNewChat}
      onRename={onProjectRename}
      onShare={onProjectShare}
      onSettings={onProjectSettings}
      onPin={onProjectPin}
      onDelete={onProjectDelete}
      renderSession={renderProjectSessionRow}
    />
  );
  const recentRows = (
    <>
      {!recentsFolded && shownRecent.map(renderSessionRow)}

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

      {!hasMatchingConversations && !isLoading && !showLoadFailure && !moreExist && (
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

      {listsAllElsewhere && onOpenAllChats && sessions.length > 0 && !recentsFolded && (
        <AllChatsLink
          href={allChatsHref}
          onOpen={onOpenAllChats}
          label={t('sidebar.viewAllChats', 'View all')}
          accessibleLabel={t('sidebar.viewAllChatsLabel', 'View all chats and tasks')}
        />
      )}
    </>
  );

  return (
    <nav
      ref={navRef}
      aria-label={t('sidebar.navLabel', 'Chat history')}
      {...foldFocus}
      className={cn(
        // inset-auto is load-bearing: the root is positioned only so its own
        // descendants can anchor to it, and it is never itself offset. Without
        // saying so, a narrow container resolved its inline end to 100% and
        // pushed the whole sidebar exactly one container-width off-canvas,
        // which is what left the mobile drawer rendering as an empty panel.
        'relative inset-auto flex shrink-0 flex-col border-e border-[var(--chat-border-subtle)] bg-[var(--chat-sidebar-bg)]',
        // The chat keeps 640 beside a dragged list, as it does in Code.
        onWidthChange && 'max-w-[max(272px,calc(100vw-640px))]',
        className,
      )}
      style={{ width: Math.max(width, narrowest) }}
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
        <div className="flex flex-col gap-0.5 px-2 pt-1.5">
          <SidebarRow
            icon={SquarePen}
            label={t('sidebar.newChatAction', 'New chat')}
            shortcut={newChatShortcut ?? newChatShortcutLabel(isMac === true)}
            onClick={onNewChat}
          />
          <SidebarRow
            icon={Search}
            label={tCommon('search', 'Search')}
            shortcut={openSearchShortcutLabel(isMac === true)}
            aria-keyshortcuts={openSearchAriaKeyShortcuts(isMac)}
            onClick={onOpenSearch}
          />
        </div>
      </div>

      {/* The destinations and the chats share one scroll region. They used to be
          siblings of the pinned footer, so on a short viewport (1280x600) the
          fixed header, nav and footer left the `flex-1` list a 20px window that
          could not fit even its own heading. */}
      <div
        data-sidebar-region="list"
        ref={restoreListScroll}
        onScroll={(event) => {
          listScrollTop = event.currentTarget.scrollTop;
        }}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-2 [scrollbar-width:thin]"
      >
        {!isSimpleMode && (directNavItems.length + moreNavItems.length > 0 || archivedRow) && (
          <div className="flex shrink-0 flex-col gap-0.5 px-2 pt-0.5">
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
                  <div id={navMoreListId} className="flex flex-col gap-0.5">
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
          className="flex flex-1 flex-col px-2"
          onFocus={handleListFocus}
          onBlur={handleListBlur}
        >
          <span className="sr-only" aria-live="polite">
            {moves.announcement}
          </span>
          {order.map((id) => {
            if (id === 'pinned') {
              return pinnedCount > 0 ? (
                <ListSection
                  key={id}
                  id={id}
                  label={t('sidebar.pinned', 'Pinned')}
                  open={!pinnedFolded}
                  onToggle={() => setPinnedFolded(!pinnedFolded)}
                  moves={moves}
                >
                  {!pinnedFolded && (
                    <>
                      {projectsShown && pinnedProjects.map(renderProject)}
                      {pinned.map(renderSessionRow)}
                    </>
                  )}
                </ListSection>
              ) : null;
            }
            if (id === 'projects') {
              return projectsShown && unpinnedProjects.length > 0 ? (
                <ListSection
                  key={id}
                  id={id}
                  label={t('sidebar.projects', 'Projects')}
                  open={!projectsSectionCollapsed}
                  onToggle={() => setProjectsToggled(!projectsSectionCollapsed)}
                  moves={moves}
                  {...(onProjectCreate ? { actions: () => newProjectButton } : {})}
                >
                  {!projectsSectionCollapsed && (
                    <>
                      {visibleUnpinnedProjects.map(renderProject)}
                      {unpinnedProjects.length > firstUnpinnedProjects.length && (
                        <button
                          type="button"
                          onClick={() => setShowAllProjects(!showAllProjects)}
                          className={cn(QUIET_ROW, 'ps-9')}
                        >
                          {showAllProjects
                            ? t('showLess', 'Show less')
                            : t('showMore', 'Show more')}
                        </button>
                      )}
                    </>
                  )}
                </ListSection>
              ) : null;
            }
            return showRecentsHeading ? (
              <ListSection
                key={id}
                id={id}
                label={t('sidebar.recents', 'Recents')}
                open={!recentsFolded}
                onToggle={() => setRecentsFolded(!recentsFolded)}
                moves={moves}
                {...(showOrganizeMenu ? { actions: organizeMenu } : {})}
              >
                {recentRows}
              </ListSection>
            ) : (
              <div key={id} data-sidebar-region={id} className="mt-5 flex flex-col gap-0.5">
                {recentRows}
              </div>
            );
          })}
        </div>
      </div>

      {/* Extra slot above footer */}
      {navExtraSlot}

      {(footerSlot || showUsageWidget) && (
        <div
          data-sidebar-region="footer"
          className="flex h-12 shrink-0 items-center gap-0.5 border-t border-[var(--chat-border-subtle)] px-2 pointer-coarse:h-14"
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
          narrowest={narrowest}
          label={t('sidebar.resize', 'Width of the list')}
          onWidthChange={onWidthChange}
        />
      )}
    </nav>
  );
}

/** A row of the column that leads to a page. */
export function SidebarPageRow({
  icon: Icon,
  label,
  className,
  ...props
}: Omit<React.ComponentProps<typeof RowLink>, 'children'> & {
  icon: SidebarIconComponent;
  label: string;
}) {
  return (
    <RowLink aria-label={label} className={cn(COLUMN_ROW, className)} {...props}>
      <Icon className={COLUMN_ICON} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </RowLink>
  );
}

/** One row of the column, an icon and a word. */
export function SidebarRow({
  icon: Icon,
  label,
  shortcut,
  className,
  children,
  ref,
  ...props
}: React.ComponentProps<'button'> & {
  icon: SidebarIconComponent;
  label: string;
  /** The keys that do the same, shown at the end of the row on hover and on focus. */
  shortcut?: string;
}) {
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
      {shortcut && (
        <kbd
          aria-hidden="true"
          className="hidden shrink-0 font-sans text-xs text-muted-foreground group-hover/row:inline group-focus-visible/row:inline"
        >
          {shortcut}
        </kbd>
      )}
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

const RING_RADIUS = 7;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/** How much of the plan is used. */
function UsageRing({ percent }: { percent: number }) {
  const used = Math.min(Math.max(percent, 0), 100);
  return (
    <svg
      viewBox="0 0 16 16"
      className="h-4 w-4 -rotate-90"
      fill="none"
      strokeWidth={2}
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
          className="stroke-foreground"
        />
      )}
    </svg>
  );
}

function WidthHandle({
  listRef,
  width,
  narrowest,
  label,
  onWidthChange,
}: {
  listRef: React.RefObject<HTMLElement | null>;
  width: number;
  narrowest: number;
  label: string;
  onWidthChange: (width: number) => void;
}) {
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);
  const widest = useWidestList();
  const shownWidth = Math.min(Math.max(width, narrowest), widest);
  const fit = (value: number) => Math.min(clampSidebarWidth(value, narrowest), widest);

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
      Home: narrowest,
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
      aria-valuemin={narrowest}
      aria-valuemax={widest}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onDoubleClick={() => onWidthChange(SIDEBAR_EXPANDED_WIDTH)}
      onKeyDown={onKeyDown}
      className="absolute inset-y-0 -end-1.75 z-[var(--z-control)] w-3 cursor-col-resize touch-none outline-none after:absolute after:inset-y-0 after:end-1.5 after:w-px after:transition-colors hover:after:bg-[var(--chat-border-strong)] focus-visible:after:w-0.5 focus-visible:after:bg-[var(--focus-ring)] motion-reduce:after:transition-none"
    />
  );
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
  if (!href) {
    return (
      <button type="button" onClick={onOpen} aria-label={accessibleLabel} className={QUIET_ROW}>
        {label}
      </button>
    );
  }
  return (
    <RowLink href={href} aria-label={accessibleLabel} onOpen={onOpen} className={QUIET_ROW}>
      {label}
    </RowLink>
  );
}

const EMPTY_NAV_ITEMS: SidebarNavItem[] = [];

const PROJECTS_SHOW_LIMIT = 3;
const ROW_CONTROL_SELECTOR = 'button, a[href], [role="button"], [role="menuitem"]';
