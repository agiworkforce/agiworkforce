import { describe, expect, it } from 'vitest';
import { SETTINGS_NAV, isSettingsNavKey } from '@agiworkforce/ui';
import { featureDefinition, featureMaturityLabel } from '@agiworkforce/types';
import {
  WEB_SETTINGS_BUILT_IN_SECTIONS,
  WEB_SETTINGS_CONTENT_SECTIONS,
  WEB_SETTINGS_HOSTED_SECTIONS,
  WEB_SETTINGS_MERGED_BLOCKS,
  WEB_SETTINGS_PLUGINS_PANE,
  WEB_SETTINGS_SECTION_ALIASES,
  canonicalWebSettingsSection,
  isWebSettingsSection,
  webPluginsFilterFor,
  webSectionForPluginsFilter,
  webSettingsBlocksFor,
  webSettingsPaneFor,
} from '../../lib/web-settings-sections';
import {
  HOSTED_SETTINGS_NAV_GROUPS,
  WEB_SETTINGS_FOLDED_INTO_PLUGINS,
  WEB_SETTINGS_NAV_GROUPS,
  SETTINGS_NAV_FEATURES,
  WEB_SETTINGS_EXTRA_NAV_ITEMS,
  WEB_SETTINGS_SECTION_LABELS,
  foldNavBadges,
  pluginPacksMaturityLabel,
  settingsSectionFromPath,
} from '../web-settings-navigation';

const RENDERED = [...WEB_SETTINGS_CONTENT_SECTIONS, ...WEB_SETTINGS_BUILT_IN_SECTIONS];
const railKeys = (groups: typeof WEB_SETTINGS_NAV_GROUPS) =>
  groups.flatMap((group) => group.items.map((item) => item.key));
const CANDIDATES = [
  ...new Set<string>([
    ...SETTINGS_NAV.map((entry) => entry.key),
    ...RENDERED,
    ...WEB_SETTINGS_HOSTED_SECTIONS,
    ...railKeys(HOSTED_SETTINGS_NAV_GROUPS),
  ]),
];
const pageAdmits = (key: string) => isSettingsNavKey(key) && isWebSettingsSection(key);

/**
 * Conversation data is managed from Privacy rather than given rail entries of
 * its own, the arrangement ConversationDataSections.test.tsx pins.
 */
const REACHED_FROM_PRIVACY = ['archived', 'deleted-chats', 'shared-links'];

