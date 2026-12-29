'use client';

import { MessageSquarePlus, PenLine } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import {
  ConnectConflictResponseSchema,
  ConnectorErrorResponseSchema,
  GOOGLE_CONNECTOR_DATA_NOTE,
  MANAGED_CLOUD_CONNECTORS_PATH,
  PLUGIN_CUSTOMIZE_PATH,
  PLUGIN_UPLOAD_ACKNOWLEDGED_SCAN_FIELD,
  type CommunityPlugin,
  type ConnectRequest,
  type CommunityPluginPatch,
  type ManagedSkillSummary,
  type MemberOrganizationPluginPatch,
  type MemberOrganizationPluginsResponse,
  type PluginCustomizeRequest,
  type PluginCustomizeResponse,
  type PluginSubmissionSummary,
} from '@agiworkforce/cloud-contracts';
import { safeOpenTarget } from '@shared/lib/safe-open-target';
import type { DirectoryRecord } from '@/lib/connectors/directory/types';
import { toUserMessage } from '@/lib/user-error-message';
import type {
  PluginDirectoryEntry,
  PluginDirectoryStats,
} from '@/features/plugins/server/directory/types';

import {
  DirectoryActionConfirmation,
  DirectoryActionNotice,
  type ConnectedConnector,
  type DirectoryAdapter,
  type DirectoryConnectorDetail,
  type DirectoryDetail,
  type DirectoryManageAction,
  type DirectoryManageSection,
  type DirectoryMarketplaceInput,
  type DirectoryOpenEntry,
  type DirectoryMarketplaceResult,
  type DirectoryPluginDetail,
  type DirectoryPluginDraft,
  type DirectoryPluginRepair,
  type DirectoryPluginSettings,
  type DirectoryQuery,
  type DirectoryUploadResult,
  type DirectorySection,
  type DirectorySectionKey,
  type SettingsConnector,
} from '@agiworkforce/ui';

import { ConnectorApiKeyForm } from '@/features/connectors/components/ConnectorApiKeyForm';
import {
  connectBankAccountsWithPlaid,
  plaidLinkRoutesOf,
} from '@/features/connectors/lib/plaid-link';
import {
  settingsConnectorReturnPath,
  withConnectorReturnPath,
} from '@features/connectors/hooks/use-connectors';
import type { RequestedConnectorPermissions } from '@features/connectors/lib/requested-permissions';
import { invalidateSkillsCatalog } from '@features/skills/services/skills-catalog';
import {
  announceSkillCatalogChanged,
  SKILL_CATALOG_CHANGED_EVENT,
} from '@shared/events/skill-catalog-events';
import { useChatStore } from '@shared/stores/web-chat-store';
import { getCsrfToken } from '@/lib/client/csrf';
import {
  PluginDependentsError,
  setPluginInstallationEnabled,
} from '@features/plugins/client/installation-settings';
import { usePluginsSettingsAdapter } from '@features/plugins/hooks/use-plugins-settings-adapter';
import { useSettingsModal } from '@features/settings/components/SettingsModalProvider';
import {
  PLUGIN_TARGET_COMMUNITY,
  PLUGIN_TARGET_WORKSPACE,
  type PluginInstallationTarget,
} from '@/features/plugins/routes';

import {
  buildSettingsBrowseHash,
  parseSettingsDirectoryHash,
  skillFileDownloadHref,
} from '../routing';

import {
  CONNECTORS_FAILED_COPY,
  CONNECTOR_INDEXING_NOTICE,
  CONNECT_FAILED_COPY,
  CSRF_HEADER,
  JSON_CONTENT_TYPE,
  MARKETPLACE_FAILED_COPY,
  MARKETPLACE_REFRESH_FAILED_COPY,
  MARKETPLACE_REMOVE_UNSENT_COPY,
  PLUGINS_FAILED_COPY,
  PLUGIN_INSTALL_FAILED_COPY,
  pluginConnectorsLines,
  pluginDependenciesInstalledLine,
  uploadDependenciesInstalledLine,
  PLUGIN_REMOVE_TOGETHER_LABEL,
  PLUGIN_REMOVE_TOGETHER_TITLE,
  PLUGIN_TURN_OFF_TOGETHER_LABEL,
  PLUGIN_TURN_OFF_TOGETHER_TITLE,
  PLUGIN_UNINSTALL_CONFIRM_DESCRIPTION,
  PLUGIN_UNINSTALL_CONFIRM_LABEL,
  PLUGIN_UNINSTALL_FAILED_COPY,
  uninstallPluginConfirmTitle,
  PLUGIN_ENABLE_FAILED_COPY,
  CREATE_PLUGIN_DONE_TITLE,
  PLUGIN_AUTHORED_PATH,
  PLUGIN_DELETE_CONFIRM_LABEL,
  PLUGIN_DELETE_FAILED_COPY,
  deletePluginConfirmDescription,
  deletePluginConfirmTitle,
  PLUGIN_CREATE_FAILED_COPY,
  PLUGIN_MARKETPLACES_PATH,
  PLUGIN_UPLOADS_PATH,
  PLUGIN_UPLOAD_FAILED_COPY,
  SKILLS_PATH,
  SKILL_UPLOAD_FAILED_COPY,
  UPLOAD_FILE_FIELD,
  PLUGIN_REPAIR_CONNECT_LABEL,
  PLUGIN_REPAIR_CONNECTOR_COPY,
  PLUGIN_REPAIR_CONNECTOR_ID_PREFIX,
  PLUGIN_REPAIR_MISSING_SKILLS_COPY,
  PLUGIN_REPAIR_RELOAD_ID,
  PLUGIN_REPAIR_RELOAD_LABEL,
  PLUGIN_UPDATE_FAILED_COPY,
  PLUGIN_CUSTOMIZE_FAILED_COPY,
  PLUGIN_SUBMISSION_WITHDRAWN_NOTICE,
  PLUGIN_SUBMIT_FAILED_COPY,
  PLUGIN_SUBMITTED_NOTICE,
  PLUGIN_WITHDRAW_FAILED_COPY,
  PLUGIN_EDIT_FAILED_COPY,
  PLUGIN_EDIT_LOAD_FAILED_COPY,
  EDIT_PLUGIN_DONE_TITLE,
  UPLOAD_PLUGIN_DONE_TITLE,
  UPLOAD_SKILL_DONE_TITLE,
  uploadOmittedFilesLine,
  uploadSkillCountLine,
  PLUGIN_SOURCE_BUILTIN,
  PLUGIN_SOURCE_MARKETPLACE,
  PLUGIN_SOURCE_PARTNER,
  SKILLS_FAILED_COPY,
  SKILL_CREATOR_SKILL_NAME,
  SKILL_INSTALL_FAILED_COPY,
  SKILL_UPLOAD_PAYLOAD_LIMIT_BYTES,
  skillUploadTooLargeCopy,
  SKILL_DELETE_FAILED_COPY,
  SKILL_UNINSTALL_FAILED_COPY,
} from '../constants';
import {
  DirectoryRequestError,
  describeActionFailure,
  scanCautionFrom,
} from '../services/request-error';
import {
  DEFAULT_DIRECTORY_QUERY,
  connectedConnectorIds,
  connectorDirectoryHref,
  connectorDirectoryIndexing,
  connectorReauthorizationErrors,
  fetchConnectedConnectors,
  fetchConnectorPopularity,
  connectorConnectionState,
  connectorSetupStateLabel,
  connectorsRequiredByPlugins,
  fetchConnectedRecordsMissingFrom,
  fetchConnectorDirectoryPage,
  fetchConnectorRecord,
  isDefaultConnectorRequest,
  fetchRelatedConnectors,
  initialConnectorSection,
  toConnectorDetail,
  toConnectorSection,
  toCuratedConnectorDetail,
  toDirectoryRequest,
  withConnectorErrors,
  type ConnectorDirectoryStats,
  type ConnectorSetupRequirement,
} from '../services/connectors-directory';
import {
  DEFAULT_PLUGIN_QUERY,
  EMPTY_INSTALL_STATE,
  EMPTY_USER_MARKETPLACES,
  EMPTY_WORKSPACE_PLUGINS,
  applyPluginVersion,
  facetRequest,
  fetchPluginDirectoryEntry,
  fetchPluginScan,
  fetchPluginVersions,
  fetchPluginDirectoryPage,
  fetchPluginInstallState,
  fetchCommunityPlugins,
  fetchPluginSubmissions,
  fetchUserMarketplaces,
  fetchWorkspacePlugins,
  initialPluginSection,
  latestSubmissionFor,
  submitPluginForReview,
  installPlugin as requestPluginInstall,
  marketplaceRequest,
  pluginDirectoryHref,
  toPluginDetail,
  pluginManageTarget,
  toPluginManageRows,
  type PluginManageInput,
  toPluginRequest,
  toPluginSection,
  toCommunityPluginDetail,
  toUserMarketplaceDetail,
  toWorkspacePluginDetail,
  dependentNames,
  uninstallPlugin as requestPluginUninstall,
  updateCommunityPlugin,
  updateWorkspacePlugin,
  withdrawPluginSubmission as requestSubmissionWithdrawal,
  userMarketplaceSourceId,
  withInstallBlock,
  type PluginInstallOutcome,
  type PluginInstallState,
  type PluginInstallTarget,
  type PluginMarketplacePage,
  pluginConnectorRows,
  pluginInstallationEnabled,
  pluginInstallationTarget,
  type PluginUninstallOutcome,
  type PluginUninstallTarget,
  type UserMarketplaceState,
} from '../services/plugins-directory';
import {
  fetchInstalledSkillNames,
  fetchSkillCatalog,
  fetchSkillDetail,
  installSkill,
  removeSkill as removeSkillRequest,
  skillDescriptionsByName,
  toSkillManageSection,
  toSkillSection,
  uninstallSkill,
} from '../services/skills-directory';
import { connectorDisplayName } from '@/features/connectors/hooks/use-connectors';
import {
  openConnectorAuthorization,
  requestConnectorConsent,
} from '@/features/connectors/lib/open-connector-authorization';
import { isDesktopHost } from '@/features/desktop-host/lib/host';
import { downloadInWindow } from '@/features/desktop-host/lib/in-window-download';

