import type { SettingsNavKey } from '@agiworkforce/ui';

/**
 * The settings sections the WEB modal can actually render.
 *
 * `isSettingsNavKey` admits every nav key because it answers a different
 * question: is this a real section name anywhere in the product. Eight of those
 * keys, models-keys, agents, connections, cowork, agi-code,
 * agi-in-chrome, extensions, developer, exist only on Desktop, so routing a
 * web deep link on that answer landed the visitor on a modal that rendered the
 * literal string `No content for section "developer".`
 *
 * `WEB_SETTINGS_CONTENT_SECTIONS` is the exact key set of WebSettingsModal's
 * `sectionContent` map, and that map is typed against this list, so adding a
 * section without routing it, or routing one without content, is a type
 * error rather than a debug string in production.
 */
export const WEB_SETTINGS_CONTENT_SECTIONS = [
  'general',
  'appearance',
  'account',
  'team',
  'security',
  'safety',
  'privacy',
  'archived',
  'deleted-chats',
  'shared-links',
  'billing',
  'usage',
  'referrals',
  'capabilities',
  'personalization',
  'notifications',
  'voice',
  'keyboard',
  'reflect',
  'time-focus',
  'wellbeing',
  'slack',
  'help',
] as const satisfies readonly SettingsNavKey[];

/**
 * Sections that no longer have a rail entry or a pane of their own: the entry
 * that holds them stacks their section under its own, so each is an address
 * that opens that entry at the section's heading.
 */
const WEB_SETTINGS_MERGED_ADDRESS_KEYS = [
  'appearance',
  'keyboard',
  'referrals',
  'reflect',
  'safety',
  'security',
  'time-focus',
  'voice',
] as const satisfies readonly SettingsNavKey[];

export type WebSettingsMergedAddress = (typeof WEB_SETTINGS_MERGED_ADDRESS_KEYS)[number];

/** The panes the web modal renders: every section it can open, less the ones stacked into another. */
export type WebSettingsPane = Exclude<
  (typeof WEB_SETTINGS_CONTENT_SECTIONS)[number],
  WebSettingsMergedAddress
>;

/** Old section address to the entry that holds it now. */
export const WEB_SETTINGS_MERGED_ADDRESSES: Readonly<
  Record<WebSettingsMergedAddress, WebSettingsPane>
> = {
  security: 'account',
  referrals: 'billing',
  appearance: 'general',
  keyboard: 'general',
  voice: 'capabilities',
  safety: 'privacy',
  reflect: 'wellbeing',
  'time-focus': 'wellbeing',
};

/**
 * What each stacked entry holds, in the order its sections are stacked: the
 * entry's own section first, then the sections folded into it.
 */
export const WEB_SETTINGS_STACKED_SECTIONS: Readonly<
  Partial<Record<WebSettingsPane, readonly (WebSettingsPane | WebSettingsMergedAddress)[]>>
> = {
  account: ['account', 'security'],
  billing: ['billing', 'referrals'],
  general: ['general', 'appearance', 'keyboard'],
  capabilities: ['capabilities', 'voice'],
  privacy: ['privacy', 'safety'],
  wellbeing: ['time-focus', 'reflect'],
};

/**
 * Sections that were folded into another pane. Their addresses keep working,
 * so a saved `/settings/memory` link opens the pane that now holds Memory.
 */
export const WEB_SETTINGS_SECTION_ALIASES = {
  memory: 'personalization',
} as const satisfies Partial<Record<SettingsNavKey, WebSettingsPane>>;

type WebSettingsSectionAlias = keyof typeof WEB_SETTINGS_SECTION_ALIASES;

/**
 * Addresses a notice opens that name one task inside a pane. The web opens the
 * pane that holds the task; the phone app, whose settings are split
 * differently, opens its own screen for the task.
 */
export const WEB_SETTINGS_TASK_SECTIONS = {
  'account-deletion': 'account',
} as const satisfies Record<string, WebSettingsPane>;

type WebSettingsTaskSection = keyof typeof WEB_SETTINGS_TASK_SECTIONS;

/** Parts of a pane that a link inside Settings scrolls to, and the pane each is in. */
const WEB_SETTINGS_PLACES = {
  'chrome-pairing': 'capabilities',
} as const satisfies Record<string, WebSettingsPane>;

export type WebSettingsPlace = keyof typeof WEB_SETTINGS_PLACES;

function isPlace(section: string): section is WebSettingsPlace {
  return Object.hasOwn(WEB_SETTINGS_PLACES, section);
}

/** The section to name in an address: a place has none of its own, so it is that of its pane. */
export function addressedWebSettingsSection(section: string): string {
  return isPlace(section) ? WEB_SETTINGS_PLACES[section] : section;
}

/** A section a link may address: a pane, or an alias that opens one. */
export type WebSettingsContentSection =
  WebSettingsPane | WebSettingsSectionAlias | WebSettingsMergedAddress;

export const LOCAL_MODELS_SETTINGS_SECTION: WebSettingsContentSection = 'capabilities';

/**
 * Sections whose pane the web modal builds itself, outside the shared shell's
 * `sectionContent` map. `skills` and `connectors` are addresses of the one
 * Plugins pane, each opening it on its own kind.
 */
