import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SETTINGS_NAV, isSettingsNavKey } from '@agiworkforce/ui';
import { featureDefinition, featureMaturityLabel } from '@agiworkforce/types';
import {
  WEB_SETTINGS_BUILT_IN_SECTIONS,
  WEB_SETTINGS_CONTENT_SECTIONS,
  WEB_SETTINGS_HOSTED_SECTIONS,
  WEB_SETTINGS_SECTION_ALIASES,
  canonicalWebSettingsSection,
  isWebSettingsSection,
  webSettingsAnchorFor,
  webSettingsPaneFor,
  WEB_SETTINGS_MERGED_ADDRESSES,
  WEB_SETTINGS_STACKED_SECTIONS,
} from '../../lib/web-settings-sections';
import {
  HOSTED_SETTINGS_NAV_GROUPS,
  WEB_SETTINGS_NAV_GROUPS,
  SETTINGS_NAV_FEATURES,
  STACKED_SECTION_HEADINGS,
  WEB_SETTINGS_FOOTER_LINKS,
  WEB_SETTINGS_RAIL_LAYOUT,
  webSettingsEntrySectionLabels,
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

  it('reaches every rendered section from the rail, the Help link, or Privacy for conversation data', () => {
    const rail = new Set<string>(railKeys(WEB_SETTINGS_NAV_GROUPS));
    const footer = new Set<string>(WEB_SETTINGS_FOOTER_LINKS.map((link) => link.key));
    const unreached = RENDERED.filter(
      (key) =>
        !rail.has(webSettingsPaneFor(key)) &&
        !footer.has(key) &&
        !REACHED_FROM_PRIVACY.includes(key),
    );
    expect(unreached).toEqual([]);
  });

  it('never lists a section twice in one rail', () => {
    for (const groups of [WEB_SETTINGS_NAV_GROUPS, HOSTED_SETTINGS_NAV_GROUPS]) {
      const keys = railKeys(groups);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});

describe('web settings rail order', () => {
  const groupKeys = (groups: typeof WEB_SETTINGS_NAV_GROUPS) =>
    groups.map((group) => group.items.map((item) => item.key));

  it('has twelve entries and a Help link, in three named groups whose names are not printed', () => {
    expect(groupKeys(WEB_SETTINGS_NAV_GROUPS)).toEqual([
      ['account', 'billing', 'usage'],
      ['general', 'personalization', 'capabilities', 'notifications', 'privacy', 'wellbeing'],
      ['team', 'plugins', 'slack'],
    ]);
    expect(WEB_SETTINGS_NAV_GROUPS.map((group) => group.label)).toEqual([
      'Account and billing',
      'Settings',
      'Workspace and add-ons',
    ]);
    expect(WEB_SETTINGS_NAV_GROUPS.every((group) => group.labelHidden === true)).toBe(true);
    expect(railKeys(WEB_SETTINGS_NAV_GROUPS)).toHaveLength(12);
    expect(WEB_SETTINGS_FOOTER_LINKS.map((link) => link.key)).toEqual(['help']);
    expect(railKeys(WEB_SETTINGS_NAV_GROUPS)).not.toContain('help');
  });

  it('always lists Workspace: the rail is twelve rows for every account', () => {
    expect(railKeys(WEB_SETTINGS_NAV_GROUPS)).toContain('team');
  });

  it('names every group, so nothing that lists the groups prints undefined', () => {
    for (const groups of [WEB_SETTINGS_NAV_GROUPS, HOSTED_SETTINGS_NAV_GROUPS]) {
      for (const group of groups)
        expect(group.label, JSON.stringify(group.items[0]?.key)).toBeTruthy();
    }
  });

  it('names the entries in the labels the rail shows', () => {
    expect(
      Object.fromEntries(
        WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).map((item) => [
          item.key,
          item.label,
        ]),
      ),
    ).toEqual({
      account: 'Account',
      billing: 'Billing',
      usage: 'Usage',
      general: 'General',
      personalization: 'Personalization',
      capabilities: 'Capabilities',
      notifications: 'Notifications',
      privacy: 'Privacy',
      wellbeing: 'Wellbeing',
      team: 'Workspace',
      plugins: 'Plugins',
      slack: 'Slack app',
    });
  });

  it('never lists a folded section as an entry', () => {
    for (const folded of Object.keys(WEB_SETTINGS_MERGED_ADDRESSES)) {
      expect(railKeys(WEB_SETTINGS_NAV_GROUPS)).not.toContain(folded);
    }
    expect(railKeys(WEB_SETTINGS_NAV_GROUPS)).not.toContain('memory');
    expect(railKeys(WEB_SETTINGS_NAV_GROUPS)).not.toContain('skills');
    expect(railKeys(WEB_SETTINGS_NAV_GROUPS)).not.toContain('connectors');
  });

  it('holds each former entry in the entry that took it, in the order it is stacked', () => {
    expect(
      Object.fromEntries(
        Object.keys(WEB_SETTINGS_STACKED_SECTIONS).map((entry) => [
          entry,
          webSettingsEntrySectionLabels(entry),
        ]),
      ),
    ).toEqual({
      account: ['Account', 'Security'],
      billing: ['Billing', 'Referrals'],
      general: ['General', 'Appearance', 'Keyboard'],
      capabilities: ['Capabilities', 'Voice'],
      privacy: ['Privacy', 'Safety'],
      wellbeing: ['Time and focus', 'Reflect'],
    });
  });

  it('opens every old address on the entry that holds it, at the section it named', () => {
    const expected: Record<string, [string, string | null]> = {
      security: ['account', 'security'],
      referrals: ['billing', 'referrals'],
      appearance: ['general', 'appearance'],
      keyboard: ['general', 'keyboard'],
      voice: ['capabilities', 'voice'],
      safety: ['privacy', 'safety'],
      reflect: ['wellbeing', 'reflect'],
      account: ['account', null],
      billing: ['billing', null],
      general: ['general', null],
      capabilities: ['capabilities', null],
      privacy: ['privacy', null],
      'time-focus': ['wellbeing', 'time-focus'],
      wellbeing: ['wellbeing', null],
      usage: ['usage', null],
      memory: ['personalization', null],
      help: ['help', null],
    };
    for (const [address, [entry, anchor]] of Object.entries(expected)) {
      expect(webSettingsPaneFor(address), address).toBe(entry);
      expect(webSettingsAnchorFor(address), address).toBe(anchor);
      expect(isWebSettingsSection(address), address).toBe(true);
      expect(settingsSectionFromPath(`/settings/${address}`), address).not.toBeNull();
    }
  });

  it('finds each folded section from settings search as a control of the entry that holds it', () => {
    const fieldLabels = (key: string) =>
      (
        WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).find((item) => item.key === key)
          ?.fields ?? []
      ).map((field) => field.label);
    expect(fieldLabels('account')).toContain('Security');
    expect(fieldLabels('billing')).toContain('Referrals');
    expect(fieldLabels('general')).toEqual(expect.arrayContaining(['Appearance', 'Keyboard']));
    expect(fieldLabels('capabilities')).toContain('Voice');
    expect(fieldLabels('privacy')).toContain('Safety');
    expect(fieldLabels('wellbeing')).toEqual(expect.arrayContaining(['Time and focus', 'Reflect']));
  });

  it('gives Plugins a control for each kind it filters by, named as the kind was', () => {
    const plugins = WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).find(
      (item) => item.key === 'plugins',
    );
    expect(plugins?.fields?.map((field) => field.label)).toEqual(['Connectors', 'Skills']);
    expect(STACKED_SECTION_HEADINGS['Connectors']).toBe('connectors');
    expect(STACKED_SECTION_HEADINGS['Skills']).toBe('skills');
  });

  it('gives a folded section its old words, so a search for them reaches its heading', () => {
    const field = (entry: string, label: string) =>
      WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items)
        .find((item) => item.key === entry)
        ?.fields?.find((candidate) => candidate.label === label);
    expect(field('billing', 'Referrals')?.keywords).toEqual(
      expect.arrayContaining(['referral link']),
    );
    expect(field('general', 'Keyboard')?.keywords).toEqual(
      expect.arrayContaining(['shortcuts', 'keybindings']),
    );
    expect(field('capabilities', 'Voice')?.keywords).toEqual(expect.arrayContaining(['dictation']));
  });

  it('indexes the controls of every section an entry holds', () => {
    const fields = (key: string) =>
      (
        WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).find((item) => item.key === key)
          ?.fields ?? []
      ).map((field) => field.label);
    expect(fields('general')).toEqual(
      expect.arrayContaining(['Reasoning effort', 'Theme', 'Chat font']),
    );
    expect(fields('capabilities')).toEqual(expect.arrayContaining(['Dictation']));
  });

  it('keeps skills, connectors and mcp findable from settings search on the Plugins entry', () => {
    const item = WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).find(
      (entry) => entry.key === 'plugins',
    );
    expect(item?.label).toBe('Plugins');
    // The kind words sit on the kind fields, which open their own address, so
    // a search for one lands on that kind and not on the list under All.
    expect(item?.keywords).not.toEqual(expect.arrayContaining(['connectors']));
    const kinds = Object.fromEntries((item?.fields ?? []).map((f) => [f.label, f]));
    expect(kinds['Connectors']).toMatchObject({ section: 'connectors' });
    expect(kinds['Connectors']?.keywords).toEqual(expect.arrayContaining(['mcp']));
    expect(kinds['Skills']).toMatchObject({ section: 'skills' });
  });

  it('places the Desktop group between how it works for you and what you add when the shell hosts the page', () => {
    expect(HOSTED_SETTINGS_NAV_GROUPS.map((group) => group.label)).toEqual([
      'Account and billing',
      'Settings',
      'Desktop app',
      'Workspace and add-ons',
    ]);
    expect(HOSTED_SETTINGS_NAV_GROUPS.some((group) => group.labelHidden)).toBe(false);
    expect(railKeys(HOSTED_SETTINGS_NAV_GROUPS).slice(-3)).toEqual(['team', 'plugins', 'slack']);
  });

  it('finds every Quick Write row by its name on the switch that shows them', () => {
    const field = HOSTED_SETTINGS_NAV_GROUPS.flatMap((group) => group.items)
      .find((item) => item.key === 'desktop')
      ?.fields?.find((candidate) => candidate.label === 'Write anywhere');
    expect(field?.keywords).toEqual(
      expect.arrayContaining([
        'dictate key',
        'speak key',
        'type key',
        'clean up dictation',
        'show words as you speak',
        'words to recognize',
        'writing model',
        'read the window for context',
        'recognize speech',
        'mute other audio while you speak',
        'apps quick write never types into',
        'keep a list of requests',
      ]),
    );
  });

  it('labels the Personalization row and keeps memory findable in settings search', () => {
    const item = WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).find(
      (entry) => entry.key === 'personalization',
    );
    expect(item?.label).toBe('Personalization');
    expect(item?.keywords).toEqual(expect.arrayContaining(['memory', 'custom instructions']));
  });

  it('answers the old Keyboard, Voice and Connectors paths with the address they always had', () => {
    expect(settingsSectionFromPath('/settings/account')).toBe('account');
    expect(settingsSectionFromPath('/settings/keyboard')).toBe('keyboard');
    expect(settingsSectionFromPath('/settings/voice')).toBe('voice');
    expect(settingsSectionFromPath('/settings/connectors')).toBe('connectors');
    expect(webSettingsPaneFor('connectors')).toBe('plugins');
  });

  it('keeps shortcuts findable in settings search on the General entry', () => {
    const item = WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).find(
      (entry) => entry.key === 'general',
    );
    const keyboard = item?.fields?.find((field) => field.label === 'Keyboard');
    expect(keyboard?.keywords).toEqual(expect.arrayContaining(['shortcuts', 'keybindings']));
    expect(settingsSectionFromPath('/settings/keyboard')).toBe('keyboard');
  });

  it('keeps the same entries when the desktop shell hosts the page', () => {
    expect(groupKeys(HOSTED_SETTINGS_NAV_GROUPS).filter((_, index) => index !== 2)).toEqual(
      groupKeys(WEB_SETTINGS_NAV_GROUPS),
    );
  });

  it('is the layout the rail is built from', () => {
    expect(groupKeys(WEB_SETTINGS_NAV_GROUPS)).toEqual(WEB_SETTINGS_RAIL_LAYOUT);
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

  it('leaves generally available rows unlabelled', () => {
    const web = rows(WEB_SETTINGS_NAV_GROUPS);
    for (const key of ['general', 'plugins', 'account']) {
      expect(web.find((item) => item.key === key)?.maturityLabel).toBeUndefined();
    }
  });
});

