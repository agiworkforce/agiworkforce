import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// App Review rejects placeholder features, so mobile hides a connector that is not released
// instead of labelling it. The shared CONNECTORS_COMING_SOON_* copy stays for the web.
const mobileRoot = join(__dirname, '..');
const SOURCE_ROOTS = [
  'app',
  'components',
  'hooks',
  'lib',
  'native',
  'services',
  'src',
  'storage',
  'stores',
  'types',
];
// The native extensions cover copy that Swift, Kotlin and string catalogs draw outside React.
const SOURCE_FILE = /\.(ts|tsx|js|cjs|json|swift|kt|m|xml|xcstrings|strings)$/;
const TEST_FILE = /\.test\.(ts|tsx|js)$/;
const COMING_SOON_COPY = /CONNECTORS_COMING_SOON_[A-Z_]+/;
const COMING_SOON_TEXT = /coming[\s_-]*soon/i;
const MENTIONS_CONNECTORS = /connector/i;
const FEATURE_UNAVAILABLE_TAG = /<FeatureUnavailable\b[^>]*>/g;
// A reason chosen at run time could be coming_soon, so a connector tag must name its reason.
const COMPUTED_REASON = /\breason=\{/;

function sourceFiles(dir: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const path = join(dir, entry);
    if (entry === 'node_modules' || entry === '__tests__' || entry === '__mocks__') return [];
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return SOURCE_FILE.test(entry) && !TEST_FILE.test(entry) ? [path] : [];
  });
}

const sources = new Map(
  SOURCE_ROOTS.flatMap((root) => sourceFiles(join(mobileRoot, root))).map((file) => [
    relative(mobileRoot, file).split(sep).join('/'),
    readFileSync(file, 'utf8'),
  ]),
);

describe('mobile never shows a coming-soon connector', () => {
  it('reads the mobile sources', () => {
    expect(sources.size).toBeGreaterThan(500);
    expect(sources.has('src/features/settings/cloud-connectors/index.tsx')).toBe(true);
    for (const root of ['native', 'storage', 'types']) {
      expect([...sources.keys()].some((file) => file.startsWith(`${root}/`))).toBe(true);
    }
    expect([...sources.keys()].some((file) => file.endsWith('.swift'))).toBe(true);
  });

  it('never renders the shared connectors coming-soon copy', () => {
    const offenders = [...sources]
      .filter(([, source]) => COMING_SOON_COPY.test(source))
      .map(([file]) => file);
    expect(offenders).toEqual([]);
  });

  it('never writes "Coming soon" in a source that handles connectors', () => {
    const offenders = [...sources]
      .filter(([, source]) => MENTIONS_CONNECTORS.test(source) && COMING_SOON_TEXT.test(source))
      .map(([file]) => file);
    expect(offenders).toEqual([]);
  });

  it('never marks a connector feature as coming soon', () => {
    const offenders = [...sources].flatMap(([file, source]) =>
      [...source.matchAll(FEATURE_UNAVAILABLE_TAG)]
        .map((match) => match[0])
        .filter(
          (tag) =>
            MENTIONS_CONNECTORS.test(tag) &&
            (COMING_SOON_TEXT.test(tag) || COMPUTED_REASON.test(tag)),
        )
        .map((tag) => `${file}: ${tag}`),
    );
    expect(offenders).toEqual([]);
  });

  it('catches each way a connector could be labelled coming soon', () => {
    expect(COMING_SOON_COPY.test("import { CONNECTORS_COMING_SOON_LABEL } from 'x';")).toBe(true);
    expect(COMING_SOON_TEXT.test("'Coming soon'")).toBe(true);
    expect(COMING_SOON_TEXT.test("reason: 'coming_soon'")).toBe(true);
    const tag = '<FeatureUnavailable feature="Connectors" reason="coming_soon" />';
    expect(tag.match(FEATURE_UNAVAILABLE_TAG)).toEqual([tag]);
    expect(
      COMPUTED_REASON.test('<FeatureUnavailable feature="Connectors" reason={reason} />'),
    ).toBe(true);
    expect(
      COMPUTED_REASON.test('<FeatureUnavailable feature="Connectors" reason="entitlement" />'),
    ).toBe(false);
  });
});
