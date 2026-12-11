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
  'safety',
  'privacy',
  'archived',
  'deleted-chats',
  'shared-links',
  'billing',
  'usage',
  'capabilities',
  'personalization',
  'notifications',
  'wellbeing',
  'help',
] as const satisfies readonly SettingsNavKey[];

export type WebSettingsPane = (typeof WEB_SETTINGS_CONTENT_SECTIONS)[number];

/**
 * Sections the shared SettingsModal shell renders itself from the adapter,
 * with no entry in `sectionContent`.
 */
export const WEB_SETTINGS_BUILT_IN_SECTIONS = [
  'connectors',
  'skills',
  'plugins',
] as const satisfies readonly SettingsNavKey[];

export type WebSettingsBuiltInSection = (typeof WEB_SETTINGS_BUILT_IN_SECTIONS)[number];

/**
 * Sections that are a part of another pane's page. Their addresses keep
 * working: `/settings/security` opens Account scrolled to its Security part,
 * and settings search still finds each by its old label.
 */
export const WEB_SETTINGS_PARTS = {
  security: 'account',
  team: 'account',
  referrals: 'account',
  reflect: 'wellbeing',
  'time-focus': 'wellbeing',
  slack: 'connectors',
  voice: 'general',
  keyboard: 'general',
} as const satisfies Partial<Record<SettingsNavKey, WebSettingsPane | WebSettingsBuiltInSection>>;

export type WebSettingsPart = keyof typeof WEB_SETTINGS_PARTS;

/**
 * Sections that were folded into another pane. A saved `/settings/memory`
 * link opens the pane that now holds Memory.
 */
export const WEB_SETTINGS_SECTION_ALIASES = {
  memory: 'personalization',
  ...WEB_SETTINGS_PARTS,
} as const satisfies Partial<Record<SettingsNavKey, WebSettingsPane | WebSettingsBuiltInSection>>;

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

function aliasTarget(value: string): WebSettingsPane | WebSettingsBuiltInSection | undefined {
  if (Object.hasOwn(WEB_SETTINGS_SECTION_ALIASES, value)) {
    return WEB_SETTINGS_SECTION_ALIASES[value as WebSettingsSectionAlias];
  }
  return Object.hasOwn(WEB_SETTINGS_TASK_SECTIONS, value)
    ? WEB_SETTINGS_TASK_SECTIONS[value as WebSettingsTaskSection]
    : undefined;
}

/** Whether a section name addresses a part of another pane's page. */
export function isWebSettingsPart(value: string): value is WebSettingsPart {
  return Object.hasOwn(WEB_SETTINGS_PARTS, value);
}

/** The pane a section name opens on web: an alias's target, otherwise itself. */
export function canonicalWebSettingsSection(value: string): string {
  return aliasTarget(value) ?? value;
}

/**
 * The part a `#settings/<part>` hash names. The shared hash parser answers
 * with the pane an alias opens, which drops the part, so the part is read from
 * the same segment here.
 */
export function webSettingsPartFromHash(hash: string): WebSettingsPart | null {
  const [prefix, slug] = (hash.startsWith('#') ? hash.slice(1) : hash).split('/');
  return prefix === 'settings' && slug && isWebSettingsPart(slug) ? slug : null;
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
  if (isWebSettingsPart(value)) return value;
  const canonical = canonicalWebSettingsSection(value);
  if (WEB_SETTINGS_SECTION_SET.has(canonical)) return canonical;
  if (!WEB_SETTINGS_HOSTED_SECTION_SET.has(value)) return null;
  return hosted ? value : WEB_SETTINGS_FALLBACK_SECTION;
}

export const SETTINGS_DEEP_LINK_QUERY_KEY = 'settings';

export function settingsSectionPath(section: WebSettingsContentSection): string {
  return `/settings/${section}`;
}

const SETTINGS_PART_ID_PREFIX = 'settings-part-';

/** The element id of a part's block in its pane, where a link scrolls to. */
export function settingsPartId(part: WebSettingsPart): string {
  return `${SETTINGS_PART_ID_PREFIX}${part}`;
}
