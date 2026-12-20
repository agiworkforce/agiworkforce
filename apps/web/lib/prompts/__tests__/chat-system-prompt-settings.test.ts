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

function mobileTitles(name: string): readonly string[] {
  return MOBILE_SCREEN_TITLES.get(name) ?? [];
}

type SettingsMenu = 'web' | 'desktop' | 'mobile' | 'chrome';

const SECTION_LABELS: Readonly<Record<string, readonly string[]>> = {
  settings_help_web: ['Personalization', 'General', 'Plugins', 'Capabilities', 'Privacy'],
  account_help_web: ['Usage', 'Billing', 'Help'],
  settings_help_account: ['Personalization', 'General', 'Plugins', 'Privacy'],
  account_help_account: ['Usage', 'Billing', 'Help'],
  settings_help_mobile: ['Memory', 'Personalization', 'Connectors', 'Capabilities', 'Privacy'],
  account_help_mobile: ['Usage', ...mobileTitles('SUBSCRIPTION_SCREEN_TITLE'), 'Help Center'],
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
 * before the phone titled its plan section Plan, and before connected apps and
 * skills moved into Plugins; a published version is never rewritten, so each
 * gap closes when the pin moves to a version that names the label, and its
 * entry must go with it.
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
];

/**
 * A Settings name a served prompt version still sends people to although the
 * web rail has no entry of that name: Skills and Connectors are now kinds inside
 * Plugins. chat.system@38 names Plugins instead and is on internal; the pinned
 * version is never rewritten, so it stays here, tied to a row in
 * audit/registers/known-flaws.md, until the pin moves past it. A version that is
 * not listed is held to the rail, so a served version that still names
 * Connectors or Skills fails the guard.
 */
const PROMPT_NAMES_WITHOUT_AN_ENTRY: readonly {
  readonly flaw: string;
  readonly versions: readonly number[];
  readonly key: string;
  readonly label: string;
}[] = [
  {
    flaw: 'WEB-SETTINGS-PROMPT-NAMES-01',
    versions: [26],
    key: 'settings_help_web',
    label: 'Connectors',
  },
  {
    flaw: 'WEB-SETTINGS-PROMPT-NAMES-01',
    versions: [26],
    key: 'settings_help_web',
    label: 'Skills',
  },
  {
    flaw: 'WEB-SETTINGS-PROMPT-NAMES-01',
    versions: [26],
    key: 'settings_help_account',
    label: 'Connectors',
  },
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

function mobileItems(file: string): MenuItem[] {
  return [
    ...sourceItems(file, /\blabel:\s*'([^']+)'/gu),
    ...sourceItems(file, /\blabel:\s*([A-Z][A-Z0-9_]*_SCREEN_TITLE)\b/gu).flatMap((item) => {
      const titles = mobileTitles(item.label);
      return (titles.length > 0 ? titles : [item.label]).map((label) => ({
        group: undefined,
        label,
      }));
    }),
  ];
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
  mobile: 'Memory',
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
function namesMissingFrom(menu: SettingsMenu, version: number, key: string): string[] {
  const text = chatSystemPromptSections(version)[key];
  if (text === undefined) return [];
  return [...new Set([...(SECTION_LABELS[key] ?? []), ...ENTRIES_REMOVED_FROM_WEB])].filter(
    (label) =>
      !namesNoEntry(version, key, label) &&
      new RegExp(`\\b${escapeRegExp(label)}\\b`, 'u').test(text) &&
      !MENU_LABELS[menu].includes(label),
  );
}

describe('Settings sections the chat system prompt names', () => {
  it.each(Object.keys(MENU_LABELS) as SettingsMenu[])('reads the %s Settings menu', (menu) => {
    expect(MENU_LABELS[menu]).toContain(KNOWN_LABEL[menu]);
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
    '$flaw: v$version still names $label in $key, which web Settings has no entry for',
    ({ key, label, version }) => {
      expect(
        SERVABLE_VERSIONS,
        `v${version} is no longer served: take it out of the entry for ${label}`,
      ).toContain(version);
      expect(chatSystemPromptSections(version)[key]).toMatch(
        new RegExp(`\\b${escapeRegExp(label)}\\b`, 'u'),
      );
      expect(MENU_LABELS.web, `${label} is an entry again: remove this entry`).not.toContain(label);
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
