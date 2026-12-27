import { HeartPulse, Keyboard, Mic, Palette, Puzzle, UserRoundPen } from 'lucide-react';
import {
  SETTINGS_NAV_GROUPS_WEB,
  SETTINGS_NAV_GROUP_DESKTOP_APP,
  SETTINGS_NAV_GROUP_SETTINGS,
  SETTINGS_NAV_KEYWORDS,
} from '@agiworkforce/ui/settings-nav';
import type {
  SettingsNavGroupResolved,
  SettingsNavItem,
  SettingsNavKey,
} from '@agiworkforce/ui/settings-nav';
import { featureDefinition, featureMaturityLabel } from '@agiworkforce/types';
import {
  WEB_SETTINGS_STACKED_SECTIONS,
  canonicalWebSettingsSection,
  isWebSettingsSection,
  type WebSettingsPane,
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

/**
 * Skills, Connectors and Plugins are one pane. The entry carries the words
 * that used to find each of them, so settings search still lands here.
 */
const PLUGINS_NAV_ITEM: SettingsNavItem = {
  key: 'plugins',
  label: 'Plugins',
  icon: Puzzle,
  // The words for the kinds sit on the kind fields below, so a search for one of
  // them opens that kind and not the list on All.
  keywords: ['marketplace', 'extensions', 'customize'],
};

const WELLBEING_NAV_ITEM: SettingsNavItem = {
  key: 'wellbeing',
  label: 'Wellbeing',
  icon: HeartPulse,
  keywords: ['wellbeing', 'well-being', 'breaks', 'quiet hours', 'focus'],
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
    { label: 'Suggest follow-ups after web searches', keywords: ['suggested replies'] },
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
    {
      // Its other rows show only while it is on, so a search for one of them
      // lands on the switch that shows them.
      label: 'Write anywhere',
      keywords: [
        'quick write',
        'dictate into other apps',
        'dictate key',
        'speak key',
        'type key',
        'hold to talk',
        'clean up dictation',
        'show words as you speak',
        'words to recognize',
        'custom words',
        'writing model',
        'read the window for context',
        'recognize speech',
        'speech on this mac',
        'mute other audio while you speak',
        'apps quick write never types into',
        'keep a list of requests',
        'hands-free',
        'tap twice to keep listening',
      ],
    },
    { label: 'Ask where to save downloads', keywords: ['download folder', 'save location'] },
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

function withMaturityLabels(items: SettingsNavItem[]): SettingsNavItem[] {
  return items.map((item) => {
    const featureId = SETTINGS_NAV_FEATURES[item.key];
    const definition = featureId ? featureDefinition(featureId) : null;
    const maturityLabel = definition ? featureMaturityLabel(definition.maturity) : null;
    return maturityLabel ? { ...item, maturityLabel } : item;
  });
}

/**
 * The rail, in the groups the leaders use: who you are and what you pay, how it
 * works for you, then the things you add. A gap between groups, with no line or printed heading. Each group
 * keeps its name for assistive technology and for anything that lists the
 * groups, without printing it. Help is a link under the rail, not an entry.
 */
export const WEB_SETTINGS_RAIL_GROUPS: ReadonlyArray<{
  label: string;
  keys: readonly SettingsNavKey[];
}> = [
  { label: 'Account and billing', keys: ['account', 'billing', 'usage'] },
  {
    label: SETTINGS_NAV_GROUP_SETTINGS,
    keys: ['general', 'personalization', 'capabilities', 'notifications', 'privacy', 'wellbeing'],
  },
  { label: 'Workspace and add-ons', keys: ['team', 'plugins', 'slack'] },
];

export const WEB_SETTINGS_RAIL_LAYOUT: readonly (readonly SettingsNavKey[])[] =
  WEB_SETTINGS_RAIL_GROUPS.map((group) => group.keys);

export const WEB_SETTINGS_FOOTER_LINKS = [{ key: 'help', label: 'Help' }] as const;

/** The base item for every section the web knows, before the rail regroups them. */
const BASE_ITEMS: ReadonlyMap<string, SettingsNavItem> = new Map<string, SettingsNavItem>(
  [
    ...SETTINGS_NAV_GROUPS_WEB.flatMap((group) => group.items),
    APPEARANCE_NAV_ITEM,
    PERSONALIZATION_NAV_ITEM,
    VOICE_NAV_ITEM,
    KEYBOARD_NAV_ITEM,
    PLUGINS_NAV_ITEM,
    WELLBEING_NAV_ITEM,
  ].map((item) => [item.key, item]),
);

/** The sections an entry holds besides its own, which settings search must still find. */
function foldedKeys(entryKey: string): readonly SettingsNavKey[] {
  const sections = WEB_SETTINGS_STACKED_SECTIONS[entryKey as WebSettingsPane] ?? [];
  return sections.filter((key) => key !== entryKey) as SettingsNavKey[];
}

/**
 * A section stacked under another entry is found by search as a control of that
 * entry named after the section's heading, so choosing the result scrolls to and
 * focuses that heading, in whatever language the heading is shown.
 */
function foldedSectionField(foldedKey: SettingsNavKey): SettingsNavFields[number] | null {
  const item = BASE_ITEMS.get(foldedKey);
  if (!item) return null;
  return {
    label: item.label,
    keywords: item.keywords ?? SETTINGS_NAV_KEYWORDS[foldedKey] ?? [],
  };
}

/**
 * Connectors and Skills are what a person once opened from the rail, and are the
 * kinds the Plugins list filters by now. Each is a control of the Plugins entry
 * under its old name, so a search in any language finds Plugins by it.
 */
const PLUGIN_KIND_FIELDS: SettingsNavFields = [
  {
    label: 'Connectors',
    keywords: ['connector', 'mcp', 'integrations', 'apps'],
    section: 'connectors',
  },
  { label: 'Skills', keywords: ['skill', 'slash commands'], section: 'skills' },
];

/**
 * The names a person once opened from the rail that now sit inside this entry:
 * the sections stacked under it and, for Plugins, the kinds its list filters by.
 * The assistant is told them beside the entry, so it sends a question about
 * Security or Connectors to the entry that holds it.
 */
export function webSettingsEntryHeldLabels(entryKey: string): readonly string[] {
  const stacked = foldedKeys(entryKey).flatMap((key) => {
    const label = BASE_ITEMS.get(key)?.label;
    return label ? [label] : [];
  });
  const kinds = entryKey === 'plugins' ? PLUGIN_KIND_FIELDS.map((field) => field.label) : [];
  return [...stacked, ...kinds];
}

/**
 * The English name of every section that is searched as a control of another
 * entry (stacked sections and the Plugins kinds), with its key, so the name can
 * be shown and searched in the reader's language.
 */
export const STACKED_SECTION_HEADINGS: Readonly<Record<string, string>> = Object.fromEntries([
  ...Object.values(WEB_SETTINGS_STACKED_SECTIONS)
    .flatMap((sections) => sections ?? [])
    .flatMap((key) => {
      const label = BASE_ITEMS.get(key)?.label;
      return label ? [[label, key] as const] : [];
    }),
  ...PLUGIN_KIND_FIELDS.map((field) => [field.label, field.label.toLowerCase()] as const),
]);

function railItem(key: SettingsNavKey): SettingsNavItem {
  const base = BASE_ITEMS.get(key);
  if (!base) throw new Error(`The web settings rail names ${key}, which has no nav item.`);
  const keywords = WEB_SETTINGS_NAV_KEYWORDS[key] ?? base.keywords ?? SETTINGS_NAV_KEYWORDS[key];
  const own = [
    ...(WEB_SETTINGS_NAV_FIELDS[key] ?? []),
    ...(key === 'plugins' ? PLUGIN_KIND_FIELDS : []),
  ];
  const folded = foldedKeys(key).flatMap((foldedKey) => {
    const section = foldedSectionField(foldedKey);
    return [...(section ? [section] : []), ...(WEB_SETTINGS_NAV_FIELDS[foldedKey] ?? [])];
  });
  const fields = [...own, ...folded];
  return {
    ...base,
    ...(keywords ? { keywords } : {}),
    ...(fields.length > 0 ? { fields } : {}),
  };
}

export const WEB_SETTINGS_NAV_KEYWORDS: Partial<Record<SettingsNavKey, string[]>> = {
  general: ['profile', 'name', 'photo'],
};

export const WEB_SETTINGS_NAV_GROUPS: SettingsNavGroupResolved[] = WEB_SETTINGS_RAIL_GROUPS.map(
  (group) => ({
    label: group.label,
    labelHidden: true,
    items: withMaturityLabels(group.keys.map(railItem)),
  }),
);

/**
 * The shell's own settings sit between how it works for you and what you add,
 * and only when there is a shell: a browser has nothing behind that group to
 * configure. With two entries named General in one rail, and the groups no
 * web groups not printing their headings, every group prints its name here: the
 * web's General is under Settings and the shell's under Desktop app, which is
 * how people and the assistant tell them apart.
 */
export const HOSTED_SETTINGS_NAV_GROUPS: SettingsNavGroupResolved[] = [
  ...WEB_SETTINGS_NAV_GROUPS.slice(0, 2),
  SETTINGS_NAV_GROUP_DESKTOP_APP,
  ...WEB_SETTINGS_NAV_GROUPS.slice(2),
].map((group) => {
  const printed: SettingsNavGroupResolved = { ...group };
  delete printed.labelHidden;
  return {
    ...printed,
    items: withMaturityLabels(withFields(group.items, HOSTED_SETTINGS_NAV_FIELDS)),
  };
});

/**
 * The English name of every section the web can open, for the places that name
 * one in words: the stacked headings and the checks that what the assistant
 * says to open is a name a person can find.
 */
export function webSettingsSectionLabel(section: string): string | null {
  return BASE_ITEMS.get(section)?.label ?? null;
}

/** Entry key to the labels of every section it holds, its own first. */
export function webSettingsEntrySectionLabels(entryKey: string): readonly string[] {
  const sections = WEB_SETTINGS_STACKED_SECTIONS[entryKey as WebSettingsPane] ?? [entryKey];
  return sections.map((section) => webSettingsSectionLabel(section) ?? section);
}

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
