import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WEB_SETTINGS_RAIL_GROUPS } from '@/features/settings/components/web-settings-navigation';
import {
  WEB_SETTINGS_MERGED_ADDRESSES,
  WEB_SETTINGS_STACKED_SECTIONS,
} from '@/features/settings/lib/web-settings-sections';

/**
 * Product copy that tells a person where to find a setting must name a place the
 * web rail has. Voice, Security, Safety, Appearance, Keyboard, Referrals,
 * Reflect and Time and focus are sections of another entry now, and Skills and
 * Connectors are kinds inside Plugins. Copy that still names one of them as an
 * entry of Settings sends people to a screen that is not there.
 *
 * The scan reads source, so a path changed back fails without anyone opening
 * the app. It covers the web app's own copy; the chat prompt versions are held
 * to the rail by chat-system-prompt-settings.test.ts, and the surfaces that keep
 * their own Settings (mobile, the desktop renderer) are not read.
 */

const ROOT = process.cwd();
const SCANNED = ['app', 'content', 'features', 'lib', 'public', 'shared'];
const SKIPPED_DIRECTORIES = new Set(['node_modules', '.next', '__tests__', 'e2e', 'test']);
const SCANNED_EXTENSIONS = new Set(['.ts', '.tsx', '.md', '.json']);

/** Files that may still say it, each with the row or rule that owns the gap. */
const EXEMPT: Readonly<Record<string, string>> = {
  'lib/prompts/chat-system-prompt.ts':
    'Published prompt versions are never rewritten; chat-system-prompt-settings.test.ts holds each version to the rail (WEB-SETTINGS-PROMPT-NAMES-01).',
  'app/referral-terms/page.tsx':
    'Legal text: a new policy version written by the legal path, not edited here; an open item until the new referral terms version is published.',
  'lib/support/agent/corpus.generated.json':
    'Generated from content/support by build:support-corpus.',
  'content/legal/policy-archive':
    'Published policy snapshots, kept word for word as they were accepted; a change is a new policy version.',
};

const REMOVED_AS_ENTRIES = [
  'Voice',
  'Security',
  'Safety',
  'Appearance',
  'Keyboard',
  'Referrals',
  'Reflect',
  'Time and focus',
  'Connectors',
  'Skills',
];

/** System Settings is the one of macOS, which has a Keyboard page of its own. */
const PATH = new RegExp(
  `(?<!\\bSystem )Settings(?:,| >| ›|, under) (?:${REMOVED_AS_ENTRIES.join('|')})\\b`,
  'u',
);

function files(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (SKIPPED_DIRECTORIES.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files(full, out);
      continue;
    }
    const extension = entry.slice(entry.lastIndexOf('.'));
    if (!SCANNED_EXTENSIONS.has(extension) || /\.(test|spec)\./u.test(entry)) continue;
    out.push(full);
  }
  return out;
}

describe('copy that points people into Settings', () => {
  const railKeys = new Set(WEB_SETTINGS_RAIL_GROUPS.flatMap((group) => group.keys as string[]));

  it('reads the rail it checks against: the removed names are sections, not entries', () => {
    for (const name of ['voice', 'security', 'safety', 'appearance', 'keyboard', 'referrals']) {
      expect(railKeys.has(name), `${name} is a rail entry again`).toBe(false);
      expect(
        Object.keys(WEB_SETTINGS_MERGED_ADDRESSES).includes(name) ||
          Object.values(WEB_SETTINGS_STACKED_SECTIONS).some((keys) =>
            keys?.includes(name as never),
          ),
        `${name} is neither an entry nor a section of one`,
      ).toBe(true);
    }
    expect(railKeys.has('connectors')).toBe(false);
    expect(railKeys.has('skills')).toBe(false);
    expect(railKeys.has('plugins')).toBe(true);
  });

  it('names each exempt file for a stated reason', () => {
    for (const [file, reason] of Object.entries(EXEMPT)) {
      expect(reason.length, file).toBeGreaterThan(40);
    }
  });

  it('tells the settings of macOS from those of the app', () => {
    expect(PATH.test('Change it in System Settings, Keyboard.')).toBe(false);
    expect(PATH.test('Change it in Settings, Keyboard.')).toBe(true);
    expect(PATH.test('Open System Settings, then Settings, Keyboard.')).toBe(true);
  });

  it('never sends people to Settings entries the web rail does not have', () => {
    const offenders: string[] = [];
    for (const directory of SCANNED) {
      for (const file of files(join(ROOT, directory))) {
        const name = relative(ROOT, file).split('\\').join('/');
        if (Object.keys(EXEMPT).some((exempt) => name === exempt || name.startsWith(`${exempt}/`)))
          continue;
        const lines = readFileSync(file, 'utf8').split('\n');
        lines.forEach((line, index) => {
          const match = PATH.exec(line);
          if (match) offenders.push(`${name}:${index + 1} says "${match[0]}"`);
        });
      }
    }
    expect(offenders, 'Name the entry that holds it, such as Settings, Account, Security').toEqual(
      [],
    );
  });
});

describe('the shared artifact consent text, which every locale loads from the bundled resources', () => {
  it('names Plugins in every language, so the path to Connectors exists', async () => {
    const { resources } = await import('@agiworkforce/i18n');
    const languages = Object.entries(
      resources as Record<string, Record<string, Record<string, unknown>>>,
    );
    expect(languages.length).toBeGreaterThan(5);
    for (const [language, namespaces] of languages) {
      const chat = namespaces['chat'] as { artifactPublish?: Record<string, string> } | undefined;
      const settings = namespaces['settings'] as { nav?: Record<string, string> } | undefined;
      const text = chat?.artifactPublish?.['runtimeConnectorNotConnected'] ?? '';
      const plugins = settings?.nav?.['plugins'] ?? '';
      expect(plugins, language).not.toBe('');
      expect(text, `${language} still sends people to a Connectors entry`).toContain(plugins);
    }
  });
});

describe('the API reference for a skill name', () => {
  it('does not say Settings shows the name: Settings shows a readable title, the slash menu the name', () => {
    const spec = readFileSync(join(ROOT, 'public/openapi.json'), 'utf8');
    const match = /"skill_name": \{[\s\S]*?"description": "([^"]*)"/u.exec(spec);
    expect(match, 'skill_name has a description').not.toBeNull();
    const text = match?.[1] ?? '';
    expect(text).not.toMatch(/as it appears in Settings/u);
    expect(text).toContain('slash menu');
  });
});

describe('the QA plans for web and the hosted desktop', () => {
  const plans = join(ROOT, '../../knowledge-base/70-qa/test-plans');
  const STALE = new RegExp(
    [
      `Settings(?:,| >| ›) ?\\\\?"?(?:${REMOVED_AS_ENTRIES.join('|')}|Customize)\\\\?"?(?![A-Za-z])`,
      `(?:click|choose|open) \\\\?"?(?:${REMOVED_AS_ENTRIES.join('|')})\\\\?"? in the (?:left |settings |Settings )?list`,
      'then Customize',
      'Customize group',
      'Under Customize',
    ].join('|'),
    'u',
  );

  it('send testers only to entries the web rail has, in the steps and in the sources that build them', () => {
    const offenders: string[] = [];
    for (const app of ['web', 'desktop']) {
      for (const file of files(join(plans, app))) {
        const name = relative(plans, file).split('\\').join('/');
        readFileSync(file, 'utf8')
          .split('\n')
          .forEach((line, index) => {
            const match = STALE.exec(line);
            if (match) offenders.push(`${name}:${index + 1} says "${match[0]}"`);
          });
      }
    }
    expect(offenders).toEqual([]);
  });
});
