import {
  CONNECTOR_DIRECTORY_PATH,
  CONNECTOR_DIRECTORY_POPULARITY_PATH,
  CONNECTOR_SETUP_KIND_GOOGLE_ACCOUNT_CAP,
  ConnectorDirectoryPopularityResponseSchema,
  MANAGED_CLOUD_CONNECTORS_PATH,
  connectorDirectoryEntryPath,
  connectorDirectoryIconPath,
} from '@agiworkforce/cloud-contracts';
import {
  billingPlanCapabilityUpgradeMessage,
  CONNECTORS_COMING_SOON_LABEL,
} from '@agiworkforce/types';
import {
  isUnverifiedCustomConnector,
  type ConnectedConnector,
  type DirectoryAdapter,
  type DirectoryBadgeKind,
  type DirectoryConnectableMode,
  type DirectoryConnectorDetail,
  type DirectoryDetail,
  type DirectoryEntry,
  type DirectoryFilterGroup,
  type DirectoryLockNotice,
  type DirectoryQuery,
  type DirectorySection,
  type DirectorySectionKey,
  type DirectorySortKey,
  type DirectoryToggle,
  type SettingsConnector,
} from '@agiworkforce/ui';

import {
  isDirectoryCategory,
  OTHER_CATEGORY,
  type DirectoryCategory,
} from '@/lib/connectors/directory/categorize';
import { DEFAULT_LIST_SHORT_BELOW } from '@/lib/connectors/directory/listing';
import { compareDirectoryRecordsByName } from '@/lib/connectors/directory/snapshot-view';
import firstPartyTargets from '@/lib/connectors/directory/sources/first-party.json';
import {
  COMING_SOON_LABEL,
  isReleased,
  SURFACE_NAMES,
  SURFACE_STATUS,
  type SurfaceStatusMap,
} from '@/lib/surface-status';
import type {
  DirectoryAuthMode,
  DirectoryBadge,
  DirectoryRecord,
} from '@/lib/connectors/directory/types';

import {
  CONNECTOR_CATEGORY_GROUP_ID,
  CONNECTOR_CATEGORY_GROUP_LABEL,
  CONNECTOR_COUNT_INDEXING_SUFFIX,
  CONNECTOR_COUNT_SUFFIX,
  CONNECTOR_INCLUDE_LOCAL_TOGGLE_ID,
  CONNECTOR_INCLUDE_LOCAL_TOGGLE_LABEL,
  CONNECTOR_REAUTHORIZATION_COPY,
  CONNECTOR_SETUP_KIND_DEVICE_LOCAL,
  CONNECTOR_SETUP_KIND_NO_REMOTE,
  CONNECTOR_SETUP_KIND_REGION,
  CONNECTOR_SETUP_NOTICE_CURATED_PREFIX,
  CONNECTOR_SETUP_NOTICE_CURATED_SUFFIX,
  CONNECTOR_SETUP_NOTICE_REGISTRY,
  CONNECTOR_STATE_DESKTOP_AND_CLI,
  CONNECTOR_STATE_NEEDS_SETUP,
  CONNECTOR_STATE_UNAVAILABLE,
  CONNECTOR_TAB_COMMUNITY_BADGE,
  CONNECTOR_TAB_COMMUNITY_LABEL,
  CONNECTOR_TAB_HEADINGS,
  CONNECTOR_TAB_OFFICIAL_BADGE,
  CONNECTOR_TAB_OFFICIAL_LABEL,
  CONNECTOR_TERMS_PATH,
  CURATED_CATEGORY_TO_DIRECTORY,
  CURATED_SIGN_IN_AUTH_TYPES,
  DESKTOP_DOWNLOAD_PATH,
  MS_PER_DAY,
  NEW_ENTRY_WINDOW_DAYS,
  DIRECTORY_DEFAULT_SORT,
  DIRECTORY_PAGE_SIZE,
  DIRECTORY_QUERY_BADGE,
  DIRECTORY_QUERY_CATEGORY,
  DIRECTORY_QUERY_CONNECTABLE_ONLY,
  DIRECTORY_QUERY_CURSOR,
  DIRECTORY_QUERY_LIMIT,
  DIRECTORY_QUERY_SEARCH,
  DIRECTORY_QUERY_SORT,
  DIRECTORY_QUERY_TRUE,
  DIRECTORY_SORT_NAME,
  DIRECTORY_SORT_POPULAR,
  REGISTRY_OPEN_AUTH_MODE,
  REGISTRY_SIGN_IN_AUTH_MODES,
  RELATED_CONNECTOR_FETCH_LIMIT,
  RELATED_CONNECTOR_LIMIT,
} from '../constants';

const BADGE_TO_KIND: Record<DirectoryBadge, DirectoryBadgeKind> = {
  'first-party': 'first-party',
  official: 'official',
  verified: 'verified',
  registry: 'community',
  community: 'community',
};

export const CONNECTOR_SHORT_LIST_NOTICE =
  'This list is short because only connectors we have checked by hand are listed by default. Choose Type, then Community, to see unchecked listings.';

const CURATED_BADGE: DirectoryBadgeKind = 'first-party';
const SELF_ADDED_BADGE: DirectoryBadgeKind = 'custom';

function curatedBadge(connector: SettingsConnector): DirectoryBadgeKind {
  return isUnverifiedCustomConnector(connector) ? SELF_ADDED_BADGE : CURATED_BADGE;
}

