import {
  Settings2,
  CreditCard,
  UserRound,
  Shield,
  Server,
  Zap,
  BookOpen,
  Plug,
  Puzzle,
  Brain,
  Bell,
  Mic,
  Gauge,
  Blocks,
  Terminal,
  Code2,
  Globe,
  Lock,
  EyeOff,
  Clock3,
  Activity,
  Users,
  MonitorSmartphone,
  Laptop,
  type LucideIcon,
  LifeBuoy,
  Gift,
  MessagesSquare,
  MousePointerClick,
  HardDrive,
  Globe2,
} from 'lucide-react';

export type SettingsNavKey =
  | 'general'
  | 'account'
  | 'billing'
  | 'usage'
  | 'appearance'
  | 'privacy'
  | 'models-keys'
  | 'capabilities'
  | 'agents'
  | 'connections'
  | 'cowork'
  | 'connectors'
  | 'agi-code'
  | 'agi-in-chrome'
  | 'plugins'
  | 'memory'
  | 'notifications'
  | 'voice'
  | 'extensions'
  | 'developer'
  // The desktop shell's own settings. Absent from SETTINGS_NAV_GROUPS_WEB: a
  // browser has no shell to configure, and the modal appends the group only
  // when it is running inside one.
  | 'desktop'
  | 'computer-use'
  | 'browser-pane'
  | 'local-mcp'
  | 'storage'
  // Web-only sections (not part of the desktop SETTINGS_NAV, which drives the
  // desktop panel renderer, see apps/desktop settings-ia contract test).
  | 'personalization'
  | 'keyboard'
  | 'security'
  | 'safety'
  | 'team'
  | 'reflect'
  | 'time-focus'
  // The web rail's Wellbeing entry, which holds Time and focus and Reflect. It has
  // a key of its own so the desktop renderer's Time and focus keeps its name.
  | 'wellbeing'
  | 'skills'
  | 'slack'
  | 'help'
  | 'referrals'
  // Conversation-data sections. Web registers these as settings sections and
  // routes to them, but deliberately keeps them out of SETTINGS_NAV_GROUPS_WEB
  // and links to them from its Privacy section instead.
  | 'archived'
  | 'deleted-chats'
  | 'shared-links';

export interface SettingsNavEntry {
  key: SettingsNavKey;
  label: string;
  icon: LucideIcon;
  keywords?: string[];
}

export const SETTINGS_NAV: SettingsNavEntry[] = [
  {
    key: 'general',
    label: 'General',
    icon: Settings2,
    keywords: ['mode', 'keybindings', 'shortcuts'],
  },
  {
    key: 'account',
    label: 'Account',
    icon: CreditCard,
    keywords: ['billing', 'subscription', 'plan'],
  },
  {
    key: 'billing',
    label: 'Billing',
    icon: CreditCard,
    keywords: ['subscription', 'plan', 'invoice', 'payment', 'stripe', 'portal'],
  },
  {
    key: 'usage',
    label: 'Usage',
    icon: Gauge,
    keywords: ['tokens', 'budget', 'cost', 'limits', 'spend'],
  },
  {
    key: 'appearance',
    label: 'Personalization',
    icon: UserRound,
    keywords: [
      'theme',
      'themes',
      'appearance',
      'dark',
      'light',
      'color',
      'colour',
      'font',
      'accessibility',
      'dyslexic',
      'custom instructions',
    ],
  },
  { key: 'privacy', label: 'Privacy', icon: Shield, keywords: ['data', 'telemetry', 'analytics'] },
  {
    key: 'models-keys',
    label: 'Models & Keys',
    icon: Server,
    keywords: ['api', 'api key', 'byok', 'provider', 'ollama', 'openai', 'anthropic'],
  },
  {
    key: 'capabilities',
    label: 'Capabilities',
    icon: BookOpen,
    keywords: ['skills', 'computer use', 'tool access', 'permissions', 'code execution'],
  },
  { key: 'agents', label: 'Agents', icon: Zap },
  {
    key: 'connections',
    label: 'Connections',
    icon: MonitorSmartphone,
    keywords: ['mobile', 'phone', 'device', 'pairing', 'remote control', 'screen sharing'],
  },
  {
    key: 'cowork',
    label: 'Cowork',
    icon: Laptop,
    keywords: ['dispatch', 'remote task', 'mobile task', 'phone task'],
  },
  { key: 'connectors', label: 'Connectors', icon: Plug, keywords: ['mcp', 'integration'] },
  {
    key: 'agi-code',
    // This package cannot import the name registry; apps/desktop's settings-ia
    // test holds these two labels to PRODUCT_NAMES.code and PRODUCT_NAMES.extension.
    label: 'AGI Code',
    icon: Code2,
    keywords: ['cli', 'claude.md', 'agents.md', 'instructions', 'code agent', 'vs code'],
  },
  {
    key: 'agi-in-chrome',
    label: 'AGI Extension',
    icon: Globe,
    keywords: ['browser', 'extension', 'bridge', 'native messaging', 'pairing'],
  },
  { key: 'plugins', label: 'Plugins', icon: Puzzle },
  { key: 'memory', label: 'Memory', icon: Brain },
  { key: 'notifications', label: 'Notifications', icon: Bell },
  { key: 'voice', label: 'Voice', icon: Mic, keywords: ['speech', 'tts', 'microphone', 'audio'] },
  {
    key: 'extensions',
    label: 'Extensions',
    icon: Blocks,
    keywords: ['mcp extension', 'install', 'uninstall', 'enable', 'disable'],
  },
  {
    key: 'developer',
    label: 'Developer',
    icon: Terminal,
    keywords: ['config', 'dotfile', 'config.toml', 'logs', 'advanced', 'agent execution'],
  },
];

