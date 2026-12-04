import { describe, expect, it } from 'vitest';
import { SETTINGS_NAV, SETTINGS_NAV_GROUPS_WEB, isSettingsNavKey } from '@agiworkforce/ui';
import { featureDefinition, featureMaturityLabel } from '@agiworkforce/types';
import {
  WEB_SETTINGS_BUILT_IN_SECTIONS,
  WEB_SETTINGS_CONTENT_SECTIONS,
  WEB_SETTINGS_HOSTED_SECTIONS,
  WEB_SETTINGS_PARTS,
  WEB_SETTINGS_SECTION_ALIASES,
  canonicalWebSettingsSection,
  isWebSettingsSection,
  resolveWebSettingsSection,
  webSettingsPartFromHash,
} from '../../lib/web-settings-sections';
import { parseSettingsHash } from '@/features/directory/routing';
import {
  HOSTED_SETTINGS_NAV_GROUPS,
  WEB_SETTINGS_NAV_GROUPS,
  SETTINGS_NAV_FEATURES,
  WEB_SETTINGS_NAV_PLACEMENTS,
  settingsPartFromPath,
  settingsSectionFromPath,
} from '../web-settings-navigation';

const RENDERED = [...WEB_SETTINGS_CONTENT_SECTIONS, ...WEB_SETTINGS_BUILT_IN_SECTIONS];
const railKeys = (groups: typeof WEB_SETTINGS_NAV_GROUPS) =>
  groups.flatMap((group) => group.items.map((item) => item.key));