interface FirstPartyDirectoryTarget {
  readonly connectorId: string;
  readonly name: string;
  readonly url: string;
  readonly toolNames: readonly string[];
  readonly documentationUrl: string;
}

const FIRST_PARTY_TARGETS_BY_ID: ReadonlyMap<string, FirstPartyDirectoryTarget> = new Map(
  (firstPartyTargets as readonly FirstPartyDirectoryTarget[]).map((target) => [
    target.connectorId,
    target,
  ]),
);

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

function curatedPublisher(connector: SettingsConnector): string | undefined {
  if (!isUnverifiedCustomConnector(connector)) return connector.publisher;
  return hostOf(connector.description) ?? connector.publisher;
}

const CONNECTABLE_BLOCKED: ReadonlySet<DirectoryConnectableMode> = new Set([
  'desktop-and-cli',
  'needs-setup',
  'unavailable',
]);
const FIRST_PARTY_BADGE: DirectoryBadge = 'first-party';
const CONNECTABLE_MODE: DirectoryConnectableMode = 'connect';
const NEEDS_SETUP_MODE: DirectoryConnectableMode = 'needs-setup';
const DESKTOP_AND_CLI_MODE: DirectoryConnectableMode = 'desktop-and-cli';
const UNAVAILABLE_MODE: DirectoryConnectableMode = 'unavailable';
const COMING_SOON_MODE: DirectoryConnectableMode = 'coming-soon';

const LOCAL_CONNECTOR_COMING_SOON_NOTICE = `This connector runs on your own computer, so it connects from ${SURFACE_NAMES.desktop} or the ${SURFACE_NAMES.cli} rather than from the browser. Both are ${COMING_SOON_LABEL.toLowerCase()}.`;

export function presentedConnectableMode(
  mode: DirectoryConnectableMode,
  statuses: SurfaceStatusMap = SURFACE_STATUS,
): DirectoryConnectableMode {
  if (mode !== DESKTOP_AND_CLI_MODE) return mode;
  return isReleased('desktop', statuses) || isReleased('cli', statuses) ? mode : COMING_SOON_MODE;
}

function localConnectorAvailability(
  mode: DirectoryConnectableMode,
  statuses: SurfaceStatusMap,
): { desktopHref?: string; setupNotice?: string } {
  if (mode !== DESKTOP_AND_CLI_MODE) return {};
  if (presentedConnectableMode(mode, statuses) === COMING_SOON_MODE) {
    return { setupNotice: LOCAL_CONNECTOR_COMING_SOON_NOTICE };
  }
  return isReleased('desktop', statuses) ? { desktopHref: DESKTOP_DOWNLOAD_PATH } : {};
}

export const CONNECTOR_SORT_OPTIONS: readonly DirectorySortKey[] = [
  DIRECTORY_SORT_POPULAR,
  DIRECTORY_SORT_NAME,
];

export const CONNECTOR_TOGGLES: readonly DirectoryToggle[] = [
  { id: CONNECTOR_INCLUDE_LOCAL_TOGGLE_ID, label: CONNECTOR_INCLUDE_LOCAL_TOGGLE_LABEL },
];

export const CONNECTOR_TOGGLE_DEFAULTS: Readonly<Record<string, boolean>> = {
  [CONNECTOR_INCLUDE_LOCAL_TOGGLE_ID]: false,
};

export const DEFAULT_DIRECTORY_QUERY: DirectoryQuery = {
  search: '',
  sourceId: null,
  selection: {},
  sort: DIRECTORY_DEFAULT_SORT,
  toggles: CONNECTOR_TOGGLE_DEFAULTS,
};

export interface ConnectorDirectoryStats {
  totalRecords: number;
  remoteRecords?: number;
  byConnectable?: Readonly<Record<string, number>>;
  byBadge?: Readonly<Record<string, number>>;
  bootstrapComplete?: boolean;
  lastSyncAt?: string | null;
}

export interface ConnectorDirectoryResponse {
  entries: DirectoryRecord[];
  total: number;
  nextCursor: string | null;
  categories?: readonly string[];
  connectableModes?: readonly DirectoryConnectableMode[];
  stats?: ConnectorDirectoryStats;
}

export interface ConnectorDirectoryRequest {
  search: string;
  badge: DirectoryBadge | null;
  category: string | null;
  connectableOnly: boolean;
  sort: DirectorySortKey;
  cursor: string | null;
  limit?: number;
}

export interface ConnectorSetupRequirement {
  kind?: string;
  missingEnv: readonly string[];
  message: string;
}

export interface ConnectedConnectorsResponse {
  connectors: { connectorId: string; directoryId?: string | null }[];
  setup?: Readonly<Record<string, ConnectorSetupRequirement>>;
  pending?: readonly string[];
}

export interface ConnectedConnectorsSnapshot {
  ids: Set<string>;
  directoryIds: Set<string>;
  setup: Readonly<Record<string, ConnectorSetupRequirement>>;
  /** Connectors an authorization was started for and never finished. */
  pending: Set<string>;
}

export function connectorIconHref(record: DirectoryRecord): string | null {
  return record.iconUrl ? connectorDirectoryIconPath(record.id) : null;
}

export function connectorStateLabel(
  mode: DirectoryConnectableMode,
  connected: boolean,
): string | undefined {
  if (connected) return undefined;
  if (mode === DESKTOP_AND_CLI_MODE) return CONNECTOR_STATE_DESKTOP_AND_CLI;
  if (mode === UNAVAILABLE_MODE) return CONNECTOR_STATE_UNAVAILABLE;
  if (mode === NEEDS_SETUP_MODE) return CONNECTOR_STATE_NEEDS_SETUP;
  return undefined;
}