export const WEB_SETTINGS_BUILT_IN_SECTIONS = [
  'connectors',
  'skills',
  'plugins',
] as const satisfies readonly SettingsNavKey[];

export const PLUGINS_PANE_SECTION = 'plugins';

export type PluginsFilter = 'all' | 'connectors' | 'skills';

const PLUGINS_PANE_FILTERS: Readonly<Record<string, PluginsFilter>> = {
  plugins: 'all',
  connectors: 'connectors',
  skills: 'skills',
};

function isMergedAddress(section: string): section is WebSettingsMergedAddress {
  return Object.hasOwn(WEB_SETTINGS_MERGED_ADDRESSES, section);
}

/**
 * The pane a section address opens. Skills and Connectors have no rail entry of
 * their own any more, so both address the Plugins pane; a section stacked into
 * another entry opens that entry.
 */
export function webSettingsPaneFor(section: string): string {
  if (Object.hasOwn(PLUGINS_PANE_FILTERS, section)) return PLUGINS_PANE_SECTION;
  if (isMergedAddress(section)) return WEB_SETTINGS_MERGED_ADDRESSES[section];
  if (isPlace(section)) return WEB_SETTINGS_PLACES[section];
  return canonicalWebSettingsSection(section);
}

/** The stacked section or the place an address scrolls to inside its pane, or null for the top of the pane. */
export function webSettingsAnchorFor(section: string): string | null {
  return isMergedAddress(section) || isPlace(section) ? section : null;
}

/**
 * Whether opening `target` from `current` stays inside the pane already on
 * screen. A link that only scrolls to a section of the open pane loses nothing,
 * so it must not ask to discard the pane's unsaved edits.
 */
export function isSamePane(current: string, target: string): boolean {
  return webSettingsPaneFor(current) === webSettingsPaneFor(target);
}

/** The kind the Plugins pane opens on for a section address, or null for any other pane. */
export function pluginsFilterFor(section: string): PluginsFilter | null {
  return Object.hasOwn(PLUGINS_PANE_FILTERS, section) ? PLUGINS_PANE_FILTERS[section]! : null;
}

/**
 * Sections that exist only when the page is running inside the desktop shell.
 *
 * They are typed apart from `WEB_SETTINGS_CONTENT_SECTIONS` so the modal's
 * `sectionContent` map stays exhaustive over the sections a browser can reach,
 * and so a `?settings=desktop` deep link opened in a browser falls back to
 * general rather than rendering a panel with no shell behind it.
 */
export const WEB_SETTINGS_HOSTED_SECTIONS = [
  'desktop',
  'computer-use',
  'browser-pane',
  'local-mcp',
  'storage',
] as const satisfies readonly SettingsNavKey[];

export type WebSettingsHostedSection = (typeof WEB_SETTINGS_HOSTED_SECTIONS)[number];

const WEB_SETTINGS_SECTION_SET: ReadonlySet<string> = new Set<string>([
  ...WEB_SETTINGS_CONTENT_SECTIONS,
  ...WEB_SETTINGS_BUILT_IN_SECTIONS,
]);

function aliasTarget(value: string): WebSettingsPane | undefined {
  if (Object.hasOwn(WEB_SETTINGS_SECTION_ALIASES, value)) {
    return WEB_SETTINGS_SECTION_ALIASES[value as WebSettingsSectionAlias];
  }
  return Object.hasOwn(WEB_SETTINGS_TASK_SECTIONS, value)
    ? WEB_SETTINGS_TASK_SECTIONS[value as WebSettingsTaskSection]
    : undefined;
}

/** The pane a section name opens on web: an alias's target, otherwise itself. */
export function canonicalWebSettingsSection(value: string): string {
  return aliasTarget(value) ?? value;
}

const WEB_SETTINGS_HOSTED_SECTION_SET: ReadonlySet<string> = new Set<string>(
  WEB_SETTINGS_HOSTED_SECTIONS,
);

export function isWebSettingsSection(value: string, hosted = false): boolean {
  if (WEB_SETTINGS_SECTION_SET.has(canonicalWebSettingsSection(value))) return true;
  return hosted && WEB_SETTINGS_HOSTED_SECTION_SET.has(value);
}

export const WEB_SETTINGS_FALLBACK_SECTION = 'general';

/**
 * Which section a requested one actually opens.
 *
 * A link to a desktop-only section still means "open settings" in a browser,
 * so it lands on the first section rather than doing nothing at all, which is
 * what a link that silently no-ops looks like to whoever sent it. A name that
 * is no section anywhere answers null and opens nothing.
 */
export function resolveWebSettingsSection(value: string, hosted = false): string | null {
  const canonical = canonicalWebSettingsSection(value);
  if (WEB_SETTINGS_SECTION_SET.has(canonical)) return canonical;
  if (!WEB_SETTINGS_HOSTED_SECTION_SET.has(value)) return null;
  return hosted ? value : WEB_SETTINGS_FALLBACK_SECTION;
}

export const SETTINGS_DEEP_LINK_QUERY_KEY = 'settings';

export function settingsSectionPath(
  section: WebSettingsContentSection | WebSettingsHostedSection,
): string {
  return `/settings/${section}`;
}
