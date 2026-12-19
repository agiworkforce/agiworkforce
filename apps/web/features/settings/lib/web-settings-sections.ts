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
  'slack',
  'help',
] as const satisfies readonly SettingsNavKey[];

export type WebSettingsPane = (typeof WEB_SETTINGS_CONTENT_SECTIONS)[number];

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

/** A section a link may address: a pane, or an alias that opens one. */
export type WebSettingsContentSection = WebSettingsPane | WebSettingsSectionAlias;

export const LOCAL_MODELS_SETTINGS_SECTION: WebSettingsContentSection = 'capabilities';

/**
 * Sections the shared SettingsModal shell renders itself from the adapter,
 * with no entry in `sectionContent`.
 */
export const WEB_SETTINGS_BUILT_IN_SECTIONS = [
  'connectors',
  'skills',
  'plugins',
] as const satisfies readonly SettingsNavKey[];

/**
 * Web shows connectors, skills and plugin packs together on the Plugins pane,
 * the way the leaders group them. `connectors` and `skills` stay real sections
 * so every address that names them still works: each opens Plugins with that
 * kind selected, and `plugins` opens it showing every kind.
 */
export const WEB_SETTINGS_PLUGINS_PANE = 'plugins';

export type WebPluginsFilter = 'all' | 'connectors' | 'skills';

const WEB_PLUGINS_KIND_SECTIONS: ReadonlySet<string> = new Set(['connectors', 'skills']);

/**
 * Sections web shows as headed blocks inside another pane, so the rail stays a
 * short grouped list the way the leaders keep theirs. Each keeps its own
 * address, which opens that pane scrolled to its block. Order within a pane
 * follows this list.
 */
export const WEB_SETTINGS_MERGED_BLOCKS = {
  voice: 'general',
  keyboard: 'general',
  security: 'account',
  referrals: 'billing',
  reflect: 'time-focus',
} as const satisfies Partial<Record<WebSettingsPane, WebSettingsPane>>;

type WebSettingsMergedBlock = keyof typeof WEB_SETTINGS_MERGED_BLOCKS;

function mergedTarget(section: string): WebSettingsPane | undefined {
  return Object.hasOwn(WEB_SETTINGS_MERGED_BLOCKS, section)
    ? WEB_SETTINGS_MERGED_BLOCKS[section as WebSettingsMergedBlock]
    : undefined;
}

/** The panes that hold merged blocks, each with its own section first. */
export function webSettingsBlocksFor(pane: string): WebSettingsPane[] {
  const merged = (Object.keys(WEB_SETTINGS_MERGED_BLOCKS) as WebSettingsMergedBlock[]).filter(
    (block) => WEB_SETTINGS_MERGED_BLOCKS[block] === pane,
  );
  return merged.length > 0 ? [pane as WebSettingsPane, ...merged] : [];
}

/**
 * The pane a section shows on web: Plugins for a kind it holds, the pane a
 * merged block lives in, otherwise itself.
 */
export function webSettingsPaneFor(section: string): string {
  if (WEB_PLUGINS_KIND_SECTIONS.has(section)) return WEB_SETTINGS_PLUGINS_PANE;
  return mergedTarget(section) ?? section;
}

/** Which kind the Plugins pane shows for a section. */
export function webPluginsFilterFor(section: string): WebPluginsFilter {
  return section === 'connectors' || section === 'skills' ? section : 'all';
}

/** The section whose address names a Plugins kind filter. */
export function webSectionForPluginsFilter(filter: WebPluginsFilter): string {
  return filter === 'all' ? WEB_SETTINGS_PLUGINS_PANE : filter;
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

export function settingsSectionPath(section: WebSettingsContentSection): string {
  return `/settings/${section}`;
}