describe('web settings answer every address from one section list', () => {
  it('checks every section name the product knows, not a sample', () => {
    expect(CANDIDATES.length).toBeGreaterThanOrEqual(RENDERED.length + 9);
  });

  it('opens exactly the sections the /settings/<section> route serves, each on its pane', () => {
    const disagreements = CANDIDATES.filter(
      (key) =>
        pageAdmits(key) !==
        (settingsSectionFromPath(`/settings/${key}`) === canonicalWebSettingsSection(key)),
    );
    expect(disagreements).toEqual([]);
    expect(RENDERED.every((key) => settingsSectionFromPath(`/settings/${key}/`) === key)).toBe(
      true,
    );
  });

  it('opens nothing for an address that names no section this surface renders', () => {
    const desktopOnly = CANDIDATES.filter((key) => !isWebSettingsSection(key));
    expect(desktopOnly.length).toBeGreaterThan(0);
    for (const key of [...desktopOnly, 'not-a-section']) {
      expect(settingsSectionFromPath(`/settings/${key}`)).toBeNull();
    }
    expect(settingsSectionFromPath(null)).toBeNull();
    expect(settingsSectionFromPath('/chat')).toBeNull();
  });

  it('opens the pane a folded section now lives in, from its old address', () => {
    for (const [alias, pane] of Object.entries(WEB_SETTINGS_SECTION_ALIASES)) {
      expect(settingsSectionFromPath(`/settings/${alias}`)).toBe(pane);
      expect(RENDERED).not.toContain(alias);
      expect(RENDERED).toContain(pane);
    }
    expect(settingsSectionFromPath('/settings/memory')).toBe('personalization');
  });

  it('keeps the directory routes on the sections they have always opened', () => {
    expect(settingsSectionFromPath('/connectors')).toBe('connectors');
    expect(settingsSectionFromPath('/skills/new')).toBe('skills');
    expect(settingsSectionFromPath('/apps')).toBe('plugins');
  });

  it('lists only sections the browser can render in the web rail', () => {
    expect(railKeys(WEB_SETTINGS_NAV_GROUPS).filter((key) => !isWebSettingsSection(key))).toEqual(
      [],
    );
  });

  it('lists only sections the desktop shell can render in the hosted rail', () => {
    expect(
      railKeys(HOSTED_SETTINGS_NAV_GROUPS).filter((key) => !isWebSettingsSection(key, true)),
    ).toEqual([]);
    expect(railKeys(HOSTED_SETTINGS_NAV_GROUPS)).toEqual(
      expect.arrayContaining([...WEB_SETTINGS_HOSTED_SECTIONS]),
    );
    expect(railKeys(WEB_SETTINGS_NAV_GROUPS)).not.toEqual(
      expect.arrayContaining([...WEB_SETTINGS_HOSTED_SECTIONS]),
    );
  });

  it('reaches every rendered section from the rail, from Privacy, a Plugins kind or a merged pane', () => {
    const rail = new Set(railKeys(WEB_SETTINGS_NAV_GROUPS));
    expect(RENDERED.filter((key) => !rail.has(key)).sort()).toEqual(
      [
        ...REACHED_FROM_PRIVACY,
        ...WEB_SETTINGS_FOLDED_INTO_PLUGINS,
        ...Object.keys(WEB_SETTINGS_MERGED_BLOCKS),
      ].sort(),
    );
    expect(rail.has(WEB_SETTINGS_PLUGINS_PANE)).toBe(true);
  });

  it('opens Plugins with the right kind for every address that names a folded section', () => {
    for (const key of WEB_SETTINGS_FOLDED_INTO_PLUGINS) {
      expect(settingsSectionFromPath(`/settings/${key}`)).toBe(key);
      expect(webSettingsPaneFor(key)).toBe(WEB_SETTINGS_PLUGINS_PANE);
      expect(webPluginsFilterFor(key)).toBe(key);
      expect(webSectionForPluginsFilter(webPluginsFilterFor(key))).toBe(key);
    }
    expect(webSettingsPaneFor('plugins')).toBe(WEB_SETTINGS_PLUGINS_PANE);
    expect(webPluginsFilterFor('plugins')).toBe('all');
    expect(webSectionForPluginsFilter('all')).toBe('plugins');
    expect(webSettingsPaneFor('general')).toBe('general');
  });

  it('opens the pane a merged section lives in, from its old address, with its block listed', () => {
    for (const [block, pane] of Object.entries(WEB_SETTINGS_MERGED_BLOCKS)) {
      expect(settingsSectionFromPath(`/settings/${block}`)).toBe(block);
      expect(isWebSettingsSection(block)).toBe(true);
      expect(webSettingsPaneFor(block)).toBe(pane);
      expect(webSettingsBlocksFor(pane)[0]).toBe(pane);
      expect(webSettingsBlocksFor(pane)).toContain(block);
      expect(railKeys(WEB_SETTINGS_NAV_GROUPS)).toContain(pane);
      expect(
        WEB_SETTINGS_SECTION_LABELS[block as keyof typeof WEB_SETTINGS_SECTION_LABELS],
      ).toBeTruthy();
    }
    expect(webSettingsBlocksFor('general')).toEqual(['general', 'voice', 'keyboard']);
    expect(webSettingsBlocksFor('appearance')).toEqual([]);
  });

  it('finds a merged pane by the names and controls of the sections it holds', () => {
    const general = WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).find(
      (item) => item.key === 'general',
    );
    expect(general?.keywords).toEqual(expect.arrayContaining(['voice', 'keyboard', 'shortcuts']));
    expect(general?.fields?.map((field) => field.label)).toEqual(
      expect.arrayContaining(['Reasoning effort', 'Dictation']),
    );
    const billing = WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).find(
      (item) => item.key === 'billing',
    );
    expect(billing?.keywords).toEqual(expect.arrayContaining(['invoice', 'referrals']));
  });

  it('moves a folded entry badge onto Plugins, keeping its count and sentence', () => {
    const badge = { count: 2, description: '2 connectors need to be reconnected' };
    expect(foldNavBadges({ connectors: badge })).toEqual({ plugins: badge });
    expect(foldNavBadges({ general: badge })).toEqual({ general: badge });
    expect(foldNavBadges(undefined)).toBeUndefined();
  });

  it('never lists a section twice in one rail', () => {
    for (const groups of [WEB_SETTINGS_NAV_GROUPS, HOSTED_SETTINGS_NAV_GROUPS]) {
      const keys = railKeys(groups);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});

describe('web settings rail order', () => {
  it('lists three unlabelled groups: account, how the assistant behaves, what plugs in', () => {
    expect(WEB_SETTINGS_NAV_GROUPS.map((group) => group.label)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect(WEB_SETTINGS_NAV_GROUPS.map((group) => group.items.map((item) => item.key))).toEqual([
      ['account', 'billing', 'usage', 'team'],
      [
        'general',
        'appearance',
        'personalization',
        'capabilities',
        'notifications',
        'privacy',
        'safety',
        'time-focus',
      ],
      ['plugins', 'slack', 'help'],
    ]);
    expect(railKeys(WEB_SETTINGS_NAV_GROUPS)).not.toContain('memory');
  });

  it('puts the desktop shell group, labelled, before the last group', () => {
    expect(HOSTED_SETTINGS_NAV_GROUPS.map((group) => group.label)).toEqual([
      undefined,
      undefined,
      'Desktop app',
      undefined,
    ]);
  });

  it('labels the Personalization row and keeps memory findable in settings search', () => {
    const item = WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).find(
      (entry) => entry.key === 'personalization',
    );
    expect(item?.label).toBe('Personalization');
    expect(item?.keywords).toEqual(expect.arrayContaining(['memory', 'custom instructions']));
  });

  it('keeps Account and Plugins on the public settings rail, and Keyboard and Voice inside General', () => {
    const labels = Object.fromEntries(
      WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).map((item) => [item.key, item.label]),
    );
    expect(labels['account']).toBe('Account');
    expect(labels['keyboard']).toBeUndefined();
    expect(labels['voice']).toBeUndefined();
    expect(WEB_SETTINGS_SECTION_LABELS.keyboard).toBe('Keyboard');
    expect(WEB_SETTINGS_SECTION_LABELS.voice).toBe('Voice');
    expect(labels['plugins']).toBe('Plugins');
    expect(labels['connectors']).toBeUndefined();
    expect(labels['skills']).toBeUndefined();
    expect(settingsSectionFromPath('/settings/account')).toBe('account');
    expect(settingsSectionFromPath('/settings/keyboard')).toBe('keyboard');
    expect(settingsSectionFromPath('/settings/voice')).toBe('voice');
    expect(settingsSectionFromPath('/settings/connectors')).toBe('connectors');
  });

  it('keeps keyboard shortcuts findable in settings search, on General', () => {
    const item = WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).find(
      (entry) => entry.key === 'general',
    );
    expect(WEB_SETTINGS_SECTION_LABELS.keyboard).toBe('Keyboard');
    expect(item?.keywords).toEqual(expect.arrayContaining(['shortcuts', 'keybindings']));
    expect(settingsSectionFromPath('/settings/keyboard')).toBe('keyboard');
  });

  it('reaches every web-only item exactly once, from the rail or a merged pane', () => {
    const keys = railKeys(WEB_SETTINGS_NAV_GROUPS);
    for (const item of WEB_SETTINGS_EXTRA_NAV_ITEMS) {
      const pane = webSettingsPaneFor(item.key);
      expect(keys.filter((key) => key === pane)).toEqual([pane]);
    }
  });

  it('keeps the same order when the desktop shell hosts the page', () => {
    const keysOf = (groups: typeof WEB_SETTINGS_NAV_GROUPS) =>
      groups.map((group) => group.items.map((item) => item.key));
    expect(keysOf(HOSTED_SETTINGS_NAV_GROUPS.filter((group) => !group.label))).toEqual(
      keysOf(WEB_SETTINGS_NAV_GROUPS),
    );
  });
});

