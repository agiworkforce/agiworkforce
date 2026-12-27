import { inPhrase } from '@shared/utils/format';
import { connectorReleased } from '@agiworkforce/types';
import type {
  DirectoryEntry,
  DirectoryManageRow,
  DirectorySection,
  DirectorySectionKey,
} from '@agiworkforce/ui';
import {
  CONNECTOR_NOT_RESPONDING_COPY,
  CONNECTOR_REAUTHORIZATION_COPY,
  PLUGIN_BUNDLED_CONNECTORS_FACET,
  PLUGIN_BUNDLED_SKILLS_FACET,
  PLUGIN_STATE_REQUIRED,
  SKILL_GROUP_AGI,
} from '../constants';
import {
  PLUGINS_API_KEY_LABEL,
  PLUGINS_ADD_PLUGIN_LABEL,
  PLUGINS_COMING_SOON_LABEL,
  PLUGINS_CONNECT_LABEL,
  PLUGINS_DESKTOP_AND_CLI_LABEL,
  PLUGINS_DIRECTORY_CONNECTED_LABEL,
  PLUGINS_FINISH_SETUP_LABEL,
  PLUGINS_KIND_LABELS,
  PLUGINS_NEEDS_SETUP_LABEL,
  PLUGINS_NOT_RESPONDING_LABEL,
  PLUGINS_RECONNECT_LABEL,
  PLUGINS_ROW_PUBLISHER_PREFIX,
  PLUGINS_SIGN_IN_EXPIRED_LABEL,
  PLUGINS_NOT_IN_PLAN_LABEL,
  PLUGINS_UNAVAILABLE_LABEL,
} from '../plugins-pane-copy';
import type { PluginsFilter } from '@/features/settings/lib/web-settings-sections';

export type PluginsGroup = 'attention' | 'active' | 'inactive';

/** What a row can do. A skill row gets a switch, a connector row a button. */
export type PluginsRowAction =
  | { type: 'connect'; label: string }
  | { type: 'reconnect'; label: string }
  | { type: 'add'; label: string }
  | { type: 'switch'; checked: boolean; locked: boolean }
  | { type: 'status'; label: string }
  | { type: 'none' };

export interface PluginsRow {
  key: string;
  section: DirectorySectionKey;
  id: string;
  name: string;
  kindLabel: string;
  publisher: string | null;
  description: string;
  group: PluginsGroup;
  /** Sorts after every row that can still be turned on. */
  unavailable: boolean;
  statusChip: string | null;
  action: PluginsRowAction;
  error: string | null;
  bundledSkills: readonly string[];
  bundledConnectors: readonly string[];
  /** Each bundled connector with where the account stands on it; null where it can be connected. */
  bundledConnectorStates: readonly BundledConnector[];
  entry: DirectoryEntry;
}

export interface BundledConnector {
  id: string;
  name: string;
  state: string | null;
}

export interface PluginsPaneSections {
  skills?: DirectorySection | undefined;
  connectors?: DirectorySection | undefined;
  plugins?: DirectorySection | undefined;
}

export type PluginsKindGate = Partial<Record<DirectorySectionKey, boolean>>;

const NO_NAMES: readonly string[] = [];
const NO_CONNECTORS: readonly BundledConnector[] = [];
const PHRASED_PUBLISHER_PREFIXES = ['Made by', 'From', 'Yours', 'Managed'] as const;

function publisherFor(section: DirectorySectionKey, publisher: string | undefined): string | null {
  const value = publisher?.trim();
  if (!value) return null;
  if (
    section === 'skills' ||
    PHRASED_PUBLISHER_PREFIXES.some((prefix) => value.startsWith(prefix))
  ) {
    return value;
  }
  return `${PLUGINS_ROW_PUBLISHER_PREFIX} ${value}`;
}

/** What a row is and who made it, read as one phrase: Skill made by AGI. */
export function rowMeta(row: Pick<PluginsRow, 'kindLabel' | 'publisher'>): string {
  const { kindLabel, publisher } = row;
  if (!publisher) return kindLabel;
  const phrased = PHRASED_PUBLISHER_PREFIXES.some((prefix) => publisher.startsWith(prefix));
  return `${kindLabel} ${phrased ? inPhrase(publisher) : publisher}`;
}

function facetList(entry: DirectoryEntry, id: string): readonly string[] {
  return entry.facets?.[id] ?? NO_NAMES;
}

