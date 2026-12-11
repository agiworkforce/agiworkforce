import type { DirectorySectionKey } from '@agiworkforce/ui';
import {
  pluginsFilterFor,
  webSettingsPaneFor,
  PLUGINS_PANE_SECTION,
  type PluginsFilter,
} from '@/features/settings/lib/web-settings-sections';
import {
  buildSettingsBrowseHash,
  buildSettingsDirectoryHash,
  buildSettingsHash,
  buildSettingsPluginCatalogHash,
  parseSettingsHash,
} from '../routing';

/**
 * Where the Plugins pane is: the list of what the account has, or the
 * directory, optionally on one entry. It lives in the hash, so every address a
 * link has ever used for Skills, Connectors or Plugins lands somewhere real.
 */
export interface PluginsRoute {
  view: 'yours' | 'directory';
  filter: PluginsFilter;
  /** The catalogue the directory shows; null is the overview across kinds. */
  panel: DirectorySectionKey | null;
  entryId: string | null;
  /**
   * The filter of the list of what the account has, when an entry was opened
   * from it. Back from such an entry returns to that list, not to the catalogue
   * behind it. Not part of the address: a reload opens the entry in its catalogue.
   */
  from?: PluginsFilter;
}

function sectionForFilter(filter: PluginsFilter): DirectorySectionKey {
  return filter === 'all' ? PLUGINS_PANE_SECTION : filter;
}

export function yoursRoute(filter: PluginsFilter): PluginsRoute {
  return { view: 'yours', filter, panel: null, entryId: null };
}

export function directoryRoute(filter: PluginsFilter): PluginsRoute {
  return { view: 'directory', filter, panel: filter === 'all' ? null : filter, entryId: null };
}

/** One kind's catalogue, optionally open on one entry. */
export function panelRoute(section: DirectorySectionKey, entryId: string | null): PluginsRoute {
  return {
    view: 'directory',
    filter: pluginsFilterFor(section) ?? 'all',
    panel: section,
    entryId,
  };
}

export function routeFromHash(hash: string, fallback: PluginsFilter): PluginsRoute {
  const parsed = parseSettingsHash(hash);
  if (!parsed || webSettingsPaneFor(parsed.section) !== PLUGINS_PANE_SECTION) {
    return yoursRoute(fallback);
  }
  const filter = pluginsFilterFor(parsed.section) ?? 'all';
  const section = sectionForFilter(filter);
  if (parsed.entryId) return panelRoute(section, parsed.entryId);
  if (parsed.catalog) return panelRoute(PLUGINS_PANE_SECTION, null);
  return parsed.directory ? directoryRoute(filter) : yoursRoute(filter);
}

export function hashForRoute(route: PluginsRoute): string {
  if (route.view === 'yours') return buildSettingsHash(sectionForFilter(route.filter)) ?? '';
  if (route.entryId && route.panel) return buildSettingsBrowseHash(route.panel, route.entryId);
  if (route.panel === PLUGINS_PANE_SECTION) return buildSettingsPluginCatalogHash();
  return buildSettingsDirectoryHash(route.panel ?? sectionForFilter(route.filter));
}