/** What the person has agreed to: nothing yet, this plugin, or it and the ones that need it. */
type PluginRemovalAgreement = 'none' | 'plugin' | 'with-dependents';

function initialSkillSection(): DirectorySection {
  return { entries: [], manage: { rows: [], loading: true } };
}
const CHAT_PATH = '/chat';
const COMPOSER_PROMPT_PARAM = 'starterPrompt';
const PLUGIN_CREATE_WITH_AGI_LABEL = 'Create with AGI';
const PLUGIN_CREATE_WITH_AGI_PROMPT = 'Build a plugin for me: ';
const SKILL_CREATE_WITH_AGI_LABEL = 'Create with AGI';
const SKILL_CREATE_WITH_AGI_PROMPT = 'Help me create a skill that ';
const PAYLOAD_TOO_LARGE_STATUS = 413;
const SKILL_CREATE_WITH_AGI_DESCRIPTION = 'Describe it in a chat and get a draft.';
const SKILL_CREATE_LABEL = 'Create a skill';
const SKILL_CREATE_DESCRIPTION = 'Write the instructions yourself.';
const SKILL_CREATE_ACTION_ID = 'create-skill';
const SKILL_COMPOSE_ACTION_ID = 'compose-skill';
const EMPTY_SKILL_NAMES: readonly string[] = [];
const EMPTY_SKILL_DESCRIPTIONS: ReadonlyMap<string, string> = new Map();
const EMPTY_SKILL_INDEX: ReadonlyMap<string, ManagedSkillSummary> = new Map();
const SECTIONS: readonly DirectorySectionKey[] = ['skills', 'connectors', 'plugins'];
const DEFAULT_CONNECT_AUTH_TYPE = 'oauth2';

const CREDENTIALS_STATUS = 409;

interface ConnectorPageState {
  records: DirectoryRecord[];
  firstPageCount: number;
  nextCursor: string | null;
  total: number;
  categories: readonly string[];
  stats?: ConnectorDirectoryStats;
}

const EMPTY_CONNECTOR_PAGE: ConnectorPageState = {
  records: [],
  firstPageCount: 0,
  nextCursor: null,
  total: 0,
  categories: [],
};

interface PluginPageState {
  builtin: PluginDirectoryEntry[];
  partner: PluginDirectoryEntry[];
  marketplace: PluginMarketplacePage | null;
  stats: PluginDirectoryStats | null;
  user: UserMarketplaceState;
  installs: PluginInstallState;
  workspace: MemberOrganizationPluginsResponse;
  community: CommunityPlugin[];
  submissions: PluginSubmissionSummary[];
}

const EMPTY_PLUGIN_PAGE: PluginPageState = {
  builtin: [],
  partner: [],
  marketplace: null,
  stats: null,
  user: EMPTY_USER_MARKETPLACES,
  installs: EMPTY_INSTALL_STATE,
  workspace: EMPTY_WORKSPACE_PLUGINS,
  community: [],
  submissions: [],
};

function pluginQueryKey(query: DirectoryQuery): string {
  return `${pluginDirectoryHref(marketplaceRequest(query))}|${userMarketplaceSourceId(query) ?? ''}`;
}

function swapPluginRecord(
  entries: readonly PluginDirectoryEntry[],
  next: PluginDirectoryEntry,
): PluginDirectoryEntry[] {
  return entries.map((entry) => (entry.id === next.id ? next : entry));
}

async function postJson(path: string, body: unknown): Promise<Response> {
  const csrfToken = await getCsrfToken();
  return fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': JSON_CONTENT_TYPE, [CSRF_HEADER]: csrfToken },
    body: JSON.stringify(body),
  });
}

export interface DirectoryAdapterOptions {
  onCreateSkill?: () => void;
  onEditSkill?: (name: string) => void;
  createSkillLabel?: string;
  curatedConnectors?: readonly SettingsConnector[];
  connectedConnectors?: readonly ConnectedConnector[];
  connectorsError?: string | null;
  connectorsNotice?: string | null;
  renderConnectorDetailFooter?: (id: string, detail: DirectoryConnectorDetail) => ReactNode;
  onRetryConnectors?: () => Promise<void> | void;
  onConnectConnector?: (id: string) => Promise<void> | void;
  onDisconnectConnector?: (id: string) => Promise<void> | void;
  /** What each connector's authorize request carries, for the consent dialog; null when unknown. */
  requestedPermissions?: RequestedConnectorPermissions | null;
}

