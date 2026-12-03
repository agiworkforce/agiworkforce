'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type Ref } from 'react';
import {
  Archive,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Code,
  Code2,
  LibraryBig,
  Link2,
  MessageSquare,
  MonitorPlay,
  MoreHorizontal,
  PanelLeft,
  Pencil,
  Plug,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  TerminalSquare,
  Trash2,
  ArchiveRestore,
  X,
} from '@agiworkforce/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Spinner,
} from '@agiworkforce/ui';
import {
  CLOUD_CODE_SESSION_STATE_LABELS,
  CLOUD_CODE_SESSION_STATUS_FILTER_LABELS,
  cloudCodeRepositoryLabel,
  cloudCodeSessionIsBusy,
  type CloudCodeNetworkAccess,
  type CloudCodeSession,
} from '@agiworkforce/types';
import {
  CODE_COPY,
  CODE_NETWORK_OPTIONS,
  CODE_RAIL_ITEM_IDS,
  CODE_ROUTES,
  CODE_SORT_LABELS,
  CODE_SORT_OPTIONS,
  CODE_STATUS_FILTERS,
  DEFAULT_CODE_FILTERS,
  codeRailItemPinned,
  filtersAreDefault,
  groupCodeSessions,
  type CodeRailItemId,
  type CodeSessionFilters,
  type CodeSortOption,
  type CodeStatusFilter,
} from '../code-surface';
import { ContinueOnDesktop, useDesktopHost } from '@/features/desktop-host';
import { REMOTE_COMPUTER_PATH } from '@/features/remote-dispatch/lib/browser-pairing';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { useAccountFooter } from '@shared/components/layout/AccountFooter';
import { useSettingsModal } from '@/features/settings/components/SettingsModalProvider';
import { emitAppCommand } from '@shared/lib/app-commands';
import { CodeCustomizeSidebarModal, type CodeRailItem } from './CodeCustomizeSidebarModal';
import styles from '../CloudCodePage.module.css';

const RAIL_GLYPH_SIZE = 16;
const SECTION_GLYPH_SIZE = 14;
const SEGMENT_GLYPH_SIZE = 15;
const ENVIRONMENT_FILTER_ALL = 'all';
const RAIL_SESSION_DETAIL_PREFIX = 'code-rail-session-detail-';

const RAIL_ITEMS: Readonly<Record<CodeRailItemId, CodeRailItem>> = {
  artifacts: {
    id: 'artifacts',
    href: CODE_ROUTES.artifacts,
    label: CODE_COPY.artifacts,
    glyph: LibraryBig,
  },
  plugins: { id: 'plugins', settings: 'plugins', label: CODE_COPY.plugins, glyph: Plug },
  routines: {
    id: 'routines',
    href: CODE_ROUTES.routines,
    label: CODE_COPY.routines,
    glyph: CalendarClock,
  },
  computer: {
    id: 'computer',
    href: REMOTE_COMPUTER_PATH,
    label: CODE_COPY.yourComputer,
    glyph: MonitorPlay,
  },
};

function useRailItems(): CodeRailItem[] {
  const host = useDesktopHost();
  return CODE_RAIL_ITEM_IDS.filter((id) => id !== 'computer' || !host).map((id) => RAIL_ITEMS[id]);
}

