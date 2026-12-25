import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PUBLIC_PAGES } from '@/lib/seo/public-pages';

const APP_DIR = path.join(__dirname, '..', 'app');

/**
 * A segment that renders on the server, or that gates on the signed-in session
 * before it can show anything, suspends on navigation. Without a boundary the
 * reader is held on the previous page with no sign that anything is happening.
 * A purely static marketing page never suspends, so it is not in scope, and
 * neither is one that declares `dynamic = 'force-static'`, which is rendered
 * once at build time.
 */
function suspendsOnNavigation(pagePath: string): boolean {
  const source = readFileSync(pagePath, 'utf8');
  return (
    /export const dynamic = '(?!force-static')/.test(source) ||
    /export default async function/.test(source) ||
    /\bawait auth\(/.test(source) ||
    /\bcurrentUser\(/.test(source) ||
    /getUserScopedDb/.test(source)
  );
}

/**
 * A loading boundary commits a 200 before notFound() runs in any route beneath
 * it, so an unknown slug would answer 200 to a crawler. These segments hold
 * dynamic routes that must return a real 404, and their pages render quickly
 * enough to go without a boundary.
 */
const REAL_404_SEGMENTS: ReadonlySet<string> = new Set(['connectors', 'docs', 'help', 'plugins']);

/**
 * A loading boundary also sends the page's text as a hidden block that a script swaps in, which a
 * crawler that runs no scripts never sees. So an indexable page has none, except where the page
 * waits on live checks and a reader would otherwise be left with nothing.
 */
const PUBLIC_PAGES_WITH_BOUNDARY: ReadonlySet<string> = new Set(['status']);

const PUBLIC_SEGMENTS: ReadonlySet<string> = new Set([
  'apps',
  ...PUBLIC_PAGES.map((page) => page.path.slice(1)).filter(
    (segment) => segment && !PUBLIC_PAGES_WITH_BOUNDARY.has(segment),
  ),
]);

function topLevelSegments(): string[] {
  return readdirSync(APP_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_') && entry.name !== 'api')
    .map((entry) => entry.name)
    .filter((segment) => !REAL_404_SEGMENTS.has(segment) && !PUBLIC_SEGMENTS.has(segment));
}

describe('route loading boundaries', () => {
  it('gives every segment that suspends on navigation a loading boundary', () => {
    const missing = topLevelSegments().filter((segment) => {
      const page = path.join(APP_DIR, segment, 'page.tsx');
      if (!existsSync(page)) return false;
      if (!suspendsOnNavigation(page)) return false;
      return !existsSync(path.join(APP_DIR, segment, 'loading.tsx'));
    });

    expect(missing).toEqual([]);
  });

  it('keeps the segments that must return a real 404 free of loading boundaries', () => {
    const withBoundary = [...REAL_404_SEGMENTS].filter((segment) =>
      existsSync(path.join(APP_DIR, segment, 'loading.tsx')),
    );

    expect(withBoundary).toEqual([]);
  });

  it('keeps every indexable page free of a boundary that would hide its text', () => {
    const hidden = [...PUBLIC_SEGMENTS].filter((segment) =>
      segment
        .split('/')
        .some((_, index, parts) =>
          existsSync(path.join(APP_DIR, ...parts.slice(0, index + 1), 'loading.tsx')),
        ),
    );

    expect(PUBLIC_SEGMENTS.size).toBeGreaterThan(50);
    expect(hidden).toEqual([]);
  });

  it('routes the shared boundary through the Spinner primitive, not a bare spinning div', () => {
    const shared = readFileSync(
      path.join(__dirname, '..', 'shared', 'components', 'RouteLoading.tsx'),
      'utf8',
    );
    expect(shared).toContain("from '@agiworkforce/ui'");
    expect(shared).toContain('Spinner');
    expect(shared).not.toContain('animate-spin');
    expect(shared).toContain('aria-live="polite"');
  });
});