/** `locked`: the whole connector section is closed to this account, so nothing in it can be turned on. */
function connectorRow(entry: DirectoryEntry, locked: boolean): PluginsRow {
  const mode = entry.connectableMode;
  const comingSoon = mode === 'coming-soon';
  const error = entry.error ?? null;
  const base = {
    key: `connectors:${entry.id}`,
    section: 'connectors' as const,
    id: entry.id,
    name: entry.name,
    kindLabel: PLUGINS_KIND_LABELS.connectors,
    publisher: publisherFor('connectors', entry.publisher),
    description: entry.description,
    bundledSkills: NO_NAMES,
    bundledConnectors: NO_NAMES,
    bundledConnectorStates: NO_CONNECTORS,
    entry,
  };
  if (entry.installed === true && error !== null) {
    const expired = error === CONNECTOR_REAUTHORIZATION_COPY;
    return {
      ...base,
      group: 'attention',
      unavailable: false,
      statusChip:
        error === CONNECTOR_NOT_RESPONDING_COPY
          ? PLUGINS_NOT_RESPONDING_LABEL
          : expired
            ? PLUGINS_SIGN_IN_EXPIRED_LABEL
            : null,
      // A connection held while the section is closed, or the connector is not
      // available yet, cannot be reconnected: the detail view withholds it, so the
      // row offers nothing it would refuse.
      action:
        locked || comingSoon
          ? { type: 'none' }
          : { type: 'reconnect', label: PLUGINS_RECONNECT_LABEL },
      error: expired || error === CONNECTOR_NOT_RESPONDING_COPY ? null : error,
    };
  }
  if (entry.installed === true) {
    return {
      ...base,
      group: 'active',
      unavailable: false,
      statusChip: null,
      action: { type: 'none' },
      error: null,
    };
  }
  const inactive = { ...base, group: 'inactive' as const, statusChip: null, error };
  if (comingSoon || locked) {
    return {
      ...inactive,
      unavailable: true,
      action: {
        type: 'status',
        label: comingSoon ? PLUGINS_COMING_SOON_LABEL : PLUGINS_NOT_IN_PLAN_LABEL,
      },
    };
  }
  if (mode === 'desktop-and-cli') {
    return {
      ...inactive,
      unavailable: false,
      action: { type: 'status', label: PLUGINS_DESKTOP_AND_CLI_LABEL },
    };
  }
  if (mode === 'needs-setup') {
    return {
      ...inactive,
      unavailable: false,
      action: { type: 'status', label: PLUGINS_NEEDS_SETUP_LABEL },
    };
  }
  if (mode === 'unavailable') {
    return {
      ...inactive,
      unavailable: true,
      action: { type: 'status', label: PLUGINS_UNAVAILABLE_LABEL },
    };
  }
  const label =
    entry.setupPending === true
      ? PLUGINS_FINISH_SETUP_LABEL
      : mode === 'api-key-form'
        ? PLUGINS_API_KEY_LABEL
        : PLUGINS_CONNECT_LABEL;
  return { ...inactive, unavailable: false, action: { type: 'connect', label } };
}

function skillRow(
  entry: DirectoryEntry,
  manage: ReadonlyMap<string, DirectoryManageRow>,
): PluginsRow {
  const installed = entry.installed === true;
  const managed = manage.get(entry.id);
  const switchable = managed?.enabled !== undefined || managed?.groupId === SKILL_GROUP_AGI;
  const unavailable = entry.installable === false;
  return {
    key: `skills:${entry.id}`,
    section: 'skills',
    id: entry.id,
    name: entry.name,
    kindLabel: PLUGINS_KIND_LABELS.skills,
    publisher: publisherFor('skills', entry.publisher),
    description: entry.description,
    group: installed ? 'active' : 'inactive',
    unavailable,
    statusChip: null,
    action: unavailable
      ? { type: 'status', label: entry.statusLabel ?? PLUGINS_COMING_SOON_LABEL }
      : switchable
        ? { type: 'switch', checked: installed, locked: false }
        : { type: 'none' },
    error: entry.error ?? null,
    bundledSkills: NO_NAMES,
    bundledConnectors: NO_NAMES,
    bundledConnectorStates: NO_CONNECTORS,
    entry,
  };
}

/** A connector row's state as one word or two, for a plugin that bundles it; null when it can be connected. */
function connectorStateOf(row: PluginsRow): string | null {
  if (row.group === 'attention') return row.statusChip ?? PLUGINS_RECONNECT_LABEL;
  if (row.group === 'active') return PLUGINS_DIRECTORY_CONNECTED_LABEL;
  return row.action.type === 'status' ? row.action.label : null;
}

/**
 * Each connector a plugin bundles with its own state, so one connector that
 * cannot be connected here does not read as the state of the whole plugin. A
 * connector the list does not hold reads Coming soon only when it is not released.
 */
function bundledConnectorStates(
  ids: readonly string[],
  connectors: ReadonlyMap<string, PluginsRow>,
): readonly BundledConnector[] {
  if (ids.length === 0) return NO_CONNECTORS;
  return ids.map((id) => {
    const row = connectors.get(id.toLowerCase());
    if (row) return { id, name: row.name, state: connectorStateOf(row) };
    return { id, name: id, state: connectorReleased(id) ? null : PLUGINS_COMING_SOON_LABEL };
  });
}