export const SETTINGS_NAV_KEYWORDS: Partial<Record<SettingsNavKey, string[]>> = SETTINGS_NAV.reduce<
  Partial<Record<SettingsNavKey, string[]>>
>((map, entry) => {
  if (entry.keywords && entry.keywords.length > 0) map[entry.key] = entry.keywords;
  return map;
}, {});

export interface SettingsNavGroup {
  label?: string;
  keys: SettingsNavKey[];
}

export const SETTINGS_NAV_GROUPS: SettingsNavGroup[] = [
  {
    keys: [
      'general',
      'account',
      'billing',
      'usage',
      'appearance',
      'privacy',
      'models-keys',
      'capabilities',
    ],
  },
  {
    label: 'Tools',
    keys: [
      'connections',
      'cowork',
      'connectors',
      'agi-code',
      'agi-in-chrome',
      'plugins',
      'agents',
      'memory',
    ],
  },
  { label: 'Desktop app', keys: ['notifications', 'voice', 'extensions'] },
  { label: 'Advanced', keys: ['developer'] },
];

export interface SettingsNavField {
  /** The app's own key for the control, for an app that shows its name in several languages. */
  id?: string;
  /** The accessible name of the control, as its section renders it. */
  label: string;
  /** Its English name, where `label` is in another language: it is searched too, and a section that is still in English is drawn with it. */
  englishLabel?: string;
  keywords?: string[];
  /**
   * An address of its own. Choosing the field opens that address, not the entry
   * on its default view, and reveals nothing inside it. For a field that stands
   * for a view of the entry, such as one kind of a merged list.
   */
  section?: string;
}

export interface SettingsNavItem {
  key: SettingsNavKey;
  label: string;
  icon: LucideIcon;
  keywords?: string[];
  fields?: SettingsNavField[];
  maturityLabel?: string;
}

export interface SettingsNavGroupResolved {
  label?: string;
  /**
   * Keeps `label` for assistive technology and for whatever lists group names,
   * and does not print it. For a rail whose groups are told apart by the gap between them.
   */
  labelHidden?: boolean;
  items: SettingsNavItem[];
}

export const SETTINGS_NAV_GROUP_SETTINGS = 'Settings';
export const SETTINGS_NAV_GROUP_CUSTOMIZE = 'Customize';
export const SETTINGS_NAV_GROUP_DESKTOP = 'Desktop app';

/**
 * The group a hosted page adds between Settings and Customize. It is a
 * resolved group rather than an entry in SETTINGS_NAV_GROUPS_WEB because a
 * browser must never show it: there is no shell behind it to configure.
 */