function withStateLabel(label: string | undefined): { statusLabel?: string } {
  return label ? { statusLabel: label } : {};
}

function withinNewWindow(timestamp: string | undefined, nowMs: number): boolean {
  if (!timestamp) return false;
  const age = nowMs - Date.parse(timestamp);
  return age >= 0 && age <= NEW_ENTRY_WINDOW_DAYS * MS_PER_DAY;
}

export function isNewConnectorRecord(record: DirectoryRecord, nowMs: number): boolean {
  return withinNewWindow(record.publishedAt, nowMs) || withinNewWindow(record.firstSeenAt, nowMs);
}

export function toConnectorEntry(
  record: DirectoryRecord,
  connectedIds: ReadonlySet<string>,
  popular = false,
  nowMs: number = Date.now(),
  statuses: SurfaceStatusMap = SURFACE_STATUS,
): DirectoryEntry {
  const connected = connectedIds.has(record.id);
  const mode = presentedConnectableMode(record.connectable, statuses);
  return {
    id: record.id,
    name: record.name,
    publisher: record.publisher,
    description: record.description,
    ...(record.brandSlug ? { brandId: record.brandSlug } : {}),
    iconUrl: connectorIconHref(record),
    monogram: record.monogram,
    badges: [BADGE_TO_KIND[record.badge]],
    sourceId: record.badge,
    popular,
    ...(isNewConnectorRecord(record, nowMs) ? { isNew: true } : {}),
    installed: connected,
    installable: !CONNECTABLE_BLOCKED.has(record.connectable),
    connectableMode: mode,
    ...withStateLabel(connectorStateLabel(mode, connected)),
    facets: {
      [CONNECTOR_CATEGORY_GROUP_ID]: record.categories,
    },
  };
}

export function connectorCategoryFilter(
  categories: readonly string[],
): DirectoryFilterGroup | null {
  const sorted = [...new Set(categories)].sort();
  if (sorted.length < 2) return null;
  return {
    id: CONNECTOR_CATEGORY_GROUP_ID,
    label: CONNECTOR_CATEGORY_GROUP_LABEL,
    exclusive: true,
    options: sorted.map((category) => ({ value: category, label: category })),
  };
}

/**
 * `setup.kind` is the only thing that separates a connector an operator can
 * still enable from one that has nowhere to connect to and one that belongs to
 * Desktop. Without it every unconnectable connector reads as "Needs setup",
 * which promises a fix that does not exist for the others: nowhere to connect
 * to, a region that withholds it, or Google's limit on new sign-ins.
 */
function setupMode(setup?: ConnectorSetupRequirement): DirectoryConnectableMode {
  if (setup?.kind === CONNECTOR_SETUP_KIND_DEVICE_LOCAL) return DESKTOP_AND_CLI_MODE;
  if (setup?.kind === CONNECTOR_SETUP_KIND_NO_REMOTE) return UNAVAILABLE_MODE;
  if (setup?.kind === CONNECTOR_SETUP_KIND_REGION) return UNAVAILABLE_MODE;
  if (setup?.kind === CONNECTOR_SETUP_KIND_GOOGLE_ACCOUNT_CAP) return UNAVAILABLE_MODE;
  return NEEDS_SETUP_MODE;
}

function curatedMode(
  connector: SettingsConnector,
  setup?: ConnectorSetupRequirement,
): DirectoryConnectableMode {
  return connector.canConnect === true ? CONNECTABLE_MODE : setupMode(setup);
}

/**
 * The directory's own label for a connector this deployment cannot connect,
 * for places outside the directory that name one, such as a plugin's
 * connector list. Undefined when the server reports nothing missing.
 */
export function connectorSetupStateLabel(
  setup: ConnectorSetupRequirement | undefined,
  statuses: SurfaceStatusMap = SURFACE_STATUS,
): string | undefined {
  if (!setup) return undefined;
  const mode = presentedConnectableMode(setupMode(setup), statuses);
  return mode === COMING_SOON_MODE
    ? CONNECTORS_COMING_SOON_LABEL
    : connectorStateLabel(mode, false);
}

export function curatedDirectoryCategory(connector: SettingsConnector): DirectoryCategory {
  if (isDirectoryCategory(connector.category)) return connector.category;
  const mapped = CURATED_CATEGORY_TO_DIRECTORY[connector.category];
  return mapped && isDirectoryCategory(mapped) ? mapped : OTHER_CATEGORY;
}

export function toCuratedConnectorEntry(
  connector: SettingsConnector,
  connectedIds: ReadonlySet<string>,
  setup?: ConnectorSetupRequirement,
  statuses: SurfaceStatusMap = SURFACE_STATUS,
): DirectoryEntry {
  const connected = connectedIds.has(connector.id);
  const mode = presentedConnectableMode(curatedMode(connector, setup), statuses);
  return {
    id: connector.id,
    name: connector.name,
    publisher: curatedPublisher(connector),
    description: connector.description,
    brandId: connector.id,
    monogram: connector.iconText,
    badges: [curatedBadge(connector)],
    sourceId: FIRST_PARTY_BADGE,
    popular: !isUnverifiedCustomConnector(connector),
    installed: connected,
    installable: connector.canConnect === true,
    connectableMode: mode,
    ...withStateLabel(connectorStateLabel(mode, connected)),
    facets: {
      [CONNECTOR_CATEGORY_GROUP_ID]: [curatedDirectoryCategory(connector)],
    },
  };
}

