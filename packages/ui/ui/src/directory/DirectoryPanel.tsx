'use client';

import { LibraryBig, Lock, Upload } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { cn } from '../cn';
import { toUserMessage } from '../lib/network-error';
import { Spinner } from '../primitives/Spinner';
import { useConfirmAction } from '../primitives/ConfirmAction';
import {
  DirectoryActionConfirmation,
  isDirectoryActionConfirmation,
  isDirectoryActionNotice,
} from './action-notice';
import { AddMarketplaceDialog } from './AddMarketplaceDialog';
import { ConnectorDetailView } from './ConnectorDetailView';
import { CreatePluginDialog } from './CreatePluginDialog';
import { UploadFileDialog } from './UploadFileDialog';
import {
  ADD_MARKETPLACE_ACTION_ID,
  ADD_MARKETPLACE_LABEL,
  ADD_MARKETPLACE_REMOVE_CONFIRM_TITLE,
  ADD_MARKETPLACE_REMOVE_LABEL,
  marketplaceRemovalDescription,
  CUSTOM_BADGE,
  DIRECTORY_CATALOG_HEADINGS,
  DIRECTORY_CUSTOM_HEADING,
  DIRECTORY_INSTALLED_HEADINGS,
  DIRECTORY_POPULAR_HEADINGS,
  DIRECTORY_QUICK_ADD_HEADING,
  DIRECTORY_QUICK_ADD_LIMIT,
  DIRECTORY_LOADING_LABEL,
  DIRECTORY_LOADING_MORE_LABEL,
  DIRECTORY_PUBLISHER_FILTER_ID,
  DIRECTORY_LOAD_MORE_LABEL,
  DIRECTORY_RETRY_LABEL,
  DIRECTORY_SEARCH_DEBOUNCE_MS,
  DIRECTORY_SECTION_LABELS,
  DIRECTORY_SHOWING_OF,
  DIRECTORY_SHOWING_PREFIX,
  GENERIC_ERROR_COPY,
  INSTALL_CONFIRM_CANCEL_LABEL,
  DELETE_SKILL_CONFIRM_DESCRIPTION,
  DELETE_SKILL_CONFIRM_LABEL,
  DIRECTORY_TRUST_COPY,
  deleteSkillConfirmTitle,
  INSTALL_CONFIRM_TITLE_PREFIX,
  INSTALL_LABEL,
  MARKETPLACE_REFRESHING_LABEL,
  MARKETPLACE_REFRESH_LABEL,
  CUSTOMIZE_CONFIRM_BODY,
  CUSTOMIZE_CONFIRM_LABEL,
  CUSTOMIZE_CONFIRM_TITLE_PREFIX,
  SUBMIT_PLUGIN_CONFIRM_BODY,
  SUBMIT_PLUGIN_CONFIRM_LABEL,
  SUBMIT_PLUGIN_CONFIRM_TITLE_PREFIX,
  WITHDRAW_SUBMISSION_CONFIRM_BODY,
  WITHDRAW_SUBMISSION_CONFIRM_LABEL,
  WITHDRAW_SUBMISSION_CONFIRM_TITLE_PREFIX,
  EDIT_PLUGIN_FAILED_COPY,
  EDIT_PLUGIN_INTRO,
  EDIT_PLUGIN_LABEL,
  EDIT_PLUGIN_SUBMIT_LABEL,
  PLUGIN_VERSION_CHANGELOG_LABEL,
  PLUGIN_VERSION_CONFIRM_BODY,
  PLUGIN_VERSION_CONFIRM_TITLE_PREFIX,
  PLUGIN_VERSION_ADDED_SKILLS_PREFIX,
  PLUGIN_VERSION_NEW_PERMISSIONS_PREFIX,
  PLUGIN_VERSION_REMOVED_SKILLS_PREFIX,
  PLUGIN_VERSION_SWITCH_LABEL,
  CREATE_PLUGIN_ACTION_ID,
  CREATE_PLUGIN_LABEL,
  UPLOAD_PLUGIN_ACCEPT,
  UPLOAD_PLUGIN_ACTION_ID,
  UPLOAD_PLUGIN_FAILED_COPY,
  UPLOAD_PLUGIN_INTRO,
  UPLOAD_PLUGIN_LABEL,
  UPLOAD_SKILL_ACCEPT,
  UPLOAD_SKILL_ACTION_ID,
  UPLOAD_SKILL_DESCRIPTION,
  BROWSE_SKILLS_ACTION_ID,
  BROWSE_SKILLS_DESCRIPTION,
  BROWSE_SKILLS_LABEL,
  UPLOAD_SKILL_FAILED_COPY,
  UPLOAD_SKILL_INTRO,
  UPLOAD_SKILL_LABEL,
  RESET_FILTERS_EMPTY_COPY,
  RESET_FILTERS_LABEL,
} from './constants';
import { DirectoryBackLink } from './DirectoryDetailHeader';
import { DirectoryGrid, DirectoryQuickAddChip } from './DirectoryGrid';
import { DirectoryManageView } from './DirectoryManageView';
import { DIRECTORY_CREATE_BUTTON, DIRECTORY_FOCUS_RING } from './styles';
import { DirectoryToolbar } from './DirectoryToolbar';
import { countActiveFilters, selectDirectoryEntries, toggleFilterValue } from './filtering';
import { PluginDetailView } from './PluginDetailView';
import { SkillDetailView } from './SkillDetailView';
import type {
  DirectoryAdapter,
  DirectoryDetail,
  DirectoryEntry,
  DirectoryFilterSelection,
  DirectoryGroup,
  DirectoryManageAction,
  DirectoryPluginDraft,
  DirectoryPluginRepair,
  DirectoryPluginVersionOption,
  DirectoryQuery,
  DirectorySectionKey,
  DirectorySortKey,
} from './types';

