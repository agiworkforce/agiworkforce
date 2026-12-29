import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import openapi from '@/public/openapi.json';
import { docsMarkdownPath } from '../docs-paths';
import {
  docsLlmsFullText,
  docsLlmsText,
  docsNavGroupsForSite,
  docsPageMarkdown,
  docsPageToc,
  docsPages,
  docsSearchEntries,
  docsSiteNeighbours,
  findDocsPage,
} from '../docs-site';
import { rankDocsSearch } from '../docs-search';

const WEB_ROOT = join(__dirname, '..', '..', '..', '..');

describe('docs site content', () => {
  it('matches the Markdown under content/docs', () => {
    expect(() =>
      execFileSync(
        process.execPath,
        [join(WEB_ROOT, 'scripts', 'build-docs-site.mjs'), '--check'],
        {
          cwd: WEB_ROOT,
          stdio: 'pipe',
        },
      ),
    ).not.toThrow();
  });

  it('resolves every fact token and sample on every page', () => {
    const pages = docsPages();
    expect(pages.length).toBeGreaterThan(15);
    for (const page of pages) {
      expect(page.body, page.path).not.toMatch(/\{\{|sample=/);
      expect(page.title).not.toContain('{{');
      expect(findDocsPage(page.slug)).toBe(page);
    }
  });

  it('gives each page a unique address under /docs and an outline', () => {
    const paths = docsPages().map((page) => page.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const page of docsPages()) {
      expect(page.path.startsWith('/docs/')).toBe(true);
      expect(docsPageToc(page).length, page.path).toBeGreaterThan(0);
    }
  });

  it('chains previous and next through every page in navigation order', () => {
    const pages = docsPages();
    expect(docsSiteNeighbours(pages[0]!.path).previous).toBeNull();
    expect(docsSiteNeighbours(pages.at(-1)!.path).next).toBeNull();
    for (let index = 1; index < pages.length; index += 1) {
      expect(docsSiteNeighbours(pages[index]!.path).previous?.href).toBe(pages[index - 1]!.path);
    }
    const navLinks = docsNavGroupsForSite()
      .slice(1)
      .flatMap((group) => group.links.map((link) => link.href));
    expect(navLinks).toEqual(pages.map((page) => page.path));
  });

  it('renders every OpenAPI operation in the API reference', () => {
    const reference = docsPages()
      .filter((page) => page.path.startsWith('/docs/api/reference/'))
      .map((page) => page.body)
      .join('\n');
    const paths = (openapi as { paths: Record<string, Record<string, unknown>> }).paths;
    for (const [path, item] of Object.entries(paths)) {
      for (const method of Object.keys(item).filter((key) =>
        ['get', 'post', 'put', 'patch', 'delete'].includes(key),
      )) {
        expect(reference).toContain(`${method.toUpperCase()} ${path}`);
      }
    }
  });

  it('publishes llms.txt with a Markdown link for every page, and llms-full.txt with every page', () => {
    const index = docsLlmsText();
    const full = docsLlmsFullText();
    expect(index.startsWith('# ')).toBe(true);
    for (const page of docsPages()) {
      expect(index).toContain(docsMarkdownPath(page.path));
      expect(full).toContain(`# ${page.title}`);
    }
    expect(docsPageMarkdown(docsPages()[0]!)).toMatch(/\]\(https?:\/\//);
  });

  it('indexes every page for search and finds body text', () => {
    const entries = docsSearchEntries();
    const pageOf = (href: string) => href.split('#')[0];
    expect(new Set(entries.map((entry) => pageOf(entry.href)))).toEqual(
      new Set(docsPages().map((page) => page.path)),
    );
    const hits = rankDocsSearch(entries, 'Idempotency-Key');
    expect(hits.length).toBeGreaterThan(0);
    expect(rankDocsSearch(entries, 'zzqx-not-a-word')).toEqual([]);
    expect(
      entries.filter((entry) => /[|]|---/u.test(entry.text)).map((entry) => entry.href),
    ).toEqual([]);
  });
});
