'use client';

import { ChevronDown } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  AddMarketplaceDialog,
  CreatePluginDialog,
  Menu,
  MenuItem,
  UploadFileDialog,
  DIRECTORY_TRUST_COPY,
} from '@agiworkforce/ui';
import type { DirectoryAdapter, DirectorySectionKey } from '@agiworkforce/ui';
import { replaceSettingsHash, settingsHashNow } from '../routing';
import { scrollToTop } from '../lib/scroll-parent';
import { type PluginsFilter } from '@/features/settings/lib/web-settings-sections';
import { PANE_TITLE_CLASS } from '@shared/components/PaneTitle';
import {
  directoryRoute,
  panelRoute,
  hashForRoute,
  routeFromHash,
  yoursRoute,
  type PluginsRoute,
} from '../lib/plugins-pane-route';
import {
  PLUGINS_ADD_CREATE_PLUGIN,
  PLUGINS_ADD_CUSTOM_CONNECTOR,
  PLUGINS_ADD_MARKETPLACE,
  PLUGINS_ADD_MENU_LABEL,
  PLUGINS_ADD_UPLOAD_PLUGIN,
  PLUGINS_ADD_UPLOAD_SKILL,
  PLUGINS_BROWSE_LABEL,
  PLUGINS_PANE_INTRO,
  PLUGINS_PANE_TITLE,
  PLUGINS_UPLOAD_PLUGIN_ACCEPT,
  PLUGINS_UPLOAD_PLUGIN_FAILED,
  PLUGINS_UPLOAD_PLUGIN_INTRO,
  PLUGINS_UPLOAD_PLUGIN_TITLE,
  PLUGINS_UPLOAD_SKILL_ACCEPT,
  PLUGINS_UPLOAD_SKILL_FAILED,
  PLUGINS_UPLOAD_SKILL_INTRO,
} from '../plugins-pane-copy';
import { PluginsDirectory } from './PluginsDirectory';
import { PluginsList } from './PluginsList';

type Gates = Partial<Record<DirectorySectionKey, ReactNode>>;

interface AddEntry {
  id: string;
  label: string;
  onSelect: () => void;
}

export interface PluginsPaneProps {
  directoryAdapter: DirectoryAdapter;
  /** The kind the pane opens on when the address names none. */
  initialFilter: PluginsFilter;
  /** A kind the account may not use renders its notice in place of its rows. */
  gates: Gates;
  /** Present only when the account can add a custom connector today. */
  onAddCustomConnector?: () => void;
  /** What a kind's closed-section notice offers, such as Upgrade. */
  lockActions?: Gates;
}

/**
 * Skills and plugins each offer "Create with AGI". Side by side in one Add menu
 * the two read the same, so each names what it creates.
 */
const CREATE_WITH_AGI = 'Create with AGI';

function inAddMenu(label: string, kind: 'plugin' | 'skill'): string {
  return label === CREATE_WITH_AGI ? `Create a ${kind} with AGI` : label;
}

