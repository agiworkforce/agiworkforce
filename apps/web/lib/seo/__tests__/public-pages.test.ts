import { describe, expect, it } from 'vitest';

import { siteLlmsText } from '../llms-text';
import { PUBLIC_PAGES, findPublicPage, publicPageCrumbs } from '../public-pages';
import { absoluteUrl } from '../site';

describe('public page registry', () => {
  it('lists each address once, with a label and a sentence', () => {
    const paths = PUBLIC_PAGES.map((page) => page.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const page of PUBLIC_PAGES) {
      expect(page.path, page.path).toMatch(/^\/(?:[a-z0-9]+(?:[-/][a-z0-9]+)*)?$/);
      expect(page.label.length, page.path).toBeGreaterThan(0);
      expect(page.summary, page.path).toMatch(/\.$/);
    }
  });

  it('builds a trail from the pages above, and none for home or an unknown address', () => {
    expect(publicPageCrumbs('/')).toEqual([]);
    expect(publicPageCrumbs('/not-a-page')).toEqual([]);
    expect(publicPageCrumbs('/ai-models/cost-calculator').map((crumb) => crumb.path)).toEqual([
      '/',
      '/ai-models',
      '/ai-models/cost-calculator',
    ]);
    // `/connectors` is a page, so the directory sits beneath it.
    expect(publicPageCrumbs('/connectors/mcp-directory').map((crumb) => crumb.path)).toEqual([
      '/',
      '/connectors',
      '/connectors/mcp-directory',
    ]);
  });
});

describe('/llms.txt', () => {
  it('indexes every listed page once and nothing that is not listed', () => {
    const text = siteLlmsText();
    const linked = [...text.matchAll(/\]\((https?:[^)]+)\)/g)].map((match) => match[1]);
    expect(new Set(linked).size).toBe(linked.length);
    for (const page of PUBLIC_PAGES) expect(linked).toContain(absoluteUrl(page.path));
    for (const url of linked) {
      const path = url!.replace(absoluteUrl('/'), '') || '/';
      expect(findPublicPage(path) !== null || path.startsWith('/compare/'), path).toBe(true);
    }
    expect(text.startsWith('# AGI Workforce\n')).toBe(true);
    expect(text).toContain('## Optional');
  });
});