function matchesText(connector: SettingsConnector, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return [
    connector.name,
    connector.publisher ?? '',
    connector.description,
    connector.category,
    curatedDirectoryCategory(connector),
  ]
    .join(' ')
    .toLowerCase()
    .includes(needle);
}

export function matchesCuratedConnector(
  connector: SettingsConnector,
  request: ConnectorDirectoryRequest,
): boolean {
  if (!matchesText(connector, request.search)) return false;
  if (request.badge === CONNECTOR_TAB_COMMUNITY_BADGE) return false;
  if (request.badge !== null && isUnverifiedCustomConnector(connector)) return false;
  if (request.category && curatedDirectoryCategory(connector) !== request.category) return false;
  return true;
}

export function toDirectoryRequest(
  query: DirectoryQuery,
  cursor: string | null = null,
): ConnectorDirectoryRequest {
  const category = query.selection[CONNECTOR_CATEGORY_GROUP_ID]?.[0] ?? null;
  const includeLocal = query.toggles[CONNECTOR_INCLUDE_LOCAL_TOGGLE_ID] === true;
  const badge = connectorTypeBadge(query);
  return {
    search: query.search.trim(),
    badge,
    category,
    connectableOnly: !includeLocal,
    sort: query.sort,
    cursor,
  };
}

export function connectorDirectoryHref(request: ConnectorDirectoryRequest): string {
  const params = new URLSearchParams();
  if (request.search) params.set(DIRECTORY_QUERY_SEARCH, request.search);
  if (request.badge) params.set(DIRECTORY_QUERY_BADGE, request.badge);
  if (request.category) params.set(DIRECTORY_QUERY_CATEGORY, request.category);
  if (request.connectableOnly) params.set(DIRECTORY_QUERY_CONNECTABLE_ONLY, DIRECTORY_QUERY_TRUE);
  params.set(DIRECTORY_QUERY_SORT, request.sort);
  params.set(DIRECTORY_QUERY_LIMIT, String(request.limit ?? DIRECTORY_PAGE_SIZE));
  if (request.cursor) params.set(DIRECTORY_QUERY_CURSOR, request.cursor);
  return `${CONNECTOR_DIRECTORY_PATH}?${params.toString()}`;
}

export async function fetchConnectorDirectoryPage(
  request: ConnectorDirectoryRequest,
): Promise<ConnectorDirectoryResponse> {
  const response = await fetch(connectorDirectoryHref(request), { cache: 'no-store' });
  if (!response.ok) throw new Error(`connector directory failed: ${response.status}`);
  const body = (await response.json()) as Partial<ConnectorDirectoryResponse>;
  const entries = body.entries ?? [];
  return {
    entries,
    total: typeof body.total === 'number' ? body.total : entries.length,
    nextCursor: body.nextCursor ?? null,
    ...(body.categories ? { categories: body.categories } : {}),
    ...(body.connectableModes ? { connectableModes: body.connectableModes } : {}),
    ...(body.stats ? { stats: body.stats } : {}),
  };
}

export function connectorCountLabel(count: number, bootstrapComplete = true): string {
  const suffix = bootstrapComplete ? CONNECTOR_COUNT_SUFFIX : CONNECTOR_COUNT_INDEXING_SUFFIX;
  return `${count.toLocaleString()} ${suffix}`;
}

export function connectorDirectoryIndexing(stats?: ConnectorDirectoryStats): boolean {
  return stats?.bootstrapComplete === false;
}

export const CONNECTOR_STATE_GROUP_ID = 'connection';
export const CONNECTOR_STATE_ALL = 'all';
export const CONNECTOR_STATE_CONNECTED = 'connected';
export const CONNECTOR_STATE_NOT_CONNECTED = 'not-connected';

export type ConnectorConnectionState =
  | typeof CONNECTOR_STATE_ALL
  | typeof CONNECTOR_STATE_CONNECTED
  | typeof CONNECTOR_STATE_NOT_CONNECTED;

const CONNECTOR_STATE_FILTER: DirectoryFilterGroup = {
  id: CONNECTOR_STATE_GROUP_ID,
  label: 'Connection',
  exclusive: true,
  chips: true,
  defaultValue: CONNECTOR_STATE_ALL,
  options: [
    { value: CONNECTOR_STATE_ALL, label: 'All' },
    { value: CONNECTOR_STATE_CONNECTED, label: 'Connected' },
    { value: CONNECTOR_STATE_NOT_CONNECTED, label: 'Not connected' },
  ],
};

export const CONNECTOR_NONE_CONNECTED_COPY = 'No connectors connected yet.';
export const CONNECTOR_NONE_CONNECTED_HINT = 'Choose All to browse the catalogue.';

export const CONNECTOR_TYPE_GROUP_ID = 'type';

/**
 * The leaders keep verification alongside the other facets and reserve the
 * chip row for connection state, so this is a Filter by group rather than a
 * second chip row starting with its own All.
 */
const CONNECTOR_TYPE_FILTER: DirectoryFilterGroup = {
  id: CONNECTOR_TYPE_GROUP_ID,
  label: 'Type',
  exclusive: true,
  options: [
    { value: CONNECTOR_TAB_OFFICIAL_BADGE, label: CONNECTOR_TAB_OFFICIAL_LABEL },
    { value: CONNECTOR_TAB_COMMUNITY_BADGE, label: CONNECTOR_TAB_COMMUNITY_LABEL },
  ],
};

