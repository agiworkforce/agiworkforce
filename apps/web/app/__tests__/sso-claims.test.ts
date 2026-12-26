import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Single sign-on was typed as a working control on many pages while the server refused it. Its
 * state and its words have one owner, `packages/contracts/types/src/sso-release.ts`, whose
 * functions are true in both states. So nothing here may type the name, or print a Coming soon
 * constant that would stay on the page after the release: a page calls the function.
 */

const ROOT = path.resolve(__dirname, '../../../..');
const LOCALES = 'packages/ui/i18n/locales';

const SOURCES = [
  'apps/web/app',
  'apps/web/features/marketing',
  'apps/web/features/site',
  'apps/web/features/billing',
  'apps/web/features/docs',
  'apps/web/features/desktop-host/components',
  'apps/web/features/workspace-console/components/WorkspaceConsoleNav.tsx',
  'apps/web/lib/comparisons',
  'apps/web/lib/seo',
  'apps/web/lib/marketing-constants.ts',
  'apps/web/lib/consent-purposes.ts',
  'apps/web/content/support',
  'apps/web/content/docs',
  'packages/contracts/types/src/billing-catalog.ts',
  'apps/cli/src/plans.rs',
];

const SKIPPED = /^apps\/web\/app\/(?:api|auth)\/|__tests__|\.test\.|\.generated\.|support-claims/u;

const EXCEPTIONS = [
  // The addendum says single sign-on is out of its scope, which is true in either state.
  'apps/web/app/dpa/page.tsx',
  // A drawn copy of the console menu, corrected in another change. Delete this line with it.
  'apps/web/features/marketing/components/app-preview/ScenePreviews.tsx',
];

const TYPED = /single[ -]sign[ -]on|\bSSO\b|ENTERPRISE_SSO_/iu;

function files(relative: string): string[] {
  if (path.extname(relative)) return [relative];
  return readdirSync(path.join(ROOT, relative), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(ROOT, path.join(entry.parentPath, entry.name)))
    .map((name) => name.split(path.sep).join('/'))
    .filter((name) => /\.(?:tsx?|md|json)$/u.test(name) && !SKIPPED.test(name));
}

/** The words of a file, so a name split over two lines still counts and a comment does not. */
function words(relative: string): string {
  return readFileSync(path.join(ROOT, relative), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/^\s*\/\/.*$/gmu, '')
    .replace(/\s+/gu, ' ');
}

describe('single sign-on in what people read', () => {
  it('is typed nowhere, so its release state decides every sentence', () => {
    const read = SOURCES.flatMap(files);
    for (const page of ['teams', 'features', 'enterprise', 'waitlist', 'contact-sales', 'faq']) {
      const file = `apps/web/app/${page}/page.tsx`;
      expect(read).toContain(file);
      expect(words(file), file).toContain('enterpriseSsoAvailabilityNote()');
    }
    const typed = read.filter((file) => TYPED.test(words(file)));
    for (const file of typed) expect(EXCEPTIONS).toContain(file);
  });

  it('is one name in each language, and only the coming soon string is added to it', () => {
    const locales = readdirSync(path.join(ROOT, LOCALES), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    expect(locales.length).toBeGreaterThan(0);
    for (const locale of locales) {
      const folder = path.join(ROOT, LOCALES, locale);
      const strings = readdirSync(folder)
        .filter((name) => name.endsWith('.json'))
        .flatMap((name) => leaves(JSON.parse(readFileSync(path.join(folder, name), 'utf8')), name));
      const own = strings.find(([key]) => key === 'pricing.json.enterpriseIncludesSso');
      expect(own, locale).toBeDefined();
      const name = own![1].toLowerCase();
      const naming = strings.filter(
        ([, value]) => TYPED.test(value) || value.toLowerCase().includes(name),
      );
      expect(
        naming.map(([key]) => key),
        locale,
      ).toEqual(['pricing.json.enterpriseIncludesSso']);
      const suffix = strings.find(([key]) => key === 'pricing.json.featureComingSoon');
      expect(suffix?.[1], locale).toContain('{{feature}}');
    }
  });
});

function leaves(value: unknown, at: string): Array<[string, string]> {
  if (typeof value === 'string') return [[at, value]];
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => leaves(child, `${at}.${key}`));
}