function addEntries(
  adapter: DirectoryAdapter,
  gates: Gates,
  actions: {
    onAddCustomConnector: (() => void) | undefined;
    openUploadPlugin: () => void;
    openCreatePlugin: () => void;
    openUploadSkill: () => void;
    openMarketplace: () => void;
  },
): AddEntry[] {
  const entries: AddEntry[] = [];
  if (gates.plugins === undefined && adapter.uploadPluginArchive) {
    entries.push({
      id: 'upload-plugin',
      label: PLUGINS_ADD_UPLOAD_PLUGIN,
      onSelect: actions.openUploadPlugin,
    });
  }
  if (gates.plugins === undefined && adapter.createPlugin) {
    entries.push({
      id: 'create-plugin',
      label: PLUGINS_ADD_CREATE_PLUGIN,
      onSelect: actions.openCreatePlugin,
    });
  }
  if (gates.plugins === undefined) {
    for (const action of adapter.plugins?.manage?.actions ?? []) {
      entries.push({
        id: `plugins-${action.id}`,
        label: inAddMenu(action.label, 'plugin'),
        onSelect: action.onSelect,
      });
    }
  }
  if (actions.onAddCustomConnector && gates.connectors === undefined) {
    entries.push({
      id: 'custom-connector',
      label: PLUGINS_ADD_CUSTOM_CONNECTOR,
      onSelect: actions.onAddCustomConnector,
    });
  }
  if (gates.skills === undefined) {
    for (const action of adapter.skills?.manage?.actions ?? []) {
      entries.push({
        id: `skills-${action.id}`,
        label: inAddMenu(action.label, 'skill'),
        onSelect: action.onSelect,
      });
    }
    if (adapter.uploadSkillFile) {
      entries.push({
        id: 'upload-skill',
        label: PLUGINS_ADD_UPLOAD_SKILL,
        onSelect: actions.openUploadSkill,
      });
    }
  }
  if (gates.plugins === undefined && adapter.addMarketplace) {
    entries.push({
      id: 'add-marketplace',
      label: PLUGINS_ADD_MARKETPLACE,
      onSelect: actions.openMarketplace,
    });
  }
  return entries;
}

const ADD_TRIGGER =
  'inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-border px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