export function connectorTypeBadge(query: DirectoryQuery): DirectoryBadge | null {
  const value = query.selection[CONNECTOR_TYPE_GROUP_ID]?.[0];
  return value === CONNECTOR_TAB_OFFICIAL_BADGE || value === CONNECTOR_TAB_COMMUNITY_BADGE
    ? value
    : null;
}

export function connectorConnectionState(query: DirectoryQuery): ConnectorConnectionState {
  const value = query.selection[CONNECTOR_STATE_GROUP_ID]?.[0];
  if (value === CONNECTOR_STATE_CONNECTED) return CONNECTOR_STATE_CONNECTED;
  if (value === CONNECTOR_STATE_NOT_CONNECTED) return CONNECTOR_STATE_NOT_CONNECTED;
  return CONNECTOR_STATE_ALL;
}

export function initialConnectorSection(): DirectorySection {
  return {
    entries: [],
    installable: true,
    remote: true,
    sortOptions: CONNECTOR_SORT_OPTIONS,
    toggles: CONNECTOR_TOGGLES,
    toggleDefaults: CONNECTOR_TOGGLE_DEFAULTS,
  };
}

export interface ConnectorSectionInput {
  records: readonly DirectoryRecord[];
  connectedIds: ReadonlySet<string>;
  curated: readonly SettingsConnector[];
  setup?: Readonly<Record<string, ConnectorSetupRequirement>>;
  pending?: ReadonlySet<string>;
  request: ConnectorDirectoryRequest;
  total: number;
  nextCursor: string | null;
  categories: readonly string[];
  stats?: ConnectorDirectoryStats;
  featuredLimit?: number;
  connectionState?: ConnectorConnectionState;
  popularity?: readonly string[];
}

export function withPopularRanks(
  entries: readonly DirectoryEntry[],
  popularity: readonly string[],
): DirectoryEntry[] {
  if (popularity.length === 0) return [...entries];
  const rankOf = new Map(popularity.map((id, index) => [id, index + 1]));
  return entries.map((entry) => {
    const popularRank = rankOf.get(entry.id);
    return popularRank === undefined ? entry : { ...entry, popularRank };
  });
}

export function withSetupPending(
  entries: readonly DirectoryEntry[],
  pending: ReadonlySet<string> | undefined,
): DirectoryEntry[] {
  if (!pending || pending.size === 0) return [...entries];
  return entries.map((entry) =>
    entry.installed !== true && entry.installable !== false && pending.has(entry.id)
      ? { ...entry, setupPending: true }
      : entry,
  );
}

function sortByPopularRank(entries: readonly DirectoryEntry[]): DirectoryEntry[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((left, right) => {
      const leftRank = left.entry.popularRank;
      const rightRank = right.entry.popularRank;
      if (leftRank !== undefined && rightRank !== undefined) return leftRank - rightRank;
      if (leftRank !== undefined) return -1;
      if (rightRank !== undefined) return 1;
      return left.index - right.index;
    })
    .map(({ entry }) => entry);
}

export async function fetchConnectorPopularity(): Promise<string[]> {
  try {
    const response = await fetch(CONNECTOR_DIRECTORY_POPULARITY_PATH);
    if (!response.ok) return [];
    const parsed = ConnectorDirectoryPopularityResponseSchema.safeParse(await response.json());
    return parsed.success ? parsed.data.ranked : [];
  } catch {
    return [];
  }
}