export const SETTINGS_NAV_GROUP_DESKTOP_APP: SettingsNavGroupResolved = {
  label: SETTINGS_NAV_GROUP_DESKTOP,
  items: [
    {
      key: 'desktop',
      label: 'General',
      icon: Laptop,
      keywords: ['desktop', 'shortcut', 'startup', 'menu bar', 'update', 'keep awake', 'sleep'],
    },
    {
      key: 'computer-use',
      label: 'Computer use',
      icon: MousePointerClick,
      keywords: ['computer use', 'control', 'apps', 'mouse', 'keyboard', 'screen', 'chrome'],
    },
    {
      key: 'browser-pane',
      label: 'Browser',
      icon: Globe2,
      keywords: ['browser', 'sites', 'allowed sites', 'blocked sites', 'cookies', 'browsing data'],
    },
    {
      key: 'local-mcp',
      label: 'Developer',
      icon: Terminal,
      keywords: [
        'developer',
        'mcp',
        'mcp servers',
        'local mcp',
        'config',
        'logs',
        'terminal',
        'cursor',
        'scrollback',
      ],
    },
    {
      key: 'storage',
      label: 'Storage',
      icon: HardDrive,
      keywords: ['storage', 'disk', 'space', 'cache', 'logs', 'clean up', 'free up'],
    },
  ],
};

/**
 * Every key a settings route may address, derived from the union type's own
 * members rather than restated, a second hardcoded list would drift, and the
 * drift shows up as a deep link 404 nobody notices.
 *
 * Includes the conversation-data sections, which are real routes even though
 * SETTINGS_NAV_GROUPS_WEB deliberately omits them from the rail.
 */
const SETTINGS_NAV_KEY_SET: ReadonlySet<string> = new Set<SettingsNavKey>([
  ...SETTINGS_NAV.map((entry) => entry.key),
  ...SETTINGS_NAV_GROUP_DESKTOP_APP.items.map((item) => item.key),
  'personalization',
  'keyboard',
  'security',
  'safety',
  'team',
  'reflect',
  'time-focus',
  'wellbeing',
  'skills',
  'slack',
  'help',
  'referrals',
  'archived',
  'deleted-chats',
  'shared-links',
]);

export function isSettingsNavKey(value: string): value is SettingsNavKey {
  return SETTINGS_NAV_KEY_SET.has(value);
}

export const SETTINGS_NAV_GROUPS_WEB: SettingsNavGroupResolved[] = [
  {
    label: SETTINGS_NAV_GROUP_SETTINGS,
    items: [
      {
        key: 'general',
        label: 'General',
        icon: Settings2,
        keywords: ['profile', 'name', 'photo', 'theme', 'appearance', 'contrast'],
      },
      { key: 'notifications', label: 'Notifications', icon: Bell },
      { key: 'capabilities', label: 'Capabilities', icon: Zap },
      { key: 'reflect', label: 'Reflect', icon: Activity },
      { key: 'privacy', label: 'Privacy', icon: Shield },
      { key: 'safety', label: 'Safety', icon: EyeOff },
      { key: 'security', label: 'Security', icon: Lock },
      { key: 'account', label: 'Account', icon: UserRound },
      { key: 'billing', label: 'Billing', icon: CreditCard },
      {
        key: 'usage',
        label: 'Usage',
        icon: Gauge,
        keywords: ['spend limit', 'spending limit', 'monthly limit', 'budget', 'credits'],
      },
      {
        key: 'referrals',
        label: 'Referrals',
        icon: Gift,
        keywords: ['invite', 'refer a friend', 'referral link', 'bonus credits'],
      },
      { key: 'team', label: 'Workspace', icon: Users },
      { key: 'time-focus', label: 'Time and focus', icon: Clock3 },
      { key: 'help', label: 'Help', icon: LifeBuoy },
    ],
  },
  {
    label: SETTINGS_NAV_GROUP_CUSTOMIZE,
    items: [
      { key: 'skills', label: 'Skills', icon: BookOpen },
      { key: 'connectors', label: 'Connectors', icon: Plug },
      { key: 'plugins', label: 'Plugins', icon: Puzzle },
      {
        key: 'slack',
        label: 'Slack app',
        icon: MessagesSquare,
        keywords: ['slack app', 'bot', 'direct message', 'mention', 'channel'],
      },
    ],
  },
];
