'use client';

import { useMemo } from 'react';
import { Button, SearchInput, Spinner } from '@agiworkforce/ui';
import type { DirectoryAdapter, DirectorySectionKey } from '@agiworkforce/ui';
import { usePluginsSections } from '../hooks/usePluginsSections';
import { buildPluginsRows, matchesPluginsQuery, type PluginsRow } from '../lib/plugins-pane-model';
import {
  PLUGINS_DIRECTORY_ADDED_LABEL,
  PLUGINS_DIRECTORY_CONNECTED_LABEL,
  PLUGINS_DIRECTORY_EMPTY_COPY,
  PLUGINS_DIRECTORY_KIND_HEADINGS,
  PLUGINS_DIRECTORY_NEW_HEADING,
  PLUGINS_DIRECTORY_POPULAR_HEADING,
  PLUGINS_DIRECTORY_SEARCH_LABEL,
  PLUGINS_DIRECTORY_SHOW_ALL_LABEL,
  PLUGINS_DIRECTORY_YOURS_HEADING,
  PLUGINS_KIND_FAILED_COPY,
  PLUGINS_LOADING_LABEL,
  PLUGINS_META_SEPARATOR,
  PLUGINS_NO_MATCH_COPY,
} from '../plugins-pane-copy';
import { PluginEntryIcon } from './PluginEntryIcon';

const SECTION_LIMIT = 6;
const YOURS_LIMIT = 4;
const POPULAR_PER_KIND = 3;
const KIND_ORDER: readonly DirectorySectionKey[] = ['plugins', 'connectors', 'skills'];

function DirectoryTile({ row, onOpen }: { row: PluginsRow; onOpen: (row: PluginsRow) => void }) {
  const added = row.entry.installed === true;
  const state = added
    ? row.section === 'connectors'
      ? PLUGINS_DIRECTORY_CONNECTED_LABEL
      : PLUGINS_DIRECTORY_ADDED_LABEL
    : row.action.type === 'status'
      ? row.action.label
      : null;
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(row)}
        data-testid="plugins-directory-tile"
        className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
      >
        <PluginEntryIcon section={row.section} entry={row.entry} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">{row.name}</span>
          <span className="block truncate text-sm text-muted-foreground">
            {row.description ||
              [row.kindLabel, row.publisher].filter(Boolean).join(PLUGINS_META_SEPARATOR)}
          </span>
        </span>
        {state ? <span className="shrink-0 text-sm text-muted-foreground">{state}</span> : null}
      </button>
    </li>
  );
}

function TileGrid({
  rows,
  onOpen,
}: {
  rows: readonly PluginsRow[];
  onOpen: (row: PluginsRow) => void;
}) {
  return (
    <ul className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
      {rows.map((row) => (
        <DirectoryTile key={row.key} row={row} onOpen={onOpen} />
      ))}
    </ul>
  );
}

function Block({
  heading,
  rows,
  onOpen,
  onShowAll,
}: {
  heading: string;
  rows: readonly PluginsRow[];
  onOpen: (row: PluginsRow) => void;
  onShowAll?: () => void;
}) {
  if (rows.length === 0) return null;
  return (
    <section aria-label={heading} className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-muted-foreground">{heading}</h3>
        {onShowAll ? (
          <Button type="button" variant="ghost" size="sm" onClick={onShowAll}>
            {PLUGINS_DIRECTORY_SHOW_ALL_LABEL}
          </Button>
        ) : null}
      </div>
      <TileGrid rows={rows} onOpen={onOpen} />
    </section>
  );
}

function sortedByRank(rows: readonly PluginsRow[]): PluginsRow[] {
  return [...rows].sort(
    (left, right) => (left.entry.popularRank ?? 0) - (right.entry.popularRank ?? 0),
  );
}

