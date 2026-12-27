'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@agiworkforce/ui/i18n';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type Ref } from 'react';
import {
  Archive,
  ArchiveRestore,
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  LibraryBig,
  Link2,
  MonitorPlay,
  MoreHorizontal,
  Pencil,
  Plug,
  Search,
  Settings,
  SlidersHorizontal,
  SquarePen,
  TerminalSquare,
  Trash2,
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
  SidebarPageRow,
  SidebarRow,
  SidebarTopRow,
  Spinner,
  newChatShortcutLabel,
  openSearchAriaKeyShortcuts,
  openSearchShortcutLabel,
  shortcutLabel,
  useApplePlatform,
} from '@agiworkforce/ui';
import {
  CLOUD_CODE_SESSION_STATUS_FILTER_LABELS,
  PRODUCT_NAMES,
  cloudCodeRepositoryLabel,
  type CloudCodeNetworkAccess,
  type CloudCodeSession,
} from '@agiworkforce/types';
import { useOpenAgiCode } from '../agi-code-tab';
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
  type CodeRailItemId,
  type CodeSessionFilters,
  type CodeSortOption,
  type CodeStatusFilter,
} from '../code-surface';
import { cloudRail, cloudRailState, compactAge } from '../code-rail-model';
import { newSessionLabel } from '../local-code';
import { ContinueOnDesktop, DesktopUpdateReadyRow, useDesktopHost } from '@/features/desktop-host';
import { REMOTE_COMPUTER_PATH } from '@/features/remote-dispatch/lib/browser-pairing';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { SidebarWordmark } from '@shared/components/agi/SidebarWordmark';
import { useAccountFooter } from '@shared/components/layout/AccountFooter';
import { useSettingsModal } from '@/features/settings/components/SettingsModalProvider';
import { emitAppCommand } from '@shared/lib/app-commands';
import { CodeCustomizeSidebarModal, type CodeRailItem } from './CodeCustomizeSidebarModal';
import { CodeRailNeedsYou } from './CodeRailNeedsYou';
import { CodeRailProject } from './CodeRailProject';
import { CodeRailRow } from './CodeRailRow';
import frame from '../CloudCodePage.module.css';
import styles from './CodeRail.module.css';

