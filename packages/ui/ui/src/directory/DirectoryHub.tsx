'use client';

import { BookOpen, Puzzle } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { cn } from '../cn';
import { SearchInput } from '../primitives/SearchInput';
import { SegmentedControl } from '../primitives/SegmentedControl';
import { Spinner } from '../primitives/Spinner';
import { Switch } from '../primitives/Switch';
import {
  CUSTOM_BADGE,
  DIRECTORY_HUB_FILTERS,
  DIRECTORY_HUB_FILTER_GROUP_LABEL,
  DIRECTORY_HUB_FILTER_LABELS,
  DIRECTORY_HUB_KIND_LABELS,
  DIRECTORY_HUB_PACKS_HEADING,
  DIRECTORY_HUB_PREVIEW_LIMIT,
  DIRECTORY_HUB_SEARCH_PLACEHOLDER,
  DIRECTORY_HUB_SHOW_ALL_LABEL,
  DIRECTORY_HUB_SHOW_LESS_LABEL,
  DIRECTORY_HUB_TITLE,
  DIRECTORY_HUB_YOURS_EMPTY,
  DIRECTORY_HUB_YOURS_HEADING,
  DIRECTORY_HUB_YOURS_NO_MATCH,
  DIRECTORY_LOADING_LABEL,
  DIRECTORY_MANAGE_META_SEPARATOR,
  DIRECTORY_MANAGE_ROW_ACTION_PREFIX,
  DIRECTORY_MANAGE_ROW_TOGGLE_PREFIX,
  DIRECTORY_MANAGE_SLASH_PREFIX,
  DIRECTORY_RETRY_LABEL,
  DIRECTORY_SECTION_LABELS,
  type DirectoryHubFilter,
} from './constants';
import { EntryIcon } from './DirectoryGrid';
import { DirectoryAddMenu } from './DirectoryManageView';
import { DirectoryPanel } from './DirectoryPanel';
import { DIRECTORY_FOCUS_RING, ENTRY_ICON_SHAPE } from './styles';
import { useDirectoryAddActions, useGuardedDirectoryAction } from './useDirectoryActions';
import type {
  DirectoryAdapter,
  DirectoryEntry,
  DirectoryManageAction,
  DirectoryQuery,
  DirectorySection,
  DirectorySectionKey,
} from './types';

const NO_ACTIONS: readonly DirectoryManageAction[] = [];
const ROW_ICON_SIZE = 'size-8 shrink-0';

export interface DirectoryHubProps {
  adapter: DirectoryAdapter;
  filter: DirectoryHubFilter;
  onFilterChange: (filter: DirectoryHubFilter) => void;
  /** Replaces one kind's content with a notice the surface owns, such as a plan limit. */
  sectionOverrides?: Partial<Record<DirectorySectionKey, ReactNode>>;
  /** Drawn in one kind's own action row, such as an Upgrade button. */
  sectionHeaderActions?: Partial<Record<DirectorySectionKey, ReactNode>>;
  /** Ways to add a connector that the host owns, such as a custom connector form. */
  connectorAddActions?: readonly DirectoryManageAction[];
  /** Maturity of plugin packs, shown beside their browse heading. */
  packsMaturityLabel?: string;
}

interface HubRow {
  key: string;
  section: DirectorySectionKey;
  id: string;
  name: string;
  slashName: boolean;
  meta: string;
  icon: ReactNode;
  enabled?: boolean;
  status?: string;
}

interface OpenRow {
  section: DirectorySectionKey;
  id: string;
}

function defaultQuery(section: DirectorySection | undefined): DirectoryQuery {
  return {
    search: '',
    sourceId: null,
    selection: {},
    sort: section?.sortOptions?.[0] ?? 'name',
    toggles: section?.toggleDefaults ?? {},
  };
}

function metaLine(kind: string, publisher: string | undefined): string {
  return publisher ? `${kind} ${DIRECTORY_MANAGE_META_SEPARATOR} ${publisher}` : kind;
}

function KindIcon({ section }: { section: DirectorySectionKey }) {
  const Icon = section === 'skills' ? BookOpen : Puzzle;
  return (
    <span
      aria-hidden
      className={cn(ROW_ICON_SIZE, ENTRY_ICON_SHAPE, 'inline-flex items-center justify-center')}
    >
      <Icon className="size-4" />
    </span>
  );
}

