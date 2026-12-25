import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PUBLIC_PAGES } from '@/lib/seo/public-pages';

const WEB_ROOT = join(__dirname, '..');
const OWNER = '@/lib/served-capabilities';
const ASKS = [OWNER, '@/features/site/components/ServiceNote'];
const CLAIM = /\bvideos?\b|\bread[- ](?:\w+ )?aloud\b|text[- ]to[- ]speech/iu;

/** Files that say one of the words without telling a visitor that the product does it. */
const NO_CLAIM: Readonly<Record<string, string>> = {
  'app/acceptable-use/page.tsx': 'policy text about what people may not make',
  'app/cookies/page.tsx': 'policy text about a stored setting',
  'app/dpa/page.tsx': 'contract text about stored files',
  'app/privacy/page.tsx': 'policy text about stored files and recipients',
  'app/privacy/india/page.tsx': 'policy text about recipients',
  'app/security/page.tsx': 'asks a reporter not to send only a video',
  'app/subprocessors/page.tsx': 'policy text about recipients',
  'features/marketing/components/app-preview/ScenePreviews.tsx':
    'quotes the workspace switch that turns cloud compute off',
  'features/site/features/Hub.tsx': 'an id; the words come from app/features/page.tsx',
  'features/site/organisations/PolicyConsole.tsx':
    'quotes the workspace switch that turns cloud compute off',
};

function sources(folder: string): string[] {
  return readdirSync(join(WEB_ROOT, folder), { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/u.test(file) && !/\.test\.|__tests__/u.test(file))
    .map((file) => join(folder, file));
}

const FILES = [
  ...PUBLIC_PAGES.map(({ path }) => `app${path === '/' ? '' : path}/page.tsx`).filter((file) =>
    existsSync(join(WEB_ROOT, file)),
  ),
  ...sources('features/site'),
  ...sources('features/marketing'),
  'lib/marketing-constants.ts',
];

/** The file's own words, without comments, imports, class names and addresses. */
function words(file: string): string {
  return readFileSync(join(WEB_ROOT, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/^\s*\/\/.*$/gmu, '')
    .replace(/from '[^']+';/gu, '')
    .replace(/https?:\/\/\S+|\/features\/video/gu, '');
}

const claiming = [...new Set(FILES)].filter((file) => CLAIM.test(words(file)));
const asks = (file: string) => {
  const source = readFileSync(join(WEB_ROOT, file), 'utf8');
  return ASKS.some((owner) => source.includes(owner));
};

describe('a public page that speaks of video or read aloud', () => {
  it('asks the catalog, through the one owner, whether that is served', () => {
    expect(claiming.length).toBeGreaterThan(0);
    const silent = claiming.filter((file) => !asks(file) && !(file in NO_CLAIM));
    expect(
      silent,
      `import ${OWNER} here, or say in NO_CLAIM why this makes no claim: ${silent.join(', ')}`,
    ).toEqual([]);
  });

  it('keeps no exception that is no longer needed', () => {
    const stale = Object.keys(NO_CLAIM).filter((file) => !claiming.includes(file) || asks(file));
    expect(stale.map((file) => relative('.', file))).toEqual([]);
  });
});