const RAIL_GLYPH_SIZE = 16;
const SECTION_GLYPH_SIZE = 14;
const FOLD_GLYPH_SIZE = 12;
const ENVIRONMENT_FILTER_ALL = 'all';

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

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <SidebarRow ref={triggerRef} icon={MoreHorizontal} label={CODE_COPY.more}>
          <ChevronRight
            className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180"
            aria-hidden="true"
          />
        </SidebarRow>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="right"
        align="start"
        className={frame['moreMenu']}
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
              className={frame['moreMenuItem']}
              onSelect={() => {
                afterMenuClose.current = () => openSettings(settings);
              }}
            >
              <Glyph size={RAIL_GLYPH_SIZE} aria-hidden="true" />
              <span>{label}</span>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem key={id} asChild className={frame['moreMenuItem']}>
              <Link href={href}>
                <Glyph size={RAIL_GLYPH_SIZE} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            </DropdownMenuItem>
          ),
        )}
        <DropdownMenuItem asChild className={frame['moreMenuItem']}>
          <Link href={CODE_ROUTES.cli}>
            <TerminalSquare size={RAIL_GLYPH_SIZE} aria-hidden="true" />
            <span>{CODE_COPY.useTerminal}</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className={frame['moreMenuItem']}>
          <Link href={CODE_ROUTES.editorExtension}>
            <Code2 size={RAIL_GLYPH_SIZE} aria-hidden="true" />
            <span>{CODE_COPY.editorExtension}</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className={frame['moreMenuItem']}>
          <ContinueOnDesktop
            label={CODE_COPY.desktop}
            fallbackHref={CODE_ROUTES.desktop}
            glyphSize={RAIL_GLYPH_SIZE}
          />
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className={frame['moreMenuItem']}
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
  onSearch,
  triggerRef,
}: {
  filters: CodeSessionFilters;
  onChange: (patch: Partial<CodeSessionFilters>) => void;
  onSearch: () => void;
  triggerRef: Ref<HTMLButtonElement>;
}) {
  const searchChosen = useRef(false);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          className={`${styles['iconButton']} ${
            filtersAreDefault(filters) ? '' : styles['iconButtonSet']
          }`}
          aria-label={CODE_COPY.filterMenu}
        >
          <SlidersHorizontal size={SECTION_GLYPH_SIZE} aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-56"
        onCloseAutoFocus={(event) => {
          if (!searchChosen.current) return;
          searchChosen.current = false;
          event.preventDefault();
          onSearch();
        }}
      >
        <DropdownMenuItem
          onSelect={() => {
            searchChosen.current = true;
          }}
        >
          {CODE_COPY.searchSessions}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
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
    <div className={styles['search']}>
      <Search size={SECTION_GLYPH_SIZE} aria-hidden="true" />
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
        className={styles['searchInput']}
      />
      <button
        type="button"
        className={styles['iconButton']}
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
          className={`${styles['iconButton']} ${styles['menuButton']}`}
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
          <span className={frame['menuRowLabel']}>{CODE_COPY.rename}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            afterMenuClose.current = () => actions.onShare(session);
          }}
        >
          <Link2 size={SECTION_GLYPH_SIZE} aria-hidden="true" />
          <span className={frame['menuRowLabel']}>{CODE_COPY.share}</span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => actions.onSetArchived(session, !archived)}>
          {archived ? (
            <ArchiveRestore size={SECTION_GLYPH_SIZE} aria-hidden="true" />
          ) : (
            <Archive size={SECTION_GLYPH_SIZE} aria-hidden="true" />
          )}
          <span className={frame['menuRowLabel']}>
            {archived ? CODE_COPY.unarchiveSession : CODE_COPY.archiveSession}
          </span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={!deletable}
          className={frame['menuRowDestructive']}
          onSelect={() => {
            afterMenuClose.current = () => actions.onDelete(session);
          }}
        >
          <Trash2 size={SECTION_GLYPH_SIZE} aria-hidden="true" />
          <span className={frame['menuRowLabel']}>{CODE_COPY.deleteSession}</span>
        </DropdownMenuItem>
        {!deletable && (
          <DropdownMenuLabel className={frame['menuHint']}>
            {CODE_COPY.deleteNeedsClosed}
          </DropdownMenuLabel>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface CloudRowProps {
  session: CloudCodeSession;
  selected: boolean;
  age: string;
  actions?: CodeRailSessionActions | undefined;
  onSelect: (sessionId: string, options: { split: boolean }) => void;
}

const CloudRow = memo(function CloudRow({
  session,
  selected,
  age,
  actions,
  onSelect,
}: CloudRowProps) {
  const state = cloudRailState(session);
  const repository = session.repositoryUrl ? cloudCodeRepositoryLabel(session.repositoryUrl) : null;
  return (
    <CodeRailRow
      title={session.title}
      hint={repository ?? undefined}
      state={state}
      updatedAt={session.updatedAt}
      age={age}
      selected={selected}
      archived={session.archivedAt != null}
      place={[repository, session.workingBranch].filter(Boolean).join(', ') || null}
      onSelect={(event) => onSelect(session.id, { split: event.metaKey || event.ctrlKey })}
      menu={actions && <SessionRowMenu session={session} actions={actions} />}
    />
  );
});

export interface CodeRailProps {
  sessions: CloudCodeSession[];
  /** True when the account has sessions the current status filter is hiding. */
  hiddenSessionsExist: boolean;
  selectedId: string | null;
  loading: boolean;
  filters: CodeSessionFilters;
  onFiltersChange: (patch: Partial<CodeSessionFilters>) => void;
  onNewSession: (() => void) | null;
  /** Starts a session in one repository; absent where the page cannot begin with one chosen. */
  onNewSessionInRepository?: ((repositoryUrl: string) => void) | undefined;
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
  onNewSessionInRepository,
  onSelectSession,
  sessionActions,
  onCollapse,
  collapseButtonRef,
  showLocalSearchSection = false,
  localSection,
}: CodeRailProps) {
  const { t } = useTranslation('settings');
  const router = useRouter();
  const openAgiCode = useOpenAgiCode();
  const desktop = useDesktopHost() !== null;
  const isMac = useApplePlatform() === true;
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const pins = useSettingsStore((state) => state.codeRailPins);
  const railItems = useRailItems();
  const pinnedItems = railItems.filter((item) => codeRailItemPinned(item.id, pins));
  const morePinnable = railItems.filter((item) => !codeRailItemPinned(item.id, pins));
  const filterHidesSessions = filters.status === 'open' && hiddenSessionsExist;
  const accountFooter = useAccountFooter();
  const { openSettings } = useSettingsModal();
  const [searchOpen, setSearchOpen] = useState(filters.query.length > 0);
  const [cloudCollapsed, setCloudCollapsed] = useState(false);
  const cloudListId = useId();
  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const searching = filters.query.trim().length > 0;
  const closeSearch = () => {
    onFiltersChange({ query: '' });
    setSearchOpen(false);
    filterButtonRef.current?.focus();
  };

  const { waiting, repositories } = useMemo(() => cloudRail(sessions), [sessions]);
  const latest = useRef({ onSelectSession, sessionActions });
  latest.current = { onSelectSession, sessionActions };
  const select = useCallback(
    (sessionId: string, options: { split: boolean }) =>
      latest.current.onSelectSession(sessionId, options),
    [],
  );
  const hasActions = sessionActions !== undefined;
  const actions = useMemo<CodeRailSessionActions | undefined>(
    () =>
      hasActions
        ? {
            onRename: (session) => latest.current.sessionActions?.onRename(session),
            onShare: (session) => latest.current.sessionActions?.onShare(session),
            onSetArchived: (session, archived) =>
              latest.current.sessionActions?.onSetArchived(session, archived),
            onDelete: (session) => latest.current.sessionActions?.onDelete(session),
          }
        : undefined,
    [hasActions],
  );
  const now = Date.now();
  const cloudRow = (session: CloudCodeSession) => (
    <CloudRow
      key={session.id}
      session={session}
      selected={selectedId === session.id}
      age={compactAge(session.updatedAt, now)}
      actions={actions}
      onSelect={select}
    />
  );
  const shownWaiting = loading ? [] : waiting;

  return (
    <>
      <SidebarTopRow
        brand={<SidebarWordmark />}
        {...(onCollapse ? { onFold: onCollapse } : {})}
        foldRef={collapseButtonRef}
        surface="code"
        onHome={() => router.push(CODE_ROUTES.chat)}
        onCode={() => router.push(CODE_ROUTES.root)}
      />

      <div className={styles['actions']}>
        {openAgiCode !== null && (
          <SidebarRow
            icon={ChevronLeft}
            label={t('agiCode.back', { code: PRODUCT_NAMES.code })}
            onClick={openAgiCode}
          />
        )}
        {onNewSession && (
          <SidebarRow
            icon={SquarePen}
            label={CODE_COPY.newChat}
            shortcut={desktop ? shortcutLabel('N') : newChatShortcutLabel(isMac)}
            onClick={onNewSession}
          />
        )}
        <SidebarRow
          icon={Search}
          label={CODE_COPY.search}
          shortcut={openSearchShortcutLabel(isMac)}
          aria-keyshortcuts={openSearchAriaKeyShortcuts(isMac)}
          onClick={() => emitAppCommand('open-search')}
        />
        {pinnedItems.map(({ id, href, settings, label, glyph }) =>
          settings === undefined ? (
            <SidebarPageRow
              key={id}
              icon={glyph}
              label={label}
              href={href}
              onOpen={() => router.push(href)}
            />
          ) : (
            <SidebarRow
              key={id}
              id={`code-rail-settings-${id}`}
              icon={glyph}
              label={label}
              onClick={() => openSettings(settings)}
            />
          ),
        )}
        <MoreMenu items={morePinnable} onCustomize={() => setCustomizeOpen(true)} />
      </div>

      <div className={styles['list']} data-testid="code-rail-session-scroll">
        <CodeRailNeedsYou cloudCount={shownWaiting.length} cloudRows={shownWaiting.map(cloudRow)}>
          {localSection}

          <section className={styles['section']} aria-label={CODE_COPY.cloudSessions}>
            <div className={styles['heading']}>
              <h3 className="contents">
                <button
                  type="button"
                  className={styles['toggle']}
                  aria-expanded={!cloudCollapsed}
                  aria-controls={cloudListId}
                  onClick={() => setCloudCollapsed((collapsed) => !collapsed)}
                >
                  <span className={styles['headingText']}>{CODE_COPY.cloudSessions}</span>
                  <ChevronDown size={FOLD_GLYPH_SIZE} aria-hidden="true" />
                </button>
              </h3>
              <span className={styles['tools']}>
                <FilterMenu
                  filters={filters}
                  onChange={onFiltersChange}
                  onSearch={() => setSearchOpen(true)}
                  triggerRef={filterButtonRef}
                />
              </span>
            </div>

            {searchOpen && (
              <SessionSearchField
                query={filters.query}
                onQueryChange={(query) => onFiltersChange({ query })}
                onClose={closeSearch}
              />
            )}

            <nav
              id={cloudListId}
              aria-label={CODE_COPY.cloudSessions}
              hidden={cloudCollapsed && !searching}
            >
              {loading && (
                <div className={styles['note']}>
                  <Spinner size="sm" aria-label={CODE_COPY.loadingSessions} />
                </div>
              )}

              {!loading &&
                repositories.map(({ url, name, fullName, sessions: rows }) =>
                  name !== null || repositories.length > 1 ? (
                    <CodeRailProject
                      key={fullName ?? ''}
                      name={name ?? CODE_COPY.noRepository}
                      {...(fullName ? { fullName } : {})}
                      {...(url !== null && name !== null && onNewSessionInRepository
                        ? {
                            newLabel: newSessionLabel(name),
                            onNew: () => onNewSessionInRepository(url),
                          }
                        : {})}
                    >
                      {rows.map(cloudRow)}
                    </CodeRailProject>
                  ) : (
                    rows.map(cloudRow)
                  ),
                )}

              {!loading && sessions.length === 0 && searching && !showLocalSearchSection && (
                <p className={styles['note']} role="status">
                  {CODE_COPY.noSearchMatches}
                </p>
              )}

              {!loading && sessions.length === 0 && !searching && (
                <div className={styles['note']}>
                  <span>
                    {filterHidesSessions ? CODE_COPY.noOpenSessions : CODE_COPY.noSessions}
                  </span>
                  {filterHidesSessions && (
                    <button
                      type="button"
                      className={styles['textButton']}
                      onClick={() => onFiltersChange({ status: 'all' })}
                    >
                      {CODE_COPY.showClosed}
                    </button>
                  )}
                </div>
              )}
            </nav>
          </section>
        </CodeRailNeedsYou>
      </div>

      <DesktopUpdateReadyRow />
      {accountFooter && (
        <div className={styles['footer']} data-testid="code-rail-account-footer">
          {accountFooter}
        </div>
      )}
      <CodeCustomizeSidebarModal
        open={customizeOpen}
        onOpenChange={setCustomizeOpen}
        items={railItems}
      />
    </>
  );
}
