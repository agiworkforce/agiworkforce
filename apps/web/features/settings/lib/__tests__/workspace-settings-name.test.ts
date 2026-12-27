import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(process.cwd(), '../..');
const LOCALES = join(repoRoot, 'packages/ui/i18n/locales');
const SOURCES = [
  'apps/web/app',
  'apps/web/features',
  'apps/web/lib',
  'apps/web/shared',
  'apps/extension-vscode/src',
  'packages/ui/i18n/locales',
  'packages/ui/ui/src',
  'packages/ui/unified-chat/src',
];

function files(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '__tests__') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files(full, out);
    else if (/\.(tsx?|json)$/.test(entry.name) && !/\.(test|spec|generated)\./.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const locale = (language: string, file: string) =>
  JSON.parse(readFileSync(join(LOCALES, language, file), 'utf8'));

describe('the workspace settings have one name', () => {
  it('never calls them the team settings', () => {
    const others = SOURCES.flatMap((root) => files(join(repoRoot, root)))
      .filter((file) => /team settings/i.test(readFileSync(file, 'utf8')))
      .map((file) => relative(repoRoot, file));
    expect(others).toEqual([]);
  });

  it.each(readdirSync(LOCALES))('points to them by the name of their entry in %s', (language) => {
    const { nav, title } = locale(language, 'settings.json');
    const sentence = locale(language, 'pricing.json').premiumSeatsInSettings;
    expect(sentence).toContain(title);
    expect(sentence).toContain(nav.team);
  });
});

describe('Settings has one name', () => {
  it.each(readdirSync(LOCALES))('in the command menu and over its window in %s', (language) => {
    const small = (words: string) => words.toLocaleLowerCase(language);
    expect(small(locale(language, 'common.json').commandMenu.settings)).toContain(
      small(locale(language, 'settings.json').title),
    );
  });
});