describe('web settings rail maturity labels', () => {
  const rows = (groups: typeof WEB_SETTINGS_NAV_GROUPS) => groups.flatMap((group) => group.items);
  const registryLabel = (featureId: string) => {
    const definition = featureDefinition(featureId);
    return definition ? featureMaturityLabel(definition.maturity) : null;
  };

  it('maps each labelled row to a feature the registry defines', () => {
    for (const featureId of Object.values(SETTINGS_NAV_FEATURES)) {
      expect(featureDefinition(featureId ?? '')).not.toBeNull();
    }
  });

  it('labels each row with its feature maturity from the registry, in both rails', () => {
    for (const groups of [WEB_SETTINGS_NAV_GROUPS, HOSTED_SETTINGS_NAV_GROUPS]) {
      for (const item of rows(groups)) {
        const featureId = SETTINGS_NAV_FEATURES[item.key];
        expect(item.maturityLabel ?? null).toBe(featureId ? registryLabel(featureId) : null);
      }
    }
  });

  it('maps rows that both rails can show, so the labels are not vacuous', () => {
    const hostedKeys = new Set(rows(HOSTED_SETTINGS_NAV_GROUPS).map((item) => item.key));
    expect(Object.keys(SETTINGS_NAV_FEATURES).every((key) => hostedKeys.has(key as never))).toBe(
      true,
    );
    expect(Object.keys(SETTINGS_NAV_FEATURES)).toEqual(expect.arrayContaining(['computer-use']));
  });

  it('shows plugin packs maturity on the Plugins pane, not on the entry that also holds connectors', () => {
    expect(pluginPacksMaturityLabel()).toBe(registryLabel('plugins'));
    expect(SETTINGS_NAV_FEATURES['plugins']).toBeUndefined();
  });

  it('leaves generally available rows unlabelled', () => {
    const web = rows(WEB_SETTINGS_NAV_GROUPS);
    for (const key of ['general', 'plugins']) {
      expect(web.find((item) => item.key === key)?.maturityLabel).toBeUndefined();
    }
  });
});