const NO_FILTERS: DirectoryFilterSelection = {};
const EMPTY_ENTRIES: readonly DirectoryEntry[] = [];
const EMPTY_GROUPS: readonly DirectoryGroup[] = [];
const EMPTY_TOGGLES: Readonly<Record<string, boolean>> = {};
const DEFAULT_SORT: DirectorySortKey = 'name';
const DEFAULT_SORT_OPTIONS: readonly DirectorySortKey[] = [DEFAULT_SORT];
const LOAD_MORE_ROOT_MARGIN = '240px';

export interface DirectoryPanelProps {
  section: DirectorySectionKey;
  adapter: DirectoryAdapter;
  openEntryId?: string | null;
  onOpenEntryChange?: (entryId: string | null) => void;
  headerActions?: ReactNode;
  /** The host draws the one arrow back from an open entry to the list. */
  hostShowsBack?: boolean;
}

function useDebouncedValue(value: string, delayMs: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

type GuardedWork = () => Promise<string | void> | string | void;

export function DirectoryPanel(props: DirectoryPanelProps) {
  return <DirectorySectionPanel key={props.section} {...props} />;
}

function DirectorySectionPanel({
  section,
  adapter,
  openEntryId,
  onOpenEntryChange,
  headerActions,
  hostShowsBack = false,
}: DirectoryPanelProps) {
  const data = adapter[section] ?? { entries: EMPTY_ENTRIES };
  const remote = data.remote === true && adapter.queryEntries !== undefined;
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, DIRECTORY_SEARCH_DEBOUNCE_MS);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [selection, setSelection] = useState<DirectoryFilterSelection>(NO_FILTERS);
  const previousSectionRef = useRef(section);
  const [sortChoice, setSortChoice] = useState<DirectorySortKey | null>(null);

  /**
   * One panel instance serves every section, so a filter chosen in one section
   * would otherwise still be applied after switching to another, where its
   * group does not exist and nothing on screen explains the missing rows. The
   * guard keeps the first render out of it: resetting on mount would hand the
   * memoised query a new identity and cost a second first-page request.
   */
  useEffect(() => {
    if (previousSectionRef.current === section) return;
    previousSectionRef.current = section;
    setSelection(NO_FILTERS);
    setSourceId(null);
    setSortChoice(null);
  }, [section]);
  const sortOptions = data.sortOptions ?? DEFAULT_SORT_OPTIONS;
  const sort =
    sortChoice !== null && sortOptions.includes(sortChoice)
      ? sortChoice
      : (sortOptions[0] ?? DEFAULT_SORT);
  const [toggleOverrides, setToggleOverrides] = useState<Readonly<Record<string, boolean>>>({});
  const deepLinkedEntryId =
    adapter.openEntry?.section === section ? adapter.openEntry.entryId : null;
  const requestedEntryId = openEntryId ?? deepLinkedEntryId;
  const [entryId, setEntryId] = useState<string | null>(requestedEntryId);
  const [detail, setDetail] = useState<DirectoryDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const lockNoticeId = useId();
  const quickAddHeadingId = useId();
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const [marketplaceOpen, setMarketplaceOpen] = useState(false);
  const [uploadPluginOpen, setUploadPluginOpen] = useState(false);
  const [createPluginOpen, setCreatePluginOpen] = useState(false);
  const [editPlugin, setEditPlugin] = useState<{ id: string; draft: DirectoryPluginDraft } | null>(
    null,
  );
  const [uploadSkillOpen, setUploadSkillOpen] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [searchAutoFocused, setSearchAutoFocused] = useState(false);
  const [refreshingSourceId, setRefreshingSourceId] = useState<string | null>(null);
  const openChangeRef = useRef(onOpenEntryChange);
  openChangeRef.current = onOpenEntryChange;
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setEntryId(requestedEntryId);
  }, [requestedEntryId]);

  useEffect(() => {
    openChangeRef.current?.(entryId);
    setActionError(null);
    setActionNotice(null);
  }, [entryId]);

  const showAddMarketplace = section === 'plugins' && adapter.addMarketplace !== undefined;

  const refreshableSourceId =
    sourceId !== null &&
    data.sources?.some((source) => source.id === sourceId && source.refreshable === true)
      ? sourceId
      : null;

  const runMarketplaceRefresh = useCallback(
    async (id: string) => {
      if (!adapter.refreshMarketplace) return;
      setRefreshingSourceId(id);
      setActionError(null);
      try {
        await adapter.refreshMarketplace(id);
      } catch (caught: unknown) {
        setActionError(toUserMessage(caught, GENERIC_ERROR_COPY));
      } finally {
        setRefreshingSourceId(null);
      }
    },
    [adapter],
  );

  const removableSource = data.sources?.find((source) => source.id === refreshableSourceId);

  const loadSection = adapter.loadSection;
  useEffect(() => {
    if (remote) return;
    void loadSection?.(section);
  }, [section, loadSection, remote]);

  const toggleDefaults = data.toggleDefaults ?? EMPTY_TOGGLES;
  const toggleValues = useMemo(
    () => ({ ...toggleDefaults, ...toggleOverrides }),
    [toggleDefaults, toggleOverrides],
  );

  const remoteQuery = useMemo<DirectoryQuery>(
    () => ({ search: debouncedQuery, sourceId, selection, sort, toggles: toggleValues }),
    [debouncedQuery, sourceId, selection, sort, toggleValues],
  );

  const queryEntriesRef = useRef(adapter.queryEntries);
  queryEntriesRef.current = adapter.queryEntries;
  useEffect(() => {
    if (!remote) return;
    void queryEntriesRef.current?.(section, remoteQuery);
  }, [remote, section, remoteQuery]);

  const loadMore = adapter.loadMore;
  const hasMore = data.hasMore === true;
  const loadingMore = data.loadingMore === true;
  const requestMore = useCallback(() => {
    if (!remote || !loadMore || !hasMore || loadingMore) return;
    void loadMore(section);
  }, [remote, loadMore, hasMore, loadingMore, section]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!remote || !sentinel || !hasMore || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (records) => {
        if (records.some((record) => record.isIntersecting)) requestMore();
      },
      { rootMargin: LOAD_MORE_ROOT_MARGIN },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [remote, hasMore, requestMore, entryId]);

  const loadDetail = adapter.loadDetail;
  const detailSource = data.entries;
  useEffect(() => {
    if (!entryId || !loadDetail) {
      setDetail(null);
      setDetailError(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    void Promise.resolve(loadDetail(section, entryId))
      .then((next) => {
        if (!cancelled) setDetail(next);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setDetailError(toUserMessage(caught, GENERIC_ERROR_COPY));
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [section, entryId, loadDetail, detailSource]);

  const visible = useMemo(
    () =>
      remote
        ? [...data.entries]
        : selectDirectoryEntries({ entries: data.entries, query, selection, sourceId, sort }),
    [remote, data.entries, query, selection, sourceId, sort],
  );

  const custom = useMemo(
    () => visible.filter((entry) => entry.badges?.includes(CUSTOM_BADGE) === true),
    [visible],
  );
  const owned = useMemo(
    () => visible.filter((entry) => entry.badges?.includes(CUSTOM_BADGE) !== true),
    [visible],
  );
  const installed = useMemo(() => owned.filter((entry) => entry.installed === true), [owned]);
  const catalog = useMemo(() => owned.filter((entry) => entry.installed !== true), [owned]);
  const popular = useMemo(() => catalog.filter((entry) => entry.popular === true), [catalog]);
  const rest = useMemo(() => catalog.filter((entry) => entry.popular !== true), [catalog]);
  const unfiltered =
    query.trim() === '' && sourceId === null && countActiveFilters(selection) === 0;
  const filtersHideEverything =
    countActiveFilters(selection) > 0 &&
    visible.length === 0 &&
    data.loading !== true &&
    !data.error &&
    !data.emptyCopy;
  const quickAdd = useMemo(
    () =>
      unfiltered
        ? catalog
            .filter(
              (entry) =>
                entry.popularRank !== undefined &&
                entry.installable !== false &&
                entry.connectableMode !== 'coming-soon',
            )
            .sort((left, right) => (left.popularRank ?? 0) - (right.popularRank ?? 0))
            .slice(0, DIRECTORY_QUICK_ADD_LIMIT)
        : EMPTY_ENTRIES,
    [catalog, unfiltered],
  );

  const guardedRef = useRef<(id: string, work: GuardedWork) => Promise<void>>(async () => {});
  const runGuarded = useCallback(
    async (id: string, work: GuardedWork) => {
      setBusyId(id);
      setActionError(null);
      setActionNotice(null);
      try {
        const notice = await work();
        if (notice) setActionNotice(notice);
      } catch (caught: unknown) {
        if (isDirectoryActionConfirmation(caught)) {
          confirm({
            title: caught.title,
            description: caught.message,
            confirmLabel: caught.confirmLabel,
            cancelLabel: INSTALL_CONFIRM_CANCEL_LABEL,
            destructive: true,
            onConfirm: () => guardedRef.current(id, caught.run),
          });
        } else if (isDirectoryActionNotice(caught)) {
          setActionNotice(toUserMessage(caught, GENERIC_ERROR_COPY));
        } else {
          setActionError(toUserMessage(caught, GENERIC_ERROR_COPY));
        }
      } finally {
        setBusyId(null);
      }
    },
    [confirm],
  );
  guardedRef.current = runGuarded;

  const runAction = useCallback(
    async (
      id: string,
      action:
        ((key: DirectorySectionKey, entry: string) => Promise<string | void> | void) | undefined,
    ) => {
      if (!action) return;
      await runGuarded(id, () => action(section, id));
    },
    [section, runGuarded],
  );

  const requestInstall = useCallback(
    (id: string) => {
      const entry = data.entries.find((candidate) => candidate.id === id);
      if (data.locked || entry?.connectableMode === 'coming-soon') return;
      if (entry?.connectableMode === 'api-key-form' && adapter.requestCredentials) {
        adapter.requestCredentials(section, id);
        setEntryId(id);
        return;
      }
      if (!entry?.installNotice) {
        void runAction(id, adapter.install);
        return;
      }
      confirm({
        title: `${INSTALL_CONFIRM_TITLE_PREFIX} ${entry.name}?`,
        description: entry.installNotice,
        confirmLabel: INSTALL_LABEL,
        cancelLabel: INSTALL_CONFIRM_CANCEL_LABEL,
        destructive: false,
        onConfirm: () => runAction(id, adapter.install),
      });
    },
    [data.entries, data.locked, adapter, section, confirm, runAction],
  );

  /*
   * Deleting leaves no entry to show, so the panel goes back to where the entry was opened from.
   * An adapter that asks first runs the deletion from its own confirmation, which closes then.
   */
  const deleteAndClose = async (id: string) => {
    try {
      await adapter.deleteEntry?.(section, id);
    } catch (caught: unknown) {
      if (!isDirectoryActionConfirmation(caught)) throw caught;
      throw new DirectoryActionConfirmation(
        caught.title,
        caught.message,
        caught.confirmLabel,
        async () => {
          await caught.run();
          setEntryId(null);
        },
      );
    }
    setEntryId(null);
  };

  const gridActions = {
    onOpen: setEntryId,
    ...(adapter.install && data.installable ? { onInstall: requestInstall } : {}),
    ...(adapter.openSettings && data.installable
      ? { onOpenSettings: (id: string) => void adapter.openSettings?.(section, id) }
      : {}),
  };

  const quickAddInstall = gridActions.onInstall;

  function renderActionError() {
    return (
      <>
        {actionError ? (
          <p
            role="alert"
            className="rounded-lg border border-border bg-muted px-3 py-2 text-sm text-danger"
          >
            {actionError}
          </p>
        ) : null}
        {actionNotice ? (
          <p
            role="status"
            className="rounded-lg border border-border bg-muted px-3 py-2 text-sm text-foreground"
          >
            {actionNotice}
          </p>
        ) : null}
      </>
    );
  }

  function renderIndex() {
    const manage = data.manage;
    if (!manage || browsing) return renderCatalog();
    const leadingActions: DirectoryManageAction[] = [];
    if (showAddMarketplace) {
      leadingActions.push({
        id: ADD_MARKETPLACE_ACTION_ID,
        label: ADD_MARKETPLACE_LABEL,
        onSelect: () => setMarketplaceOpen(true),
      });
    }
    if (section === 'plugins' && adapter.uploadPluginArchive) {
      leadingActions.push({
        id: UPLOAD_PLUGIN_ACTION_ID,
        label: UPLOAD_PLUGIN_LABEL,
        onSelect: () => setUploadPluginOpen(true),
      });
    }
    if (section === 'plugins' && adapter.createPlugin) {
      leadingActions.push({
        id: CREATE_PLUGIN_ACTION_ID,
        label: CREATE_PLUGIN_LABEL,
        onSelect: () => setCreatePluginOpen(true),
      });
    }
    const trailingActions: DirectoryManageAction[] = [];
    if (section === 'skills' && adapter.uploadSkillFile) {
      trailingActions.push({
        id: UPLOAD_SKILL_ACTION_ID,
        label: UPLOAD_SKILL_LABEL,
        description: UPLOAD_SKILL_DESCRIPTION,
        icon: Upload,
        onSelect: () => setUploadSkillOpen(true),
      });
    }
    if (section === 'skills' && (manage.actions?.length ?? 0) + trailingActions.length > 0) {
      trailingActions.push({
        id: BROWSE_SKILLS_ACTION_ID,
        label: BROWSE_SKILLS_LABEL,
        description: BROWSE_SKILLS_DESCRIPTION,
        icon: LibraryBig,
        onSelect: () => setBrowsing(true),
      });
    }
    const setSkillEnabled = adapter.setSkillEnabled;
    const setPluginEnabled = adapter.setPluginEnabled;
    return (
      <DirectoryManageView
        section={section}
        view={{
          ...manage,
          actions: [...leadingActions, ...(manage.actions ?? []), ...trailingActions],
        }}
        onBrowse={() => setBrowsing(true)}
        onOpen={setEntryId}
        {...(section === 'skills' && setSkillEnabled
          ? {
              onSetEnabled: (id: string, enabled: boolean) =>
                void runAction(id, () => setSkillEnabled(id, enabled)),
            }
          : {})}
        {...(section === 'plugins' && setPluginEnabled
          ? {
              onSetEnabled: (id: string, enabled: boolean) =>
                void runGuarded(id, () => setPluginEnabled(id, enabled)),
            }
          : {})}
        busyId={busyId}
        status={renderActionError()}
        headerActions={headerActions}
      />
    );
  }

  function renderBody() {
    if (!entryId) return renderIndex();
    if (detailLoading && !detail) {
      return (
        <div className="flex justify-center py-16">
          <Spinner aria-label={DIRECTORY_LOADING_LABEL} />
        </div>
      );
    }
    if (detailError) {
      return <p className="py-16 text-center text-sm text-danger">{detailError}</p>;
    }
    if (detail) {
      const busy = busyId === detail.id;
      const shownBack = hostShowsBack ? undefined : () => setEntryId(null);
      const copyLink = adapter.copyLink
        ? () => void adapter.copyLink?.(section, detail.id)
        : undefined;
      const openSettings =
        adapter.openSettings && detail.kind === 'skill' && detail.editable === true
          ? () => void adapter.openSettings?.(section, detail.id)
          : undefined;
      const install = adapter.install ? () => requestInstall(detail.id) : undefined;
      const remove = adapter.uninstall
        ? () => void runAction(detail.id, adapter.uninstall)
        : undefined;
      const deleteEntry =
        adapter.deleteEntry && detail.kind === 'skill' && detail.editable === true
          ? () =>
              confirm({
                title: deleteSkillConfirmTitle(detail.id),
                description: DELETE_SKILL_CONFIRM_DESCRIPTION,
                confirmLabel: DELETE_SKILL_CONFIRM_LABEL,
                cancelLabel: INSTALL_CONFIRM_CANCEL_LABEL,
                destructive: true,
                onConfirm: () => runGuarded(detail.id, () => deleteAndClose(detail.id)),
              })
          : undefined;

      if (detail.kind === 'skill') {
        return (
          <>
            {renderActionError()}
            <SkillDetailView
              detail={detail}
              onBack={shownBack}
              onInstall={install}
              onUninstall={remove}
              onDelete={deleteEntry}
              onOpenSettings={openSettings}
              onCopyLink={copyLink}
              onDownloadFile={adapter.downloadSkillFile}
              renderMarkdown={adapter.renderMarkdown}
              {...(adapter.setSkillEnabled
                ? {
                    onSetEnabled: (enabled: boolean) =>
                      runAction(detail.id, () => adapter.setSkillEnabled?.(detail.id, enabled)),
                  }
                : {})}
              {...(adapter.trySkillInChat
                ? { onTryInChat: () => adapter.trySkillInChat?.(detail.id) }
                : {})}
              {...(adapter.openConnector ? { onOpenConnector: adapter.openConnector } : {})}
              busy={busy}
            />
          </>
        );
      }
      if (detail.kind === 'connector') {
        const requestCredentials = adapter.requestCredentials
          ? () => adapter.requestCredentials?.(section, detail.id)
          : undefined;
        return (
          <>
            {renderActionError()}
            <ConnectorDetailView
              detail={detail}
              onBack={shownBack}
              onConnect={install}
              onRequestCredentials={requestCredentials}
              credentialForm={adapter.renderCredentialForm?.(section, detail.id)}
              onDisconnect={remove}
              onCopyLink={copyLink}
              onCopyValue={adapter.copyValue}
              onOpenHref={adapter.openHref}
              footer={adapter.renderDetailFooter?.(section, detail.id, detail)}
              onOpenRelated={setEntryId}
              onInstallRelated={gridActions.onInstall}
              busy={busy}
            />
          </>
        );
      }
      const settings =
        adapter.pluginSettings?.pluginId === detail.id ? adapter.pluginSettings : undefined;
      const publisherProfile = detail.publisherProfile;
      const showPublisher = publisherProfile
        ? () => {
            setSelection({ [DIRECTORY_PUBLISHER_FILTER_ID]: [publisherProfile.id] });
            setSourceId(null);
            setEntryId(null);
            setBrowsing(true);
          }
        : undefined;
      const setPluginVersion = adapter.setPluginVersion;
      const changeVersion = setPluginVersion
        ? (option: DirectoryPluginVersionOption) =>
            confirm({
              title: `${PLUGIN_VERSION_CONFIRM_TITLE_PREFIX} ${option.version}?`,
              description: [
                PLUGIN_VERSION_CONFIRM_BODY,
                option.newPermissions.length > 0
                  ? `${PLUGIN_VERSION_NEW_PERMISSIONS_PREFIX} ${option.newPermissions.join(', ')}.`
                  : '',
                option.addedSkills.length > 0
                  ? `${PLUGIN_VERSION_ADDED_SKILLS_PREFIX} ${option.addedSkills.join(', ')}.`
                  : '',
                option.removedSkills.length > 0
                  ? `${PLUGIN_VERSION_REMOVED_SKILLS_PREFIX} ${option.removedSkills.join(', ')}.`
                  : '',
                option.changelog ? `${PLUGIN_VERSION_CHANGELOG_LABEL}: ${option.changelog}` : '',
              ]
                .filter(Boolean)
                .join(' '),
              confirmLabel: PLUGIN_VERSION_SWITCH_LABEL,
              cancelLabel: INSTALL_CONFIRM_CANCEL_LABEL,
              destructive: false,
              onConfirm: () =>
                runAction(detail.id, () =>
                  setPluginVersion(detail.id, option.version, option.newPermissions),
                ),
            })
        : undefined;
      const repair = (item: DirectoryPluginRepair) => void runAction(detail.id, () => item.run());
      const loadPluginDraft = adapter.loadPluginDraft;
      const openEditor = async (id: string) => {
        if (!loadPluginDraft) return;
        setEditPlugin({ id, draft: await loadPluginDraft(id) });
      };
      const edit =
        detail.editable && loadPluginDraft && adapter.updatePlugin
          ? () => void runAction(detail.id, () => openEditor(detail.id))
          : undefined;
      const customizePlugin = adapter.customizePlugin;
      const customize =
        detail.customizable && customizePlugin
          ? () =>
              confirm({
                title: `${CUSTOMIZE_CONFIRM_TITLE_PREFIX} ${detail.name}?`,
                description: CUSTOMIZE_CONFIRM_BODY,
                confirmLabel: CUSTOMIZE_CONFIRM_LABEL,
                cancelLabel: INSTALL_CONFIRM_CANCEL_LABEL,
                destructive: false,
                onConfirm: () =>
                  runAction(detail.id, async () => {
                    const copyId = await customizePlugin(detail.id);
                    setEntryId(copyId);
                    await openEditor(copyId);
                  }),
              })
          : undefined;
      const submitPlugin = adapter.submitPlugin;
      const submit =
        detail.submittable && submitPlugin
          ? () =>
              confirm({
                title: `${SUBMIT_PLUGIN_CONFIRM_TITLE_PREFIX} ${detail.name}?`,
                description: SUBMIT_PLUGIN_CONFIRM_BODY,
                confirmLabel: SUBMIT_PLUGIN_CONFIRM_LABEL,
                cancelLabel: INSTALL_CONFIRM_CANCEL_LABEL,
                destructive: false,
                onConfirm: () => runAction(detail.id, () => submitPlugin(detail.id)),
              })
          : undefined;
      const withdrawSubmission = adapter.withdrawPluginSubmission;
      const withdraw =
        detail.submission?.withdrawable && withdrawSubmission
          ? () =>
              confirm({
                title: `${WITHDRAW_SUBMISSION_CONFIRM_TITLE_PREFIX} ${detail.name}?`,
                description: WITHDRAW_SUBMISSION_CONFIRM_BODY,
                confirmLabel: WITHDRAW_SUBMISSION_CONFIRM_LABEL,
                cancelLabel: INSTALL_CONFIRM_CANCEL_LABEL,
                destructive: true,
                onConfirm: () => runAction(detail.id, () => withdrawSubmission(detail.id)),
              })
          : undefined;
      return (
        <>
          {renderActionError()}
          <PluginDetailView
            detail={detail}
            onBack={shownBack}
            onInstall={install}
            onUninstall={remove}
            onRepair={repair}
            {...(detail.deletable && adapter.deleteEntry
              ? { onDelete: () => void runGuarded(detail.id, () => deleteAndClose(detail.id)) }
              : {})}
            {...(edit ? { onEdit: edit } : {})}
            {...(customize ? { onCustomize: customize } : {})}
            {...(submit ? { onSubmit: submit } : {})}
            {...(withdraw ? { onWithdrawSubmission: withdraw } : {})}
            {...(showPublisher ? { onShowPublisher: showPublisher } : {})}
            {...(changeVersion ? { onChangeVersion: changeVersion } : {})}
            onCopyLink={copyLink}
            onCopyValue={adapter.copyValue}
            onOpenHref={adapter.openHref}
            {...(settings ? { settings } : {})}
            {...(adapter.setPluginEnabled
              ? {
                  onSetEnabled: (enabled: boolean) =>
                    runGuarded(detail.id, () => adapter.setPluginEnabled?.(detail.id, enabled)),
                }
              : {})}
            {...(adapter.setPluginSkillEnabled
              ? {
                  onSetSkillEnabled: (skill: string, enabled: boolean) =>
                    adapter.setPluginSkillEnabled?.(detail.id, skill, enabled),
                }
              : {})}
            {...(adapter.openConnector ? { onOpenConnector: adapter.openConnector } : {})}
            busy={busy}
          />
        </>
      );
    }
    return renderIndex();
  }

  function renderRemoteFooter() {
    if (!remote || data.error) return null;
    const shown = data.entries.length;
    const total = data.total ?? shown;
    if (shown === 0) return null;
    return (
      <div className="flex flex-col items-center gap-3 py-2">
        <p className="text-sm text-muted-foreground" data-testid="directory-showing">
          {`${DIRECTORY_SHOWING_PREFIX} ${shown.toLocaleString()} ${DIRECTORY_SHOWING_OF} ${total.toLocaleString()}`}
        </p>
        {hasMore ? (
          <button
            type="button"
            onClick={requestMore}
            disabled={loadingMore}
            className={cn(
              'inline-flex min-h-9 items-center gap-2 rounded-md border border-border px-4 text-sm text-foreground transition-colors motion-reduce:transition-none hover:bg-muted disabled:opacity-50',
              DIRECTORY_FOCUS_RING,
            )}
          >
            {loadingMore ? <Spinner size="sm" aria-label={DIRECTORY_LOADING_MORE_LABEL} /> : null}
            {DIRECTORY_LOAD_MORE_LABEL}
          </button>
        ) : null}
        <div ref={sentinelRef} aria-hidden className="h-px w-full" />
      </div>
    );
  }

  function renderCatalog() {
    const catalogHeading = data.catalogHeading ?? DIRECTORY_CATALOG_HEADINGS[section];
    const groups = data.groups ?? EMPTY_GROUPS;
    const groupIds = new Set(groups.map((group) => group.id));
    const grouped = groups
      .map((group) => ({
        ...group,
        entries: rest.filter((entry) => entry.groupId === group.id),
      }))
      .filter((group) => group.entries.length > 0);
    const ungrouped = rest.filter(
      (entry) => entry.groupId === undefined || !groupIds.has(entry.groupId),
    );
    const groupedAbove =
      installed.length > 0 || popular.length > 0 || custom.length > 0 || grouped.length > 0;
    const trailingHeading =
      groups.length > 0 ? null : groupedAbove || data.catalogHeading ? catalogHeading : null;
    return (
      <div className="flex flex-col gap-5">
        {data.manage ? <DirectoryBackLink onBack={() => setBrowsing(false)} /> : null}
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-h4 text-foreground">{DIRECTORY_SECTION_LABELS[section]}</h2>
          <div className="flex shrink-0 items-center gap-2">
            {refreshableSourceId && adapter.refreshMarketplace ? (
              <button
                type="button"
                onClick={() => void runMarketplaceRefresh(refreshableSourceId)}
                disabled={refreshingSourceId !== null}
                className={cn(DIRECTORY_CREATE_BUTTON, 'disabled:opacity-50')}
              >
                {refreshingSourceId === refreshableSourceId ? (
                  <Spinner size="sm" aria-label={MARKETPLACE_REFRESHING_LABEL} />
                ) : null}
                {MARKETPLACE_REFRESH_LABEL}
              </button>
            ) : null}
            {removableSource && adapter.removeMarketplace ? (
              <button
                type="button"
                disabled={busyId === removableSource.id}
                onClick={() =>
                  confirm({
                    title: ADD_MARKETPLACE_REMOVE_CONFIRM_TITLE,
                    description: marketplaceRemovalDescription(removableSource.pluginNames ?? []),
                    confirmLabel: ADD_MARKETPLACE_REMOVE_LABEL,
                    cancelLabel: INSTALL_CONFIRM_CANCEL_LABEL,
                    destructive: true,
                    onConfirm: () =>
                      runGuarded(removableSource.id, async () => {
                        await adapter.removeMarketplace?.(removableSource.id);
                        setSourceId(null);
                      }),
                  })
                }
                className={cn(DIRECTORY_CREATE_BUTTON, 'text-danger disabled:opacity-50')}
              >
                {ADD_MARKETPLACE_REMOVE_LABEL}
              </button>
            ) : null}
            {adapter.createEntry && data.createLabel ? (
              data.locked ? (
                <button
                  type="button"
                  disabled
                  aria-describedby={lockNoticeId}
                  className={cn(
                    DIRECTORY_CREATE_BUTTON,
                    'cursor-not-allowed gap-1.5 text-muted-foreground hover:bg-transparent',
                  )}
                >
                  <Lock aria-hidden className="size-3.5" />
                  {data.createLabel}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => adapter.createEntry?.(section)}
                  className={DIRECTORY_CREATE_BUTTON}
                >
                  {data.createLabel}
                </button>
              )
            ) : null}
            {headerActions}
          </div>
        </div>

        {data.locked ? (
          <div
            id={lockNoticeId}
            data-testid="directory-locked-notice"
            className="flex items-start gap-3 rounded-xl border border-border bg-muted p-4"
          >
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground">
              <Lock aria-hidden className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">{data.locked.label}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{data.locked.message}</p>
            </div>
          </div>
        ) : null}

        <DirectoryToolbar
          section={section}
          query={query}
          onQueryChange={setQuery}
          sources={data.sources ?? []}
          sourcesHeading={data.sourcesHeading}
          activeSource={sourceId}
          onSourceChange={setSourceId}
          filterGroups={data.filterGroups ?? []}
          selection={selection}
          onToggleFilter={(groupId, value) =>
            setSelection((prev) =>
              toggleFilterValue(
                prev,
                groupId,
                value,
                data.filterGroups?.some((group) => group.id === groupId && group.exclusive),
              ),
            )
          }
          onClearFilters={() => setSelection({})}
          sortOptions={sortOptions}
          sort={sort}
          onSortChange={setSortChoice}
          onAddMarketplace={showAddMarketplace ? () => setMarketplaceOpen(true) : undefined}
          countLabel={data.countLabel}
          toggles={data.toggles}
          toggleValues={toggleValues}
          onToggle={(id, checked) => setToggleOverrides((prev) => ({ ...prev, [id]: checked }))}
          autoFocusSearch={!searchAutoFocused}
          onSearchAutoFocused={() => setSearchAutoFocused(true)}
        />

        {data.notice ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
            <p>{data.notice}</p>
            {data.noticeRetry ? (
              <button
                type="button"
                onClick={() => void data.noticeRetry?.()}
                className={cn(
                  'shrink-0 font-medium text-foreground underline-offset-2 hover:underline',
                  DIRECTORY_FOCUS_RING,
                )}
              >
                {DIRECTORY_RETRY_LABEL}
              </button>
            ) : null}
          </div>
        ) : null}

        {renderActionError()}

        <div className="flex flex-col gap-5" aria-busy={remote && data.loading === true}>
          {filtersHideEverything ? (
            <div className="py-16 text-center" role="status">
              <p className="text-sm text-muted-foreground">{RESET_FILTERS_EMPTY_COPY}</p>
              <button
                type="button"
                onClick={() => setSelection(NO_FILTERS)}
                className={cn(
                  'mt-3 inline-flex min-h-9 items-center rounded-md border border-border px-3 text-sm text-foreground hover:bg-muted',
                  DIRECTORY_FOCUS_RING,
                )}
              >
                {RESET_FILTERS_LABEL}
              </button>
            </div>
          ) : null}
          {filtersHideEverything ? null : quickAdd.length > 0 && quickAddInstall ? (
            <section aria-labelledby={quickAddHeadingId} className="flex flex-col gap-2">
              <h3 id={quickAddHeadingId} className="text-sm font-semibold text-muted-foreground">
                {DIRECTORY_QUICK_ADD_HEADING}
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {quickAdd.map((entry) => (
                  <DirectoryQuickAddChip
                    key={entry.id}
                    section={section}
                    entry={entry}
                    onOpen={gridActions.onOpen}
                    onInstall={quickAddInstall}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {custom.length > 0 ? (
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-muted-foreground">
                {DIRECTORY_CUSTOM_HEADING}
              </h3>
              <DirectoryGrid section={section} entries={custom} {...gridActions} />
            </section>
          ) : null}

          {installed.length > 0 ? (
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-muted-foreground">
                {DIRECTORY_INSTALLED_HEADINGS[section]}
              </h3>
              <DirectoryGrid section={section} entries={installed} {...gridActions} />
            </section>
          ) : null}

          {popular.length > 0 ? (
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-muted-foreground">
                {DIRECTORY_POPULAR_HEADINGS[section]}
              </h3>
              <DirectoryGrid section={section} entries={popular} {...gridActions} />
            </section>
          ) : null}

          {grouped.map((group) => (
            <section key={group.id} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-muted-foreground">{group.heading}</h3>
              <DirectoryGrid section={section} entries={group.entries} {...gridActions} />
            </section>
          ))}

          {!filtersHideEverything &&
          (ungrouped.length > 0 || data.loading || data.error || !groupedAbove) ? (
            <section className="flex flex-col gap-2">
              {trailingHeading ? (
                <h3 className="text-sm font-semibold text-muted-foreground">{trailingHeading}</h3>
              ) : null}
              <DirectoryGrid
                section={section}
                entries={ungrouped}
                loading={data.loading}
                error={data.error ?? null}
                onRetry={data.retry}
                {...(data.emptyCopy ? { emptyCopy: data.emptyCopy } : {})}
                {...(data.emptyHint ? { emptyHint: data.emptyHint } : {})}
                {...gridActions}
              />
            </section>
          ) : null}

          {renderRemoteFooter()}
        </div>
      </div>
    );
  }

  return (
    <>
      {confirmDialog}
      {renderBody()}
      {adapter.uploadPluginArchive ? (
        <UploadFileDialog
          open={uploadPluginOpen}
          title={UPLOAD_PLUGIN_LABEL}
          description={UPLOAD_PLUGIN_INTRO}
          accept={UPLOAD_PLUGIN_ACCEPT}
          failureCopy={UPLOAD_PLUGIN_FAILED_COPY}
          trustNotice={DIRECTORY_TRUST_COPY}
          onClose={() => {
            setUploadPluginOpen(false);
            void adapter.loadSection?.('plugins');
          }}
          onSubmit={adapter.uploadPluginArchive}
        />
      ) : null}
      {adapter.createPlugin ? (
        <CreatePluginDialog
          open={createPluginOpen}
          onClose={() => {
            setCreatePluginOpen(false);
            void adapter.loadSection?.('plugins');
          }}
          onSubmit={adapter.createPlugin}
        />
      ) : null}
      {editPlugin && adapter.updatePlugin ? (
        <CreatePluginDialog
          key={editPlugin.id}
          open
          initial={editPlugin.draft}
          title={EDIT_PLUGIN_LABEL}
          intro={EDIT_PLUGIN_INTRO}
          submitLabel={EDIT_PLUGIN_SUBMIT_LABEL}
          failureCopy={EDIT_PLUGIN_FAILED_COPY}
          onClose={() => {
            setEditPlugin(null);
            void adapter.loadSection?.('plugins');
          }}
          onSubmit={(draft) => adapter.updatePlugin!(editPlugin.id, draft)}
        />
      ) : null}
      {adapter.uploadSkillFile ? (
        <UploadFileDialog
          open={uploadSkillOpen}
          title={UPLOAD_SKILL_LABEL}
          description={UPLOAD_SKILL_INTRO}
          accept={UPLOAD_SKILL_ACCEPT}
          failureCopy={UPLOAD_SKILL_FAILED_COPY}
          trustNotice={DIRECTORY_TRUST_COPY}
          onClose={() => {
            setUploadSkillOpen(false);
            void adapter.loadSection?.('skills');
          }}
          onSubmit={adapter.uploadSkillFile}
        />
      ) : null}
      {adapter.addMarketplace ? (
        <AddMarketplaceDialog
          open={marketplaceOpen}
          onClose={() => {
            setMarketplaceOpen(false);
            void adapter.loadSection?.('plugins');
          }}
          onSubmit={adapter.addMarketplace}
          {...(adapter.removeMarketplace ? { onRemove: adapter.removeMarketplace } : {})}
        />
      ) : null}
    </>
  );
}