function connectorRows(entries: readonly DirectoryEntry[]): HubRow[] {
  return entries
    .filter((entry) => entry.installed === true || entry.badges?.includes(CUSTOM_BADGE) === true)
    .map((entry) => {
      const custom = entry.badges?.includes(CUSTOM_BADGE) === true;
      const status = entry.error ?? entry.statusLabel;
      return {
        key: `connectors:${entry.id}`,
        section: 'connectors',
        id: entry.id,
        name: entry.name,
        slashName: false,
        meta: metaLine(
          custom ? DIRECTORY_HUB_KIND_LABELS.customConnector : DIRECTORY_HUB_KIND_LABELS.connector,
          entry.publisher,
        ),
        icon: <EntryIcon entry={entry} compact />,
        ...(status ? { status } : {}),
      };
    });
}

function rowLabel(row: HubRow): string {
  return row.slashName ? `${DIRECTORY_MANAGE_SLASH_PREFIX}${row.name}` : row.name;
}

/**
 * One place for everything a person adds: connectors, skills and plugin packs,
 * filtered by kind. It owns the heading, search, kind filter and Add menu, and
 * hands each kind's list and every detail to the section panel, so a kind looks
 * and behaves the same here as it does on its own.
 */
export function DirectoryHub({
  adapter,
  filter,
  onFilterChange,
  sectionOverrides = {},
  sectionHeaderActions = {},
  connectorAddActions = NO_ACTIONS,
  packsMaturityLabel,
}: DirectoryHubProps) {
  const [query, setQuery] = useState('');
  const [openRow, setOpenRow] = useState<OpenRow | null>(null);
  const [panelDetailOpen, setPanelDetailOpen] = useState(false);
  const [showAllYours, setShowAllYours] = useState(false);
  const [touchedSkills, setTouchedSkills] = useState<ReadonlySet<string>>(() => new Set());
  const yoursHeadingId = useId();
  const packsHeadingId = useId();
  const guarded = useGuardedDirectoryAction();

  const offers = (section: DirectorySectionKey) =>
    adapter.sections.includes(section) && sectionOverrides[section] === undefined;
  const offersConnectors = offers('connectors');
  const offersSkills = offers('skills');
  const offersPlugins = offers('plugins');

  const skillAdd = useDirectoryAddActions({ adapter, section: 'skills' });
  const pluginAdd = useDirectoryAddActions({ adapter, section: 'plugins' });
  const menuGroups = [
    {
      id: 'connectors',
      label: DIRECTORY_SECTION_LABELS.connectors,
      actions: offersConnectors ? connectorAddActions : NO_ACTIONS,
    },
    {
      id: 'skills',
      label: DIRECTORY_SECTION_LABELS.skills,
      actions: offersSkills ? skillAdd.actions : NO_ACTIONS,
    },
    {
      id: 'plugins',
      label: DIRECTORY_SECTION_LABELS.plugins,
      actions: offersPlugins ? pluginAdd.actions : NO_ACTIONS,
    },
  ].filter((group) => filter === 'all' || group.id === filter);

  const filters = DIRECTORY_HUB_FILTERS.filter(
    (option) => option === 'all' || adapter.sections.includes(option),
  );

  const adapterRef = useRef(adapter);
  adapterRef.current = adapter;
  useEffect(() => {
    if (filter !== 'all') return;
    const current = adapterRef.current;
    if (offersSkills) void current.loadSection?.('skills');
    if (!offersConnectors) return;
    if (current.connectors?.remote && current.queryEntries) {
      void current.queryEntries('connectors', defaultQuery(current.connectors));
    } else {
      void current.loadSection?.('connectors');
    }
  }, [filter, offersConnectors, offersSkills]);

  /*
   * A detail belongs to the kind it was opened from. Reset during render, not
   * in an effect: the newly shown kind's panel reports its own open entry from
   * its mount effect, which runs before an effect here would and would be
   * overwritten by it.
   */
  const [shownFilter, setShownFilter] = useState(filter);
  if (shownFilter !== filter) {
    setShownFilter(filter);
    setOpenRow(null);
    setPanelDetailOpen(false);
  }

  const connectorsData = adapter.connectors;
  const skillRows = adapter.skills?.manage?.rows;
  const packRows = adapter.plugins?.manage?.rows;
  const rows = useMemo<HubRow[]>(() => {
    const connectors = offersConnectors ? connectorRows(connectorsData?.entries ?? []) : [];
    const skills: HubRow[] = offersSkills
      ? (skillRows ?? [])
          .filter((row) => row.enabled !== false || touchedSkills.has(row.id))
          .map((row) => ({
            key: `skills:${row.id}`,
            section: 'skills',
            id: row.id,
            name: row.name,
            slashName: row.slashName === true,
            meta: metaLine(DIRECTORY_HUB_KIND_LABELS.skill, row.author),
            icon: <KindIcon section="skills" />,
            ...(row.enabled !== undefined ? { enabled: row.enabled } : {}),
          }))
      : [];
    const packs: HubRow[] = offersPlugins
      ? (packRows ?? []).map((row) => ({
          key: `plugins:${row.id}`,
          section: 'plugins',
          id: row.id,
          name: row.name,
          slashName: row.slashName === true,
          meta: metaLine(DIRECTORY_HUB_KIND_LABELS.plugin, row.author),
          icon: <KindIcon section="plugins" />,
          ...(row.enabled !== undefined ? { enabled: row.enabled } : {}),
        }))
      : [];
    return [...connectors, ...skills, ...packs];
  }, [
    offersConnectors,
    offersSkills,
    offersPlugins,
    connectorsData,
    skillRows,
    packRows,
    touchedSkills,
  ]);

  const needle = query.trim().toLowerCase();
  const matching = needle
    ? rows.filter(
        (row) => row.name.toLowerCase().includes(needle) || row.meta.toLowerCase().includes(needle),
      )
    : rows;
  const shownRows =
    showAllYours || needle ? matching : matching.slice(0, DIRECTORY_HUB_PREVIEW_LIMIT);
  const yoursLoading =
    rows.length === 0 &&
    ((offersConnectors && connectorsData?.loading === true) ||
      (offersSkills && adapter.skills?.manage?.loading === true) ||
      (offersPlugins && adapter.plugins?.manage?.loading === true));
  // The packs list below reports its own load failure, so only these two show here.
  const loadErrors = [
    offersConnectors && connectorsData?.error
      ? { key: 'connectors', message: connectorsData.error, retry: connectorsData.retry }
      : null,
    offersSkills && adapter.skills?.manage?.error
      ? {
          key: 'skills',
          message: adapter.skills.manage.error,
          retry: adapter.skills.manage.retry,
        }
      : null,
  ].filter((item) => item !== null);

  const setRowEnabled = (row: HubRow, enabled: boolean) => {
    if (row.section === 'skills') {
      const setSkillEnabled = adapter.setSkillEnabled;
      if (!setSkillEnabled) return;
      setTouchedSkills((previous) => new Set(previous).add(row.id));
      void guarded.runGuarded(row.id, () => setSkillEnabled(row.id, enabled));
      return;
    }
    const setPluginEnabled = adapter.setPluginEnabled;
    if (!setPluginEnabled) return;
    void guarded.runGuarded(row.id, () => setPluginEnabled(row.id, enabled));
  };

  const canSwitch = (row: HubRow) =>
    row.enabled !== undefined &&
    (row.section === 'skills'
      ? adapter.setSkillEnabled !== undefined
      : adapter.setPluginEnabled !== undefined);

  const trackDetail = (entryId: string | null) => setPanelDetailOpen(entryId !== null);

  if (openRow) {
    return (
      <DirectoryPanel
        key={`${openRow.section}:${openRow.id}`}
        section={openRow.section}
        adapter={adapter}
        openEntryId={openRow.id}
        onOpenEntryChange={(entryId) => {
          if (entryId === null) setOpenRow(null);
        }}
        headerActions={sectionHeaderActions[openRow.section]}
      />
    );
  }

  function renderKind(section: Exclude<DirectorySectionKey, 'plugins'>) {
    return (
      sectionOverrides[section] ?? (
        <DirectoryPanel
          section={section}
          adapter={adapter}
          onOpenEntryChange={trackDetail}
          headerActions={sectionHeaderActions[section]}
          embedded={{ query }}
        />
      )
    );
  }

  function renderYours() {
    return (
      <section aria-labelledby={yoursHeadingId} className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <h3 id={yoursHeadingId} className="text-sm font-semibold text-foreground">
            {DIRECTORY_HUB_YOURS_HEADING}
          </h3>
          {!needle && matching.length > DIRECTORY_HUB_PREVIEW_LIMIT ? (
            <button
              type="button"
              aria-expanded={showAllYours}
              onClick={() => setShowAllYours((current) => !current)}
              className={cn(
                'inline-flex min-h-8 items-center rounded-md px-2 text-sm font-medium text-muted-foreground hover:text-foreground pointer-coarse:min-h-11',
                DIRECTORY_FOCUS_RING,
              )}
            >
              {showAllYours
                ? DIRECTORY_HUB_SHOW_LESS_LABEL
                : `${DIRECTORY_HUB_SHOW_ALL_LABEL} (${matching.length.toLocaleString()})`}
            </button>
          ) : null}
        </div>
        {guarded.actionError ? (
          <p
            role="alert"
            className="rounded-lg border border-border bg-muted px-3 py-2 text-sm text-danger"
          >
            {guarded.actionError}
          </p>
        ) : null}
        {guarded.actionNotice ? (
          <p
            role="status"
            className="rounded-lg border border-border bg-muted px-3 py-2 text-sm text-foreground"
          >
            {guarded.actionNotice}
          </p>
        ) : null}
        {loadErrors.map((item) => (
          <div
            key={item.key}
            className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-danger"
          >
            <p role="alert">{item.message}</p>
            {item.retry ? (
              <button
                type="button"
                onClick={() => void item.retry?.()}
                className={cn(
                  'shrink-0 text-sm font-medium text-foreground underline-offset-2 hover:underline',
                  DIRECTORY_FOCUS_RING,
                )}
              >
                {DIRECTORY_RETRY_LABEL}
              </button>
            ) : null}
          </div>
        ))}
        {yoursLoading ? (
          <div className="flex justify-center py-8">
            <Spinner aria-label={DIRECTORY_LOADING_LABEL} />
          </div>
        ) : shownRows.length === 0 ? (
          <p className="rounded-xl border border-border bg-card px-6 py-8 text-center text-sm text-muted-foreground">
            {rows.length === 0 ? DIRECTORY_HUB_YOURS_EMPTY : DIRECTORY_HUB_YOURS_NO_MATCH}
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {shownRows.map((row) => (
              <li key={row.key} className="flex items-center gap-3 px-3 py-2.5">
                {row.icon}
                <button
                  type="button"
                  onClick={() => setOpenRow({ section: row.section, id: row.id })}
                  aria-label={`${DIRECTORY_MANAGE_ROW_ACTION_PREFIX} ${rowLabel(row)}`}
                  className={cn(
                    'flex min-w-0 flex-1 flex-col rounded-sm text-start pointer-coarse:min-h-11',
                    DIRECTORY_FOCUS_RING,
                  )}
                >
                  <span
                    className={cn(
                      'truncate text-sm font-medium text-foreground',
                      row.slashName && 'font-mono',
                    )}
                  >
                    {rowLabel(row)}
                  </span>
                  <span className="truncate text-sm text-muted-foreground">{row.meta}</span>
                </button>
                {row.status ? (
                  <span className="shrink-0 text-sm text-muted-foreground">{row.status}</span>
                ) : null}
                {canSwitch(row) ? (
                  <Switch
                    checked={row.enabled === true}
                    disabled={guarded.busyId === row.id}
                    onCheckedChange={(checked) => setRowEnabled(row, checked)}
                    aria-label={`${DIRECTORY_MANAGE_ROW_TOGGLE_PREFIX} ${rowLabel(row)}`}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  function renderPacks() {
    if (sectionOverrides.plugins !== undefined) return sectionOverrides.plugins;
    if (!adapter.sections.includes('plugins')) return null;
    return (
      <section aria-labelledby={packsHeadingId} className="flex flex-col gap-3">
        {panelDetailOpen ? null : (
          <div className="flex items-center gap-2">
            <h3 id={packsHeadingId} className="text-sm font-semibold text-foreground">
              {DIRECTORY_HUB_PACKS_HEADING}
            </h3>
            {packsMaturityLabel ? (
              <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-sm font-semibold text-accent-foreground">
                {packsMaturityLabel}
              </span>
            ) : null}
          </div>
        )}
        <DirectoryPanel
          section="plugins"
          adapter={adapter}
          onOpenEntryChange={trackDetail}
          headerActions={sectionHeaderActions.plugins}
          embedded={{ query, catalogOnly: true }}
        />
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {guarded.confirmDialog}
      {offersSkills ? skillAdd.dialogs : null}
      {offersPlugins ? pluginAdd.dialogs : null}
      {panelDetailOpen ? null : (
        <>
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-h4 text-foreground">{DIRECTORY_HUB_TITLE}</h2>
            <DirectoryAddMenu groups={menuGroups} />
          </div>
          <SearchInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={DIRECTORY_HUB_SEARCH_PLACEHOLDER}
            aria-label={DIRECTORY_HUB_SEARCH_PLACEHOLDER}
          />
          {filters.length > 1 ? (
            <SegmentedControl
              aria-label={DIRECTORY_HUB_FILTER_GROUP_LABEL}
              options={filters.map((option) => ({
                value: option,
                label: DIRECTORY_HUB_FILTER_LABELS[option],
              }))}
              value={filter}
              onValueChange={onFilterChange}
            />
          ) : null}
        </>
      )}
      {filter === 'connectors' ? renderKind('connectors') : null}
      {filter === 'skills' ? renderKind('skills') : null}
      {filter === 'all' ? (
        <>
          {panelDetailOpen ? null : renderYours()}
          {renderPacks()}
        </>
      ) : null}
    </div>
  );
}