function MoreMenu({
  items,
  onCustomize,
}: {
  items: readonly CodeRailItem[];
  onCustomize: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { openSettings } = useSettingsModal();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const afterMenuClose = useRef<(() => void) | null>(null);
  const Chevron = open ? ChevronDown : ChevronRight;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          className={`${styles['railRow']} ${open ? styles['railRowActive'] : ''}`}
        >
          <span className={styles['railRowGlyph']}>
            <Chevron size={RAIL_GLYPH_SIZE} aria-hidden="true" />
          </span>
          <span className={styles['railRowLabel']}>{CODE_COPY.more}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="right"
        align="start"
        className={styles['moreMenu']}
        onCloseAutoFocus={(event) => {
          const action = afterMenuClose.current;
          if (!action) return;
          afterMenuClose.current = null;
          event.preventDefault();
          triggerRef.current?.focus();
          action();
        }}
      >
        {items.map(({ id, href, label, settings, glyph: Glyph }) =>
          settings !== undefined ? (
            <DropdownMenuItem
              key={id}
              className={styles['moreMenuItem']}
              onSelect={() => {
                afterMenuClose.current = () => openSettings(settings);
              }}
            >
              <Glyph size={RAIL_GLYPH_SIZE} aria-hidden="true" />
              <span>{label}</span>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem key={id} asChild className={styles['moreMenuItem']}>
              <Link href={href}>
                <Glyph size={RAIL_GLYPH_SIZE} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            </DropdownMenuItem>
          ),
        )}
        <DropdownMenuItem asChild className={styles['moreMenuItem']}>
          <Link href={CODE_ROUTES.cli}>
            <TerminalSquare size={RAIL_GLYPH_SIZE} aria-hidden="true" />
            <span>{CODE_COPY.useTerminal}</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className={styles['moreMenuItem']}>
          <Link href={CODE_ROUTES.editorExtension}>
            <Code2 size={RAIL_GLYPH_SIZE} aria-hidden="true" />
            <span>{CODE_COPY.editorExtension}</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className={styles['moreMenuItem']}>
          <ContinueOnDesktop
            label={CODE_COPY.desktop}
            fallbackHref={CODE_ROUTES.desktop}
            glyphSize={RAIL_GLYPH_SIZE}
          />
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className={styles['moreMenuItem']}
          onSelect={() => {
            afterMenuClose.current = onCustomize;
          }}
        >
          <Settings size={RAIL_GLYPH_SIZE} aria-hidden="true" />
          <span>{CODE_COPY.customizeSidebar}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FilterMenu({
  filters,
  onChange,
}: {
  filters: CodeSessionFilters;
  onChange: (patch: Partial<CodeSessionFilters>) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={`${styles['railIconButton']} ${
            filtersAreDefault(filters) ? '' : styles['railIconButtonActive']
          }`}
          aria-label={CODE_COPY.filterMenu}
        >
          <SlidersHorizontal size={SECTION_GLYPH_SIZE} aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>{CODE_COPY.filterStatus}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={filters.status}
          onValueChange={(value) => onChange({ status: value as CodeStatusFilter })}
        >
          {CODE_STATUS_FILTERS.map((status) => (
            <DropdownMenuRadioItem key={status} value={status}>
              {CLOUD_CODE_SESSION_STATUS_FILTER_LABELS[status]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>

        <DropdownMenuSeparator />
        <DropdownMenuLabel>{CODE_COPY.filterEnvironment}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={filters.environment}
          onValueChange={(value) =>
            onChange({
              environment:
                value === ENVIRONMENT_FILTER_ALL
                  ? ENVIRONMENT_FILTER_ALL
                  : (value as CloudCodeNetworkAccess),
            })
          }
        >
          <DropdownMenuRadioItem value={ENVIRONMENT_FILTER_ALL}>
            {CODE_COPY.filterAll}
          </DropdownMenuRadioItem>
          {CODE_NETWORK_OPTIONS.map((option) => (
            <DropdownMenuRadioItem key={option.id} value={option.id}>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>

        <DropdownMenuSeparator />
        <DropdownMenuLabel>{CODE_COPY.filterSort}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={filters.sort}
          onValueChange={(value) => onChange({ sort: value as CodeSortOption })}
        >
          {CODE_SORT_OPTIONS.map((sort) => (
            <DropdownMenuRadioItem key={sort} value={sort}>
              {CODE_SORT_LABELS[sort]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>

        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={filtersAreDefault(filters)}
          onSelect={() =>
            onChange({
              status: DEFAULT_CODE_FILTERS.status,
              environment: DEFAULT_CODE_FILTERS.environment,
              sort: DEFAULT_CODE_FILTERS.sort,
            })
          }
        >
          {CODE_COPY.filterClear}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SessionSearchField({
  query,
  onQueryChange,
  onClose,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  onClose: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.focus(), []);

  return (
    <div className="mx-1 mb-2 flex h-9 shrink-0 items-center gap-2 rounded-[var(--chat-radius-md)] border border-[var(--chat-border-strong)] bg-[var(--chat-input-bg)] pl-2 pr-1 focus-within:ring-2 focus-within:ring-focus-ring [&_input]:outline-none">
      <Search
        size={SECTION_GLYPH_SIZE}
        className="shrink-0 text-[var(--chat-text-secondary)]"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="search"
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          onClose();
        }}
        placeholder={CODE_COPY.searchSessionsPlaceholder}
        aria-label={CODE_COPY.searchSessions}
        className="min-w-0 flex-1 bg-transparent text-[14px] text-[var(--chat-text-primary)] placeholder:text-[var(--chat-text-muted)] [&::-webkit-search-cancel-button]:appearance-none"
      />
      <button
        type="button"
        className={styles['railIconButton']}
        aria-label={CODE_COPY.closeSearch}
        onClick={onClose}
      >
        <X size={SECTION_GLYPH_SIZE} aria-hidden="true" />
      </button>
    </div>
  );
}

export interface CodeRailSessionActions {
  onRename: (session: CloudCodeSession) => void;
  onShare: (session: CloudCodeSession) => void;
  onSetArchived: (session: CloudCodeSession, archived: boolean) => void;
  onDelete: (session: CloudCodeSession) => void;
}

function SessionRowMenu({
  session,
  actions,
}: {
  session: CloudCodeSession;
  actions: CodeRailSessionActions;
}) {
  const archived = session.archivedAt != null;
  const deletable = archived || session.state === 'closed';
  const afterMenuClose = useRef<(() => void) | null>(null);

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={styles['railRowMenuButton']}
          aria-label={`${CODE_COPY.sessionOptions}: ${session.title}`}
        >
          <MoreHorizontal size={SECTION_GLYPH_SIZE} aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        side="right"
        className="w-56"
        onCloseAutoFocus={(event) => {
          const action = afterMenuClose.current;
          if (!action) return;
          afterMenuClose.current = null;
          event.preventDefault();
          action();
        }}
      >
        <DropdownMenuItem
          onSelect={() => {
            afterMenuClose.current = () => actions.onRename(session);
          }}
        >
          <Pencil size={SECTION_GLYPH_SIZE} aria-hidden="true" />
          <span className={styles['menuRowLabel']}>{CODE_COPY.rename}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            afterMenuClose.current = () => actions.onShare(session);
          }}
        >
          <Link2 size={SECTION_GLYPH_SIZE} aria-hidden="true" />
          <span className={styles['menuRowLabel']}>{CODE_COPY.share}</span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => actions.onSetArchived(session, !archived)}>
          {archived ? (
            <ArchiveRestore size={SECTION_GLYPH_SIZE} aria-hidden="true" />
          ) : (
            <Archive size={SECTION_GLYPH_SIZE} aria-hidden="true" />
          )}
          <span className={styles['menuRowLabel']}>
            {archived ? CODE_COPY.unarchiveSession : CODE_COPY.archiveSession}
          </span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={!deletable}
          className={styles['menuRowDestructive']}
          onSelect={() => {
            afterMenuClose.current = () => actions.onDelete(session);
          }}
        >
          <Trash2 size={SECTION_GLYPH_SIZE} aria-hidden="true" />
          <span className={styles['menuRowLabel']}>{CODE_COPY.deleteSession}</span>
        </DropdownMenuItem>
        {!deletable && (
          <DropdownMenuLabel className={styles['menuHint']}>
            {CODE_COPY.deleteNeedsClosed}
          </DropdownMenuLabel>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export interface CodeRailProps {
  sessions: CloudCodeSession[];
  /** True when the account has sessions the current status filter is hiding. */
  hiddenSessionsExist: boolean;
  selectedId: string | null;
  loading: boolean;
  filters: CodeSessionFilters;
  onFiltersChange: (patch: Partial<CodeSessionFilters>) => void;
  onNewSession: (() => void) | null;
  onSelectSession: (sessionId: string, options?: { split: boolean }) => void;
  sessionActions?: CodeRailSessionActions;
  onCollapse?: () => void;
  collapseButtonRef?: Ref<HTMLButtonElement>;
  showLocalSearchSection?: boolean;
  /** The desktop shell's own sessions. Absent in a browser. */
  localSection?: React.ReactNode;
}

export function CodeRail({
  sessions,
  hiddenSessionsExist,
  selectedId,
  loading,
  filters,
  onFiltersChange,
  onNewSession,
  onSelectSession,
  sessionActions,
  onCollapse,
  collapseButtonRef,
  showLocalSearchSection = false,
  localSection,
}: CodeRailProps) {
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const pins = useSettingsStore((state) => state.codeRailPins);
  const railItems = useRailItems();
  const pinnedItems = railItems.filter((item) => codeRailItemPinned(item.id, pins));
  const morePinnable = railItems.filter((item) => !codeRailItemPinned(item.id, pins));
  const filterHidesSessions = filters.status === 'open' && hiddenSessionsExist;
  const accountFooter = useAccountFooter();
  const { openSettings } = useSettingsModal();
  const [searchOpen, setSearchOpen] = useState(filters.query.length > 0);
  const [recentsCollapsed, setRecentsCollapsed] = useState(false);
  const recentsId = useId();
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const searching = filters.query.trim().length > 0;
  const closeSearch = () => {
    onFiltersChange({ query: '' });
    setSearchOpen(false);
    searchButtonRef.current?.focus();
  };

  return (
    <>
      <div className={styles['railTop']} data-sidebar-region="header-first-row">
        <div className={styles['railTitleGroup']}>
          {onCollapse && (
            <button
              ref={collapseButtonRef}
              type="button"
              className={styles['railIconButton']}
              aria-label={CODE_COPY.collapseRail}
              title={CODE_COPY.collapseRail}
              onClick={onCollapse}
            >
              <PanelLeft size={RAIL_GLYPH_SIZE} aria-hidden="true" />
            </button>
          )}
          <h2 className={styles['railTitle']}>{CODE_COPY.surface}</h2>
        </div>
        <div className={styles['railTopActions']}>
          <div className={styles['segmented']}>
            <Link
              href={CODE_ROUTES.chat}
              className={styles['segment']}
              aria-label={CODE_COPY.toChat}
              title={CODE_COPY.toChat}
            >
              <MessageSquare size={SEGMENT_GLYPH_SIZE} aria-hidden="true" />
            </Link>
            <span
              className={`${styles['segment']} ${styles['segmentActive']}`}
              aria-current="page"
              aria-label={CODE_COPY.toCode}
              role="img"
            >
              <Code size={SEGMENT_GLYPH_SIZE} aria-hidden="true" />
            </span>
          </div>
        </div>
      </div>

      {onNewSession && (
        <button
          type="button"
          className={`${styles['railRow']} ${styles['railRowPrimary']}`}
          onClick={onNewSession}
        >
          <span className={styles['railRowGlyph']}>
            <Plus size={RAIL_GLYPH_SIZE} aria-hidden="true" />
          </span>
          <span className={styles['railRowLabel']}>{CODE_COPY.newSession}</span>
        </button>
      )}

      <button
        type="button"
        className={styles['railRow']}
        onClick={() => emitAppCommand('open-search')}
      >
        <span className={styles['railRowGlyph']}>
          <Search size={RAIL_GLYPH_SIZE} aria-hidden="true" />
        </span>
        <span className={styles['railRowLabel']}>{CODE_COPY.search}</span>
      </button>

      {pinnedItems.map(({ id, href, settings, label, glyph: Glyph }) => {
        const content = (
          <>
            <span className={styles['railRowGlyph']}>
              <Glyph size={RAIL_GLYPH_SIZE} aria-hidden="true" />
            </span>
            <span className={styles['railRowLabel']}>{label}</span>
          </>
        );
        return settings !== undefined ? (
          <button
            key={id}
            id={`code-rail-settings-${id}`}
            type="button"
            className={styles['railRow']}
            onClick={() => openSettings(settings)}
          >
            {content}
          </button>
        ) : (
          <Link key={id} href={href} className={styles['railRow']}>
            {content}
          </Link>
        );
      })}

      <MoreMenu items={morePinnable} onCustomize={() => setCustomizeOpen(true)} />
      <CodeCustomizeSidebarModal
        open={customizeOpen}
        onOpenChange={setCustomizeOpen}
        items={railItems}
      />

      <div className={styles['railList']} data-testid="code-rail-session-scroll">
        {localSection}

        <div className={styles['railSectionHeader']}>
          <button
            type="button"
            className={styles['railSectionToggle']}
            aria-expanded={!recentsCollapsed}
            aria-controls={recentsId}
            onClick={() => setRecentsCollapsed((collapsed) => !collapsed)}
          >
            <span className={styles['railSectionLabel']}>{CODE_COPY.recents}</span>
            {recentsCollapsed ? (
              <ChevronRight size={SECTION_GLYPH_SIZE} aria-hidden="true" />
            ) : (
              <ChevronDown size={SECTION_GLYPH_SIZE} aria-hidden="true" />
            )}
          </button>
          <span className={styles['railSectionActions']}>
            <button
              ref={searchButtonRef}
              type="button"
              className={`${styles['railIconButton']} ${searchOpen ? styles['railIconButtonActive'] : ''}`}
              aria-label={CODE_COPY.searchSessions}
              title={CODE_COPY.searchSessions}
              aria-expanded={searchOpen}
              onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
            >
              <Search size={SECTION_GLYPH_SIZE} aria-hidden="true" />
            </button>
            <FilterMenu filters={filters} onChange={onFiltersChange} />
          </span>
        </div>

        {searchOpen && (
          <SessionSearchField
            query={filters.query}
            onQueryChange={(query) => onFiltersChange({ query })}
            onClose={closeSearch}
          />
        )}

        <nav id={recentsId} aria-label={CODE_COPY.recents} hidden={recentsCollapsed && !searching}>
          {loading && (
            <div className={styles['railEmpty']}>
              <Spinner size="sm" aria-label={CODE_COPY.loadingSessions} />
            </div>
          )}

          {!loading &&
            groupCodeSessions(sessions).map((group) => (
              <section
                key={group.id}
                className="mb-2 flex flex-col gap-0.5"
                aria-label={group.label}
                data-testid={`code-rail-group-${group.id}`}
              >
                <h3 className="m-0 px-2 pb-0.5 pt-1 text-[14px] font-medium text-[var(--chat-text-secondary)]">
                  {group.label}
                </h3>
                {group.sessions.map((session) => {
                  const repositoryId = `${RAIL_SESSION_DETAIL_PREFIX}repository-${session.id}`;
                  const badgeId = `${RAIL_SESSION_DETAIL_PREFIX}open-${session.id}`;
                  const busy = cloudCodeSessionIsBusy(session);
                  const failed = session.state === 'failed';
                  const details = [
                    session.repositoryUrl ? repositoryId : null,
                    busy ? badgeId : null,
                  ]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <div
                      key={session.id}
                      className={`${styles['railSessionRow']} ${
                        selectedId === session.id ? styles['railRowActive'] : ''
                      }`}
                    >
                      <button
                        type="button"
                        className={styles['railRow']}
                        aria-label={
                          failed
                            ? `${session.title} ${CLOUD_CODE_SESSION_STATE_LABELS[session.state]}`
                            : session.title
                        }
                        aria-describedby={details || undefined}
                        aria-current={selectedId === session.id ? 'true' : undefined}
                        onClick={(event) =>
                          onSelectSession(session.id, { split: event.metaKey || event.ctrlKey })
                        }
                      >
                        {busy && (
                          <span className={styles['railRowGlyph']}>
                            <span
                              className={styles['railRunningDot']}
                              role="img"
                              aria-label={CODE_COPY.runningSession}
                            />
                          </span>
                        )}
                        <span className="flex min-w-0 flex-1 flex-col py-1">
                          <span className={styles['railRowLabel']}>{session.title}</span>
                          {session.repositoryUrl && (
                            <span
                              id={repositoryId}
                              className="truncate font-[family-name:var(--chat-font-mono)] text-[14px] text-[var(--chat-text-muted)]"
                            >
                              {cloudCodeRepositoryLabel(session.repositoryUrl)}
                            </span>
                          )}
                        </span>
                        {busy && (
                          <span
                            id={badgeId}
                            className="shrink-0 rounded-[var(--chat-radius-sm)] bg-[color-mix(in_srgb,var(--chat-success)_16%,transparent)] px-2 font-[family-name:var(--chat-font-mono)] text-[14px] text-[var(--chat-success-text)]"
                          >
                            {CODE_COPY.sessionOpenBadge}
                          </span>
                        )}
                        {failed && (
                          <span className={styles['railRowState']}>
                            {CLOUD_CODE_SESSION_STATE_LABELS[session.state]}
                          </span>
                        )}
                      </button>
                      {sessionActions && (
                        <SessionRowMenu session={session} actions={sessionActions} />
                      )}
                    </div>
                  );
                })}
              </section>
            ))}

          {!loading && sessions.length === 0 && searching && !showLocalSearchSection && (
            <div className={styles['railEmpty']} role="status">
              <span>{CODE_COPY.noSearchMatches}</span>
            </div>
          )}

          {!loading && sessions.length === 0 && !searching && (
            <div className={styles['railEmpty']}>
              <span>{filterHidesSessions ? CODE_COPY.noOpenSessions : CODE_COPY.noSessions}</span>
              {filterHidesSessions && (
                <button
                  type="button"
                  className={styles['railEmptyAction']}
                  onClick={() => onFiltersChange({ status: 'all' })}
                >
                  {CODE_COPY.showClosed}
                </button>
              )}
            </div>
          )}
        </nav>
      </div>

      {accountFooter && (
        <div
          className="shrink-0 border-t border-[var(--chat-border-subtle)] pt-1"
          data-testid="code-rail-account-footer"
        >
          {accountFooter}
        </div>
      )}
    </>
  );
}