export function toConnectorSection({
  records,
  connectedIds,
  curated,
  setup = {},
  pending,
  request,
  total,
  nextCursor,
  categories,
  stats,
  featuredLimit,
  connectionState = CONNECTOR_STATE_ALL,
  popularity = [],
}: ConnectorSectionInput): DirectorySection {
  const tabHeading = request.badge ? CONNECTOR_TAB_HEADINGS[request.badge] : undefined;
  const allTab = tabHeading === undefined;
  const firstPage = new Set(
    records.slice(0, featuredLimit ?? records.length).map((record) => record.id),
  );
  const curatedEntries = curated
    .filter((connector) => matchesCuratedConnector(connector, request))
    .map((connector) => toCuratedConnectorEntry(connector, connectedIds, setup[connector.id]))
    .map((entry) => (allTab ? entry : { ...entry, popular: false }));
  const curatedIds = new Set(curated.map((connector) => connector.id));
  const registryEntries = records
    .filter((record) => !curatedIds.has(record.id))
    .map((record) =>
      toConnectorEntry(
        record,
        connectedIds,
        allTab && record.featured === true && firstPage.has(record.id),
      ),
    );
  const categoryFilter = connectorCategoryFilter([
    ...categories,
    ...curated.map((connector) => curatedDirectoryCategory(connector)),
  ]);
  const ranked = withSetupPending(
    withPopularRanks([...curatedEntries, ...registryEntries], popularity),
    pending,
  );
  const loaded =
    request.sort === DIRECTORY_SORT_POPULAR
      ? sortByPopularRank(ranked)
      : request.sort === DIRECTORY_SORT_NAME
        ? [...ranked].sort(compareDirectoryRecordsByName)
        : ranked;
  /*
   * The directory request has no connected facet, so this is decided here.
   * Connected is the whole connected set the adapter pins onto the first page,
   * which is why it neither pages nor reports the catalogue total. Not
   * connected keeps paging and drops the connected entries from the total it
   * has actually seen, rather than claiming the catalogue is smaller than it is.
   */
  const connectedEntries = loaded.filter((entry) => entry.installed === true);
  const entries =
    connectionState === CONNECTOR_STATE_CONNECTED
      ? connectedEntries
      : connectionState === CONNECTOR_STATE_NOT_CONNECTED
        ? loaded.filter((entry) => entry.installed !== true)
        : loaded;
  const catalogueTotal = total + curatedEntries.length;
  const filteredTotal =
    connectionState === CONNECTOR_STATE_CONNECTED
      ? connectedEntries.length
      : connectionState === CONNECTOR_STATE_NOT_CONNECTED
        ? Math.max(0, catalogueTotal - connectedEntries.length)
        : catalogueTotal;
  const showCount = connectionState === CONNECTOR_STATE_ALL && stats !== undefined;
  const connectedEmpty = connectionState === CONNECTOR_STATE_CONNECTED && connectedIds.size === 0;
  const shortList =
    connectionState === CONNECTOR_STATE_ALL &&
    request.badge === null &&
    request.search === '' &&
    request.category === null &&
    catalogueTotal < DEFAULT_LIST_SHORT_BELOW;
  return {
    ...initialConnectorSection(),
    entries,
    filterGroups: categoryFilter
      ? [CONNECTOR_STATE_FILTER, CONNECTOR_TYPE_FILTER, categoryFilter]
      : [CONNECTOR_STATE_FILTER, CONNECTOR_TYPE_FILTER],
    total: filteredTotal,
    hasMore: connectionState === CONNECTOR_STATE_CONNECTED ? false : nextCursor !== null,
    ...(showCount
      ? { countLabel: connectorCountLabel(catalogueTotal, !connectorDirectoryIndexing(stats)) }
      : {}),
    ...(connectedEmpty
      ? { emptyCopy: CONNECTOR_NONE_CONNECTED_COPY, emptyHint: CONNECTOR_NONE_CONNECTED_HINT }
      : {}),
    ...(tabHeading ? { catalogHeading: tabHeading } : {}),
    ...(shortList ? { notice: CONNECTOR_SHORT_LIST_NOTICE } : {}),
  };
}

function curatedSetupNotice(connector: SettingsConnector): string {
  return `${CONNECTOR_SETUP_NOTICE_CURATED_PREFIX} ${connector.name} ${CONNECTOR_SETUP_NOTICE_CURATED_SUFFIX}`;
}

function curatedSignIn(connector: SettingsConnector): { signInRequired?: boolean } {
  if (isUnverifiedCustomConnector(connector)) return {};
  return CURATED_SIGN_IN_AUTH_TYPES.includes(connector.authType) ? { signInRequired: true } : {};
}

export function registrySignIn(authMode: DirectoryAuthMode): { signInRequired?: boolean } {
  if (REGISTRY_SIGN_IN_AUTH_MODES.includes(authMode)) return { signInRequired: true };
  if (authMode === REGISTRY_OPEN_AUTH_MODE) return { signInRequired: false };
  return {};
}

export function relatedConnectorRequest(category: string): ConnectorDirectoryRequest {
  return {
    search: '',
    badge: null,
    category,
    connectableOnly: false,
    sort: DIRECTORY_SORT_POPULAR,
    cursor: null,
    limit: RELATED_CONNECTOR_FETCH_LIMIT,
  };
}

export function toRelatedConnectors(
  records: readonly DirectoryRecord[],
  currentId: string,
  curated: readonly SettingsConnector[],
  connectedIds: ReadonlySet<string>,
): DirectoryEntry[] {
  const curatedById = new Map(curated.map((connector) => [connector.id, connector]));
  return records
    .filter((record) => record.id !== currentId)
    .slice(0, RELATED_CONNECTOR_LIMIT)
    .map((record) => {
      const match = curatedById.get(record.id);
      return match
        ? toCuratedConnectorEntry(match, connectedIds)
        : toConnectorEntry(record, connectedIds);
    });
}

export async function fetchRelatedConnectors(
  category: string | undefined,
  currentId: string,
  curated: readonly SettingsConnector[],
  connectedIds: ReadonlySet<string>,
): Promise<DirectoryEntry[]> {
  if (!category || !isDirectoryCategory(category)) return [];
  try {
    const page = await fetchConnectorDirectoryPage(relatedConnectorRequest(category));
    return toRelatedConnectors(page.entries, currentId, curated, connectedIds);
  } catch {
    return [];
  }
}

/**
 * Which installed, enabled plugins declare each connector as required. The
 * detail names them so a reader who dropped out of a connection knows what
 * stops working, rather than being asked to connect for no stated reason.
 */
export function connectorsRequiredByPlugins(
  plugins: readonly { name: string; enabled: boolean; requiredConnectors: readonly string[] }[],
): Record<string, string[]> {
  const byConnector: Record<string, string[]> = {};
  for (const plugin of plugins) {
    if (!plugin.enabled) continue;
    for (const connectorId of plugin.requiredConnectors) {
      const names = byConnector[connectorId] ?? [];
      if (!names.includes(plugin.name)) names.push(plugin.name);
      byConnector[connectorId] = names;
    }
  }
  return byConnector;
}

/**
 * GitHub connects by installing our GitHub App, not by a plain authorization,
 * which is why the connectors adapter and the API both special-case it. The
 * button says so rather than promising a generic Connect.
 */
