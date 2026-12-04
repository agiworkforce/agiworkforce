import { Palette, UserRoundPen } from 'lucide-react';
import {
  SETTINGS_NAV_GROUPS_WEB_RAIL,
  SETTINGS_NAV_GROUP_CUSTOMIZE,
  SETTINGS_NAV_GROUP_DESKTOP_APP,
  SETTINGS_NAV_GROUP_ID_CUSTOMIZE,
  SETTINGS_NAV_GROUP_SETTINGS,
} from '@agiworkforce/ui';
import type { SettingsNavGroupResolved, SettingsNavItem, SettingsNavKey } from '@agiworkforce/ui';
import { featureDefinition, featureMaturityLabel } from '@agiworkforce/types';
import {
  canonicalWebSettingsSection,
  isWebSettingsPart,
  isWebSettingsSection,
  type WebSettingsPart,
} from '../lib/web-settings-sections';

const APPEARANCE_NAV_ITEM: SettingsNavItem = {
  key: 'appearance',
  label: 'Appearance',
  icon: Palette,
  keywords: [],
};

const PERSONALIZATION_NAV_ITEM: SettingsNavItem = {
  key: 'personalization',
  label: 'Personalization',
  icon: UserRoundPen,
  keywords: [
    'memory',
    'memories',
    'facts',
    'remember',
    'manage memories',
    'custom instructions',
    'instructions',
    'about you',
    'nickname',
    'style',
    'tone',
    'characteristics',
  ],
};

type SettingsNavFields = NonNullable<SettingsNavItem['fields']>;

export const WEB_SETTINGS_NAV_FIELDS: Partial<Record<SettingsNavKey, SettingsNavFields>> = {
  general: [
    { label: 'Reasoning effort', keywords: ['thinking'] },
    { label: 'Send with Enter', keywords: ['enter key', 'new line'] },
    { label: 'Show follow-up suggestions in chats', keywords: ['suggested replies'] },
    { label: 'Follow-up behavior' },
    { label: 'Dictation' },
    { label: 'Dictation language' },
  ],
  appearance: [
    { label: 'Theme', keywords: ['dark mode', 'light mode'] },
    { label: 'Accent colour', keywords: ['accent color'] },
    { label: 'Contrast', keywords: ['high contrast'] },
    { label: 'Motion', keywords: ['reduce motion', 'animation'] },
    { label: 'Chat font', keywords: ['typeface', 'sans serif', 'dyslexic', 'dyslexia'] },
    { label: 'Chat text size', keywords: ['font size'] },
    { label: 'Wrap long code lines', keywords: ['code block', 'word wrap'] },
    { label: 'Code theme', keywords: ['syntax highlighting'] },
  ],
  notifications: [
    { label: 'Reply ready' },
    { label: 'Scheduled task finished', keywords: ['scheduled tasks'] },
    { label: 'Security alerts', keywords: ['sign-in alert', 'new device'] },
    { label: 'Agent run updates', keywords: ['push notifications'] },
  ],
  capabilities: [
    {
      label: 'Cloud code execution and file creation',
      keywords: ['sandbox', 'run code', 'file creation'],
    },
    { label: 'Default approval for tool actions', keywords: ['approvals', 'ask before'] },
  ],
  personalization: [
    { label: 'Response style' },
    { label: 'Response length' },
    { label: 'Technical level' },
    { label: 'Preferred formatting', keywords: ['markdown'] },
    { label: 'Response language', keywords: ['reply language'] },
    { label: 'Warmth' },
    { label: 'Enthusiasm' },
    { label: 'Headers and lists' },
    { label: 'Emoji' },
    { label: 'Apply instructions for AGI' },
    { label: 'Persistent memory' },
    { label: 'Save memories from chats' },
    { label: 'Search past chats', keywords: ['chat history', 'reference chats'] },
    { label: 'Include sensitive topics in memory' },
    { label: 'Allow memory generation from tool-assisted chats' },
  ],
};

export const HOSTED_SETTINGS_NAV_FIELDS: Partial<Record<SettingsNavKey, SettingsNavFields>> = {
  capabilities: [
    { label: 'Remote Control', keywords: ['phone', 'pair', 'control remotely'] },
    { label: 'Chrome', keywords: ['browser pairing', 'pair browser'] },
  ],
  desktop: [
    { label: 'Run on startup', keywords: ['launch at login', 'open at login'] },
    { label: 'Menu bar', keywords: ['tray'] },
    { label: 'Keep computer awake', keywords: ['prevent sleep', 'sleep', 'caffeinate'] },
  ],
  'computer-use': [
    { label: 'Any app', keywords: ['control apps', 'mouse', 'keyboard'] },
    { label: 'Allowed apps', keywords: ['app permissions'] },
    { label: 'Refused apps', keywords: ['denied apps', 'block app', 'add app'] },
  ],
  'browser-pane': [
    { label: 'Allowed sites', keywords: ['site permissions'] },
    { label: 'Blocked sites', keywords: ['block site'] },
    { label: 'Clear browsing data', keywords: ['cookies', 'sign out of sites'] },
  ],
  'local-mcp': [
    { label: 'Local MCP servers', keywords: ['add mcp server', 'mcp config', 'server logs'] },
  ],
  storage: [
    { label: 'Web cache', keywords: ['clear cache'] },
    { label: 'Old logs', keywords: ['delete logs'] },
    { label: 'Temporary command files', keywords: ['scratch', 'temp files'] },
  ],
};

