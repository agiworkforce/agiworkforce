import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  settingsGuidanceFor,
  type PreambleSurface,
} from '@/app/api/llm/v1/chat/completions/lib/capability-preamble';
import {
  HOSTED_SETTINGS_NAV_GROUPS,
  WEB_SETTINGS_FOOTER_LINKS,
  WEB_SETTINGS_NAV_GROUPS,
} from '@/features/settings/components/web-settings-navigation';

import {
  CHAT_SYSTEM_PROMPT_PINNED_VERSION,
  CHAT_SYSTEM_PROMPT_VERSIONS,
  chatSystemPromptSections,
} from '../chat-system-prompt';
import { promptReleaseChannel } from '../prompt-release';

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
  return MOBILE_SCREEN_TITLES.get(name) ?? MOBILE_INFO_MENU_LABELS.get(name) ?? [];
}

type SettingsMenu = 'web' | 'desktop' | 'mobile' | 'chrome';

const SECTION_LABELS: Readonly<Record<string, readonly string[]>> = {
  settings_help_web: ['Personalization', 'General', 'Plugins', 'Capabilities', 'Privacy'],
  account_help_web: ['Usage', 'Billing', 'Help'],
  settings_help_account: ['Personalization', 'General', 'Plugins', 'Privacy'],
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
 * Names that were web Settings entries and are now kinds inside Plugins. No
 * version is asked to name them, and any version that still does is held to
 * the menu it sends the user to, so a new version naming one fails unless it is
 * listed in PROMPT_NAMES_WITHOUT_AN_ENTRY.
 */
const ENTRIES_REMOVED_FROM_WEB: readonly string[] = ['Connectors', 'Skills'];

/**
 * A label a served version does not name yet, each an open row in
 * audit/registers/known-flaws.md. chat.system@26 is pinned and was published
 * before the phone titled its plan section Plan, before the phone's Settings
 * were grouped under Customize, Data controls and Account, and before connected
 * apps and skills moved into Plugins; a published version is never rewritten,
 * so each gap closes when the pin moves to a version that names the label, and
 * its entry must go with it.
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
    flaw: 'WEB-SETTINGS-PROMPT-NAMES-01',
    version: 26,
    key: 'settings_help_account',
    label: 'Plugins',
  },
  ...(['Customize', 'Data controls'] as const).map((label) => ({
    flaw: 'WEB-CHAT-PROMPT-MOBILE-SETTINGS-GROUPS-01',
    version: 26,
    key: 'settings_help_mobile',
    label,
  })),
  {
    flaw: 'WEB-CHAT-PROMPT-MOBILE-SETTINGS-GROUPS-01',
    version: 26,
    key: 'account_help_mobile',
    label: 'Account',
  },
];

/**
 * A Settings name a served prompt version still sends people to although the
 * Settings it names has no entry of that name: on the web, Skills and Connectors
 * are now kinds inside Plugins (chat.system@38 names Plugins instead); on the
 * phone, Memory, Personalization, Connectors, Capabilities, Privacy, Usage and
 * the plan section are now one level below the Settings home (chat.system@40
 * names the row that holds each). Both are on internal; the pinned version is
 * never rewritten, so it stays here, tied to a row in
 * audit/registers/known-flaws.md, until the pin moves past it. A version that is
 * not listed is held to its Settings, so a served version that still names one
 * of these as a Settings entry fails the guard.
 */
const PROMPT_NAMES_WITHOUT_AN_ENTRY: readonly {
  readonly flaw: string;
  readonly menu: SettingsMenu;
  readonly versions: readonly number[];
  readonly key: string;
  readonly label: string;
}[] = [
  {
    flaw: 'WEB-SETTINGS-PROMPT-NAMES-01',
    menu: 'web',
    versions: [26],
    key: 'settings_help_web',
    label: 'Connectors',
  },
  {
    flaw: 'WEB-SETTINGS-PROMPT-NAMES-01',
    menu: 'web',
    versions: [26],
    key: 'settings_help_web',
    label: 'Skills',
  },
  {
    flaw: 'WEB-SETTINGS-PROMPT-NAMES-01',
    menu: 'web',
    versions: [26],
    key: 'settings_help_account',
    label: 'Connectors',
  },
  ...(['Memory', 'Personalization', 'Connectors', 'Capabilities', 'Privacy'] as const).map(
    (label) => ({
      flaw: 'WEB-CHAT-PROMPT-MOBILE-SETTINGS-GROUPS-01',
      menu: 'mobile' as const,
      versions: [26],
      key: 'settings_help_mobile',
      label,
    }),
  ),
  ...(['Usage', 'Subscription'] as const).map((label) => ({
    flaw: 'WEB-CHAT-PROMPT-MOBILE-SETTINGS-GROUPS-01',
    menu: 'mobile' as const,
    versions: [26],
    key: 'account_help_mobile',
    label,
  })),
];

function namesNoEntry(version: number, key: string, label: string): boolean {
  return PROMPT_NAMES_WITHOUT_AN_ENTRY.some(
    (gap) => gap.key === key && gap.label === label && gap.versions.includes(version),
  );
}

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

/** What web Settings lists by name: the rail entries and the Help link under the rail. */
function navItems(groups: typeof WEB_SETTINGS_NAV_GROUPS): MenuItem[] {
  return [
    ...groups.flatMap((group) =>
      group.items.map((item) => ({ group: group.label, label: item.label })),
    ),
    ...WEB_SETTINGS_FOOTER_LINKS.map((link) => ({ group: undefined, label: link.label })),
  ];
}

function sourceItems(file: string, pattern: RegExp): MenuItem[] {
  return [...readFileSync(file, 'utf8').matchAll(pattern)].map((match) => ({
    group: undefined,
    label: match[1] ?? '',
  }));
}

/**
 * The rows of the phone's Settings home and of the help menu behind its header's
 * info button. The phone's Settings has no named groups, so each label is listed once.
 */
function mobileItems(files: readonly string[]): MenuItem[] {
  const labels = files.flatMap((file) => [
    ...sourceItems(file, /\blabel:\s*'([^']+)'/gu).map((item) => item.label),
    ...sourceItems(file, /\blabel:\s*([A-Z][A-Z0-9_]*_(?:SCREEN_TITLE|LABEL))\b/gu).flatMap(
      (item) => {
        const titles = mobileTitles(item.label);
        return titles.length > 0 ? titles : [item.label];
      },
    ),
  ]);
  return [...new Set(labels)].map((label) => ({ group: undefined, label }));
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
  mobile: mobileItems([MOBILE_SETTINGS_FILE, MOBILE_INFO_MENU_FILE]),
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

const NEWEST_VERSION = Math.max(...CHAT_SYSTEM_PROMPT_VERSIONS.map((entry) => entry.version));

/** The pinned version, any version released to customers, and the newest, which is next to pin. */
const SERVABLE_VERSIONS = [
  ...new Set([
    CHAT_SYSTEM_PROMPT_PINNED_VERSION,
    ...CHAT_SYSTEM_PROMPT_VERSIONS.map((entry) => entry.version).filter((version) => {
      const channel = promptReleaseChannel('chat.system', version);
      return channel === 'canary' || channel === 'stable';
    }),
    NEWEST_VERSION,
  ]),
].sort((a, b) => a - b);

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function menuNamedBy(surface: PreambleSurface): SettingsMenu {
  if (settingsGuidanceFor(surface) === 'account') return 'web';
  const menu = OWN_SETTINGS_MENU[surface];
  if (!menu) throw new Error(`${surface} has no Settings of its own to send the user to`);
  return menu;
}

/**
 * The Settings names `key` in `version` sends the user to that `menu` has no
 * entry for, less the ones PROMPT_NAMES_WITHOUT_AN_ENTRY lists. A version is
 * held only to the names it uses: one that names Plugins instead of Connectors
 * is not asked for a Connectors entry.
 */
function names(text: string, label: string): boolean {
  return new RegExp(`\\b${escapeRegExp(label)}\\b`, 'u').test(text);
}

/**
 * A page one level below the phone's Settings home counts as held only when the
 * same prompt line also names the home row that holds it, so the user is told
 * which row to open: "Under Customize: Memory ...".
 */
function heldOneLevelDown(label: string, text: string): boolean {
  const holder = MOBILE_HOLDERS.get(label);
  return (
    holder !== undefined &&
    holder !== 'Settings' &&
    MENU_LABELS.mobile.includes(holder) &&
    names(text, holder)
  );
}

function namesMissingFrom(menu: SettingsMenu, version: number, key: string): string[] {
  const text = chatSystemPromptSections(version)[key];
  if (text === undefined) return [];
  return [...new Set([...(SECTION_LABELS[key] ?? []), ...ENTRIES_REMOVED_FROM_WEB])].filter(
    (label) =>
      !namesNoEntry(version, key, label) &&
      names(text, label) &&
      !MENU_LABELS[menu].includes(label) &&
      !(menu === 'mobile' && heldOneLevelDown(label, text)),
  );
}

describe('Settings sections the chat system prompt names', () => {
  it.each(Object.keys(MENU_LABELS) as SettingsMenu[])('reads the %s Settings menu', (menu) => {
    expect(MENU_LABELS[menu]).toContain(KNOWN_LABEL[menu]);
  });

  it('reads which phone Settings row holds each page', () => {
    expect(MOBILE_HOLDERS.get('Memory')).toBe('Customize');
    expect(MOBILE_HOLDERS.get('Privacy')).toBe('Data controls');
    expect(MOBILE_HOLDERS.get('Usage')).toBe('Account');
    expect(MOBILE_HOLDERS.get('Connectors')).toBe('Customize');
    expect(MENU_LABELS.mobile).toContain('Help Center');
    expect(MENU_LABELS.mobile).not.toContain('Memory');
  });

  it('accepts a phone page one level down only on a line that names the row holding it', () => {
    expect(namesMissingFrom('mobile', 39, 'settings_help_mobile')).toEqual([
      'Memory',
      'Personalization',
      'Connectors',
      'Capabilities',
      'Privacy',
    ]);
    expect(namesMissingFrom('mobile', 40, 'settings_help_mobile')).toEqual([]);
    expect(heldOneLevelDown('Memory', 'Under Customize: Memory for memory.')).toBe(true);
    expect(heldOneLevelDown('Memory', 'Memory for memory.')).toBe(false);
    expect(heldOneLevelDown('Privacy', 'Under Customize: Privacy for data.')).toBe(false);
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
      for (const version of SERVABLE_VERSIONS) {
        for (const key of [`settings_help_${guidance}`, `account_help_${guidance}`]) {
          expect(
            namesMissingFrom(menu, version, key),
            `v${version} sends ${surface} users by ${key} to entries ${menu} Settings does not have`,
          ).toEqual([]);
        }
      }
    },
  );

  it('holds a version that is not listed as exempt to the rail: v37 names Connectors and Skills and would fail', () => {
    expect(namesNoEntry(26, 'settings_help_web', 'Connectors')).toBe(true);
    expect(namesNoEntry(37, 'settings_help_web', 'Connectors')).toBe(false);
    expect(namesNoEntry(26, 'settings_help_web', 'Plugins')).toBe(false);
    expect(MENU_LABELS.web).not.toContain('Connectors');
    expect(MENU_LABELS.web).not.toContain('Skills');
    expect(namesMissingFrom('web', 37, 'settings_help_web')).toEqual(['Connectors', 'Skills']);
    expect(namesMissingFrom('web', 37, 'settings_help_account')).toEqual(['Connectors']);
    expect(namesMissingFrom('web', 26, 'settings_help_web')).toEqual([]);
  });

  it('serves a newest version that sends every surface only to entries its Settings has', () => {
    expect(NEWEST_VERSION).toBeGreaterThanOrEqual(38);
    expect(PROMPT_NAMES_WITHOUT_AN_ENTRY.some((gap) => gap.versions.includes(NEWEST_VERSION))).toBe(
      false,
    );
    for (const surface of Object.keys(OWN_SETTINGS_MENU) as PreambleSurface[]) {
      const guidance = settingsGuidanceFor(surface);
      for (const key of [`settings_help_${guidance}`, `account_help_${guidance}`]) {
        expect(
          namesMissingFrom(menuNamedBy(surface), NEWEST_VERSION, key),
          `${surface} ${key}`,
        ).toEqual([]);
      }
    }
  });

  it.each(
    PROMPT_NAMES_WITHOUT_AN_ENTRY.flatMap((gap) =>
      gap.versions.map((version) => ({ ...gap, version })),
    ),
  )(
    '$flaw: v$version still names $label in $key, which $menu Settings has no entry for',
    ({ key, label, menu, version }) => {
      expect(
        SERVABLE_VERSIONS,
        `v${version} is no longer served: take it out of the entry for ${label}`,
      ).toContain(version);
      expect(chatSystemPromptSections(version)[key]).toMatch(
        new RegExp(`\\b${escapeRegExp(label)}\\b`, 'u'),
      );
      expect(MENU_LABELS[menu], `${label} is an entry again: remove this entry`).not.toContain(
        label,
      );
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