export function useDirectoryAdapter(options: DirectoryAdapterOptions = {}): DirectoryAdapter {
  const {
    onCreateSkill,
    onEditSkill,
    createSkillLabel,
    curatedConnectors,
    connectedConnectors,
    connectorsError,
    connectorsNotice,
    renderConnectorDetailFooter,
    onRetryConnectors,
    onConnectConnector,
    onDisconnectConnector,
    requestedPermissions,
  } = options;
  const requestedPermissionsRef = useRef(requestedPermissions);
  requestedPermissionsRef.current = requestedPermissions;
  const router = useRouter();
  const { closeSettings } = useSettingsModal();
  const composerHandoff = useRef({ router, closeSettings });
  composerHandoff.current = { router, closeSettings };
  const openComposerWithPrompt = useCallback((prompt: string) => {
    composerHandoff.current.closeSettings();
    composerHandoff.current.router.push(
      `${CHAT_PATH}?${COMPOSER_PROMPT_PARAM}=${encodeURIComponent(prompt)}`,
    );
  }, []);
  const pluginManageActions = useMemo<readonly DirectoryManageAction[]>(
    () => [
      {
        id: COMPOSER_PROMPT_PARAM,
        label: PLUGIN_CREATE_WITH_AGI_LABEL,
        onSelect: () => openComposerWithPrompt(PLUGIN_CREATE_WITH_AGI_PROMPT),
      },
    ],
    [openComposerWithPrompt],
  );
  const installedSkills = useRef<ReadonlySet<string>>(new Set<string>());
  const createSkillWithAgi = useCallback(() => {
    useChatStore.getState().setComposerToggles(
      {
        selectedSkillName: installedSkills.current.has(SKILL_CREATOR_SKILL_NAME)
          ? SKILL_CREATOR_SKILL_NAME
          : null,
      },
      null,
    );
    openComposerWithPrompt(SKILL_CREATE_WITH_AGI_PROMPT);
  }, [openComposerWithPrompt]);
  const skillManageActions = useMemo<readonly DirectoryManageAction[]>(
    () =>
      onCreateSkill
        ? [
            {
              id: SKILL_COMPOSE_ACTION_ID,
              label: SKILL_CREATE_WITH_AGI_LABEL,
              description: SKILL_CREATE_WITH_AGI_DESCRIPTION,
              icon: MessageSquarePlus,
              onSelect: createSkillWithAgi,
            },
            {
              id: SKILL_CREATE_ACTION_ID,
              label: SKILL_CREATE_LABEL,
              description: SKILL_CREATE_DESCRIPTION,
              icon: PenLine,
              onSelect: onCreateSkill,
            },
          ]
        : [],
    [onCreateSkill, createSkillWithAgi],
  );
  const skillManageActionsRef = useRef<readonly DirectoryManageAction[]>(skillManageActions);
  skillManageActionsRef.current = skillManageActions;
  const [skills, setSkills] = useState<DirectorySection>(initialSkillSection);
  const [connectors, setConnectors] = useState<DirectorySection>(initialConnectorSection);
  const [plugins, setPlugins] = useState<DirectorySection>(initialPluginSection);
  const skillCache = useRef<readonly ManagedSkillSummary[]>([]);
  const skillRequestSeq = useRef(0);
  const serverConnectedIds = useRef<ReadonlySet<string>>(new Set<string>());
  const connectorErrors = useRef<Record<string, string>>({});
  const connectorsErrorRef = useRef<string | null>(null);
  const connectorsNoticeRef = useRef<string | null>(null);
  connectorsErrorRef.current = connectorsError ?? null;
  connectorsNoticeRef.current = connectorsNotice ?? null;
  const curatedRef = useRef<readonly SettingsConnector[]>([]);
  const connectedRef = useRef<readonly ConnectedConnector[]>([]);
  curatedRef.current = curatedConnectors ?? [];
  connectedRef.current = connectedConnectors ?? [];
  const pluginQueryRef = useRef<DirectoryQuery>(DEFAULT_PLUGIN_QUERY);
  const pluginPageRef = useRef<PluginPageState>(EMPTY_PLUGIN_PAGE);
  const pluginRequestSeq = useRef(0);
  const pluginLoadingMore = useRef(false);
  const pluginInFlight = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const pluginPrime = useRef<Promise<void> | null>(null);
  const pluginRegistryNotice = useRef<string | null>(null);
  const pluginDetails = useRef(new Map<string, PluginDirectoryEntry>());
  const connectorQueryRef = useRef<DirectoryQuery>(DEFAULT_DIRECTORY_QUERY);
  const connectorPageRef = useRef<ConnectorPageState>(EMPTY_CONNECTOR_PAGE);
  const connectorRequestSeq = useRef(0);
  const connectorLoadingMore = useRef(false);
  const connectorInFlight = useRef<{ href: string; promise: Promise<void> } | null>(null);
  const connectorRegistryNotice = useRef<string | null>(null);
  const connectorSetup = useRef<Readonly<Record<string, ConnectorSetupRequirement>>>({});
  const connectorPending = useRef<ReadonlySet<string>>(new Set());
  const connectorPopularity = useRef<readonly string[] | null>(null);
  const connectorsQueried = useRef(false);
  const [credentialFormId, setCredentialFormId] = useState<string | null>(null);
  const [openEntry, setOpenEntry] = useState<DirectoryOpenEntry | null>(null);

  useEffect(() => {
    const sync = () => {
      const route = parseSettingsDirectoryHash(window.location.hash);
      setOpenEntry(route?.entryId ? { section: route.section, entryId: route.entryId } : null);
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const [settingsTarget, setSettingsTarget] = useState<PluginInstallationTarget | null>(null);
  const [settingsPluginId, setSettingsPluginId] = useState<string | null>(null);
  const [settingsSkills, setSettingsSkills] = useState<readonly string[]>(EMPTY_SKILL_NAMES);
  const [skillDescriptions, setSkillDescriptions] =
    useState<ReadonlyMap<string, string>>(EMPTY_SKILL_DESCRIPTIONS);
  const [skillIndex, setSkillIndex] =
    useState<ReadonlyMap<string, ManagedSkillSummary>>(EMPTY_SKILL_INDEX);
  const publishSkillCatalog = useCallback((catalog: readonly ManagedSkillSummary[]) => {
    setSkillDescriptions(skillDescriptionsByName(catalog));
    setSkillIndex(new Map(catalog.map((skill) => [skill.name, skill])));
  }, []);
  const [settingsEnabled, setSettingsEnabled] = useState(true);
  const pluginSettingsState = usePluginsSettingsAdapter(settingsTarget, settingsEnabled);

  const connectedIds = useCallback(
    () => new Set([...serverConnectedIds.current, ...connectedConnectorIds(connectedRef.current)]),
    [],
  );

  const loadSkills = useCallback(async () => {
    const seq = ++skillRequestSeq.current;
    setSkills((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const [catalog, installed] = await Promise.all([
        fetchSkillCatalog(),
        fetchInstalledSkillNames(),
      ]);
      if (seq !== skillRequestSeq.current) return;
      skillCache.current = catalog;
      installedSkills.current = installed;
      publishSkillCatalog(catalog);
      setSkills({
        ...toSkillSection(catalog, installed),
        manage: {
          ...toSkillManageSection(catalog, installed),
          loading: false,
          error: null,
          actions: skillManageActionsRef.current,
          retry: loadSkills,
        },
        retry: loadSkills,
      });
    } catch {
      if (seq !== skillRequestSeq.current) return;
      setSkills((prev) => ({
        ...prev,
        loading: false,
        error: SKILLS_FAILED_COPY,
        manage: {
          rows: prev.manage?.rows ?? [],
          loading: false,
          error: SKILLS_FAILED_COPY,
          actions: skillManageActionsRef.current,
          retry: loadSkills,
        },
        retry: loadSkills,
      }));
    }
  }, [publishSkillCatalog]);

  useEffect(() => {
    const refresh = () => {
      skillCache.current = [];
      void loadSkills();
    };
    window.addEventListener(SKILL_CATALOG_CHANGED_EVENT, refresh);
    return () => {
      skillRequestSeq.current += 1;
      window.removeEventListener(SKILL_CATALOG_CHANGED_EVENT, refresh);
    };
  }, [loadSkills]);

  useEffect(() => {
    setSkills((prev) =>
      prev.manage ? { ...prev, manage: { ...prev.manage, actions: skillManageActions } } : prev,
    );
  }, [skillManageActions]);

  useEffect(() => {
    setPlugins((prev) =>
      prev.manage ? { ...prev, manage: { ...prev.manage, actions: pluginManageActions } } : prev,
    );
  }, [pluginManageActions]);

  const retryConnectorsRef = useRef<(() => Promise<void>) | null>(null);
  const retryConnectors = useCallback(async () => {
    await retryConnectorsRef.current?.();
  }, []);

  const publishConnectors = useCallback(
    (patch: Partial<DirectorySection>) => {
      const page = connectorPageRef.current;
      const section = toConnectorSection({
        records: page.records,
        connectedIds: connectedIds(),
        curated: curatedRef.current,
        setup: connectorSetup.current,
        pending: connectorPending.current,
        request: toDirectoryRequest(connectorQueryRef.current),
        connectionState: connectorConnectionState(connectorQueryRef.current),
        total: page.total,
        nextCursor: page.nextCursor,
        categories: page.categories,
        featuredLimit: page.firstPageCount,
        popularity: connectorPopularity.current ?? [],
        ...(page.stats ? { stats: page.stats } : {}),
      });
      const errors = {
        ...connectorReauthorizationErrors(connectedRef.current),
        ...connectorErrors.current,
      };
      /*
       * The Connected view is built from the account's own connected records,
       * which the adapter pins onto the first page, so a catalogue outage says
       * nothing about it. Reporting one there tells the user their connectors
       * are unavailable when they are not.
       */
      const catalogueDependent =
        connectorConnectionState(connectorQueryRef.current) !== 'connected';
      const indexing =
        catalogueDependent &&
        connectorQueryRef.current.search.trim() !== '' &&
        !connectorRegistryNotice.current &&
        connectorDirectoryIndexing(page.stats);
      const notice = [
        section.notice,
        connectorsNoticeRef.current,
        catalogueDependent ? connectorRegistryNotice.current : null,
        indexing ? CONNECTOR_INDEXING_NOTICE : null,
      ]
        .filter(Boolean)
        .join(' ');
      setConnectors({
        ...section,
        entries: withConnectorErrors(section.entries, errors),
        ...(connectorsErrorRef.current ? { error: connectorsErrorRef.current } : {}),
        ...(notice ? { notice } : {}),
        ...((catalogueDependent && connectorRegistryNotice.current) || indexing
          ? { noticeRetry: retryConnectors }
          : {}),
        retry: retryConnectors,
        ...patch,
      });
    },
    [retryConnectors, connectedIds],
  );

  useEffect(() => {
    if (!connectorsQueried.current || connectorInFlight.current) return;
    publishConnectors({});
  }, [connectedConnectors, publishConnectors]);

  const runConnectorQuery = useCallback(
    async (query: DirectoryQuery) => {
      connectorRequestSeq.current += 1;
      const seq = connectorRequestSeq.current;
      setConnectors((prev) => ({ ...prev, loading: true, error: null }));
      try {
        const request = toDirectoryRequest(query);
        const [page, connected, popularity] = await Promise.all([
          fetchConnectorDirectoryPage(request).catch(() => null),
          fetchConnectedConnectors(),
          connectorPopularity.current ?? fetchConnectorPopularity(),
        ]);
        if (seq !== connectorRequestSeq.current) return;
        const pinned =
          page && isDefaultConnectorRequest(request)
            ? await fetchConnectedRecordsMissingFrom(
                connected.directoryIds,
                new Set([
                  ...page.entries.map((entry) => entry.id),
                  ...curatedRef.current.map((connector) => connector.id),
                ]),
              )
            : [];
        if (seq !== connectorRequestSeq.current) return;
        const records = page ? [...pinned, ...page.entries] : [];
        connectorPopularity.current = popularity.length > 0 ? popularity : null;
        serverConnectedIds.current = connected.ids;
        connectorSetup.current = connected.setup;
        connectorPending.current = connected.pending;
        connectorsQueried.current = true;
        const previousStats = connectorPageRef.current.stats;
        connectorPageRef.current = page
          ? {
              records,
              firstPageCount: records.length,
              nextCursor: page.nextCursor,
              total: page.total,
              categories: page.categories ?? [],
              ...(page.stats ? { stats: page.stats } : {}),
            }
          : { ...EMPTY_CONNECTOR_PAGE, ...(previousStats ? { stats: previousStats } : {}) };
        connectorRegistryNotice.current = page ? null : CONNECTORS_FAILED_COPY;
        const nothingToShow = page === null && curatedRef.current.length === 0;
        publishConnectors({
          loading: false,
          loadingMore: false,
          ...(nothingToShow ? { error: CONNECTORS_FAILED_COPY } : {}),
        });
      } catch {
        if (seq !== connectorRequestSeq.current) return;
        connectorRegistryNotice.current = CONNECTORS_FAILED_COPY;
        publishConnectors({ loading: false, loadingMore: false });
      }
    },
    [publishConnectors],
  );

  const queryConnectors = useCallback(
    (query: DirectoryQuery) => {
      connectorQueryRef.current = query;
      const href = connectorDirectoryHref(toDirectoryRequest(query));
      const inFlight = connectorInFlight.current;
      if (inFlight && inFlight.href === href) return inFlight.promise;
      const promise = runConnectorQuery(query).finally(() => {
        if (connectorInFlight.current?.promise === promise) connectorInFlight.current = null;
      });
      connectorInFlight.current = { href, promise };
      return promise;
    },
    [runConnectorQuery],
  );

  const loadConnectors = useCallback(
    () => queryConnectors(connectorQueryRef.current),
    [queryConnectors],
  );

  const loadMoreConnectors = useCallback(async () => {
    const page = connectorPageRef.current;
    if (!page.nextCursor || connectorLoadingMore.current) return;
    connectorLoadingMore.current = true;
    const seq = connectorRequestSeq.current;
    setConnectors((prev) => ({ ...prev, loadingMore: true }));
    try {
      const next = await fetchConnectorDirectoryPage(
        toDirectoryRequest(connectorQueryRef.current, page.nextCursor),
      );
      if (seq !== connectorRequestSeq.current) return;
      const stats = next.stats ?? page.stats;
      connectorPageRef.current = {
        records: [...page.records, ...next.entries],
        firstPageCount: page.firstPageCount,
        nextCursor: next.nextCursor,
        total: next.total,
        categories: next.categories ?? page.categories,
        ...(stats ? { stats } : {}),
      };
      publishConnectors({ loading: false, loadingMore: false });
    } catch {
      if (seq === connectorRequestSeq.current) {
        setConnectors((prev) => ({ ...prev, loadingMore: false }));
      }
    } finally {
      connectorLoadingMore.current = false;
    }
  }, [publishConnectors]);

  retryConnectorsRef.current = async () => {
    connectorErrors.current = {};
    await onRetryConnectors?.();
    await loadConnectors();
  };

  const retryPluginsRef = useRef<(() => Promise<void>) | null>(null);
  const retryPlugins = useCallback(async () => {
    await retryPluginsRef.current?.();
  }, []);

  const pluginManageInput = useCallback((): PluginManageInput => {
    const page = pluginPageRef.current;
    return {
      builtin: page.builtin,
      partner: page.partner,
      marketplace: page.marketplace?.entries ?? [],
      details: [...pluginDetails.current.values()],
      user: page.user,
      installs: page.installs,
      workspace: page.workspace,
      community: page.community,
    };
  }, []);

  const publishPlugins = useCallback(
    (patch: Partial<DirectorySection>) => {
      const page = pluginPageRef.current;
      const section = toPluginSection({
        query: pluginQueryRef.current,
        builtin: page.builtin,
        partner: page.partner,
        marketplace: page.marketplace,
        stats: page.stats,
        user: page.user,
        installs: page.installs,
        workspace: page.workspace,
        community: page.community,
      });
      const notice = pluginRegistryNotice.current;
      const next: DirectorySection = {
        ...section,
        ...(notice ? { notice } : {}),
        ...(pluginRegistryNotice.current ? { noticeRetry: retryPlugins } : {}),
        retry: retryPlugins,
        ...patch,
      };
      const manage: DirectoryManageSection = {
        rows: toPluginManageRows(pluginManageInput()),
        loading: next.loading === true,
        error: next.error ?? null,
        actions: pluginManageActions,
        retry: retryPlugins,
      };
      setPlugins({ ...next, manage });
    },
    [retryPlugins, pluginManageActions, pluginManageInput],
  );

  const primePlugins = useCallback((): Promise<void> => {
    if (pluginPrime.current) return pluginPrime.current;
    const promise = (async () => {
      const [builtin, partner, installs, user, workspace, community, submissions] =
        await Promise.all([
          fetchPluginDirectoryPage(facetRequest(PLUGIN_SOURCE_BUILTIN)),
          fetchPluginDirectoryPage(facetRequest(PLUGIN_SOURCE_PARTNER)),
          fetchPluginInstallState(),
          fetchUserMarketplaces(),
          fetchWorkspacePlugins(),
          fetchCommunityPlugins(),
          fetchPluginSubmissions(),
        ]);
      pluginPageRef.current = {
        ...pluginPageRef.current,
        builtin: builtin.entries,
        partner: partner.entries,
        stats: builtin.stats,
        installs,
        user,
        workspace,
        community,
        submissions,
      };
    })().catch((error: unknown) => {
      pluginPrime.current = null;
      throw error;
    });
    pluginPrime.current = promise;
    return promise;
  }, []);

  const runPluginQuery = useCallback(
    async (query: DirectoryQuery) => {
      pluginRequestSeq.current += 1;
      const seq = pluginRequestSeq.current;
      setPlugins((prev) => ({ ...prev, loading: true, error: null }));
      const request = toPluginRequest(query);
      const remote =
        userMarketplaceSourceId(query) === null &&
        (request.source === null || request.source === PLUGIN_SOURCE_MARKETPLACE);
      try {
        const [, page] = await Promise.all([
          primePlugins(),
          remote
            ? fetchPluginDirectoryPage(marketplaceRequest(query)).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (seq !== pluginRequestSeq.current) return;
        const current = pluginPageRef.current;
        pluginPageRef.current = {
          ...current,
          marketplace: page
            ? { entries: page.entries, total: page.total, nextCursor: page.nextCursor }
            : remote
              ? null
              : current.marketplace,
          stats: page?.stats ?? current.stats,
        };
        pluginRegistryNotice.current = remote && page === null ? PLUGINS_FAILED_COPY : null;
        const nothingToShow =
          remote && page === null && current.builtin.length === 0 && current.partner.length === 0;
        publishPlugins({
          loading: false,
          loadingMore: false,
          ...(nothingToShow ? { error: PLUGINS_FAILED_COPY } : {}),
        });
      } catch {
        if (seq !== pluginRequestSeq.current) return;
        setPlugins((prev) => ({
          ...prev,
          loading: false,
          loadingMore: false,
          error: PLUGINS_FAILED_COPY,
          retry: retryPlugins,
        }));
      }
    },
    [primePlugins, publishPlugins, retryPlugins],
  );

  const queryPlugins = useCallback(
    (query: DirectoryQuery) => {
      pluginQueryRef.current = query;
      const key = pluginQueryKey(query);
      const inFlight = pluginInFlight.current;
      if (inFlight && inFlight.key === key) return inFlight.promise;
      const promise = runPluginQuery(query).finally(() => {
        if (pluginInFlight.current?.promise === promise) pluginInFlight.current = null;
      });
      pluginInFlight.current = { key, promise };
      return promise;
    },
    [runPluginQuery],
  );

  const loadPlugins = useCallback(() => queryPlugins(pluginQueryRef.current), [queryPlugins]);

  const loadMorePlugins = useCallback(async () => {
    const page = pluginPageRef.current.marketplace;
    if (!page?.nextCursor || pluginLoadingMore.current) return;
    pluginLoadingMore.current = true;
    const seq = pluginRequestSeq.current;
    setPlugins((prev) => ({ ...prev, loadingMore: true }));
    try {
      const next = await fetchPluginDirectoryPage(
        marketplaceRequest(pluginQueryRef.current, page.nextCursor),
      );
      if (seq !== pluginRequestSeq.current) return;
      pluginPageRef.current = {
        ...pluginPageRef.current,
        marketplace: {
          entries: [...page.entries, ...next.entries],
          total: next.total,
          nextCursor: next.nextCursor,
        },
        stats: next.stats ?? pluginPageRef.current.stats,
      };
      publishPlugins({ loading: false, loadingMore: false });
    } catch {
      if (seq === pluginRequestSeq.current) {
        setPlugins((prev) => ({ ...prev, loadingMore: false }));
      }
    } finally {
      pluginLoadingMore.current = false;
    }
  }, [publishPlugins]);

  retryPluginsRef.current = async () => {
    pluginPrime.current = null;
    await loadPlugins();
  };

  const refreshPluginInstalls = useCallback(async () => {
    const installs = await fetchPluginInstallState();
    pluginPageRef.current = { ...pluginPageRef.current, installs };
    publishPlugins({});
  }, [publishPlugins]);

  const refreshUserMarketplaces = useCallback(async () => {
    const user = await fetchUserMarketplaces();
    pluginPageRef.current = { ...pluginPageRef.current, user };
    publishPlugins({});
  }, [publishPlugins]);

  const refreshWorkspacePlugins = useCallback(async () => {
    const workspace = await fetchWorkspacePlugins();
    pluginPageRef.current = { ...pluginPageRef.current, workspace };
    publishPlugins({});
  }, [publishPlugins]);

  const refreshCommunity = useCallback(async () => {
    const [community, submissions] = await Promise.all([
      fetchCommunityPlugins(),
      fetchPluginSubmissions(),
    ]);
    pluginPageRef.current = { ...pluginPageRef.current, community, submissions };
    publishPlugins({});
  }, [publishPlugins]);

  const findCommunityPlugin = useCallback(
    (id: string) => pluginPageRef.current.community.find((plugin) => plugin.id === id),
    [],
  );

  const changeCommunityPlugin = useCallback(
    async (id: string, patch: CommunityPluginPatch, failureCopy: string) => {
      try {
        await updateCommunityPlugin(id, patch, await getCsrfToken());
      } catch (caught: unknown) {
        throw describeActionFailure(
          caught,
          caught instanceof DirectoryRequestError ? caught.message : failureCopy,
        );
      }
      invalidateSkillsCatalog();
      announceSkillCatalogChanged();
      await refreshCommunity();
    },
    [refreshCommunity],
  );

  const findWorkspacePlugin = useCallback(
    (id: string) => pluginPageRef.current.workspace.plugins.find((plugin) => plugin.id === id),
    [],
  );

  const changeWorkspacePlugin = useCallback(
    async (id: string, patch: MemberOrganizationPluginPatch, failureCopy: string) => {
      try {
        await updateWorkspacePlugin(id, patch, await getCsrfToken());
      } catch (caught: unknown) {
        throw describeActionFailure(
          caught,
          caught instanceof DirectoryRequestError ? caught.message : failureCopy,
        );
      }
      invalidateSkillsCatalog();
      announceSkillCatalogChanged();
      await refreshWorkspacePlugins();
    },
    [refreshWorkspacePlugins],
  );

  const findPluginRecord = useCallback((id: string): PluginDirectoryEntry | undefined => {
    const page = pluginPageRef.current;
    return (
      page.builtin.find((entry) => entry.id === id) ??
      page.partner.find((entry) => entry.id === id) ??
      page.marketplace?.entries.find((entry) => entry.id === id) ??
      pluginDetails.current.get(id)
    );
  }, []);

  const findUserEntry = useCallback(
    (id: string) => pluginPageRef.current.user.entries.find((entry) => entry.id === id),
    [],
  );

  const patchPluginRecord = useCallback(
    (next: PluginDirectoryEntry) => {
      const page = pluginPageRef.current;
      pluginPageRef.current = {
        ...page,
        builtin: swapPluginRecord(page.builtin, next),
        partner: swapPluginRecord(page.partner, next),
        marketplace: page.marketplace
          ? { ...page.marketplace, entries: swapPluginRecord(page.marketplace.entries, next) }
          : null,
      };
      if (pluginDetails.current.has(next.id)) pluginDetails.current.set(next.id, next);
      publishPlugins({});
    },
    [publishPlugins],
  );

  const selectSettingsTarget = useCallback((record: PluginDirectoryEntry | null, id: string) => {
    const installs = pluginPageRef.current.installs;
    const target = record ? pluginInstallationTarget(record, installs) : null;
    setSettingsPluginId(target ? id : null);
    setSettingsTarget(target);
    setSettingsSkills(record ? record.declaredSkills : EMPTY_SKILL_NAMES);
    setSettingsEnabled(record ? pluginInstallationEnabled(record, installs) : true);
  }, []);

  const ensureSkillCatalog = useCallback(async () => {
    if (skillCache.current.length > 0) {
      publishSkillCatalog(skillCache.current);
      return;
    }
    await loadSkills();
  }, [loadSkills, publishSkillCatalog]);

  const withPluginReview = useCallback(
    async (detail: DirectoryPluginDetail): Promise<DirectoryPluginDetail> => {
      const installs = pluginPageRef.current.installs;
      const [scan, versions] = await Promise.all([
        fetchPluginScan(detail.id),
        installs.builtinIds.has(detail.id)
          ? fetchPluginVersions(detail.id, installs.updates.get(detail.id)?.latestVersion ?? null)
          : Promise.resolve(null),
      ]);
      return { ...detail, scan, ...(versions ? { versions } : {}) };
    },
    [],
  );

  const withPluginConnectors = useCallback(
    async (
      detail: DirectoryPluginDetail,
      requiredConnectors: readonly string[],
    ): Promise<DirectoryPluginDetail> => {
      const servers = detail.components?.mcpServers ?? [];
      if (requiredConnectors.length === 0 && servers.length === 0) return detail;
      const snapshot = connectorsQueried.current
        ? null
        : await fetchConnectedConnectors().catch(() => null);
      const reauthorizing = connectedRef.current
        .filter((connector) => connector.needsReauthorization === true)
        .map((connector) => connector.connectorId);
      const setup = snapshot?.setup ?? connectorSetup.current;
      const connectors = pluginConnectorRows(
        requiredConnectors,
        servers,
        detail.installed === true,
        {
          connected: new Set([...connectedIds(), ...(snapshot?.ids ?? [])]),
          added: new Set([
            ...connectorPending.current,
            ...(snapshot?.pending ?? []),
            ...reauthorizing,
          ]),
          nameOf: (connectorId) =>
            curatedRef.current.find((connector) => connector.id === connectorId)?.name,
          blockedLabelOf: (connectorId) => connectorSetupStateLabel(setup[connectorId]),
        },
      );
      return { ...detail, connectors };
    },
    [connectedIds],
  );

  const loadPluginDetail = useCallback(
    async (id: string): Promise<DirectoryDetail | null> => {
      void ensureSkillCatalog();
      await primePlugins().catch(() => undefined);
      const page = pluginPageRef.current;
      const record = findPluginRecord(id);
      selectSettingsTarget(record ?? null, id);
      if (record) {
        return withPluginReview(
          await withPluginConnectors(
            toPluginDetail(record, page.installs),
            record.requiredConnectors,
          ),
        );
      }
      const userEntry = findUserEntry(id);
      if (userEntry) {
        return withPluginReview(
          await withPluginConnectors(
            toUserMarketplaceDetail(
              userEntry,
              page.user.sources.find((source) => source.id === userEntry.sourceId),
              page.installs,
              latestSubmissionFor(page.submissions, userEntry.id),
            ),
            userEntry.requiredConnectors,
          ),
        );
      }
      const communityPlugin = findCommunityPlugin(id);
      if (communityPlugin) {
        setSettingsPluginId(communityPlugin.installed ? id : null);
        setSettingsTarget(
          communityPlugin.installed ? { kind: PLUGIN_TARGET_COMMUNITY, pluginId: id } : null,
        );
        setSettingsSkills(communityPlugin.skills);
        setSettingsEnabled(communityPlugin.enabled);
        return toCommunityPluginDetail(communityPlugin);
      }
      const workspacePlugin = findWorkspacePlugin(id);
      if (workspacePlugin) {
        setSettingsPluginId(workspacePlugin.installed ? id : null);
        setSettingsTarget(
          workspacePlugin.installed ? { kind: PLUGIN_TARGET_WORKSPACE, pluginId: id } : null,
        );
        setSettingsSkills(workspacePlugin.skills);
        setSettingsEnabled(workspacePlugin.enabled);
        return toWorkspacePluginDetail(workspacePlugin, page.workspace);
      }
      const fetched = await fetchPluginDirectoryEntry(id);
      if (!fetched) return null;
      pluginDetails.current.set(id, fetched);
      selectSettingsTarget(fetched, id);
      return withPluginReview(
        await withPluginConnectors(
          toPluginDetail(fetched, pluginPageRef.current.installs),
          fetched.requiredConnectors,
        ),
      );
    },
    [
      withPluginConnectors,
      primePlugins,
      findPluginRecord,
      findUserEntry,
      findCommunityPlugin,
      findWorkspacePlugin,
      selectSettingsTarget,
      ensureSkillCatalog,
      withPluginReview,
    ],
  );

  const loadSection = useCallback(
    (section: DirectorySectionKey) => {
      if (section === 'skills') return loadSkills();
      if (section === 'connectors') return loadConnectors();
      return loadPlugins();
    },
    [loadSkills, loadConnectors, loadPlugins],
  );

  const queryEntries = useCallback(
    (section: DirectorySectionKey, query: DirectoryQuery) => {
      if (section === 'connectors') return queryConnectors(query);
      if (section === 'plugins') return queryPlugins(query);
      return loadSection(section);
    },
    [queryConnectors, queryPlugins, loadSection],
  );

  const loadMore = useCallback(
    (section: DirectorySectionKey) => {
      if (section === 'connectors') return loadMoreConnectors();
      if (section === 'plugins') return loadMorePlugins();
      return undefined;
    },
    [loadMoreConnectors, loadMorePlugins],
  );

  const withRelatedConnectors = useCallback(
    async (detail: DirectoryConnectorDetail): Promise<DirectoryConnectorDetail> => {
      const related = await fetchRelatedConnectors(
        detail.categories?.[0],
        detail.id,
        curatedRef.current,
        connectedIds(),
      );
      return related.length > 0 ? { ...detail, related } : detail;
    },
    [connectedIds],
  );

  /**
   * The installed, enabled plugins and what each declares it needs. Read off
   * the pages already loaded, so opening a connector costs no extra request.
   */
  const installedPluginRequirements = useCallback(() => {
    const page = pluginPageRef.current;
    const entries = [...page.builtin, ...page.partner, ...(page.marketplace?.entries ?? [])];
    return entries.map((entry) => ({
      name: entry.name,
      enabled:
        page.installs.builtinIds.get(entry.id) === true ||
        page.installs.byEntryId.get(entry.id)?.enabled === true,
      requiredConnectors: entry.requiredConnectors,
    }));
  }, []);

  const loadDetail = useCallback(
    async (section: DirectorySectionKey, id: string): Promise<DirectoryDetail | null> => {
      if (section === 'skills') {
        await ensureSkillCatalog();
        return fetchSkillDetail(id, skillCache.current, installedSkills.current, {
          connected: connectedIds(),
          connectorName: (connectorId) =>
            curatedRef.current.find((connector) => connector.id === connectorId)?.name,
        });
      }
      if (section === 'connectors') {
        const extras = {
          pending: connectorPending.current,
          requiredBy: connectorsRequiredByPlugins(installedPluginRequirements()),
          reauthorization: new Set(
            connectedRef.current
              .filter((connector) => connector.needsReauthorization === true)
              .map((connector) => connector.connectorId),
          ),
        };
        const curated = curatedRef.current.find((entry) => entry.id === id);
        if (curated) {
          return withRelatedConnectors(
            toCuratedConnectorDetail(curated, connectedIds(), connectorSetup.current[id], extras),
          );
        }
        const cached = connectorPageRef.current.records.find((record) => record.id === id);
        const record = cached ?? (await fetchConnectorRecord(id));
        return record
          ? withRelatedConnectors(toConnectorDetail(record, connectedIds(), extras))
          : null;
      }
      return loadPluginDetail(id);
    },
    [
      withRelatedConnectors,
      connectedIds,
      loadPluginDetail,
      ensureSkillCatalog,
      installedPluginRequirements,
    ],
  );

  const connect = useCallback(
    async (id: string) => {
      const curated = curatedRef.current.some((entry) => entry.id === id);
      if (onConnectConnector && curated) {
        try {
          await onConnectConnector(id);
          delete connectorErrors.current[id];
        } catch (caught) {
          connectorErrors.current[id] = toUserMessage(caught, CONNECT_FAILED_COPY);
        }
        await loadConnectors();
        return;
      }
      const response = await postJson(MANAGED_CLOUD_CONNECTORS_PATH, {
        connectorId: id,
        authType: DEFAULT_CONNECT_AUTH_TYPE,
      } satisfies ConnectRequest);
      if (response.ok) {
        await loadConnectors();
        return;
      }
      const raw: unknown = await response.json().catch(() => null);
      const conflict = ConnectConflictResponseSchema.safeParse(raw);
      const body = conflict.success ? conflict.data : null;
      if (response.status === CREDENTIALS_STATUS && body?.credentialsPath) {
        setCredentialFormId(id);
        return;
      }
      const plaidRoutes =
        response.status === CREDENTIALS_STATUS && body ? plaidLinkRoutesOf(body) : null;
      if (plaidRoutes && typeof window !== 'undefined') {
        try {
          await connectBankAccountsWithPlaid(plaidRoutes);
          delete connectorErrors.current[id];
        } catch (caught) {
          connectorErrors.current[id] = toUserMessage(caught, CONNECT_FAILED_COPY);
        }
        await loadConnectors();
        return;
      }
      const start = body?.oauthStartPath
        ? withConnectorReturnPath(body.oauthStartPath, settingsConnectorReturnPath(id))
        : body?.installStartPath;
      if (start && typeof window !== 'undefined') {
        const consent = await requestConnectorConsent({
          id,
          name:
            connectorPageRef.current.records.find((record) => record.id === id)?.name ??
            connectorDisplayName(id),
          requestedPermissions: requestedPermissionsRef.current?.[id] ?? null,
        });
        if (consent) openConnectorAuthorization(consent, start, () => void loadConnectors());
        return;
      }
      const failure = ConnectorErrorResponseSchema.safeParse(raw);
      connectorErrors.current[id] =
        (failure.success ? failure.data.message : undefined) ?? CONNECT_FAILED_COPY;
      await loadConnectors();
    },
    [loadConnectors, onConnectConnector],
  );

  const requestCredentials = useCallback((section: DirectorySectionKey, id: string) => {
    if (section === 'connectors') setCredentialFormId(id);
  }, []);

  const renderCredentialForm = useCallback(
    (section: DirectorySectionKey, id: string): ReactNode => {
      if (section !== 'connectors' || credentialFormId !== id) return null;
      return createElement(ConnectorApiKeyForm, {
        connectorId: id,
        onConnected: () => {
          setCredentialFormId(null);
          void loadConnectors();
        },
        onCancel: () => setCredentialFormId(null),
      });
    },
    [credentialFormId, loadConnectors],
  );

  const installPlugin = useCallback(
    async (id: string): Promise<string | undefined> => {
      if (findCommunityPlugin(id)) {
        await changeCommunityPlugin(
          id,
          { installed: true, enabled: true },
          PLUGIN_INSTALL_FAILED_COPY,
        );
        return undefined;
      }
      const workspacePlugin = findWorkspacePlugin(id);
      if (workspacePlugin) {
        await changeWorkspacePlugin(
          id,
          workspacePlugin.installPreference === 'available'
            ? { installed: true, enabled: true }
            : { enabled: true },
          PLUGIN_INSTALL_FAILED_COPY,
        );
        return undefined;
      }
      const record = findPluginRecord(id);
      const userEntry = record ? undefined : findUserEntry(id);
      const target: PluginInstallTarget = record
        ? {
            kind: record.sourceFacet === PLUGIN_SOURCE_BUILTIN ? 'builtin' : 'directory',
            pluginId: id,
          }
        : userEntry
          ? { kind: 'user', entryId: id }
          : { kind: 'directory', pluginId: id };
      let outcome: PluginInstallOutcome;
      try {
        outcome = await requestPluginInstall(target, await getCsrfToken());
      } catch (caught: unknown) {
        throw describeActionFailure(
          caught,
          caught instanceof DirectoryRequestError ? caught.message : PLUGIN_INSTALL_FAILED_COPY,
        );
      }
      if (outcome.status === 'blocked') {
        if (record)
          patchPluginRecord(withInstallBlock(record, outcome.message, outcome.installCommand));
        throw new DirectoryActionNotice(outcome.message);
      }
      invalidateSkillsCatalog();
      announceSkillCatalogChanged();
      await refreshPluginInstalls();
      const lines = [
        ...(outcome.dependencies.length > 0
          ? [
              pluginDependenciesInstalledLine(
                record?.name ?? userEntry?.name ?? id,
                outcome.dependencies.map((dependency) => dependency.name),
              ),
            ]
          : []),
        ...pluginConnectorsLines(outcome.connectors),
      ];
      return lines.length > 0 ? lines.join(' ') : undefined;
    },
    [
      findCommunityPlugin,
      changeCommunityPlugin,
      findWorkspacePlugin,
      changeWorkspacePlugin,
      findPluginRecord,
      findUserEntry,
      patchPluginRecord,
      refreshPluginInstalls,
    ],
  );

  const runSkillInstall = useCallback(
    async (id: string, installed: boolean) => {
      const csrfToken = await getCsrfToken();
      try {
        if (installed) await installSkill(id, csrfToken);
        else await uninstallSkill(id, csrfToken);
      } catch (caught: unknown) {
        throw describeActionFailure(
          caught,
          installed ? SKILL_INSTALL_FAILED_COPY : SKILL_UNINSTALL_FAILED_COPY,
        );
      }
      invalidateSkillsCatalog();
      announceSkillCatalogChanged();
      await loadSkills();
    },
    [loadSkills],
  );

  const install = useCallback(
    (section: DirectorySectionKey, id: string) => {
      if (section === 'connectors') return connect(id);
      if (section === 'plugins') return installPlugin(id);
      return runSkillInstall(id, true);
    },
    [connect, installPlugin, runSkillInstall],
  );

  const removePlugin = useCallback(
    async (id: string, agreed: PluginRemovalAgreement = 'none'): Promise<void> => {
      if (findCommunityPlugin(id)) {
        await changeCommunityPlugin(id, { installed: false }, PLUGIN_UNINSTALL_FAILED_COPY);
        return;
      }
      if (findWorkspacePlugin(id)) {
        await changeWorkspacePlugin(id, { installed: false }, PLUGIN_UNINSTALL_FAILED_COPY);
        return;
      }
      const installs = pluginPageRef.current.installs;
      const record = findPluginRecord(id);
      const installation = record ? installs.byPluginKey.get(id) : installs.byEntryId.get(id);
      const target: PluginUninstallTarget | null =
        record?.sourceFacet === PLUGIN_SOURCE_BUILTIN
          ? { kind: 'builtin', pluginId: id }
          : installation
            ? { kind: 'installation', installationId: installation.id }
            : null;
      if (!target) throw new Error(PLUGIN_UNINSTALL_FAILED_COPY);
      if (target.kind === 'installation' && agreed === 'none') {
        throw new DirectoryActionConfirmation(
          uninstallPluginConfirmTitle(record?.name ?? findUserEntry(id)?.name ?? id),
          PLUGIN_UNINSTALL_CONFIRM_DESCRIPTION,
          PLUGIN_UNINSTALL_CONFIRM_LABEL,
          () => removePlugin(id, 'plugin'),
        );
      }
      let outcome: PluginUninstallOutcome;
      try {
        outcome = await requestPluginUninstall(
          target,
          await getCsrfToken(),
          agreed === 'with-dependents',
        );
      } catch (caught: unknown) {
        throw describeActionFailure(
          caught,
          caught instanceof DirectoryRequestError ? caught.message : PLUGIN_UNINSTALL_FAILED_COPY,
        );
      }
      if (outcome.status === 'has-dependents') {
        const names = dependentNames(outcome.dependents);
        throw new DirectoryActionConfirmation(
          PLUGIN_REMOVE_TOGETHER_TITLE,
          `${outcome.message} Removing it together with ${names} deletes ${names} and their skills, and their connectors stop working. ${GOOGLE_CONNECTOR_DATA_NOTE} This cannot be undone.`,
          PLUGIN_REMOVE_TOGETHER_LABEL,
          () => removePlugin(id, 'with-dependents'),
        );
      }
      invalidateSkillsCatalog();
      announceSkillCatalogChanged();
      await refreshPluginInstalls();
    },
    [
      findCommunityPlugin,
      changeCommunityPlugin,
      findWorkspacePlugin,
      changeWorkspacePlugin,
      findPluginRecord,
      findUserEntry,
      refreshPluginInstalls,
    ],
  );

  const runSkillDelete = useCallback(
    async (id: string) => {
      const summary = skillCache.current.find((entry) => entry.name === id);
      if (!summary) throw describeActionFailure(null, SKILL_DELETE_FAILED_COPY);
      try {
        await removeSkillRequest(summary, await getCsrfToken());
      } catch (caught: unknown) {
        throw describeActionFailure(caught, SKILL_DELETE_FAILED_COPY);
      }
      invalidateSkillsCatalog();
      announceSkillCatalogChanged();
      await loadSkills();
    },
    [loadSkills],
  );

  const removeOwnedPlugin = useCallback(
    async (id: string) => {
      const csrfToken = await getCsrfToken();
      const response = await fetch(`${PLUGIN_AUTHORED_PATH}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { [CSRF_HEADER]: csrfToken },
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
        throw new Error(body.error?.message ?? PLUGIN_DELETE_FAILED_COPY);
      }
      invalidateSkillsCatalog();
      announceSkillCatalogChanged();
      await refreshUserMarketplaces();
      await refreshPluginInstalls();
      await refreshCommunity();
    },
    [refreshCommunity, refreshPluginInstalls, refreshUserMarketplaces],
  );

  const deleteEntry = useCallback(
    async (section: DirectorySectionKey, id: string) => {
      if (section === 'skills') return runSkillDelete(id);
      if (section !== 'plugins') return;
      const status = latestSubmissionFor(pluginPageRef.current.submissions, id)?.status;
      throw new DirectoryActionConfirmation(
        deletePluginConfirmTitle(findUserEntry(id)?.name ?? id),
        deletePluginConfirmDescription(status === 'approved' || status === 'pending'),
        PLUGIN_DELETE_CONFIRM_LABEL,
        () => removeOwnedPlugin(id),
      );
    },
    [runSkillDelete, findUserEntry, removeOwnedPlugin],
  );

  const uninstall = useCallback(
    async (section: DirectorySectionKey, id: string) => {
      if (section === 'skills') return runSkillInstall(id, false);
      if (section === 'plugins') return removePlugin(id);
      if (section === 'connectors' && onDisconnectConnector) {
        await onDisconnectConnector(id);
        await loadConnectors();
      }
    },
    [runSkillInstall, removePlugin, onDisconnectConnector, loadConnectors],
  );

  const copyLink = useCallback(async (section: DirectorySectionKey, id: string) => {
    if (typeof window === 'undefined') return;
    const href = `${window.location.origin}${window.location.pathname}${buildSettingsBrowseHash(section, id)}`;
    await navigator.clipboard?.writeText(href);
  }, []);

  const copyValue = useCallback(async (value: string) => {
    if (typeof window === 'undefined') return;
    await navigator.clipboard?.writeText(value);
  }, []);

  const downloadSkillFile = useCallback((skillId: string, path: string) => {
    if (typeof window === 'undefined') return;
    const href = skillFileDownloadHref(skillId, path);
    if (isDesktopHost()) {
      downloadInWindow(href);
      return;
    }
    window.open(href, '_blank', 'noopener,noreferrer');
  }, []);

  const openHref = useCallback((href: string) => {
    if (typeof window === 'undefined') return;
    const target = safeOpenTarget(href);
    if (target) window.open(target, '_blank', 'noopener,noreferrer');
  }, []);

  const addMarketplace = useCallback(
    async (input: DirectoryMarketplaceInput): Promise<DirectoryMarketplaceResult> => {
      const response = await postJson(PLUGIN_MARKETPLACES_PATH, {
        repositoryUrl: input.repositoryUrl,
        ...(input.ref ? { ref: input.ref } : {}),
      });
      const body = (await response.json().catch(() => ({}))) as {
        source?: { id: string; name: string };
        error?: { message?: string };
      };
      if (!response.ok || !body.source) {
        throw new Error(body.error?.message ?? MARKETPLACE_FAILED_COPY);
      }
      await refreshUserMarketplaces();
      const entries = pluginPageRef.current.user.entries
        .filter((entry) => entry.sourceId === body.source?.id)
        .map((entry) => ({ id: entry.id, name: entry.name, description: entry.description }));
      return { id: body.source.id, name: body.source.name, entries };
    },
    [refreshUserMarketplaces],
  );

  const postFile = useCallback(
    async (
      path: string,
      file: File,
      acknowledgedScans: readonly string[] = [],
    ): Promise<Response> => {
      const csrfToken = await getCsrfToken();
      const form = new FormData();
      form.set(UPLOAD_FILE_FIELD, file);
      for (const scan of acknowledgedScans)
        form.append(PLUGIN_UPLOAD_ACKNOWLEDGED_SCAN_FIELD, scan);
      return fetch(path, { method: 'POST', headers: { [CSRF_HEADER]: csrfToken }, body: form });
    },
    [],
  );

  const readInstallResponse = useCallback(
    async (response: Response, failureCopy: string, title: string) => {
      const body = (await response.json().catch(() => ({}))) as {
        plugins?: ReadonlyArray<{ name: string; skills: readonly string[] }>;
        omittedFiles?: readonly string[];
        dependencies?: ReadonlyArray<{ name: string }>;
        connectors?: {
          added: ReadonlyArray<{ name: string; signInRequired: boolean }>;
          failed: ReadonlyArray<{ name: string; reason: string }>;
        };
        error?: { message?: string };
      };
      if (!response.ok) {
        const message = body.error?.message ?? failureCopy;
        throw scanCautionFrom(body, message) ?? new Error(message);
      }
      const skillCount = (body.plugins ?? []).reduce(
        (total, plugin) => total + plugin.skills.length,
        0,
      );
      return {
        title,
        lines: [
          ...(body.plugins ?? []).map((plugin) => plugin.name),
          uploadSkillCountLine(skillCount),
          ...(body.omittedFiles?.length ? [uploadOmittedFilesLine(body.omittedFiles)] : []),
          ...(body.dependencies?.length
            ? [uploadDependenciesInstalledLine(body.dependencies.map((item) => item.name))]
            : []),
          ...pluginConnectorsLines(body.connectors ?? null),
        ],
      };
    },
    [],
  );

  const uploadPluginArchive = useCallback(
    async (file: File, acknowledgedScans?: readonly string[]): Promise<DirectoryUploadResult> => {
      const response = await postFile(PLUGIN_UPLOADS_PATH, file, acknowledgedScans);
      const result = await readInstallResponse(
        response,
        PLUGIN_UPLOAD_FAILED_COPY,
        UPLOAD_PLUGIN_DONE_TITLE,
      );
      invalidateSkillsCatalog();
      announceSkillCatalogChanged();
      await refreshUserMarketplaces();
      await refreshPluginInstalls();
      return result;
    },
    [postFile, readInstallResponse, refreshPluginInstalls, refreshUserMarketplaces],
  );

  const createPlugin = useCallback(
    async (draft: DirectoryPluginDraft): Promise<DirectoryUploadResult> => {
      const response = await postJson(PLUGIN_AUTHORED_PATH, draft);
      const result = await readInstallResponse(
        response,
        PLUGIN_CREATE_FAILED_COPY,
        CREATE_PLUGIN_DONE_TITLE,
      );
      invalidateSkillsCatalog();
      announceSkillCatalogChanged();
      await refreshUserMarketplaces();
      await refreshPluginInstalls();
      return result;
    },
    [readInstallResponse, refreshPluginInstalls, refreshUserMarketplaces],
  );

  const loadPluginDraft = useCallback(async (id: string): Promise<DirectoryPluginDraft> => {
    const response = await fetch(`${PLUGIN_AUTHORED_PATH}/${encodeURIComponent(id)}`, {
      cache: 'no-store',
    });
    const body = (await response.json().catch(() => ({}))) as {
      draft?: DirectoryPluginDraft;
      error?: { message?: string };
    };
    if (!response.ok || !body.draft) {
      throw new Error(body.error?.message ?? PLUGIN_EDIT_LOAD_FAILED_COPY);
    }
    return body.draft;
  }, []);

  const updatePlugin = useCallback(
    async (id: string, draft: DirectoryPluginDraft): Promise<DirectoryUploadResult> => {
      const csrfToken = await getCsrfToken();
      const response = await fetch(`${PLUGIN_AUTHORED_PATH}/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': JSON_CONTENT_TYPE, [CSRF_HEADER]: csrfToken },
        body: JSON.stringify(draft),
      });
      const result = await readInstallResponse(
        response,
        PLUGIN_EDIT_FAILED_COPY,
        EDIT_PLUGIN_DONE_TITLE,
      );
      invalidateSkillsCatalog();
      announceSkillCatalogChanged();
      await refreshUserMarketplaces();
      await refreshPluginInstalls();
      return result;
    },
    [readInstallResponse, refreshPluginInstalls, refreshUserMarketplaces],
  );

  const customizePlugin = useCallback(
    async (id: string): Promise<string> => {
      const request: PluginCustomizeRequest = findPluginRecord(id)
        ? { pluginId: id }
        : { entryId: id };
      const response = await postJson(PLUGIN_CUSTOMIZE_PATH, request);
      const body = (await response.json().catch(() => ({}))) as Partial<PluginCustomizeResponse> & {
        error?: { message?: string };
      };
      if (!response.ok || !body.entryId) {
        throw new Error(body.error?.message ?? PLUGIN_CUSTOMIZE_FAILED_COPY);
      }
      invalidateSkillsCatalog();
      announceSkillCatalogChanged();
      await refreshUserMarketplaces();
      await refreshPluginInstalls();
      return body.entryId;
    },
    [findPluginRecord, refreshPluginInstalls, refreshUserMarketplaces],
  );

  const submitPlugin = useCallback(
    async (id: string): Promise<string> => {
      try {
        await submitPluginForReview(id, await getCsrfToken());
      } catch (caught: unknown) {
        throw describeActionFailure(
          caught,
          caught instanceof DirectoryRequestError ? caught.message : PLUGIN_SUBMIT_FAILED_COPY,
        );
      }
      await refreshCommunity();
      return PLUGIN_SUBMITTED_NOTICE;
    },
    [refreshCommunity],
  );

  const withdrawPluginSubmission = useCallback(
    async (id: string): Promise<string> => {
      const submission = latestSubmissionFor(pluginPageRef.current.submissions, id);
      if (!submission) throw new Error(PLUGIN_WITHDRAW_FAILED_COPY);
      try {
        await requestSubmissionWithdrawal(submission.id, await getCsrfToken());
      } catch (caught: unknown) {
        throw describeActionFailure(
          caught,
          caught instanceof DirectoryRequestError ? caught.message : PLUGIN_WITHDRAW_FAILED_COPY,
        );
      }
      await refreshCommunity();
      return PLUGIN_SUBMISSION_WITHDRAWN_NOTICE;
    },
    [refreshCommunity],
  );

  const uploadSkillFile = useCallback(
    async (file: File, acknowledgedScans?: readonly string[]): Promise<DirectoryUploadResult> => {
      if (file.size > SKILL_UPLOAD_PAYLOAD_LIMIT_BYTES) throw new Error(skillUploadTooLargeCopy());
      const response = await postFile(SKILLS_PATH, file, acknowledgedScans);
      if (response.status === PAYLOAD_TOO_LARGE_STATUS) throw new Error(skillUploadTooLargeCopy());
      const body = (await response.json().catch(() => ({}))) as {
        skill?: { name: string };
        omittedFiles?: readonly string[];
        error?: { message?: string };
      };
      if (!response.ok || !body.skill) {
        const message = body.error?.message ?? SKILL_UPLOAD_FAILED_COPY;
        throw scanCautionFrom(body, message) ?? new Error(message);
      }
      await loadSection('skills');
      return {
        title: UPLOAD_SKILL_DONE_TITLE,
        lines: [
          `/${body.skill.name}`,
          ...(body.omittedFiles?.length ? [uploadOmittedFilesLine(body.omittedFiles)] : []),
        ],
      };
    },
    [loadSection, postFile],
  );

  const openConnector = useCallback((connectorId: string) => {
    if (typeof window === 'undefined') return;
    window.location.hash = buildSettingsBrowseHash('connectors', connectorId);
  }, []);

  const pluginRepairs = useCallback(
    (enabledSkills: ReadonlySet<string>): DirectoryPluginRepair[] => {
      if (!pluginSettingsState.enabled || skillIndex.size === 0) return [];
      const connectorLabel = (connectorId: string): string =>
        curatedRef.current.find((entry) => entry.id === connectorId)?.name ?? connectorId;
      const active = settingsSkills.filter((name) => enabledSkills.has(name));
      const missing = active.filter((name) => !skillIndex.has(name));
      const connected = connectedIds();
      const repairs: DirectoryPluginRepair[] = [];
      if (missing.length > 0) {
        repairs.push({
          id: PLUGIN_REPAIR_RELOAD_ID,
          label: `${PLUGIN_REPAIR_MISSING_SKILLS_COPY} ${missing.join(', ')}`,
          actionLabel: PLUGIN_REPAIR_RELOAD_LABEL,
          run: loadSkills,
        });
      }
      const needed = new Set(
        active.flatMap((name) => skillIndex.get(name)?.requiredConnectors ?? []),
      );
      for (const connectorId of needed) {
        if (connected.has(connectorId)) continue;
        repairs.push({
          id: `${PLUGIN_REPAIR_CONNECTOR_ID_PREFIX}${connectorId}`,
          label: `${PLUGIN_REPAIR_CONNECTOR_COPY} ${connectorLabel(connectorId)}.`,
          actionLabel: PLUGIN_REPAIR_CONNECT_LABEL,
          run: () => openConnector(connectorId),
        });
      }
      return repairs;
    },
    [
      pluginSettingsState.enabled,
      settingsSkills,
      skillIndex,
      connectedIds,
      loadSkills,
      openConnector,
    ],
  );

  const pluginSettings = useMemo<DirectoryPluginSettings | undefined>(() => {
    if (!settingsPluginId) return undefined;
    const enabledSkills = new Set(pluginSettingsState.settings?.enabledSkills ?? []);
    const connectorLabel = (connectorId: string): string =>
      curatedRef.current.find((entry) => entry.id === connectorId)?.name ?? connectorId;
    const repairs = pluginSettingsState.settings ? pluginRepairs(enabledSkills) : [];
    return {
      pluginId: settingsPluginId,
      skills: settingsSkills.map((name) => {
        const description = skillDescriptions.get(name);
        return {
          name,
          enabled: enabledSkills.has(name),
          ...(description ? { description } : {}),
        };
      }),
      connectors: (pluginSettingsState.settings?.connectors ?? []).map((connector) => ({
        id: connector.connectorId,
        name: connectorLabel(connector.connectorId),
        connected: connector.connected,
      })),
      ...(repairs.length > 0 ? { repairs } : {}),
      loading: pluginSettingsState.loading,
      saving: pluginSettingsState.saving,
      error: pluginSettingsState.error,
    };
  }, [settingsPluginId, settingsSkills, pluginSettingsState, skillDescriptions, pluginRepairs]);

  const setPluginVersion = useCallback(
    async (id: string, version: string, acknowledgedPermissions: readonly string[]) => {
      try {
        await applyPluginVersion(id, version, acknowledgedPermissions, await getCsrfToken());
      } catch (caught: unknown) {
        throw describeActionFailure(
          caught,
          caught instanceof DirectoryRequestError ? caught.message : PLUGIN_UPDATE_FAILED_COPY,
        );
      }
      invalidateSkillsCatalog();
      announceSkillCatalogChanged();
      await refreshPluginInstalls();
    },
    [refreshPluginInstalls],
  );

  const setPluginEnabled = useCallback(
    async (id: string, enabled: boolean, withDependents = false): Promise<void> => {
      const open = settingsPluginId === id && settingsTarget !== null;
      const target = open ? settingsTarget : pluginManageTarget(pluginManageInput(), id);
      if (!target) throw new Error(PLUGIN_ENABLE_FAILED_COPY);
      try {
        if (open) await pluginSettingsState.setEnabled(enabled, withDependents);
        else
          await setPluginInstallationEnabled(target, enabled, await getCsrfToken(), withDependents);
      } catch (caught: unknown) {
        if (!(caught instanceof PluginDependentsError)) throw caught;
        const names = dependentNames(caught.dependents);
        throw new DirectoryActionConfirmation(
          PLUGIN_TURN_OFF_TOGETHER_TITLE,
          `${caught.message} Turning it off together with ${names} stops their skills and commands being offered until you turn them back on.`,
          PLUGIN_TURN_OFF_TOGETHER_LABEL,
          () => setPluginEnabled(id, false, true),
        );
      }
      invalidateSkillsCatalog();
      announceSkillCatalogChanged();
      if (target.kind === PLUGIN_TARGET_WORKSPACE) await refreshWorkspacePlugins();
      else if (target.kind === PLUGIN_TARGET_COMMUNITY) await refreshCommunity();
      else await refreshPluginInstalls();
    },
    [
      settingsPluginId,
      settingsTarget,
      pluginSettingsState,
      pluginManageInput,
      refreshPluginInstalls,
      refreshWorkspacePlugins,
      refreshCommunity,
    ],
  );

  const setPluginSkillEnabled = useCallback(
    async (id: string, skill: string, enabled: boolean) => {
      if (settingsPluginId !== id || !settingsTarget) throw new Error(PLUGIN_ENABLE_FAILED_COPY);
      await pluginSettingsState.setSkillEnabled(skill, enabled);
      invalidateSkillsCatalog();
      announceSkillCatalogChanged();
    },
    [settingsPluginId, settingsTarget, pluginSettingsState],
  );

  const refreshMarketplace = useCallback(
    async (id: string) => {
      const response = await postJson(
        `${PLUGIN_MARKETPLACES_PATH}/${encodeURIComponent(id)}/refresh`,
        {},
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
        throw new Error(body.error?.message ?? MARKETPLACE_REFRESH_FAILED_COPY);
      }
      await refreshUserMarketplaces();
      await loadPlugins();
    },
    [refreshUserMarketplaces, loadPlugins],
  );

  const removeMarketplace = useCallback(
    async (id: string) => {
      let csrfToken: string;
      try {
        csrfToken = await getCsrfToken();
      } catch {
        throw new Error(MARKETPLACE_REMOVE_UNSENT_COPY);
      }
      let response: Response;
      try {
        response = await fetch(`${PLUGIN_MARKETPLACES_PATH}/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { [CSRF_HEADER]: csrfToken },
        });
      } catch {
        throw new Error(MARKETPLACE_REMOVE_UNSENT_COPY);
      }
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
        throw new Error(body.error?.message ?? MARKETPLACE_FAILED_COPY);
      }
      await refreshUserMarketplaces();
    },
    [refreshUserMarketplaces],
  );

  const setSkillEnabled = useCallback(
    (id: string, enabled: boolean) => runSkillInstall(id, enabled),
    [runSkillInstall],
  );

  const trySkillInChat = useCallback(
    (id: string) => {
      useChatStore.getState().setComposerToggles({ selectedSkillName: id }, null);
      closeSettings();
      composerHandoff.current.router.push(CHAT_PATH);
    },
    [closeSettings],
  );

  const openSettings = useCallback(
    (section: DirectorySectionKey, id: string) => {
      if (section === 'skills') onEditSkill?.(id);
    },
    [onEditSkill],
  );

  const createEntry = useCallback(
    (section: DirectorySectionKey) => {
      if (section === 'skills') onCreateSkill?.();
    },
    [onCreateSkill],
  );

  return useMemo(
    () => ({
      sections: SECTIONS,
      openEntry,
      skills: createSkillLabel ? { ...skills, createLabel: createSkillLabel } : skills,
      connectors,
      plugins,
      loadSection,
      queryEntries,
      loadMore,
      loadDetail,
      install,
      uninstall,
      deleteEntry,
      requestCredentials,
      renderCredentialForm,
      ...(onEditSkill ? { openSettings } : {}),
      ...(onCreateSkill ? { createEntry } : {}),
      ...(renderConnectorDetailFooter
        ? {
            renderDetailFooter: (
              section: DirectorySectionKey,
              id: string,
              detail: DirectoryDetail,
            ) =>
              section === 'connectors' && detail.kind === 'connector'
                ? renderConnectorDetailFooter(id, detail)
                : null,
          }
        : {}),
      copyLink,
      copyValue,
      downloadSkillFile,
      openHref,
      addMarketplace,
      removeMarketplace,
      refreshMarketplace,
      ...(onCreateSkill
        ? {
            uploadPluginArchive,
            createPlugin,
            uploadSkillFile,
            loadPluginDraft,
            updatePlugin,
            customizePlugin,
            submitPlugin,
            withdrawPluginSubmission,
          }
        : {}),
      ...(pluginSettings ? { pluginSettings } : {}),
      setPluginEnabled,
      setPluginVersion,
      setPluginSkillEnabled,
      openConnector,
      setSkillEnabled,
      trySkillInChat,
    }),
    [
      openEntry,
      skills,
      createSkillLabel,
      connectors,
      plugins,
      loadSection,
      queryEntries,
      loadMore,
      loadDetail,
      install,
      uninstall,
      deleteEntry,
      requestCredentials,
      renderCredentialForm,
      openSettings,
      createEntry,
      onEditSkill,
      onCreateSkill,
      renderConnectorDetailFooter,
      copyLink,
      copyValue,
      downloadSkillFile,
      openHref,
      addMarketplace,
      removeMarketplace,
      refreshMarketplace,
      uploadPluginArchive,
      createPlugin,
      uploadSkillFile,
      loadPluginDraft,
      updatePlugin,
      customizePlugin,
      submitPlugin,
      withdrawPluginSubmission,
      pluginSettings,
      setPluginEnabled,
      setPluginVersion,
      setPluginSkillEnabled,
      openConnector,
      setSkillEnabled,
      trySkillInChat,
    ],
  );
}