/**
 * The rail has to fit without scrolling, or its first entries slide under the
 * search field. The sizes are the shell's own classes, read from its source so
 * this arithmetic goes stale loudly rather than quietly.
 */
describe('web settings rail fit', () => {
  const shell = readFileSync(
    join(process.cwd(), '../../packages/ui/ui/src/settings-modal/SettingsModal.tsx'),
    'utf8',
  );

  const ITEM_HEIGHT = 8 + 8 + 20; // py-2 twice, text-sm line height
  const ITEM_GAP = 2; // roomy:gap-0.5
  const GROUP_GAP = 12; // roomy:gap-3
  const SCROLL_SPACERS = 24 + 24; // the two h-6 spacers inside the scrolling list
  const RAIL_CHROME = 28 + 24 + 12 + 32 + 12 + 20; // pt-7, title, mb-3, search h-8, mb-3, pb-5
  const FOOTER = ITEM_HEIGHT; // one row, flush under the list
  // The dialog is min(90vh, 800px) of the browser viewport, which is shorter
  // than the screen by the browser's own toolbars.
  const dialogHeight = (viewport: number) => Math.min(0.9 * viewport, 800);

  const needed = (entries: number, groups: number) =>
    SCROLL_SPACERS +
    entries * ITEM_HEIGHT +
    (entries - groups) * ITEM_GAP +
    (groups - 1) * GROUP_GAP;
  const available = (viewport: number) => dialogHeight(viewport) - RAIL_CHROME - FOOTER;
  const entries = () => railKeys(WEB_SETTINGS_NAV_GROUPS).length;
  const groups = () => WEB_SETTINGS_NAV_GROUPS.length;

  it('reads the sizes the arithmetic assumes from the shell', () => {
    expect(shell).toContain('rounded-lg px-3 py-2 text-start text-sm');
    expect(shell).toContain('roomy:gap-0.5');
    expect(shell).toContain('roomy:gap-3');
    expect(shell).toContain('roomy:pb-5 roomy:pt-7');
    expect(shell).toContain('roomy:h-[min(90vh,800px)]');
    expect(shell).toContain('data-testid="settings-nav-footer" className="shrink-0 px-2"');
  });

  it.each([764, 800, 900, 1080])('fits, Workspace listed, in a viewport %i px high', (viewport) => {
    expect(needed(entries(), groups())).toBeLessThanOrEqual(available(viewport));
  });

  it('scrolls, and says so, in a viewport shorter than that: 720 px high does not fit twelve rows', () => {
    expect(needed(entries(), groups())).toBeGreaterThan(available(720));
    expect(needed(entries() - 1, groups())).toBeLessThanOrEqual(available(720));
  });
});
