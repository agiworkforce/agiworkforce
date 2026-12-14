'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  Folder,
  FolderOpen,
  List,
  MessageSquare,
  MoreHorizontal,
  PanelLeft,
  Pencil,
  Pin,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  SquarePen,
  TerminalSquare,
  Trash2,
  Upload,
} from '@agiworkforce/icons';
import { cn } from '../cn';
import { useUiTranslation, type UiTranslate, type UiTranslatePlural } from '../i18n';
import { isApplePlatform, useApplePlatform } from '../platformKeys';
import { Spinner } from '../primitives/Spinner';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../primitives/Tooltip';
import { isMenuPanelOpen, Menu, MenuItem, MenuSeparator } from './Menu';
import { SessionItem, type SessionItemHandlers } from './SessionItem';
import { getTemporalGroup, TEMPORAL_LABELS, toSafeDate } from './temporal';
import { newestFirst } from './order';
import { useShortViewport } from './useShortViewport';
import { OPEN_SEARCH_SHORTCUT, TOGGLE_SIDEBAR_SHORTCUT } from './searchShortcut';
import { resolveProjectIcon, resolveProjectAccentHex, hasKnownProjectIcon } from './project-icons';
import type {
  SidebarMode,
  SidebarNavIndicator,
  SidebarNavItem,
  SidebarProject,
  SidebarSession,
  SidebarTemporalGroup,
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

const DEFAULT_EXPANDED: SidebarTemporalGroup[] = ['today', 'yesterday', 'thisWeek'];
/** The persistent sidebar's widths, expanded and collapsed to its icon rail. */
export const SIDEBAR_EXPANDED_WIDTH = 260;
export const SIDEBAR_RAIL_WIDTH = 52;
const ROW_FOCUSABLE_SELECTOR = 'a, button';

// Long enough not to flash on a sweep across the rail, short enough to read.
export const SIDEBAR_TOOLTIP_DELAY_MS = 200;

// Every control gets the ring: an unlabelled rail icon with no ring is
// indistinguishable from its neighbours under keyboard focus.
const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]';

