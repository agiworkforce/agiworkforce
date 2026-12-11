import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  settingsGuidanceFor,
  type PreambleSurface,
} from '@/app/api/llm/v1/chat/completions/lib/capability-preamble';
import {
  HOSTED_SETTINGS_NAV_GROUPS,
  WEB_SETTINGS_NAV_GROUPS,
} from '@/features/settings/components/web-settings-navigation';

import {
  CHAT_SYSTEM_PROMPT_PINNED_VERSION,
  CHAT_SYSTEM_PROMPT_VERSIONS,
  chatSystemPromptSections,
} from '../chat-system-prompt';

const APPS_DIR = path.resolve(import.meta.dirname, '..', '..', '..', '..');
const MOBILE_SETTINGS_FILE = path.join(
  APPS_DIR,
  'mobile',
  'src',
  'features',
  'settings',
  'index.tsx',
);
const MOBILE_SCREEN_TITLES_FILE = path.join(
  APPS_DIR,
  'mobile',
  'src',
  'features',
  'settings',
  'screenTitles.ts',
);
const MOBILE_INFO_MENU_FILE = path.join(
  APPS_DIR,
  'mobile',
  'src',
  'features',
  'settings',
  'settingsInfoMenu.ts',
);
const MOBILE_DESTINATIONS_FILE = path.join(
  APPS_DIR,
  'mobile',
  'src',
  'features',
  'search',
  'mobileDestinations.ts',
);
const EXTENSION_OPTIONS_FILE = path.join(
  APPS_DIR,
  'extension',
  'src',
  'features',
  'options',
  'destinations.ts',
);
const EXTENSION_MESSAGES_FILE = path.join(APPS_DIR, 'extension', '_locales', 'en', 'messages.json');

/**
 * Each title `screenTitles.ts` exports, as every string it can take. A title
 * chosen by a build flag, such as `FLAG ? 'Subscription' : 'Plan'`, takes both,
 * because the server that sends the prompt cannot see which build is asking.
 */
function mobileScreenTitles(file: string): ReadonlyMap<string, readonly string[]> {
  return new Map(
    [...readFileSync(file, 'utf8').matchAll(/export const (\w+)\s*=\s*([^;]+);/gu)].map((match) => {
      const value = (match[2] ?? '').replace(/\s+/gu, ' ').trim();
      const fixed = /^'([^']+)'$/u.exec(value);
      const byFlag = /^[A-Z][A-Z0-9_]* \? '([^']+)' : '([^']+)'$/u.exec(value);
      const titles = fixed ? [fixed[1] ?? ''] : byFlag ? [byFlag[1] ?? '', byFlag[2] ?? ''] : [];
      return [match[1] ?? '', titles] as const;
    }),
  );
}

const MOBILE_SCREEN_TITLES = mobileScreenTitles(MOBILE_SCREEN_TITLES_FILE);
const MOBILE_INFO_MENU_LABELS = mobileScreenTitles(MOBILE_INFO_MENU_FILE);

function mobileTitles(name: string): readonly string[] {
  return MOBILE_SCREEN_TITLES.get(name) ?? [];
}

type SettingsMenu = 'web' | 'desktop' | 'mobile' | 'chrome';

const SECTION_LABELS: Readonly<Record<string, readonly string[]>> = {
  settings_help_web: [
    'Personalization',
    'General',
    'Connectors',
    'Skills',
    'Plugins',
    'Capabilities',
    'Privacy',
  ],
  account_help_web: ['Usage', 'Billing', 'Help'],
  settings_help_account: ['Personalization', 'General', 'Connectors', 'Privacy'],
  account_help_account: ['Usage', 'Billing', 'Help'],
  settings_help_mobile: [
    'Customize',
    'Memory',
    'Personalization',
    'Connectors',
    'Capabilities',
    'Data controls',
    'Privacy',
  ],
  account_help_mobile: [
    'Account',
    'Usage',
    ...mobileTitles('SUBSCRIPTION_SCREEN_TITLE'),
    'Help Center',
  ],
};

/**
 * A label a served version does not name yet, each an open row in
 * audit/registers/known-flaws.md. chat.system@26 is pinned and was published
 * before the phone titled its plan section Plan and before its Settings were
 * grouped under Customize, Data controls and Account, and a published version
 * is never rewritten; each gap closes when the pin moves to a version that
 * names the label, and its entry must go with it.
 */
const KNOWN_GAPS: readonly {
  readonly flaw: string;
  readonly version: number;
  readonly key: string;
  readonly label: string;
}[] = [
  {
    flaw: 'WEB-CHAT-PROMPT-MOBILE-PLAN-TITLE-01',
    version: 26,
    key: 'account_help_mobile',
    label: 'Plan',
  },
  {
    flaw: 'WEB-CHAT-PROMPT-MOBILE-SETTINGS-GROUPS-01',
    version: 26,
    key: 'settings_help_mobile',
    label: 'Customize',
  },
  {
    flaw: 'WEB-CHAT-PROMPT-MOBILE-SETTINGS-GROUPS-01',
    version: 26,
    key: 'settings_help_mobile',
    label: 'Data controls',
  },
  {
    flaw: 'WEB-CHAT-PROMPT-MOBILE-SETTINGS-GROUPS-01',
    version: 26,
    key: 'account_help_mobile',
    label: 'Account',
  },
];

