'use client';

import { ArrowLeft } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { DirectoryPanel } from '@agiworkforce/ui';
import { MarkdownContent } from '@agiworkforce/unified-chat';
import type { DirectoryAdapter, DirectorySection, DirectorySectionKey } from '@agiworkforce/ui';
import type { PluginsFilter } from '@/features/settings/lib/web-settings-sections';
import type { PluginsRoute } from '../lib/plugins-pane-route';
import {
  PLUGINS_DIRECTORY_BACK_LABEL,
  PLUGINS_DIRECTORY_TITLE,
  PLUGINS_ENTRY_BACK_LABEL,
} from '../plugins-pane-copy';
import { PluginsDirectoryOverview } from './PluginsDirectoryOverview';
import { PluginsFilterControl } from './PluginsFilterControl';

type Gates = Partial<Record<DirectorySectionKey, ReactNode>>;

function withoutManage(section: DirectorySection | undefined): DirectorySection | undefined {
  if (!section) return section;
  const next = { ...section };
  delete next.manage;
  return next;
}

/**
 * The directory shows each kind's catalogue, not the list of what the account
 * has, so the sections it hands the panel carry no manage view. The route, not
 * the adapter's address-bar reader, says which entry is open.
 */
export function browseAdapterFor(adapter: DirectoryAdapter): DirectoryAdapter {
  const skills = withoutManage(adapter.skills);
  const plugins = withoutManage(adapter.plugins);
  return {
    ...adapter,
    openEntry: null,
    renderMarkdown: (content) => <MarkdownContent content={content} />,
    ...(skills ? { skills } : {}),
    ...(plugins ? { plugins } : {}),
  };
}

export function PluginsDirectory({
  adapter,
  route,
  gates,
  headerActions,
  onBack,
  onFilterChange,
  onOpenEntry,
  onShowAll,
  onShowYours,
  onEntryChange,
}: {
  adapter: DirectoryAdapter;
  route: PluginsRoute;
  gates: Gates;
  headerActions: ReactNode;
  onBack: () => void;
  onFilterChange: (filter: PluginsFilter) => void;
  onOpenEntry: (section: DirectorySectionKey, id: string) => void;
  onShowAll: (section: DirectorySectionKey) => void;
  onShowYours: () => void;
  onEntryChange: (section: DirectorySectionKey, id: string | null) => void;
}) {
  const [query, setQuery] = useState('');
  const browseAdapter = useMemo(() => browseAdapterFor(adapter), [adapter]);
  const gated = useMemo(
    () => ({
      skills: gates.skills !== undefined,
      connectors: gates.connectors !== undefined,
      plugins: gates.plugins !== undefined,
    }),
    [gates],
  );
  const panel = route.panel;
  const panelGate = panel ? gates[panel] : undefined;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={panel && route.entryId !== null ? () => onEntryChange(panel, null) : onBack}
            aria-label={
              route.entryId === null ? PLUGINS_DIRECTORY_BACK_LABEL : PLUGINS_ENTRY_BACK_LABEL
            }
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
          >
            <ArrowLeft aria-hidden className="size-4" />
          </button>
          <h2 className="truncate text-h4 text-foreground">{PLUGINS_DIRECTORY_TITLE}</h2>
        </div>
        {headerActions}
      </div>
      {route.entryId === null ? (
        <PluginsFilterControl
          value={route.filter}
          onChange={onFilterChange}
          none={route.filter === 'all' && panel !== null}
        />
      ) : null}
      {panel === null ? (
        <PluginsDirectoryOverview
          adapter={adapter}
          query={query}
          onQueryChange={setQuery}
          gated={gated}
          onOpenEntry={onOpenEntry}
          onShowAll={onShowAll}
          onShowYours={onShowYours}
        />
      ) : panelGate !== undefined ? (
        panelGate
      ) : (
        <DirectoryPanel
          key={panel}
          section={panel}
          adapter={browseAdapter}
          openEntryId={route.entryId}
          hostShowsBack
          onOpenEntryChange={(entryId) => onEntryChange(panel, entryId)}
        />
      )}
    </div>
  );
}