function withFields(
  items: SettingsNavItem[],
  ...sources: Partial<Record<SettingsNavKey, SettingsNavFields>>[]
): SettingsNavItem[] {
  return items.map((item) => {
    const fields = sources.flatMap((source) => source[item.key] ?? []);
    return fields.length > 0 ? { ...item, fields: [...(item.fields ?? []), ...fields] } : item;
  });
}

export const SETTINGS_NAV_FEATURES: Partial<Record<SettingsNavKey, string>> = {
  'computer-use': 'computer_use',
  plugins: 'plugins',
};

function withMaturityLabels(items: SettingsNavItem[]): SettingsNavItem[] {
  return items.map((item) => {
    const featureId = SETTINGS_NAV_FEATURES[item.key];
    const definition = featureId ? featureDefinition(featureId) : null;
    const maturityLabel = definition ? featureMaturityLabel(definition.maturity) : null;
    return maturityLabel ? { ...item, maturityLabel } : item;
  });
}

interface WebSettingsNavPlacement {
  item: SettingsNavItem;
  after: SettingsNavKey;
}

export const WEB_SETTINGS_NAV_PLACEMENTS: readonly WebSettingsNavPlacement[] = [
  { item: APPEARANCE_NAV_ITEM, after: 'general' },
  { item: PERSONALIZATION_NAV_ITEM, after: 'notifications' },
];

export const WEB_SETTINGS_NAV_KEYWORDS: Partial<Record<SettingsNavKey, string[]>> = {
  general: [
    'profile',
    'name',
    'photo',
    'voice',
    'speech',
    'tts',
    'microphone',
    'audio',
    'dictation',
    'keyboard',
    'shortcuts',
    'keyboard shortcuts',
    'keybindings',
    'hotkeys',
    'key combination',
  ],
};

function withWebKeywords(items: SettingsNavItem[]): SettingsNavItem[] {
  return items.map((item) => {
    const keywords = WEB_SETTINGS_NAV_KEYWORDS[item.key];
    return keywords ? { ...item, keywords } : item;
  });
}

function placeWebItems(items: SettingsNavItem[]): SettingsNavItem[] {
  return WEB_SETTINGS_NAV_PLACEMENTS.reduce((placed, { item, after }) => {
    const anchor = placed.findIndex((entry) => entry.key === after);
    if (anchor === -1) return placed;
    return [...placed.slice(0, anchor + 1), item, ...placed.slice(anchor + 1)];
  }, items);
}

export const WEB_SETTINGS_NAV_GROUPS: SettingsNavGroupResolved[] = SETTINGS_NAV_GROUPS_WEB_RAIL.map(
  (group) => ({
    ...group,
    items: withMaturityLabels(
      withFields(placeWebItems(withWebKeywords(group.items)), WEB_SETTINGS_NAV_FIELDS),
    ),
  }),
);

/**
 * Inside the desktop shell the rail keeps its labels. The shell's own group
 * sits beside the web one, with a General of its own, so the groups have to be
 * told apart by name: the chat prompt sends people to "General under
 * Settings". The web groups merge into Settings, and Customize stays apart.
 */
const hostedItems = (customize: boolean) =>
  WEB_SETTINGS_NAV_GROUPS.filter(
    (group) => (group.id === SETTINGS_NAV_GROUP_ID_CUSTOMIZE) === customize,
  ).flatMap((group) => group.items);

export const HOSTED_SETTINGS_NAV_GROUPS: SettingsNavGroupResolved[] = [
  { label: SETTINGS_NAV_GROUP_SETTINGS, items: hostedItems(false) },
  SETTINGS_NAV_GROUP_DESKTOP_APP,
  { label: SETTINGS_NAV_GROUP_CUSTOMIZE, items: hostedItems(true) },
].map((group) => ({
  ...group,
  items: withMaturityLabels(withFields(group.items, HOSTED_SETTINGS_NAV_FIELDS)),
}));

const SECTION_PATH_ALIASES: ReadonlyArray<readonly [prefix: string, section: string]> = [
  ['/connectors', 'connectors'],
  ['/skills', 'skills'],
  ['/apps', 'plugins'],
];

/** The part of a pane's page a `/settings/<part>` address names, if it names one. */
export function settingsPartFromPath(pathname: string | null): WebSettingsPart | null {
  const segment = pathname ? /^\/settings\/([^/]+)/.exec(pathname)?.[1] : undefined;
  return segment && isWebSettingsPart(segment) ? segment : null;
}

export function settingsSectionFromPath(pathname: string | null): string | null {
  if (!pathname) return null;
  const segment = /^\/settings\/([^/]+)/.exec(pathname)?.[1];
  if (segment && isWebSettingsSection(segment)) return canonicalWebSettingsSection(segment);
  return SECTION_PATH_ALIASES.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? null;
}