function knownGap(version: number, key: string, label: string): boolean {
  return KNOWN_GAPS.some(
    (gap) => gap.version === version && gap.key === key && gap.label === label,
  );
}

const OWN_SETTINGS_MENU: Readonly<Record<PreambleSurface, SettingsMenu | null>> = {
  web: 'web',
  desktop: 'desktop',
  mobile: 'mobile',
  chrome: 'chrome',
  vscode: null,
  cli: null,
  unknown: null,
  slack: null,
  scheduled: null,
};

interface MenuItem {
  readonly group: string | undefined;
  readonly label: string;
}

function navItems(groups: typeof WEB_SETTINGS_NAV_GROUPS): MenuItem[] {
  return groups.flatMap((group) =>
    group.items.map((item) => ({ group: group.label, label: item.label })),
  );
}

function sourceItems(file: string, pattern: RegExp): MenuItem[] {
  return [...readFileSync(file, 'utf8').matchAll(pattern)].map((match) => ({
    group: undefined,
    label: match[1] ?? '',
  }));
}

function resolvedItems(file: string, pattern: RegExp): MenuItem[] {
  return sourceItems(file, pattern).flatMap((item) => {
    const titles = mobileTitles(item.label);
    const fallback = MOBILE_INFO_MENU_LABELS.get(item.label) ?? [];
    const resolved = titles.length > 0 ? titles : fallback.length > 0 ? fallback : [item.label];
    return resolved.map((label) => ({ group: undefined, label }));
  });
}

/** The rows of the phone's Settings home and of the info menu in its header. */
function mobileItems(file: string): MenuItem[] {
  return [
    ...sourceItems(file, /\blabel:\s*'([^']+)'/gu),
    ...resolvedItems(file, /\blabel:\s*([A-Z][A-Z0-9_]*_(?:SCREEN_TITLE|LABEL))\b/gu),
  ];
}

/**
 * Each Settings page `mobileDestinations.ts` lists, keyed by title, with the
 * home row that holds it ('Settings' for a row of the home itself).
 */
