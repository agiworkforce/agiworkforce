import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  directoryRoute,
  hashForRoute,
  panelRoute,
  routeFromHash,
  yoursRoute,
  type PluginsRoute,
} from '@/features/directory/lib/plugins-pane-route';
import { parseSettingsHash } from '@/features/directory';
import {
  isWebSettingsSection,
  pluginsFilterFor,
  resolveWebSettingsSection,
  webSettingsPaneFor,
} from '../lib/web-settings-sections';
import { settingsSectionFromPath } from '../components/web-settings-navigation';

/**
 * Skills, Connectors and Plugins used to be three rail entries. Every address
 * anyone saved or linked to must still land on the one Plugins pane, on the
 * kind it named.
 */
const HASH_ADDRESSES: ReadonlyArray<readonly [string, PluginsRoute]> = [
  ['#settings/customize-plugins', yoursRoute('all')],
  ['#settings/customize-skills', yoursRoute('skills')],
  ['#settings/customize-connectors', yoursRoute('connectors')],
  ['#settings/customize-plugins/directory', directoryRoute('all')],
  ['#settings/customize-plugins/directory/plugins', panelRoute('plugins', null)],
  ['#settings/customize-skills/directory', directoryRoute('skills')],
  ['#settings/customize-connectors/directory', directoryRoute('connectors')],
  [
    '#settings/customize-connectors/browse/io.github%2Fslack',
    panelRoute('connectors', 'io.github/slack'),
  ],
  ['#settings/customize-skills/browse/pdf', panelRoute('skills', 'pdf')],
  ['#settings/customize-plugins/browse/sales', panelRoute('plugins', 'sales')],
  ['#settings/customize-connectors/new', yoursRoute('connectors')],
];

describe('every address a link can use for Skills, Connectors or Plugins', () => {
  it.each(HASH_ADDRESSES)('reads %s as one pane route', (hash, route) => {
    expect(routeFromHash(hash, 'all')).toEqual(route);
  });

  it('opens the pane the person was last on when the address names none of it', () => {
    expect(routeFromHash('', 'skills')).toEqual(yoursRoute('skills'));
    expect(routeFromHash('#settings/billing', 'connectors')).toEqual(yoursRoute('connectors'));
  });

  it('writes a route back to the same address it was read from', () => {
    for (const [hash, route] of HASH_ADDRESSES) {
      if (hash.endsWith('/new')) continue;
      expect(hashForRoute(route)).toBe(
        hash.replace('io.github%2Fslack', encodeURIComponent('io.github/slack')),
      );
    }
  });

  it('keeps the custom connector form on the connectors section', () => {
    expect(parseSettingsHash('#settings/customize-connectors/new')).toMatchObject({
      section: 'connectors',
      custom: true,
    });
  });
});

describe('every path and query a link can use', () => {
  const PATHS: ReadonlyArray<readonly [string, string, string]> = [
    ['/settings/skills', 'skills', 'skills'],
    ['/settings/connectors', 'connectors', 'connectors'],
    ['/settings/plugins', 'plugins', 'all'],
    ['/skills', 'skills', 'skills'],
    ['/skills/new', 'skills', 'skills'],
    ['/connectors', 'connectors', 'connectors'],
    ['/connectors/mcp-directory', 'connectors', 'connectors'],
    ['/apps', 'plugins', 'all'],
  ];

  it.each(PATHS)('opens the Plugins pane for %s', (path, address, filter) => {
    expect(settingsSectionFromPath(path)).toBe(address);
    expect(webSettingsPaneFor(address)).toBe('plugins');
    expect(pluginsFilterFor(address)).toBe(filter);
  });

  it.each(['skills', 'connectors', 'plugins'])('resolves ?settings=%s to its own kind', (name) => {
    expect(isWebSettingsSection(name)).toBe(true);
    expect(resolveWebSettingsSection(name)).toBe(name);
    expect(webSettingsPaneFor(resolveWebSettingsSection(name)!)).toBe('plugins');
  });

  it('leaves every other pane alone', () => {
    for (const name of ['general', 'billing', 'slack', 'personalization']) {
      expect(webSettingsPaneFor(name)).toBe(name);
      expect(pluginsFilterFor(name)).toBeNull();
    }
  });

  it('keeps the /settings/skills redirect that sends a signed-in visitor to the pane', () => {
    const config = readFileSync(join(process.cwd(), 'next.config.ts'), 'utf8');
    expect(config).toContain("{ source: '/settings/skills', destination: '/skills'");
  });

  it('sends the chat customize route to a section the pane answers', () => {
    const page = readFileSync(join(process.cwd(), 'app/chat/customize/page.tsx'), 'utf8');
    expect(page).toContain("new Set(['skills', 'connectors', 'plugins'])");
  });
});