function pluginRow(
  entry: DirectoryEntry,
  manage: ReadonlyMap<string, DirectoryManageRow>,
  maturityLabel: string | null,
  connectors: ReadonlyMap<string, PluginsRow>,
): PluginsRow {
  const installed = entry.installed === true;
  const enabled = installed ? (manage.get(entry.id)?.enabled ?? true) : false;
  const bundledSkills = facetList(entry, PLUGIN_BUNDLED_SKILLS_FACET);
  const bundledConnectors = facetList(entry, PLUGIN_BUNDLED_CONNECTORS_FACET);
  const unavailable = !installed && entry.installable === false;
  return {
    key: `plugins:${entry.id}`,
    section: 'plugins',
    id: entry.id,
    name: entry.name,
    kindLabel: maturityLabel
      ? `${PLUGINS_KIND_LABELS.plugins} (${maturityLabel})`
      : PLUGINS_KIND_LABELS.plugins,
    publisher: publisherFor('plugins', entry.publisher),
    description: entry.description,
    group: installed && enabled ? 'active' : 'inactive',
    unavailable,
    statusChip: null,
    action: installed
      ? { type: 'switch', checked: enabled, locked: entry.statusLabel === PLUGIN_STATE_REQUIRED }
      : unavailable
        ? { type: 'status', label: entry.statusLabel ?? PLUGINS_UNAVAILABLE_LABEL }
        : { type: 'add', label: PLUGINS_ADD_PLUGIN_LABEL },
    error: entry.error ?? null,
    bundledSkills,
    bundledConnectors,
    bundledConnectorStates: bundledConnectorStates(bundledConnectors, connectors),
    entry,
  };
}

function manageById(
  section: DirectorySection | undefined,
): ReadonlyMap<string, DirectoryManageRow> {
  return new Map((section?.manage?.rows ?? []).map((row) => [row.id, row]));
}

/**
 * Every connector, skill and plugin the account has or can turn on, as one
 * list of rows. Which group a row sits in comes from account state the
 * adapter already holds: a connection the server reports as expired, an
 * install, a switch, never from how a catalogue page happened to be sliced.
 */
export function buildPluginsRows(
  sections: PluginsPaneSections,
  options: { gated?: PluginsKindGate; pluginMaturityLabel?: string | null } = {},
): PluginsRow[] {
  const gated = options.gated ?? {};
  const rows: PluginsRow[] = [];
  const locked = gated.connectors === true || sections.connectors?.locked !== undefined;
  const connectorRows = (sections.connectors?.entries ?? []).map((entry) =>
    connectorRow(entry, locked),
  );
  if (gated.connectors !== true) rows.push(...connectorRows);
  const connectorsById = new Map(connectorRows.map((row) => [row.id.toLowerCase(), row]));
  if (gated.skills !== true) {
    const manage = manageById(sections.skills);
    for (const entry of sections.skills?.entries ?? []) rows.push(skillRow(entry, manage));
  }
  if (gated.plugins !== true) {
    const manage = manageById(sections.plugins);
    for (const entry of sections.plugins?.entries ?? []) {
      rows.push(pluginRow(entry, manage, options.pluginMaturityLabel ?? null, connectorsById));
    }
  }
  return rows;
}

/** What the Plugins list and the Browse plugins search both read, so they find the same rows. */
export function matchesPluginsQuery(row: PluginsRow, needle: string): boolean {
  if (needle === '') return true;
  return [
    row.name,
    row.id,
    row.publisher ?? '',
    row.description,
    row.entry.searchText ?? '',
    row.kindLabel,
  ]
    .join(' ')
    .toLowerCase()
    .includes(needle);
}

/**
 * Rows a filter keeps: All keeps everything, a kind keeps only that kind. A
 * plugin that bundles connectors or skills is listed under All, and says what
 * it holds in its own row.
 */
export function filterPluginsRows(
  rows: readonly PluginsRow[],
  filter: PluginsFilter,
  query: string,
): PluginsRow[] {
  const needle = query.trim().toLowerCase();
  return rows.filter(
    (row) => (filter === 'all' || row.section === filter) && matchesPluginsQuery(row, needle),
  );
}

function rank(entry: DirectoryEntry): number {
  return entry.popularRank ?? Number.MAX_SAFE_INTEGER;
}

/** What can be turned on now comes first, then what needs something else, then what is not available. */
function availability(row: PluginsRow): number {
  if (row.unavailable) return 2;
  return row.action.type === 'status' ? 1 : 0;
}

function compareRows(left: PluginsRow, right: PluginsRow): number {
  const byAvailability = availability(left) - availability(right);
  if (byAvailability !== 0) return byAvailability;
  const byRank = rank(left.entry) - rank(right.entry);
  return byRank !== 0 ? byRank : left.name.localeCompare(right.name);
}

export interface PluginsRowGroups {
  attention: PluginsRow[];
  active: PluginsRow[];
  inactive: PluginsRow[];
}

export function groupPluginsRows(rows: readonly PluginsRow[]): PluginsRowGroups {
  const groups: PluginsRowGroups = { attention: [], active: [], inactive: [] };
  for (const row of rows) groups[row.group].push(row);
  groups.attention.sort((left, right) => left.name.localeCompare(right.name));
  groups.active.sort((left, right) => left.name.localeCompare(right.name));
  groups.inactive.sort(compareRows);
  return groups;
}

export function needsAttentionCount(sections: PluginsPaneSections): number {
  return buildPluginsRows(sections).filter((row) => row.group === 'attention').length;
}
