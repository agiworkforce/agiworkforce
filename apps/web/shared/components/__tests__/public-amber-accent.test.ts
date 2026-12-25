import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = join(__dirname, '..', '..', '..', '..', '..');
const SEARCH_ROOTS = ['apps/web', 'packages/ui'];
const SKIP_DIRS =
  /^(?:\.|node_modules$|\.next$|dist$|build$|coverage$|__tests__$|__snapshots__$|e2e$)/;
const SOURCE_FILE = /(?<!\.(?:test|spec))\.(?:tsx?|css)$/;
const RETIRED_ACCENT = /--(?:agi-amber|agi-accent|public-accent)(?:-[a-z]+)*\b/;
const RETIRED_SCOPE = /data-public-(?:reference|palette)/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return SKIP_DIRS.test(entry.name) ? [] : sourceFiles(full);
    return SOURCE_FILE.test(entry.name) ? [full] : [];
  });
}

describe('the public accent', () => {
  it('has no second owner: the retired names and scopes stay out of every source', () => {
    const files = SEARCH_ROOTS.flatMap((root) => sourceFiles(join(REPO_ROOT, root)));
    expect(files.length).toBeGreaterThan(1000);
    expect(
      files
        .filter((file) => {
          const source = readFileSync(file, 'utf8');
          return RETIRED_ACCENT.test(source) || RETIRED_SCOPE.test(source);
        })
        .map((file) => relative(REPO_ROOT, file)),
      'the public site draws from features/site/styles/tokens.css',
    ).toEqual([]);
  });

  it('recognises each retired name', () => {
    for (const name of [
      '--agi-amber',
      '--agi-amber-soft',
      '--agi-accent-text',
      '--public-accent',
    ]) {
      expect(RETIRED_ACCENT.test(`color: var(${name});`), name).toBe(true);
    }
    expect(RETIRED_SCOPE.test('<div data-public-reference="review">')).toBe(true);
    expect(RETIRED_ACCENT.test('color: var(--chat-accent);')).toBe(false);
  });

  it('draws the links of /pricing in the site link colour', () => {
    const folder = 'apps/web/features/site/pricing';
    const files = readdirSync(join(REPO_ROOT, folder)).filter((name) => name.endsWith('.css'));
    expect(files.length).toBeGreaterThan(0);
    const colours = new Map<string, string>();
    for (const name of files) {
      const source = readFileSync(join(REPO_ROOT, folder, name), 'utf8');
      expect(source, `${name} reads a product token`).not.toMatch(/--agi-/);
      postcss.parse(source).walkRules((rule) => {
        rule.walkDecls('color', (declaration) => {
          for (const selector of rule.selectors) colours.set(selector, declaration.value);
        });
      });
    }
    for (const selector of ['.notice a', '.routes a', '.terms a', '.includes a', '.action']) {
      expect(colours.get(selector), selector).toBe('var(--s-link)');
    }
  });
});