function mobileHolders(file: string): ReadonlyMap<string, string> {
  const entry =
    /\btitle:\s*(?:'([^']+)'|([A-Z][A-Z0-9_]*)),\s*section:\s*'Settings',(?:(?!\broute:)[\s\S])*?\bsettingsSection:\s*'([^']+)'/gu;
  const holders = new Map<string, string>();
  for (const match of readFileSync(file, 'utf8').matchAll(entry)) {
    const titles = match[1] ? [match[1]] : mobileTitles(match[2] ?? '');
    for (const title of titles) holders.set(title, match[3] ?? '');
  }
  return holders;
}

const MOBILE_HOLDERS = mobileHolders(MOBILE_DESTINATIONS_FILE);

/**
 * A page one level below the phone's Settings home counts as held only when
 * the same prompt line also names the home row that holds it, so the user is
 * told which row to open: "Under Customize: Memory ...".
 */
function heldOneLevelDown(label: string, lineLabels: readonly string[]): boolean {
  const holder = MOBILE_HOLDERS.get(label);
  return (
    holder !== undefined &&
    holder !== 'Settings' &&
    MENU_LABELS.mobile.includes(holder) &&
    lineLabels.includes(holder)
  );
}

function extensionItems(file: string, messagesFile: string): MenuItem[] {
  const messages = JSON.parse(readFileSync(messagesFile, 'utf8')) as Record<
    string,
    { message: string }
  >;
  return sourceItems(file, /\{\s*label:\s*t\('([^']+)'\),\s*target:\s*'opt-/gu).map((item) => ({
    group: undefined,
    label: messages[item.label]?.message ?? item.label,
  }));
}

const MENU_ITEMS: Readonly<Record<SettingsMenu, readonly MenuItem[]>> = {
  web: navItems(WEB_SETTINGS_NAV_GROUPS),
  desktop: navItems(HOSTED_SETTINGS_NAV_GROUPS),
  mobile: mobileItems(MOBILE_SETTINGS_FILE),
  chrome: extensionItems(EXTENSION_OPTIONS_FILE, EXTENSION_MESSAGES_FILE),
};

const MENU_LABELS: Readonly<Record<SettingsMenu, readonly string[]>> = {
  web: MENU_ITEMS.web.map((item) => item.label),
  desktop: MENU_ITEMS.desktop.map((item) => item.label),
  mobile: MENU_ITEMS.mobile.map((item) => item.label),
  chrome: MENU_ITEMS.chrome.map((item) => item.label),
};

const KNOWN_LABEL: Readonly<Record<SettingsMenu, string>> = {
  web: 'Personalization',
  desktop: 'Personalization',
  mobile: 'Customize',
  chrome: 'Permissions',
};

const SERVABLE_VERSIONS = [
  ...new Set([
    CHAT_SYSTEM_PROMPT_PINNED_VERSION,
    Math.max(...CHAT_SYSTEM_PROMPT_VERSIONS.map((entry) => entry.version)),
  ]),
];

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function menuNamedBy(surface: PreambleSurface): SettingsMenu {
  if (settingsGuidanceFor(surface) === 'account') return 'web';
  const menu = OWN_SETTINGS_MENU[surface];
  if (!menu) throw new Error(`${surface} has no Settings of its own to send the user to`);
  return menu;
}

describe('Settings sections the chat system prompt names', () => {
  it.each(Object.keys(MENU_LABELS) as SettingsMenu[])('reads the %s Settings menu', (menu) => {
    expect(MENU_LABELS[menu]).toContain(KNOWN_LABEL[menu]);
  });

  it('reads which phone Settings row holds each page', () => {
    expect(MOBILE_HOLDERS.get('Memory')).toBe('Customize');
    expect(MOBILE_HOLDERS.get('Privacy')).toBe('Data controls');
    expect(MOBILE_HOLDERS.get('Usage')).toBe('Account');
    expect(MOBILE_HOLDERS.get('Personalization')).toBe('Customize');
  });

  it('reads every title the phone Settings screens export', () => {
    const unread = [...MOBILE_SCREEN_TITLES]
      .filter(([, titles]) => titles.length === 0)
      .map(([name]) => name);

    expect(MOBILE_SCREEN_TITLES.size).toBeGreaterThan(0);
    expect(unread, 'a title this test cannot read is a Settings name it never checks').toEqual([]);
  });

  it.each(SERVABLE_VERSIONS)(
    'v%i, pinned or next to pin, names each section it lists',
    (version) => {
      const sections = chatSystemPromptSections(version);
      for (const [key, labels] of Object.entries(SECTION_LABELS)) {
        const text = sections[key];
        if (text === undefined) continue;
        for (const label of labels) {
          if (knownGap(version, key, label)) continue;
          expect(text, `${key} names ${label}`).toMatch(
            new RegExp(`\\b${escapeRegExp(label)}\\b`, 'u'),
          );
        }
      }
    },
  );

  it.each(KNOWN_GAPS)(
    '$flaw: v$version is still served and still lacks $label',
    ({ flaw, version, key, label }) => {
      expect(SERVABLE_VERSIONS, `${flaw} is closed once v${version} is no longer served`).toContain(
        version,
      );
      expect(SECTION_LABELS[key]).toContain(label);
      expect(chatSystemPromptSections(version)[key]).not.toMatch(
        new RegExp(`\\b${escapeRegExp(label)}\\b`, 'u'),
      );
    },
  );

  it.each(Object.keys(OWN_SETTINGS_MENU) as PreambleSurface[])(
    'sends %s users only to sections the Settings they are told to open holds',
    (surface) => {
      const guidance = settingsGuidanceFor(surface);
      const menu = menuNamedBy(surface);
      for (const key of [`settings_help_${guidance}`, `account_help_${guidance}`]) {
        const lineLabels = SECTION_LABELS[key] ?? [];
        for (const label of lineLabels) {
          if (menu === 'mobile' && heldOneLevelDown(label, lineLabels)) continue;
          expect(MENU_LABELS[menu], `${surface} is sent to ${label} by ${key}`).toContain(label);
        }
      }
    },
  );

  it.each(Object.keys(OWN_SETTINGS_MENU) as PreambleSurface[])(
    'names the group of any section %s users would otherwise find twice',
    (surface) => {
      const guidance = settingsGuidanceFor(surface);
      const menu = menuNamedBy(surface);
      for (const version of SERVABLE_VERSIONS) {
        const sections = chatSystemPromptSections(version);
        for (const key of [`settings_help_${guidance}`, `account_help_${guidance}`]) {
          const text = sections[key];
          if (text === undefined) continue;
          for (const label of SECTION_LABELS[key] ?? []) {
            const groups = MENU_ITEMS[menu]
              .filter((item) => item.label === label)
              .map((item) => item.group);
            if (groups.length < 2) continue;
            expect(
              groups.some(
                (group) => group !== undefined && text.includes(`${label} under ${group}`),
              ),
              `v${version} ${key} sends ${surface} users to ${label}, which ${menu} Settings lists ${groups.length} times`,
            ).toBe(true);
          }
        }
      }
    },
  );

  it('names the web app wherever it sends the user to Settings outside their own app', () => {
    const latest = chatSystemPromptSections(
      Math.max(
        ...CHAT_SYSTEM_PROMPT_VERSIONS.filter(
          (entry) => entry.sections['settings_help_account'] !== undefined,
        ).map((entry) => entry.version),
      ),
    );

    expect(latest['settings_help_account']).toContain('in Settings in the AGI Workforce web app');
    expect(latest['account_help_account']).toContain('in Settings in the AGI Workforce web app');
  });
});
