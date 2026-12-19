import { Keyboard, Mic, Palette, UserRoundPen } from 'lucide-react';
import {
  SETTINGS_NAV_GROUPS_WEB,
  SETTINGS_NAV_GROUP_DESKTOP_APP,
  SETTINGS_NAV_KEYWORDS,
} from '@agiworkforce/ui/settings-nav';
import type {
  SettingsNavGroupResolved,
  SettingsNavItem,
  SettingsNavKey,
} from '@agiworkforce/ui/settings-nav';
import type { SettingsNavBadge } from '@agiworkforce/ui';
import { featureDefinition, featureMaturityLabel } from '@agiworkforce/types';
import {
  canonicalWebSettingsSection,
  isWebSettingsSection,
  webSettingsBlocksFor,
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

const VOICE_NAV_ITEM: SettingsNavItem = {
  key: 'voice',
  label: 'Voice',
  icon: Mic,
  keywords: ['speech', 'tts', 'microphone', 'audio', 'dictation'],
};

const KEYBOARD_NAV_ITEM: SettingsNavItem = {
  key: 'keyboard',
  label: 'Keyboard',
  icon: Keyboard,
  keywords: ['shortcuts', 'keyboard shortcuts', 'keybindings', 'hotkeys', 'key combination'],
};

type SettingsNavFields = NonNullable<SettingsNavItem['fields']>;

export const WEB_SETTINGS_NAV_FIELDS: Partial<Record<SettingsNavKey, SettingsNavFields>> = {
  general: [
    { label: 'Reasoning effort', keywords: ['thinking'] },
    { label: 'Send with Enter', keywords: ['enter key', 'new line'] },
    { label: 'Show follow-up suggestions in chats', keywords: ['suggested replies'] },
    { label: 'Follow-up behavior' },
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
  voice: [{ label: 'Dictation' }, { label: 'Dictation language' }],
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
};

const PLUGIN_PACKS_FEATURE = 'plugins';

/**
 * The Plugins entry now also holds released connectors and skills, so the
 * plugin packs' maturity is shown beside the packs on that pane, not on the
 * entry itself.
 */
export function pluginPacksMaturityLabel(): string | null {
  const definition = featureDefinition(PLUGIN_PACKS_FEATURE);
  return definition ? featureMaturityLabel(definition.maturity) : null;
}

/** Rail entries web folds into the Plugins entry; their addresses open its kind filter. */
export const WEB_SETTINGS_FOLDED_INTO_PLUGINS: readonly SettingsNavKey[] = ['connectors', 'skills'];

const PLUGINS_NAV_KEYWORDS = [
  'connectors',
  'connector',
  'skills',
  'skill',
  'mcp',
  'integration',
  'integrations',
];

function foldIntoPlugins(items: SettingsNavItem[]): SettingsNavItem[] {
  return items
    .filter((item) => !WEB_SETTINGS_FOLDED_INTO_PLUGINS.includes(item.key))
    .map((item) =>
      item.key === 'plugins'
        ? { ...item, keywords: [...(item.keywords ?? []), ...PLUGINS_NAV_KEYWORDS] }
        : item,
    );
}

/** A count on a folded entry, such as connectors needing reconnection, shows on Plugins. */
export function foldNavBadges(
  badges: Partial<Record<string, SettingsNavBadge>> | undefined,
): Partial<Record<string, SettingsNavBadge>> | undefined {
  if (!badges) return undefined;
  const folded: Partial<Record<string, SettingsNavBadge>> = {};
  for (const [key, badge] of Object.entries(badges)) {
    if (!badge) continue;
    const target = WEB_SETTINGS_FOLDED_INTO_PLUGINS.includes(key as SettingsNavKey)
      ? 'plugins'
      : key;
    const existing = folded[target];
    folded[target] = existing
      ? {
          count: existing.count + badge.count,
          description: `${existing.description} ${badge.description}`,
        }
      : badge;
  }
  return folded;
}

function withMaturityLabels(items: SettingsNavItem[]): SettingsNavItem[] {
  return items.map((item) => {
    const featureId = SETTINGS_NAV_FEATURES[item.key];
    const definition = featureId ? featureDefinition(featureId) : null;
    const maturityLabel = definition ? featureMaturityLabel(definition.maturity) : null;
    return maturityLabel ? { ...item, maturityLabel } : item;
  });
}

/** Entries web adds to the shared list; the rail decides where each one goes. */
export const WEB_SETTINGS_EXTRA_NAV_ITEMS: readonly SettingsNavItem[] = [
  APPEARANCE_NAV_ITEM,
  PERSONALIZATION_NAV_ITEM,
  VOICE_NAV_ITEM,
  KEYBOARD_NAV_ITEM,
];

export const WEB_SETTINGS_NAV_KEYWORDS: Partial<Record<SettingsNavKey, string[]>> = {
  general: ['profile', 'name', 'photo'],
};

function withWebKeywords(items: SettingsNavItem[]): SettingsNavItem[] {
  return items.map((item) => {
    const keywords = WEB_SETTINGS_NAV_KEYWORDS[item.key];
    return keywords ? { ...item, keywords } : item;
  });
}

/** Every web settings section, before the kinds Plugins holds are folded into it. */
const WEB_SETTINGS_UNFOLDED_NAV_ITEMS: SettingsNavItem[] = withWebKeywords([
  ...SETTINGS_NAV_GROUPS_WEB.flatMap((group) => group.items),
  ...WEB_SETTINGS_EXTRA_NAV_ITEMS,
]);

/** Every web settings entry, before it is placed in the rail. */
const WEB_SETTINGS_NAV_ITEMS: SettingsNavItem[] = withMaturityLabels(
  withFields(foldIntoPlugins(WEB_SETTINGS_UNFOLDED_NAV_ITEMS), WEB_SETTINGS_NAV_FIELDS),
);

const WEB_SETTINGS_NAV_ITEM_BY_KEY: ReadonlyMap<SettingsNavKey, SettingsNavItem> = new Map(
  WEB_SETTINGS_NAV_ITEMS.map((item) => [item.key, item]),
);

/** Each entry's default label, for the headed blocks of a merged pane. */
export const WEB_SETTINGS_SECTION_LABELS: Readonly<Partial<Record<SettingsNavKey, string>>> =
  Object.fromEntries(WEB_SETTINGS_NAV_ITEMS.map((item) => [item.key, item.label]));

/**
 * The rail: three unlabelled groups divided by a rule, the shape the leaders
 * use (account and money; how the assistant behaves; what plugs into it).
 * Sections merged into a pane (`WEB_SETTINGS_MERGED_BLOCKS`) and the kinds
 * Plugins holds are reached through their pane, not listed here.
 */
export const WEB_SETTINGS_RAIL: readonly (readonly SettingsNavKey[])[] = [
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
];

/**
 * The sections each rail entry shows inside its pane, under the names they had
 * as entries of their own: its merged blocks, and for Plugins the kinds it
 * holds. Whatever tells a person where a setting lives reads this, so a section
 * that left the rail is still found by name.
 */
export const WEB_SETTINGS_HELD_SECTION_LABELS: ReadonlyMap<SettingsNavKey, readonly string[]> =
  new Map(
    WEB_SETTINGS_RAIL.flat().flatMap((key) => {
      const sections: readonly string[] = [
        ...webSettingsBlocksFor(key).slice(1),
        ...(key === 'plugins' ? WEB_SETTINGS_FOLDED_INTO_PLUGINS : []),
      ];
      const held = sections.flatMap((section) => {
        const label = WEB_SETTINGS_UNFOLDED_NAV_ITEMS.find((item) => item.key === section)?.label;
        return label ? [label] : [];
      });
      return held.length > 0 ? [[key, held] as const] : [];
    }),
  );

/** An entry that holds merged blocks is also found by their names and fields. */
function withMergedBlocks(item: SettingsNavItem): SettingsNavItem {
  const blocks = webSettingsBlocksFor(item.key).slice(1);
  if (blocks.length === 0) return item;
  const merged = blocks.flatMap((key) => {
    const block = WEB_SETTINGS_NAV_ITEM_BY_KEY.get(key);
    return block ? [block] : [];
  });
  const keywordsOf = (entry: SettingsNavItem) =>
    entry.keywords ?? SETTINGS_NAV_KEYWORDS[entry.key] ?? [];
  return {
    ...item,
    keywords: [
      ...keywordsOf(item),
      ...merged.flatMap((block) => [block.label.toLowerCase(), ...keywordsOf(block)]),
    ],
    fields: [...(item.fields ?? []), ...merged.flatMap((block) => block.fields ?? [])],
  };
}

function railGroup(keys: readonly SettingsNavKey[]): SettingsNavGroupResolved {
  return {
    items: keys.flatMap((key) => {
      const item = WEB_SETTINGS_NAV_ITEM_BY_KEY.get(key);
      return item ? [withMergedBlocks(item)] : [];
    }),
  };
}

export const WEB_SETTINGS_NAV_GROUPS: SettingsNavGroupResolved[] = WEB_SETTINGS_RAIL.map(railGroup);

/**
 * The shell's own settings sit before the last group, and only when there is
 * a shell: a browser has nothing behind that group to configure. The group
 * keeps its label so its General entry does not read as the app's General.
 */
export const HOSTED_SETTINGS_NAV_GROUPS: SettingsNavGroupResolved[] = [
  ...WEB_SETTINGS_NAV_GROUPS.slice(0, -1),
  SETTINGS_NAV_GROUP_DESKTOP_APP,
  ...WEB_SETTINGS_NAV_GROUPS.slice(-1),
].map((group) => ({
  ...group,
  items: withMaturityLabels(withFields(group.items, HOSTED_SETTINGS_NAV_FIELDS)),
}));

const SECTION_PATH_ALIASES: ReadonlyArray<readonly [prefix: string, section: string]> = [
  ['/connectors', 'connectors'],
  ['/skills', 'skills'],
  ['/apps', 'plugins'],
];

export function settingsSectionFromPath(pathname: string | null): string | null {
  if (!pathname) return null;
  const segment = /^\/settings\/([^/]+)/.exec(pathname)?.[1];
  if (segment && isWebSettingsSection(segment)) return canonicalWebSettingsSection(segment);
  return SECTION_PATH_ALIASES.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? null;
}