const CANDIDATES = [
  ...new Set<string>([
    ...SETTINGS_NAV.map((entry) => entry.key),
    ...RENDERED,
    ...Object.keys(WEB_SETTINGS_SECTION_ALIASES),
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

  it('reaches every rendered section from the rail, or from Privacy for conversation data', () => {
    const rail = new Set(railKeys(WEB_SETTINGS_NAV_GROUPS));
    expect(RENDERED.filter((key) => !rail.has(key)).sort()).toEqual(
      [...REACHED_FROM_PRIVACY].sort(),
    );
  });

  it('never lists a section twice in one rail', () => {
    for (const groups of [WEB_SETTINGS_NAV_GROUPS, HOSTED_SETTINGS_NAV_GROUPS]) {
      const keys = railKeys(groups);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});

describe('web settings rail order', () => {
  const groupKeys = (groups: typeof WEB_SETTINGS_NAV_GROUPS, id: string) =>
    groups.find((group) => group.id === id)?.items.map((item) => item.key);

  it('groups the rail as claude.ai does, separated by space and without group labels', () => {
    expect(WEB_SETTINGS_NAV_GROUPS.map((group) => group.id)).toEqual([
      'account',
      'preferences',
      'customize',
      'help',
    ]);
    expect(WEB_SETTINGS_NAV_GROUPS.map((group) => group.label)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('lists account, billing and usage first', () => {
    expect(groupKeys(WEB_SETTINGS_NAV_GROUPS, 'account')).toEqual(['account', 'billing', 'usage']);
  });

  it('lists the preferences in the reference order, ending with Wellbeing', () => {
    expect(groupKeys(WEB_SETTINGS_NAV_GROUPS, 'preferences')).toEqual([
      'general',
      'appearance',
      'capabilities',
      'notifications',
      'personalization',
      'privacy',
      'safety',
      'wellbeing',
    ]);
  });

  it('lists Skills, Connectors and Plugins together, with Memory inside Personalization', () => {
    expect(groupKeys(WEB_SETTINGS_NAV_GROUPS, 'customize')).toEqual([
      'skills',
      'connectors',
      'plugins',
    ]);
    expect(railKeys(WEB_SETTINGS_NAV_GROUPS)).not.toContain('memory');
  });

  it('keeps Help on the rail while the support tickets are only reachable from it', () => {
    expect(groupKeys(WEB_SETTINGS_NAV_GROUPS, 'help')).toEqual(['help']);
  });

  it('gives a folded section no row of its own', () => {
    const rail = railKeys(WEB_SETTINGS_NAV_GROUPS);
    for (const part of Object.keys(WEB_SETTINGS_PARTS)) expect(rail).not.toContain(part);
    expect(railKeys(WEB_SETTINGS_NAV_GROUPS)).toHaveLength(15);
  });

  it('leaves the full section list, one row each, to the desktop cloud modal', () => {
    const full = railKeys(SETTINGS_NAV_GROUPS_WEB);
    expect(full).toEqual(expect.arrayContaining(['security', 'team', 'referrals', 'reflect']));
    expect(full).toEqual(expect.arrayContaining(['time-focus', 'slack', 'help']));
  });

  it('keeps Account and Connectors on the public settings rail, with Voice and Keyboard inside General', () => {
    const labels = Object.fromEntries(
      WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).map((item) => [item.key, item.label]),
    );
    expect(labels['account']).toBe('Account');
    expect(labels['connectors']).toBe('Connectors');
    expect(labels['keyboard']).toBeUndefined();
    expect(labels['voice']).toBeUndefined();
    expect(settingsSectionFromPath('/settings/account')).toBe('account');
    expect(settingsSectionFromPath('/settings/keyboard')).toBe('general');
    expect(settingsSectionFromPath('/settings/voice')).toBe('general');
    expect(settingsPartFromPath('/settings/keyboard')).toBe('keyboard');
    expect(settingsPartFromPath('/settings/voice')).toBe('voice');
    expect(settingsSectionFromPath('/settings/connectors')).toBe('connectors');
  });

  it('lists every folded section as a part of its parent row, for settings search', () => {
    const parts = Object.fromEntries(
      WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).flatMap((item) =>
        (item.parts ?? []).map((part) => [part.key, [item.key, part.label]]),
      ),
    );
    expect(parts).toEqual({
      security: ['account', 'Security'],
      team: ['account', 'Workspace'],
      referrals: ['account', 'Referrals'],
      voice: ['general', 'Voice'],
      keyboard: ['general', 'Keyboard'],
      'time-focus': ['wellbeing', 'Time and focus'],
      reflect: ['wellbeing', 'Reflect'],
      slack: ['connectors', 'Slack app'],
    });
    expect(Object.keys(parts).sort()).toEqual(Object.keys(WEB_SETTINGS_PARTS).sort());
  });

  it('places every web-only item exactly once, right after its anchor', () => {
    const keys = railKeys(WEB_SETTINGS_NAV_GROUPS);
    for (const { item, after } of WEB_SETTINGS_NAV_PLACEMENTS) {
      expect(keys.filter((key) => key === item.key)).toEqual([item.key]);
      expect(keys[keys.indexOf(item.key) - 1]).toBe(after);
    }
  });

  it('keeps the labelled groups inside the desktop shell, so its two General rows are told apart', () => {
    expect(HOSTED_SETTINGS_NAV_GROUPS.map((group) => group.label)).toEqual([
      'Settings',
      'Desktop app',
      'Customize',
    ]);
    const hosted = (label: string) =>
      HOSTED_SETTINGS_NAV_GROUPS.find((group) => group.label === label)?.items.map(
        (item) => item.key,
      );
    expect(hosted('Settings')).toEqual(
      ['account', 'preferences', 'help'].flatMap(
        (id) => groupKeys(WEB_SETTINGS_NAV_GROUPS, id) ?? [],
      ),
    );
    expect(hosted('Customize')).toEqual(groupKeys(WEB_SETTINGS_NAV_GROUPS, 'customize'));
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
    expect(Object.keys(SETTINGS_NAV_FEATURES)).toEqual(
      expect.arrayContaining(['plugins', 'computer-use']),
    );
  });

  it('leaves generally available rows unlabelled', () => {
    const web = rows(WEB_SETTINGS_NAV_GROUPS);
    for (const key of ['general', 'skills', 'connectors']) {
      expect(web.find((item) => item.key === key)?.maturityLabel).toBeUndefined();
    }
  });
});

describe('a section folded into a part of a page keeps its old address', () => {
  const parts = Object.entries(WEB_SETTINGS_PARTS);

  it('folds Security, Workspace and Referrals into Account, Reflect and Time and focus into Wellbeing, Slack into Connectors, Voice and Keyboard into General', () => {
    expect(WEB_SETTINGS_PARTS).toEqual({
      security: 'account',
      team: 'account',
      referrals: 'account',
      reflect: 'wellbeing',
      'time-focus': 'wellbeing',
      slack: 'connectors',
      voice: 'general',
      keyboard: 'general',
    });
  });

  it.each(parts)('opens the parent for /settings/%s, with the part named', (part, pane) => {
    expect(isWebSettingsSection(part)).toBe(true);
    expect(settingsSectionFromPath(`/settings/${part}`)).toBe(pane);
    expect(settingsPartFromPath(`/settings/${part}`)).toBe(part);
    expect(settingsPartFromPath(`/settings/${pane}`)).toBeNull();
  });

  it.each(parts)('opens the parent for #settings/%s, with the part named', (part, pane) => {
    expect(parseSettingsHash(`#settings/${part}`)?.section).toBe(pane);
    expect(webSettingsPartFromHash(`#settings/${part}`)).toBe(part);
    expect(webSettingsPartFromHash(`#settings/${pane}`)).toBeNull();
    expect(webSettingsPartFromHash('#other/security')).toBeNull();
  });

  it.each(parts)('hands %s on to the modal as itself, so its part is not lost', (part) => {
    expect(resolveWebSettingsSection(part)).toBe(part);
    expect(resolveWebSettingsSection(part, true)).toBe(part);
  });

  it('still answers null for a name that is no section', () => {
    expect(settingsPartFromPath('/settings/not-a-section')).toBeNull();
    expect(webSettingsPartFromHash('#settings/not-a-section')).toBeNull();
    expect(webSettingsPartFromHash('')).toBeNull();
  });
});