const GITHUB_CONNECTOR_ID = 'github';
const GITHUB_APP_CONNECT_LABEL = 'Install the GitHub App';

function connectorConnectLabel(id: string): { connectLabel?: string } {
  return id === GITHUB_CONNECTOR_ID ? { connectLabel: GITHUB_APP_CONNECT_LABEL } : {};
}

export interface ConnectorDetailExtras {
  pending?: ReadonlySet<string>;
  requiredBy?: Readonly<Record<string, readonly string[]>>;
  reauthorization?: ReadonlySet<string>;
}

function connectorDetailExtras(
  id: string,
  connectedIds: ReadonlySet<string>,
  extras: ConnectorDetailExtras,
): Partial<DirectoryConnectorDetail> {
  const requiredBy = extras.requiredBy?.[id] ?? [];
  return {
    ...(!connectedIds.has(id) ? connectorConnectLabel(id) : {}),
    ...(!connectedIds.has(id) && extras.pending?.has(id) ? { authorizationPending: true } : {}),
    ...(connectedIds.has(id) && extras.reauthorization?.has(id)
      ? { needsReauthorization: true }
      : {}),
    ...(requiredBy.length > 0 ? { requiredByPlugins: requiredBy } : {}),
  };
}

export function toCuratedConnectorDetail(
  connector: SettingsConnector,
  connectedIds: ReadonlySet<string>,
  setup?: ConnectorSetupRequirement,
  extras: ConnectorDetailExtras = {},
  statuses: SurfaceStatusMap = SURFACE_STATUS,
): DirectoryConnectorDetail {
  const target = FIRST_PARTY_TARGETS_BY_ID.get(connector.id);
  const vendor = connector.publisher ?? connector.name;
  const websiteUrl = target ? originOf(target.documentationUrl) : null;
  const sourceMode = curatedMode(connector, setup);
  const mode = presentedConnectableMode(sourceMode, statuses);
  const local = localConnectorAvailability(sourceMode, statuses);
  return {
    kind: 'connector',
    id: connector.id,
    name: connector.name,
    summary: connector.description,
    badge: curatedBadge(connector),
    brandId: connector.id,
    monogram: connector.iconText,
    tools: target?.toolNames ?? [],
    categories: [curatedDirectoryCategory(connector)],
    publisher: vendor,
    publisherUrl: websiteUrl,
    authorName: vendor,
    authorUrl: websiteUrl,
    connectorUrl: target?.url ?? null,
    documentationUrl: target?.documentationUrl ?? null,
    websiteUrl,
    ...curatedSignIn(connector),
    termsHref: CONNECTOR_TERMS_PATH,
    connected: connectedIds.has(connector.id),
    ...connectorDetailExtras(connector.id, connectedIds, extras),
    connectable: connector.canConnect === true,
    connectableMode: mode,
    ...(local.desktopHref ? { desktopHref: local.desktopHref } : {}),
    ...(mode === CONNECTABLE_MODE
      ? {}
      : { setupNotice: local.setupNotice ?? setup?.message ?? curatedSetupNotice(connector) }),
  };
}

export function connectedConnectorIds(connected: readonly ConnectedConnector[]): Set<string> {
  return new Set(connected.map((entry) => entry.connectorId));
}

export function toConnectorDetail(
  record: DirectoryRecord,
  connectedIds: ReadonlySet<string>,
  extras: ConnectorDetailExtras = {},
  statuses: SurfaceStatusMap = SURFACE_STATUS,
): DirectoryConnectorDetail {
  return {
    kind: 'connector',
    id: record.id,
    name: record.name,
    summary: record.description,
    badge: BADGE_TO_KIND[record.badge],
    ...(record.brandSlug ? { brandId: record.brandSlug } : {}),
    iconUrl: connectorIconHref(record),
    monogram: record.monogram,
    tools: record.toolNames,
    categories: record.categories,
    publisher: record.publisher,
    publisherUrl: record.websiteUrl ?? record.authorUrl,
    authorName: record.authorName,
    authorUrl: record.authorUrl,
    connectorUrl: record.remotes[0]?.url ?? null,
    documentationUrl: record.documentationUrl,
    websiteUrl: record.websiteUrl,
    supportUrl: record.supportUrl,
    privacyPolicyUrl: record.privacyPolicyUrl,
    repositoryUrl: record.repositoryUrl,
    ...registrySignIn(record.authMode),
    ...(record.listingNote ? { listingNote: record.listingNote } : {}),
    termsHref: CONNECTOR_TERMS_PATH,
    connected: connectedIds.has(record.id),
    ...connectorDetailExtras(record.id, connectedIds, extras),
    connectable: !CONNECTABLE_BLOCKED.has(record.connectable),
    connectableMode: presentedConnectableMode(record.connectable, statuses),
    ...localConnectorAvailability(record.connectable, statuses),
    ...((record.connectable === NEEDS_SETUP_MODE || record.connectable === UNAVAILABLE_MODE) &&
    !record.listingNote
      ? { setupNotice: CONNECTOR_SETUP_NOTICE_REGISTRY }
      : {}),
  };
}