export function PluginsDirectoryOverview({
  adapter,
  query,
  onQueryChange,
  gated,
  onOpenEntry,
  onShowAll,
  onShowYours,
}: {
  adapter: DirectoryAdapter;
  query: string;
  onQueryChange: (query: string) => void;
  gated: Partial<Record<DirectorySectionKey, boolean>>;
  onOpenEntry: (section: DirectorySectionKey, id: string) => void;
  onShowAll: (section: DirectorySectionKey) => void;
  onShowYours: () => void;
}) {
  usePluginsSections(adapter, gated);
  const rows = useMemo(
    () =>
      buildPluginsRows(
        { skills: adapter.skills, connectors: adapter.connectors, plugins: adapter.plugins },
        { gated },
      ),
    [adapter.skills, adapter.connectors, adapter.plugins, gated],
  );
  const open = (row: PluginsRow) => onOpenEntry(row.section, row.id);
  const needle = query.trim().toLowerCase();

  const sections = useMemo(() => {
    const available = rows.filter((row) => !row.unavailable);
    const yours = rows.filter((row) => row.group !== 'inactive' || row.entry.installed === true);
    const popular = KIND_ORDER.flatMap((kind) =>
      sortedByRank(
        available.filter((row) => row.section === kind && row.entry.popularRank !== undefined),
      ).slice(0, POPULAR_PER_KIND),
    );
    const fresh = available.filter((row) => row.entry.isNew === true).slice(0, SECTION_LIMIT);
    const byKind = KIND_ORDER.map((kind) => ({
      kind,
      rows: available.filter((row) => row.section === kind).slice(0, SECTION_LIMIT),
    }));
    return { yours, popular, fresh, byKind };
  }, [rows]);

  const found = useMemo(
    () => (needle === '' ? [] : rows.filter((row) => matchesPluginsQuery(row, needle))),
    [rows, needle],
  );

  const loading =
    rows.length === 0 &&
    KIND_ORDER.some((kind) => gated[kind] !== true && adapter[kind]?.loading === true);
  const failures = KIND_ORDER.filter(
    (kind) => gated[kind] !== true && Boolean(adapter[kind]?.error),
  );

  return (
    <div className="flex flex-col gap-5">
      <SearchInput
        aria-label={PLUGINS_DIRECTORY_SEARCH_LABEL}
        placeholder={PLUGINS_DIRECTORY_SEARCH_LABEL}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
      />
      {failures.map((kind) => (
        <p key={kind} role="alert" className="text-sm text-danger">
          {adapter[kind]?.error ?? PLUGINS_KIND_FAILED_COPY[kind]}
        </p>
      ))}
      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner aria-label={PLUGINS_LOADING_LABEL} />
        </div>
      ) : needle !== '' ? (
        found.length > 0 ? (
          <TileGrid rows={found} onOpen={open} />
        ) : (
          <p role="status" className="py-8 text-sm text-muted-foreground">
            {PLUGINS_NO_MATCH_COPY}
          </p>
        )
      ) : rows.length === 0 && failures.length === 0 ? (
        <p role="status" className="py-8 text-sm text-muted-foreground">
          {PLUGINS_DIRECTORY_EMPTY_COPY}
        </p>
      ) : (
        <>
          <Block
            heading={PLUGINS_DIRECTORY_YOURS_HEADING}
            rows={sections.yours.slice(0, YOURS_LIMIT)}
            onOpen={open}
            onShowAll={sections.yours.length > YOURS_LIMIT ? onShowYours : undefined}
          />
          <Block
            heading={PLUGINS_DIRECTORY_POPULAR_HEADING}
            rows={sections.popular}
            onOpen={open}
          />
          <Block heading={PLUGINS_DIRECTORY_NEW_HEADING} rows={sections.fresh} onOpen={open} />
          {sections.byKind.map(({ kind, rows: kindRows }) => (
            <Block
              key={kind}
              heading={PLUGINS_DIRECTORY_KIND_HEADINGS[kind]}
              rows={kindRows}
              onOpen={open}
              onShowAll={() => onShowAll(kind)}
            />
          ))}
        </>
      )}
    </div>
  );
}