const SURFACE_SEGMENT = cn(
  'flex h-8 items-center justify-center rounded-md px-3 text-sm font-medium transition-colors pointer-coarse:h-11',
  FOCUS_RING,
);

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
    onOpenCustomInstructions,
    onMarkUnread,
  } = props;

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
  const { t: tCommon } = useUiTranslation('common');
  const isMac = useApplePlatform();
  const codeLabel = t('sidebar.codeAction', 'Code');

  const [archivedViewRequested, setArchivedViewRequested] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<SidebarTemporalGroup>>(
    new Set(DEFAULT_EXPANDED),
  );
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [showAllProjects, setShowAllProjects] = useState(false);
  const shortViewport = useShortViewport();
  const [projectsToggled, setProjectsToggled] = useState<boolean | null>(null);
  const projectsSectionCollapsed = projectsToggled ?? shortViewport;
  const [expandedProjectIds, setExpandedProjectIds] = useState<Set<string>>(new Set());
  const [projectShowAllChats, setProjectShowAllChats] = useState<Set<string>>(new Set());
  const [recentsHeaderMenuOpen, setRecentsHeaderMenuOpen] = useState(false);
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

  const PROJECTS_SHOW_LIMIT = 3;
  const showOrganizeMenu =
    projectListEnabled && (pinnedProjects.length > 0 || unpinnedProjects.length > 0);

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

  useEffect(() => {
    if (archivedViewRequested && archivedCount === 0) setArchivedViewRequested(false);
  }, [archivedViewRequested, archivedCount]);

  const filtered = useMemo(() => {
    const base = showArchived
      ? sessions.filter((s) => s.archived === true)
      : sessions.filter((s) => !s.archived);
    if (organizeMode === 'by-project' && projectListEnabled) {
      return base.filter((s) => !s.projectId);
    }
    return base;
  }, [sessions, showArchived, organizeMode, projectListEnabled]);

  const pinned = useMemo(() => filtered.filter((s) => s.pinned).sort(newestFirst), [filtered]);

  const grouped = useMemo(() => {
    const groups = new Map<SidebarTemporalGroup, SidebarSession[]>();
    filtered
      .filter((s) => !s.pinned)
      .forEach((s) => {
        const group = getTemporalGroup(toSafeDate(s.updatedAt));
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group)!.push(s);
      });
    groups.forEach((arr) => arr.sort(newestFirst));
    return groups;
  }, [filtered]);

  const visible = useMemo(() => {
    const out: SidebarSession[] = [...pinned];
    grouped.forEach((arr, group) => {
      if (expandedGroups.has(group)) out.push(...arr);
    });
    return out;
  }, [pinned, grouped, expandedGroups]);

  /*
   * `visible` counts RENDERED rows, so collapsing every temporal group emptied
   * it and the rail claimed "No conversations yet" directly under a group
   * header reading "(50)". Emptiness is a property of the filtered set, not of
   * which groups happen to be open.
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

  const toggleGroup = useCallback((group: SidebarTemporalGroup) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  }, []);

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
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return;
      }
      if (visible.length === 0) return;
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

  const renderSessionRow = useCallback(
    (session: SidebarSession) => {
      const globalIndex = visible.findIndex((c) => c.id === session.id);
      return (
        <div key={session.id} data-sidebar-session-index={globalIndex}>
          <SessionItem
            session={session}
            isActive={session.id === activeSessionId}
            isKeyboardFocused={globalIndex === focusedIndex}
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
            onOpenCustomInstructions={onOpenCustomInstructions}
            onMarkUnread={onMarkUnread}
          />
        </div>
      );
    },
    [
      visible,
      activeSessionId,
      focusedIndex,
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
      onOpenCustomInstructions,
      onMarkUnread,
    ],
  );

  const defaultRenderNavLink = useCallback((item: SidebarNavItem) => {
    const Icon = item.icon;
    return (
      <button
        key={item.id}
        type="button"
        onClick={item.onClick}
        aria-current={item.isActive ? 'page' : undefined}
        className={cn(
          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium transition-colors pointer-coarse:min-h-11',
          FOCUS_RING,
          item.isActive
            ? 'bg-accent text-foreground'
            : 'text-muted-foreground hover:bg-accent hover:text-foreground',
        )}
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-start">{item.label}</span>
        {item.indicator ? (
          <span
            data-testid="nav-item-indicator"
            data-tone={item.indicator.tone}
            className={cn(
              'h-2 w-2 shrink-0 rounded-full',
              NAV_INDICATOR_TONE_CLASS[item.indicator.tone],
            )}
          >
            <span className="sr-only">{item.indicator.label}</span>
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

  if (collapsed) {
    const toggleLabel = t('sidebar.toggleSidebar', 'Toggle sidebar');
    return (
      <TooltipProvider delayDuration={SIDEBAR_TOOLTIP_DELAY_MS}>
        <nav
          aria-label={t('sidebar.navLabel', 'Chat history')}
          className="flex flex-col border-e border-[var(--chat-border-subtle)] bg-[var(--chat-sidebar-bg)] transition-[width] duration-moved ease-standard"
          style={{ width: SIDEBAR_RAIL_WIDTH }}
        >
          <div data-sidebar-region="rail" className="flex flex-col items-center gap-0 py-2">
            {onToggleCollapse && (
              <RailButton
                label={toggleLabel}
                accessibleName={
                  hasUnreadConversations
                    ? `${toggleLabel}, ${t('sidebar.unread', 'Unread')}`
                    : undefined
                }
                icon={PanelLeft}
                onClick={onToggleCollapse}
                showsDot={hasUnreadConversations}
                shortcut={toggleSidebarShortcutLabel(isMac === true)}
                ariaKeyShortcuts={toggleSidebarAriaKeyShortcuts(isMac)}
              />
            )}
            <RailButton
              label={t('sidebar.newChatAction', 'New chat')}
              icon={SquarePen}
              onClick={onNewChat}
            />
            {onOpenCode && (
              <RailButton label={codeLabel} icon={TerminalSquare} onClick={onOpenCode} />
            )}
            <RailButton label={tCommon('search', 'Search')} icon={Search} onClick={onOpenSearch} />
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
          {collapsedFooterSlot && (
            <div className="mt-auto flex flex-col items-center gap-1 border-t border-border py-3">
              {collapsedFooterSlot}
            </div>
          )}
        </nav>
      </TooltipProvider>
    );
  }

  return (
    <>
      <nav
        aria-label={t('sidebar.navLabel', 'Chat history')}
        className={cn(
          // inset-auto is load-bearing: the root is positioned only so its own
          // descendants can anchor to it, and it is never itself offset. Without
          // saying so, a narrow container resolved its inline end to 100% and
          // pushed the whole sidebar exactly one container-width off-canvas,
          // which is what left the mobile drawer rendering as an empty panel.
          'relative inset-auto flex flex-col border-e border-[var(--chat-border-subtle)] bg-[var(--chat-sidebar-bg)] transition-[width] duration-moved ease-standard',
          className,
        )}
        style={{ width }}
      >
        {/* Header: brand wordmark (optional) + collapse + compose + search */}
        <div
          data-sidebar-region="header"
          className="border-b border-border p-[var(--chat-sidebar-header-padding)]"
        >
          {/* Brand row, only rendered when a surface supplies a headerSlot
              (e.g. the web app-shell wordmark). Surfaces that pass no headerSlot
              stay byte-identical to the previous layout. */}
          {headerSlot && (
            <div data-sidebar-region="header-first-row" className="mb-3 flex items-center">
              {headerSlot}
            </div>
          )}
          <div
            data-sidebar-region={headerSlot ? undefined : 'header-first-row'}
            className="mb-3 flex items-center justify-between"
          >
            {onToggleCollapse && (
              <TooltipProvider delayDuration={SIDEBAR_TOOLTIP_DELAY_MS}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={onToggleCollapse}
                      aria-label={t('sidebar.toggleSidebar', 'Toggle sidebar')}
                      aria-keyshortcuts={toggleSidebarAriaKeyShortcuts(isMac)}
                      className={cn(
                        'flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11',
                        FOCUS_RING,
                      )}
                    >
                      <PanelLeft className="h-4 w-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" align="start">
                    <TooltipLabel
                      label={t('sidebar.toggleSidebar', 'Toggle sidebar')}
                      shortcut={toggleSidebarShortcutLabel(isMac === true)}
                    />
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
            <div className="ms-auto flex items-center gap-1.5">
              <TooltipProvider delayDuration={SIDEBAR_TOOLTIP_DELAY_MS}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={onOpenSearch}
                      aria-label={tCommon('search', 'Search')}
                      aria-keyshortcuts={openSearchAriaKeyShortcuts(isMac)}
                      className={cn(
                        'flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11',
                        FOCUS_RING,
                      )}
                    >
                      <Search className="h-4 w-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">
                    <TooltipLabel
                      label={tCommon('search', 'Search')}
                      shortcut={openSearchShortcutLabel(isMac === true)}
                    />
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
              <button
                type="button"
                onClick={onNewChat}
                aria-label={t('sidebar.newChatAction', 'New chat')}
                className={cn(
                  'flex items-center gap-2 rounded-lg bg-muted px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-accent pointer-coarse:min-h-11',
                  FOCUS_RING,
                )}
              >
                <SquarePen className="h-4 w-4" />
                {t('sidebar.newChatAction', 'New chat')}
              </button>
            </div>
          </div>
          {onOpenCode && (
            <div
              role="group"
              aria-label={t('sidebar.surfaceSwitch', 'Switch between Home and Code')}
              className="mb-3 grid grid-cols-2 gap-0.5 rounded-lg border border-border p-0.5"
            >
              <button
                type="button"
                onClick={onNewChat}
                aria-current="page"
                className={cn(SURFACE_SEGMENT, 'bg-accent text-foreground')}
              >
                {t('sidebar.home', 'Home')}
              </button>
              <button
                type="button"
                onClick={onOpenCode}
                aria-label={codeLabel}
                className={cn(
                  SURFACE_SEGMENT,
                  'text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                {t('sidebar.codeSegment', 'Code')}
              </button>
            </div>
          )}
        </div>

        {/* Nav rows, filters and the conversation list share one scroll region.
            They used to be siblings of the pinned footer, so on a short viewport
            (1280x600) the fixed header, nav and footer left the `flex-1` list a
            20px window that could not fit even its own "Recents" heading. */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-gutter:stable]">
          {/* Nav rows (Projects / Skills / surface-provided) */}
          {!isSimpleMode && directNavItems.length + moreNavItems.length > 0 && (
            <div className="shrink-0 space-y-0.5 border-b border-border px-2 py-1.5">
              {directNavItems.map((item) => (renderNavLink ?? defaultRenderNavLink)(item))}
              {moreNavItems.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setMoreOpen(!moreOpen)}
                    aria-expanded={moreOpen}
                    aria-controls={navMoreListId}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground pointer-coarse:min-h-11',
                      FOCUS_RING,
                    )}
                  >
                    <MoreHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="flex-1 text-start">{moreLabel}</span>
                    {moreHasBadge && !moreOpen && (
                      <span
                        data-testid="nav-more-badge"
                        className="h-2 w-2 shrink-0 rounded-full bg-[var(--chat-info)]"
                      >
                        <span className="sr-only">{t('sidebar.navMoreUpdates', 'Updates')}</span>
                      </span>
                    )}
                    <ChevronRight
                      className={cn(
                        'h-3 w-3 shrink-0 transition-transform',
                        moreOpen && 'rotate-90',
                      )}
                      aria-hidden="true"
                    />
                  </button>
                  {moreOpen && (
                    <div id={navMoreListId} className="space-y-0.5">
                      {moreNavItems.map((item) => {
                        const pinned = pinnedNavSet.has(item.id);
                        const shownDirectly = directNavIds.has(item.id);
                        if (shownDirectly && !pinned) return null;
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
                                aria-pressed={pinned}
                                aria-label={
                                  pinned
                                    ? t('sidebar.unpinNavItem', 'Unpin {{label}}', {
                                        label: item.label,
                                      })
                                    : t('sidebar.pinNavItem', 'Pin {{label}}', {
                                        label: item.label,
                                      })
                                }
                                onClick={() => onToggleNavPin(item.id, !pinned)}
                                className={cn(
                                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-compact text-muted-foreground transition-opacity hover:bg-accent hover:text-foreground focus-visible:opacity-100 group-hover/navmore:opacity-100 pointer-coarse:h-11 pointer-coarse:w-11 [@media(hover:none)]:opacity-100',
                                  FOCUS_RING,
                                  pinned ? 'text-foreground opacity-100' : 'opacity-0',
                                )}
                              >
                                <Pin className="h-3 w-3" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Archive toggle. The project folder filter that used to lead this row
              was never wired: no caller passed `onSelectProjectFilter`, so
              picking a project called `undefined?.()` and the trigger stayed
              on "All". Projects are reached from the rail and the Projects
              section below, which is also where claude.ai scopes them. */}
          {!isSimpleMode && archivedCount > 0 && (
            <div className="shrink-0 px-2 pt-1.5">
              <button
                type="button"
                onClick={() => setArchivedViewRequested((v) => !v)}
                aria-pressed={showArchived}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium transition-colors pointer-coarse:min-h-11',
                  FOCUS_RING,
                  showArchived
                    ? 'bg-accent text-foreground'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                <Archive className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 text-start">
                  {showArchived
                    ? t('sidebar.showActive', 'Show active')
                    : t('sidebar.archivedCount', 'Archived ({{count}})', { count: archivedCount })}
                </span>
              </button>
            </div>
          )}

          {/* Conversation list.
            AUDIT-FIX GOV-31: the roving-tabindex container, it owns the row
            refs, syncs the highlight with real focus, and releases it on blur. */}
          <div ref={listRef} className="flex-1" onFocus={handleListFocus} onBlur={handleListBlur}>
            <div className="p-2">
              {/* Projects section, header + pinned sub-section + unpinned list */}
              {projectListEnabled && (pinnedProjects.length > 0 || unpinnedProjects.length > 0) && (
                <div className="mb-4">
                  {/* Section header row: "Projects" + collapse chevron + "+" + "..." */}
                  <div className="group/projhdr mb-1 flex items-center gap-1 px-2 py-0.5">
                    <button
                      type="button"
                      onClick={() => setProjectsToggled(!projectsSectionCollapsed)}
                      aria-label={
                        projectsSectionCollapsed
                          ? t('sidebar.expandProjects', 'Expand projects')
                          : t('sidebar.collapseProjects', 'Collapse projects')
                      }
                      className={cn(
                        'flex min-h-6 min-w-0 flex-1 items-center gap-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground transition-colors pointer-coarse:min-h-11',
                        FOCUS_RING,
                      )}
                    >
                      <span>{t('sidebar.projects', 'Projects')}</span>
                      <ChevronRight
                        className={cn(
                          'h-3 w-3 shrink-0 transition-transform',
                          !projectsSectionCollapsed && 'rotate-90',
                        )}
                      />
                    </button>
                    {/* Right-side actions (ChatGPT pattern): hidden at rest, revealed
                      on header hover or keyboard focus-within (a11y: hover-only
                      affordances must also appear on focus). */}
                    <div
                      className={cn(
                        'flex shrink-0 items-center gap-0.5 transition-opacity',
                        'opacity-0 group-hover/projhdr:opacity-100 group-focus-within/projhdr:opacity-100 [@media(hover:none)]:opacity-100',
                      )}
                    >
                      {onProjectCreate && (
                        <button
                          type="button"
                          aria-label={t('sidebar.newProject', 'New project')}
                          title={t('sidebar.newProject', 'New project')}
                          onClick={(e) => {
                            e.stopPropagation();
                            onProjectCreate();
                          }}
                          className={cn(
                            'flex h-6 w-6 items-center justify-center rounded-compact text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [@media(hover:none)]:h-11 [@media(hover:none)]:w-11',
                            FOCUS_RING,
                          )}
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {!projectsSectionCollapsed && (
                    <>
                      {/* Pinned sub-section */}
                      {pinnedProjects.length > 0 && (
                        <div className="mb-2">
                          <div className="mb-0.5 px-3 py-0.5 text-[13px] font-semibold text-muted-foreground">
                            {t('sidebar.pinned', 'Pinned')}
                          </div>
                          {pinnedProjects.map((project) => (
                            <ProjectRow
                              key={project.id}
                              project={project}
                              sessions={sessions}
                              activeSessionId={activeSessionId}
                              expandedProjectIds={expandedProjectIds}
                              setExpandedProjectIds={setExpandedProjectIds}
                              projectShowAllChats={projectShowAllChats}
                              setProjectShowAllChats={setProjectShowAllChats}
                              onOpen={onProjectOpen}
                              onNewChat={onProjectNewChat}
                              onRename={onProjectRename}
                              onShare={onProjectShare}
                              onSettings={onProjectSettings}
                              onPin={onProjectPin}
                              onDelete={onProjectDelete}
                              onSelectSession={onSelect}
                              getSessionHref={getSessionHref}
                            />
                          ))}
                        </div>
                      )}

                      {/* Unpinned list */}
                      {visibleUnpinnedProjects.map((project) => (
                        <ProjectRow
                          key={project.id}
                          project={project}
                          sessions={sessions}
                          activeSessionId={activeSessionId}
                          expandedProjectIds={expandedProjectIds}
                          setExpandedProjectIds={setExpandedProjectIds}
                          projectShowAllChats={projectShowAllChats}
                          setProjectShowAllChats={setProjectShowAllChats}
                          onOpen={onProjectOpen}
                          onNewChat={onProjectNewChat}
                          onRename={onProjectRename}
                          onShare={onProjectShare}
                          onSettings={onProjectSettings}
                          onPin={onProjectPin}
                          onDelete={onProjectDelete}
                          onSelectSession={onSelect}
                          getSessionHref={getSessionHref}
                        />
                      ))}
                      {!showAllProjects && unpinnedProjects.length > PROJECTS_SHOW_LIMIT && (
                        <button
                          type="button"
                          onClick={() => setShowAllProjects(true)}
                          className={cn(
                            'mt-0.5 w-full rounded-md px-3 py-1.5 text-start text-xs text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11 pointer-coarse:text-sm',
                            FOCUS_RING,
                          )}
                        >
                          {t('showMore', 'Show more')}
                        </button>
                      )}
                      {showAllProjects && unpinnedProjects.length > PROJECTS_SHOW_LIMIT && (
                        <button
                          type="button"
                          onClick={() => setShowAllProjects(false)}
                          className={cn(
                            'mt-0.5 w-full rounded-md px-3 py-1.5 text-start text-xs text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11 pointer-coarse:text-sm',
                            FOCUS_RING,
                          )}
                        >
                          {t('showLess', 'Show less')}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}

              {(pinned.length > 0 || grouped.size > 0 || showOrganizeMenu) && (
                <div
                  data-sidebar-region="recents-header"
                  className="group/recentshdr mb-1 flex items-center gap-1 px-3 py-0.5"
                >
                  <h2 className="min-w-0 flex-1 text-[13px] font-semibold text-muted-foreground">
                    {t('sidebar.recents', 'Recents')}
                  </h2>
                  {showOrganizeMenu && (
                    <div
                      className={cn(
                        'flex shrink-0 items-center transition-opacity',
                        'opacity-0 group-hover/recentshdr:opacity-100 group-focus-within/recentshdr:opacity-100 [@media(hover:none)]:opacity-100',
                        recentsHeaderMenuOpen && 'opacity-100',
                      )}
                    >
                      <Menu
                        align="end"
                        onOpenChange={setRecentsHeaderMenuOpen}
                        trigger={({ toggle }) => (
                          <button
                            type="button"
                            aria-label={t('sidebar.organizeChats', 'Organize chats')}
                            title={t('sidebar.organizeChats', 'Organize chats')}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggle();
                            }}
                            className={cn(
                              'flex h-6 w-6 items-center justify-center rounded-compact text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [@media(hover:none)]:h-11 [@media(hover:none)]:w-11',
                              FOCUS_RING,
                            )}
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                        menuClassName="w-52"
                      >
                        {({ close }) => (
                          <>
                            {/* Non-interactive section label */}
                            <div className="px-2 py-1 text-caption font-semibold text-muted-foreground">
                              {t('sidebar.organizeChats', 'Organize chats')}
                            </div>
                            <MenuSeparator />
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
                    </div>
                  )}
                  {onOpenAllChats && (
                    <AllChatsLink
                      href={allChatsHref}
                      onOpen={onOpenAllChats}
                      label={t('sidebar.viewAllChats', 'View all')}
                      accessibleLabel={t('sidebar.viewAllChatsLabel', 'View all chats and tasks')}
                    />
                  )}
                </div>
              )}

              {pinned.length > 0 && (
                <div className="mb-4">
                  <div className="mb-2 flex items-center gap-1 px-3 text-[13px] font-semibold text-muted-foreground">
                    <Pin className="h-3 w-3" /> {t('sidebar.pinned', 'Pinned')}
                  </div>
                  {pinned.map(renderSessionRow)}
                </div>
              )}

              {Array.from(grouped.entries()).map(([group, convs]) => {
                const isExpanded = expandedGroups.has(group);
                return (
                  <div key={group} className="mb-4">
                    <button
                      type="button"
                      onClick={() => toggleGroup(group)}
                      aria-expanded={isExpanded}
                      className={cn(
                        'flex w-full items-center gap-2 px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11',
                        FOCUS_RING,
                      )}
                    >
                      <ChevronRight
                        className={cn('h-3 w-3 transition-transform', isExpanded && 'rotate-90')}
                      />
                      <span className="flex items-center gap-1">
                        {group === 'today' && <Calendar className="h-3 w-3" />}
                        {group === 'yesterday' && <Clock className="h-3 w-3" />}
                        {t(`sidebar.temporal.${group}`, TEMPORAL_LABELS[group])}
                      </span>
                    </button>
                    {isExpanded && (
                      <div className="mt-1 space-y-1">{convs.map(renderSessionRow)}</div>
                    )}
                  </div>
                );
              })}

              {/* The list is one page of a longer history. Without this the
                rest of it was unreachable: the route has always returned
                `hasMore` and `nextOffset` and nothing rendered them. Archived
                is its own filtered view, so it pages through the same control
                rather than a second one. */}
              {showLoadMore && (
                <div className="mb-4 flex justify-center">
                  <button
                    type="button"
                    onClick={onLoadMoreSessions}
                    disabled={isLoadingMoreSessions}
                    className={cn(
                      'inline-flex min-h-6 items-center gap-1.5 px-1 text-xs text-primary hover:underline disabled:cursor-default disabled:no-underline disabled:opacity-70 pointer-coarse:min-h-11 pointer-coarse:text-sm',
                      FOCUS_RING,
                    )}
                  >
                    {isLoadingMoreSessions && <Spinner size="sm" />}
                    {isLoadingMoreSessions
                      ? t('sidebar.loadingConversations', 'Loading conversations')
                      : t('showMore', 'Show more')}
                  </button>
                </div>
              )}

              {/* Loading skeleton, only while the list is genuinely empty so far,
                so a background refetch on an already-populated list never
                replaces real rows with placeholders. */}
              {visible.length === 0 && isLoading && (
                <div
                  className="space-y-1 px-2 py-1"
                  role="status"
                  aria-label={t('sidebar.loadingConversations', 'Loading conversations')}
                >
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-8 animate-pulse rounded-md bg-accent/50"
                      style={{ animationDelay: `${i * 75}ms` }}
                    />
                  ))}
                </div>
              )}

              {showLoadFailure && (
                <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
                  <MessageSquare className="mb-2 h-7 w-7 text-danger-text" />
                  <p className="text-sm text-muted-foreground">
                    {t('sidebar.loadFailed', "Couldn't load conversations")}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{error}</p>
                  {onRetryLoad && (
                    <button
                      type="button"
                      onClick={onRetryLoad}
                      className={cn(
                        'mt-2 inline-flex min-h-6 items-center px-1 text-xs text-primary hover:underline pointer-coarse:min-h-11 pointer-coarse:text-sm',
                        FOCUS_RING,
                      )}
                    >
                      {tCommon('retry', 'Retry')}
                    </button>
                  )}
                </div>
              )}

              {!hasMatchingConversations && !isLoading && !showLoadFailure && !showLoadMore && (
                <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
                  <MessageSquare className="mb-2 h-7 w-7 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">
                    {showArchived
                      ? t('sidebar.noArchivedConversations', 'No archived conversations')
                      : t('sidebar.noConversations', 'No conversations yet')}
                  </p>
                  {!showArchived && (
                    <button
                      type="button"
                      onClick={onNewChat}
                      className={cn(
                        'mt-2 inline-flex min-h-6 items-center px-1 text-xs text-primary hover:underline pointer-coarse:min-h-11 pointer-coarse:text-sm',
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

        {/* Extra slot above footer (e.g. free-plan nudge) */}
        {navExtraSlot}

        {/* Footer: usage widget + mode pill + injected chrome */}
        <div className="mt-auto space-y-2 border-t border-border px-3 py-2.5">
          {showUsageWidget && (
            <button
              type="button"
              onClick={onOpenUsage}
              title={usageTooltip}
              aria-label={usageTooltip}
              className={cn(
                'group flex min-h-6 w-full flex-col gap-1 rounded-md px-1 py-1 text-start transition-colors hover:bg-accent pointer-coarse:min-h-11',
                FOCUS_RING,
              )}
            >
              <span
                data-testid="sidebar-usage-label"
                aria-hidden="true"
                className="w-full truncate text-caption tabular-nums text-muted-foreground"
              >
                {usageLabel}
              </span>
              {/* `--muted` is 1.03:1 against the light sidebar, so at 0% the meter
                  rendered as nothing at all. The border token is the lightest
                  value in the palette that still reads as a track. */}
              <div
                aria-hidden="true"
                className="h-1 w-full overflow-hidden rounded-full bg-[var(--chat-border-strong)]"
              >
                <div
                  className={cn(
                    'h-full rounded-full transition-all duration-moved',
                    budgetPercent >= 95
                      ? 'bg-danger-fill'
                      : budgetPercent >= 80
                        ? 'bg-warning-fill'
                        : 'bg-primary',
                  )}
                  style={{ width: `${Math.min(Math.max(budgetPercent, 0), 100)}%` }}
                />
              </div>
            </button>
          )}
          <div className="flex items-center gap-1.5 overflow-hidden">
            <div className="min-w-0 flex-1 overflow-hidden">{footerSlot}</div>
          </div>
        </div>
      </nav>
    </>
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
    'inline-flex min-h-6 shrink-0 items-center rounded-compact px-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground pointer-coarse:min-h-11',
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
}: {
  label: string;
  accessibleName?: string;
  showsDot?: boolean;
  icon: SidebarNavItem['icon'];
  onClick?: () => void;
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
          onClick={onClick}
          aria-label={accessibleName ?? label}
          aria-keyshortcuts={ariaKeyShortcuts}
          aria-current={isActive ? 'page' : undefined}
          aria-expanded={expanded}
          aria-controls={controls}
          className={cn(
            'relative flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-accent hover:text-foreground',
            FOCUS_RING,
            isActive ? 'bg-accent text-foreground' : 'text-muted-foreground',
          )}
        >
          <Icon className="h-5 w-5" />
          {showsDot && (
            <span
              data-testid="rail-unread-dot"
              className="pointer-events-none absolute end-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--chat-info)] ring-2 ring-[var(--chat-sidebar-bg)]"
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

const NAV_INDICATOR_TONE_CLASS: Record<SidebarNavIndicator['tone'], string> = {
  info: 'bg-info-fill',
  attention: 'bg-warning-fill',
  muted: 'bg-muted-foreground',
};

const PROJECT_CHATS_SHOW_LIMIT = 5;

function ProjectRowIcon({ project, isExpanded }: { project: SidebarProject; isExpanded: boolean }) {
  if (hasKnownProjectIcon(project.iconEmoji)) {
    const Icon = resolveProjectIcon(project.iconEmoji);
    return (
      <span
        className="flex h-4 w-4 shrink-0 items-center justify-center"
        style={{ color: resolveProjectAccentHex(project.accentColor) }}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }
  return isExpanded ? (
    <FolderOpen className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  ) : (
    <Folder className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  );
}

interface ProjectRowProps {
  project: SidebarProject;
  sessions: SidebarSession[];
  activeSessionId?: string;
  expandedProjectIds: Set<string>;
  setExpandedProjectIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  projectShowAllChats: Set<string>;
  setProjectShowAllChats: React.Dispatch<React.SetStateAction<Set<string>>>;
  onOpen?: (id: string) => void;
  onNewChat?: (id: string) => void;
  onRename?: (id: string) => void;
  onShare?: (id: string) => void;
  onSettings?: (id: string) => void;
  onPin?: (id: string) => void;
  onDelete?: (id: string) => void;
  onSelectSession?: (id: string) => void;
  getSessionHref?: (session: SidebarSession) => string;
}

function ProjectRow({
  project,
  sessions,
  activeSessionId,
  expandedProjectIds,
  setExpandedProjectIds,
  projectShowAllChats,
  setProjectShowAllChats,
  onOpen,
  onNewChat,
  onRename,
  onShare,
  onSettings,
  onPin,
  onDelete,
  onSelectSession,
  getSessionHref,
}: ProjectRowProps) {
  const { t } = useUiTranslation('chat');
  const [menuOpen, setMenuOpen] = useState(false);
  const titleTruncation = useTitleTruncated<HTMLSpanElement>(project.name);

  const isExpanded = expandedProjectIds.has(project.id);
  const showAllChats = projectShowAllChats.has(project.id);

  const toggleExpand = useCallback(() => {
    setExpandedProjectIds((prev) => {
      const next = new Set(prev);
      if (next.has(project.id)) next.delete(project.id);
      else next.add(project.id);
      return next;
    });
  }, [project.id, setExpandedProjectIds]);

  const projectSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.projectId === project.id && !s.archived)
        .sort((a, b) => toSafeDate(b.updatedAt).getTime() - toSafeDate(a.updatedAt).getTime()),
    [sessions, project.id],
  );
  const visibleSessions = showAllChats
    ? projectSessions
    : projectSessions.slice(0, PROJECT_CHATS_SHOW_LIMIT);

  return (
    <div className="mb-0.5">
      {/* Main project row */}
      <div
        className={cn(
          'group/projrow relative flex items-center gap-2 rounded-md px-3 py-1.5 transition-colors',
          'hover:bg-accent cursor-pointer',
          (menuOpen || isExpanded) && 'bg-accent',
        )}
      >
        {/* Folder icon + project name, clicking toggles expand */}
        <button
          type="button"
          className={cn(
            'flex min-h-6 min-w-0 flex-1 items-center gap-2 text-start pointer-coarse:min-h-11',
            FOCUS_RING,
          )}
          onClick={toggleExpand}
          aria-label={
            isExpanded
              ? t('sidebar.collapseProject', 'Collapse project {{name}}', { name: project.name })
              : t('sidebar.expandProject', 'Expand project {{name}}', { name: project.name })
          }
          aria-expanded={isExpanded}
        >
          <ProjectRowIcon project={project} isExpanded={isExpanded} />
          <TooltipProvider delayDuration={300}>
            <Tooltip>
              <TooltipTrigger asChild>
                <span ref={titleTruncation.ref} className="flex-1 truncate text-sm text-foreground">
                  {project.name}
                </span>
              </TooltipTrigger>
              {titleTruncation.truncated && (
                <TooltipContent side="bottom">{project.name}</TooltipContent>
              )}
            </Tooltip>
          </TooltipProvider>
        </button>

        {/* Hover actions (ChatGPT pattern): hidden at rest, revealed on row
            hover or keyboard focus-within, pinned while the menu is open. */}
        <div
          className={cn(
            'flex shrink-0 items-center gap-0.5 transition-opacity',
            'opacity-0 group-hover/projrow:opacity-100 group-focus-within/projrow:opacity-100 [@media(hover:none)]:opacity-100',
            menuOpen && 'opacity-100',
          )}
        >
          {/* New chat in project (compose icon) */}
          {onNewChat && (
            <button
              type="button"
              aria-label={t('sidebar.newChatInProjectNamed', 'New chat in {{name}}', {
                name: project.name,
              })}
              title={t('sidebar.newChatInProject', 'New chat in project')}
              onClick={(e) => {
                e.stopPropagation();
                onNewChat(project.id);
              }}
              className={cn(
                'flex h-6 w-6 items-center justify-center rounded-compact text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11',
                FOCUS_RING,
              )}
            >
              <SquarePen className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}

          {/* More actions menu */}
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
                className={cn(
                  'flex h-6 w-6 items-center justify-center rounded-compact text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11',
                  FOCUS_RING,
                )}
              >
                <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            menuClassName="w-52"
            className="relative"
          >
            {({ close }) => {
              const handleClose = close;
              return (
                <>
                  {onShare && (
                    <MenuItem
                      close={handleClose}
                      onSelect={() => onShare(project.id)}
                      icon={<Upload className="h-4 w-4" />}
                    >
                      {t('sidebar.shareProject', 'Share project')}
                    </MenuItem>
                  )}
                  {onRename && (
                    <MenuItem
                      close={handleClose}
                      onSelect={() => onRename(project.id)}
                      icon={<Pencil className="h-4 w-4" />}
                    >
                      {t('sidebar.renameProject', 'Rename project')}
                    </MenuItem>
                  )}
                  {onSettings && (
                    <MenuItem
                      close={handleClose}
                      onSelect={() => onSettings(project.id)}
                      icon={<Settings className="h-4 w-4" />}
                    >
                      {t('sidebar.projectSettings', 'Project settings')}
                    </MenuItem>
                  )}
                  {onOpen && (
                    <MenuItem
                      close={handleClose}
                      onSelect={() => onOpen(project.id)}
                      icon={<Folder className="h-4 w-4" />}
                    >
                      {t('sidebar.projectHome', 'Project home')}
                    </MenuItem>
                  )}
                  {(onShare || onRename || onSettings || onOpen) && onPin && <MenuSeparator />}
                  {onPin && (
                    <MenuItem
                      close={handleClose}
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
                      close={handleClose}
                      onSelect={() => onDelete(project.id)}
                      icon={<Trash2 className="h-4 w-4" />}
                      destructive
                    >
                      {t('sidebar.deleteProject', 'Delete project')}
                    </MenuItem>
                  )}
                </>
              );
            }}
          </Menu>
        </div>
      </div>

      {/* Expanded: indented conversation list */}
      {isExpanded && (
        <div className="mt-0.5 ps-4">
          {projectSessions.length === 0 ? (
            <p className="px-3 py-1.5 text-xs text-muted-foreground italic">
              {t('noChats', 'No chats yet')}
            </p>
          ) : (
            <>
              {visibleSessions.map((session) => {
                const isActive = session.id === activeSessionId;
                const href = getSessionHref?.(session);
                const rowClassName = cn(
                  'group/projchat flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-start transition-colors pointer-coarse:min-h-11',
                  FOCUS_RING,
                  isActive
                    ? 'bg-accent text-foreground'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                );
                const rowChildren = (
                  <>
                    {/* Active indicator dot */}
                    {isActive && (
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                        aria-label={t('sidebar.activeConversation', 'Active conversation')}
                      />
                    )}
                    <span className="flex-1 truncate text-xs pointer-coarse:text-sm">
                      {session.title || t('sidebar.untitledChat', 'Untitled chat')}
                    </span>
                  </>
                );
                if (href) {
                  return (
                    <a
                      key={session.id}
                      href={href}
                      onClick={(event) => {
                        if (
                          event.defaultPrevented ||
                          event.button !== 0 ||
                          event.metaKey ||
                          event.ctrlKey ||
                          event.shiftKey ||
                          event.altKey
                        ) {
                          return;
                        }
                        event.preventDefault();
                        onSelectSession?.(session.id);
                      }}
                      className={rowClassName}
                    >
                      {rowChildren}
                    </a>
                  );
                }
                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => onSelectSession?.(session.id)}
                    className={rowClassName}
                  >
                    {rowChildren}
                  </button>
                );
              })}
              {!showAllChats && projectSessions.length > PROJECT_CHATS_SHOW_LIMIT && (
                <button
                  type="button"
                  onClick={() =>
                    setProjectShowAllChats((prev) => {
                      const next = new Set(prev);
                      next.add(project.id);
                      return next;
                    })
                  }
                  className={cn(
                    'w-full rounded-md px-3 py-1 text-start text-xs text-muted-foreground transition-colors hover:text-muted-foreground pointer-coarse:min-h-11 pointer-coarse:text-sm',
                    FOCUS_RING,
                  )}
                >
                  {t('showMore', 'Show more')}
                </button>
              )}
              {showAllChats && projectSessions.length > PROJECT_CHATS_SHOW_LIMIT && (
                <button
                  type="button"
                  onClick={() =>
                    setProjectShowAllChats((prev) => {
                      const next = new Set(prev);
                      next.delete(project.id);
                      return next;
                    })
                  }
                  className={cn(
                    'w-full rounded-md px-3 py-1 text-start text-xs text-muted-foreground transition-colors hover:text-muted-foreground pointer-coarse:min-h-11 pointer-coarse:text-sm',
                    FOCUS_RING,
                  )}
                >
                  {t('showLess', 'Show less')}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