export async function fetchConnectedConnectors(): Promise<ConnectedConnectorsSnapshot> {
  const response = await fetch(MANAGED_CLOUD_CONNECTORS_PATH, { cache: 'no-store' });
  if (!response.ok)
    return { ids: new Set(), directoryIds: new Set(), setup: {}, pending: new Set() };
  const body = (await response.json()) as ConnectedConnectorsResponse;
  const connectors = body.connectors ?? [];
  return {
    ids: new Set(connectors.map((connector) => connector.connectorId)),
    directoryIds: new Set(
      connectors.flatMap((connector) => (connector.directoryId ? [connector.directoryId] : [])),
    ),
    setup: body.setup ?? {},
    pending: new Set(body.pending ?? []),
  };
}

export function isDefaultConnectorRequest(request: ConnectorDirectoryRequest): boolean {
  return (
    request.search === '' &&
    request.badge === null &&
    request.category === null &&
    request.cursor === null
  );
}

export async function fetchConnectedRecordsMissingFrom(
  directoryIds: ReadonlySet<string>,
  present: ReadonlySet<string>,
): Promise<DirectoryRecord[]> {
  const records = await Promise.all(
    [...directoryIds]
      .filter((id) => !present.has(id))
      .map((id) => fetchConnectorRecord(id).catch(() => null)),
  );
  return records.filter((record): record is DirectoryRecord => record !== null);
}

export async function fetchConnectedConnectorIds(): Promise<Set<string>> {
  return (await fetchConnectedConnectors()).ids;
}

export async function fetchConnectorRecord(id: string): Promise<DirectoryRecord | null> {
  const response = await fetch(connectorDirectoryEntryPath(id), { cache: 'no-store' });
  if (!response.ok) return null;
  const body = (await response.json()) as { entry?: DirectoryRecord };
  return body.entry ?? null;
}

export function withConnectorErrors(
  entries: readonly DirectoryEntry[],
  errors: Readonly<Record<string, string>>,
): DirectoryEntry[] {
  return entries.map((entry) => {
    const message = errors[entry.id];
    return message ? { ...entry, error: message } : entry;
  });
}

export function connectorReauthorizationErrors(
  connected: readonly ConnectedConnector[],
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const connector of connected) {
    if (connector.status === 'warning') {
      errors[connector.connectorId] = connector.warningLabel ?? CONNECTOR_REAUTHORIZATION_COPY;
    }
  }
  return errors;
}

const CONNECTORS_PLAN_MESSAGE = billingPlanCapabilityUpgradeMessage('connectors');

export const CONNECTORS_PLAN_LOCK: DirectoryLockNotice = {
  label: CONNECTORS_PLAN_MESSAGE,
  message: 'Connectors you already added stay here so you can disconnect them.',
};

const PLAN_LOCKED_SECTION: DirectorySectionKey = 'connectors';

export function planLockConnectorEntry(entry: DirectoryEntry): DirectoryEntry {
  if (entry.installed === true) return entry;
  const locked: DirectoryEntry = { ...entry, installable: false };
  delete locked.statusLabel;
  delete locked.installNotice;
  delete locked.setupPending;
  return locked;
}

export function planLockConnectorSection(section: DirectorySection): DirectorySection {
  return {
    ...section,
    installable: false,
    entries: section.entries.map(planLockConnectorEntry),
    locked: CONNECTORS_PLAN_LOCK,
  };
}

export function planLockConnectorDetail(detail: DirectoryDetail): DirectoryDetail {
  if (detail.kind !== 'connector') return detail;
  const related = detail.related?.map(planLockConnectorEntry);
  const locked: DirectoryConnectorDetail = { ...detail, ...(related ? { related } : {}) };
  if (detail.connected === true) {
    delete locked.needsReauthorization;
    return locked;
  }
  delete locked.authorizationPending;
  delete locked.setupNotice;
  delete locked.desktopHref;
  return { ...locked, listingNote: CONNECTORS_PLAN_MESSAGE };
}

type DetailLoader = NonNullable<DirectoryAdapter['loadDetail']>;

/*
 * The directory reloads a detail whenever its loader changes identity, and the
 * adapter is re-wrapped on every state change, so each loader keeps one wrapper.
 */
const planLockedDetailLoaders = new WeakMap<DetailLoader, DetailLoader>();

function planLockedDetailLoader(loadDetail: DetailLoader): DetailLoader {
  const cached = planLockedDetailLoaders.get(loadDetail);
  if (cached) return cached;
  const locked: DetailLoader = async (section, id) => {
    const detail = await loadDetail(section, id);
    return detail && section === PLAN_LOCKED_SECTION ? planLockConnectorDetail(detail) : detail;
  };
  planLockedDetailLoaders.set(loadDetail, locked);
  return locked;
}

export function planLockConnectorDirectory(adapter: DirectoryAdapter): DirectoryAdapter {
  const { connectors, loadDetail, install, requestCredentials, createEntry } = adapter;
  const locked: DirectoryAdapter = {
    ...adapter,
    ...(connectors ? { connectors: planLockConnectorSection(connectors) } : {}),
    ...(loadDetail ? { loadDetail: planLockedDetailLoader(loadDetail) } : {}),
  };
  if (install) {
    locked.install = (section, id) =>
      section === PLAN_LOCKED_SECTION
        ? Promise.resolve(CONNECTORS_PLAN_MESSAGE)
        : install(section, id);
  }
  if (requestCredentials) {
    locked.requestCredentials = (section, id) => {
      if (section !== PLAN_LOCKED_SECTION) requestCredentials(section, id);
    };
  }
  if (createEntry) {
    locked.createEntry = (section) => {
      if (section !== PLAN_LOCKED_SECTION) createEntry(section);
    };
  }
  return locked;
}