export function PluginsPane({
  directoryAdapter,
  initialFilter,
  gates,
  onAddCustomConnector,
  lockActions,
}: PluginsPaneProps) {
  const [route, setRoute] = useState<PluginsRoute>(() =>
    typeof window === 'undefined'
      ? yoursRoute(initialFilter)
      : routeFromHash(settingsHashNow(), initialFilter),
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [uploadPluginOpen, setUploadPluginOpen] = useState(false);
  const [uploadSkillOpen, setUploadSkillOpen] = useState(false);
  const [createPluginOpen, setCreatePluginOpen] = useState(false);
  const [marketplaceOpen, setMarketplaceOpen] = useState(false);

  // Settings changes `initialFilter` from its own hashchange listener, and React
  // commits that update between two listeners of the same event. A listener
  // that re-subscribed on the filter would be removed before it ran and its
  // replacement added too late, so the pane would miss the address change.
  const initialFilterRef = useRef(initialFilter);
  initialFilterRef.current = initialFilter;
  useEffect(() => {
    const sync = () => setRoute(routeFromHash(window.location.hash, initialFilterRef.current));
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    scrollToTop(rootRef.current);
  }, [route.view, route.filter, route.panel, route.entryId]);

  const go = useCallback((next: PluginsRoute) => {
    setRoute(next);
    replaceSettingsHash(hashForRoute(next));
  }, []);

  const reloadSections = useCallback(() => {
    void directoryAdapter.loadSection?.('plugins');
    void directoryAdapter.loadSection?.('skills');
  }, [directoryAdapter]);

  const entries = useMemo(
    () =>
      addEntries(directoryAdapter, gates, {
        onAddCustomConnector,
        openUploadPlugin: () => setUploadPluginOpen(true),
        openUploadSkill: () => setUploadSkillOpen(true),
        openCreatePlugin: () => setCreatePluginOpen(true),
        openMarketplace: () => setMarketplaceOpen(true),
      }),
    [directoryAdapter, gates, onAddCustomConnector],
  );

  const addMenu =
    entries.length === 0 ? null : (
      <Menu
        align="end"
        portalled={false}
        menuClassName="w-56"
        trigger={({ toggle }) => (
          <button type="button" onClick={toggle} className={ADD_TRIGGER}>
            {PLUGINS_ADD_MENU_LABEL}
            <ChevronDown aria-hidden className="size-4" />
          </button>
        )}
      >
        {({ close }) => (
          <>
            {entries.map((entry) => (
              <MenuItem key={entry.id} close={close} onSelect={entry.onSelect}>
                {entry.label}
              </MenuItem>
            ))}
          </>
        )}
      </Menu>
    );

  const dialogs = (
    <>
      {directoryAdapter.uploadPluginArchive ? (
        <UploadFileDialog
          open={uploadPluginOpen}
          title={PLUGINS_UPLOAD_PLUGIN_TITLE}
          description={PLUGINS_UPLOAD_PLUGIN_INTRO}
          accept={PLUGINS_UPLOAD_PLUGIN_ACCEPT}
          failureCopy={PLUGINS_UPLOAD_PLUGIN_FAILED}
          trustNotice={DIRECTORY_TRUST_COPY}
          onClose={() => {
            setUploadPluginOpen(false);
            reloadSections();
          }}
          onSubmit={directoryAdapter.uploadPluginArchive}
        />
      ) : null}
      {directoryAdapter.createPlugin ? (
        <CreatePluginDialog
          open={createPluginOpen}
          onClose={() => {
            setCreatePluginOpen(false);
            reloadSections();
          }}
          onSubmit={directoryAdapter.createPlugin}
        />
      ) : null}
      {directoryAdapter.uploadSkillFile ? (
        <UploadFileDialog
          open={uploadSkillOpen}
          title={PLUGINS_ADD_UPLOAD_SKILL}
          description={PLUGINS_UPLOAD_SKILL_INTRO}
          accept={PLUGINS_UPLOAD_SKILL_ACCEPT}
          failureCopy={PLUGINS_UPLOAD_SKILL_FAILED}
          trustNotice={DIRECTORY_TRUST_COPY}
          onClose={() => {
            setUploadSkillOpen(false);
            reloadSections();
          }}
          onSubmit={directoryAdapter.uploadSkillFile}
        />
      ) : null}
      {directoryAdapter.addMarketplace ? (
        <AddMarketplaceDialog
          open={marketplaceOpen}
          onClose={() => {
            setMarketplaceOpen(false);
            reloadSections();
          }}
          onSubmit={directoryAdapter.addMarketplace}
          {...(directoryAdapter.removeMarketplace
            ? { onRemove: directoryAdapter.removeMarketplace }
            : {})}
        />
      ) : null}
    </>
  );

  const openEntry = useCallback(
    (section: DirectorySectionKey, id: string) => go(panelRoute(section, id)),
    [go],
  );

  if (route.view === 'directory') {
    return (
      <div ref={rootRef}>
        <PluginsDirectory
          adapter={directoryAdapter}
          route={route}
          gates={gates}
          headerActions={addMenu}
          onBack={() => go(yoursRoute(route.filter))}
          onFilterChange={(filter) => go(directoryRoute(filter))}
          onOpenEntry={openEntry}
          onShowAll={(section) => go(panelRoute(section, null))}
          onShowYours={() => go(yoursRoute(route.filter))}
          onEntryChange={(section, id) => {
            if (id === null && route.from !== undefined) go(yoursRoute(route.from));
            else {
              go({
                ...panelRoute(section, id),
                ...(route.from !== undefined ? { from: route.from } : {}),
              });
            }
          }}
        />
        {dialogs}
      </div>
    );
  }

  return (
    <div ref={rootRef} className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <h2 className={PANE_TITLE_CLASS}>{PLUGINS_PANE_TITLE}</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => go(directoryRoute(route.filter))}
            className={ADD_TRIGGER}
          >
            {PLUGINS_BROWSE_LABEL}
          </button>
          {addMenu}
        </div>
      </div>
      <p className="pb-2 text-sm text-muted-foreground">{PLUGINS_PANE_INTRO}</p>
      <PluginsList
        adapter={directoryAdapter}
        filter={route.filter}
        onFilterChange={(filter) => go(yoursRoute(filter))}
        gates={gates}
        onOpenEntry={(section, id) => go({ ...panelRoute(section, id), from: route.filter })}
        {...(lockActions ? { lockActions } : {})}
      />
      {dialogs}
    </div>
  );
}
