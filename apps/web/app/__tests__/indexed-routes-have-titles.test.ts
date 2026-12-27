import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { APP_NAV_DESTINATIONS } from '@shared/components/layout/app-nav-items';

/**
 * A route in the sitemap that exports no metadata inherits the app-wide default
 * title, so it appears in search results and browser tabs as the generic
 * "AGI | One AI workspace…". A client component cannot export metadata, so the
 * route needs a layout that does.
 */

const APP_DIR = join(__dirname, '..');

function routeDeclaresMetadata(route: string): boolean {
  const dir = join(APP_DIR, route);
  for (const file of ['layout.tsx', 'page.tsx']) {
    const path = join(dir, file);
    if (!existsSync(path)) continue;
    if (/export const metadata|export function generateMetadata/.test(readFileSync(path, 'utf8'))) {
      return true;
    }
  }
  return false;
}

describe('sitemap-indexed client routes carry their own title', () => {
  it.each(['skills', 'connectors', 'apps'])('/%s declares metadata', (route) => {
    expect(routeDeclaresMetadata(route)).toBe(true);
  });

  it('names something more specific than the app default', () => {
    // The signed-out /apps repeats the plugin catalogue, so it is canonical to that page.
    const canonical = { skills: '/skills', connectors: '/connectors', apps: '/plugins' };
    for (const [route, path] of Object.entries(canonical)) {
      const layout = readFileSync(join(APP_DIR, route, 'layout.tsx'), 'utf8');
      expect(layout).toContain(`path: '${path}'`);
      expect(layout).not.toContain('One AI workspace across models and tools');
    }
  });
});

/**
 * The signed-in rail is noindex, so the sitemap check above never covered it.
 * and /chat/projects and /chat/library both shipped showing the marketing
 * title in the browser tab, history and bookmarks while /tasks and /code
 * beside them showed their own.
 *
 * Derived from the rail rather than a second hand-maintained list, so adding a
 * destination cannot forget this.
 */
describe('every rail destination carries its own title', () => {
  /**
   * `/chat` is the one destination whose title is not static: it shows the open
   * conversation's name, which is what both claude.ai and chatgpt.com do. That
   * belongs to DocumentTitleSync, asserted below so this exemption cannot
   * quietly become untrue.
   */
  const DYNAMIC_TITLE_ROUTES = new Set(['/chat']);

  const railRoutes = APP_NAV_DESTINATIONS.map((destination) => destination.href)
    // an admin subroute lives outside this app dir's own metadata conventions
    .filter((href) => !href.startsWith('/admin'))
    .filter((href) => !DYNAMIC_TITLE_ROUTES.has(href));

  it('/chat takes its title from the open conversation', () => {
    const sync = readFileSync(
      join(APP_DIR, '..', 'features', 'chat', 'components', 'DocumentTitleSync.tsx'),
      'utf8',
    );
    expect(sync).toContain('document.title =');
    expect(sync).toContain('conversationTitle');
  });

  it.each(railRoutes)('%s declares metadata', (href) => {
    expect(routeDeclaresMetadata(href.replace(/^\//, ''))).toBe(true);
  });

  it('none of them fall back to the marketing title', () => {
    for (const href of railRoutes) {
      const dir = join(APP_DIR, href.replace(/^\//, ''));
      const source = ['layout.tsx', 'page.tsx']
        .map((file) => join(dir, file))
        .filter((path) => existsSync(path))
        .map((path) => readFileSync(path, 'utf8'))
        .join('\n');
      expect(source, `${href} must not inherit the app-wide title`).not.toContain(
        'One AI workspace across models and tools',
      );
    }
  });
});

/**
 * Code is reached from the sidebar's ">_" control and the command palette
 * rather than the rail, so the rail-derived list above no longer covers it.
 */
describe('the Code surface carries its own title', () => {
  it('/code declares metadata', () => {
    expect(routeDeclaresMetadata('code')).toBe(true);
  });

  it('does not fall back to the marketing title', () => {
    const source = ['layout.tsx', 'page.tsx']
      .map((file) => join(APP_DIR, 'code', file))
      .filter((path) => existsSync(path))
      .map((path) => readFileSync(path, 'utf8'))
      .join('\n');
    expect(source).not.toContain('One AI workspace across models and tools');
  });

  it('/chat/code permanently redirects onto it', () => {
    const legacy = readFileSync(join(APP_DIR, 'chat', 'code', 'page.tsx'), 'utf8');
    expect(legacy).toContain('permanentRedirect');
    expect(legacy).toContain('CODE_ROUTES.root');
  });
});

/**
 * A tab, a bookmark and a line of the history show nothing but the title, so a page that inherits
 * the one of the start page cannot be told from it.
 */
describe('every page is named', () => {
  const DECLARES =
    /export (?:const metadata|(?:async )?function generateMetadata|\{[^}]*\bmetadata\b)/;
  const files = (name: string, dir = APP_DIR): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === 'dev' ? [] : files(name, path);
      return entry.name === name ? [path] : [];
    });
  const source = (path: string) => readFileSync(path, 'utf8');
  const layoutsOf = (path: string): string[] => {
    const layouts: string[] = [];
    for (let dir = dirname(path); dir !== APP_DIR; dir = dirname(dir)) {
      const layout = join(dir, 'layout.tsx');
      if (existsSync(layout)) layouts.push(source(layout));
    }
    return layouts;
  };
  const showsNothing = (code: string) =>
    /\bredirect\(|permanentRedirect\(/.test(code) && !/<[A-Z]/.test(code);

  it('by itself or by a layout of its own part', () => {
    const unnamed = files('page.tsx').filter((path) => {
      const code = source(path);
      return !showsNothing(code) && ![code, ...layoutsOf(path)].some((text) => DECLARES.test(text));
    });
    expect(unnamed.map((path) => relative(APP_DIR, path))).toEqual([]);
  });

  it.each(['auth', 'login', 'signup', 'settings'])(
    'and stays out of search under /%s, where only one person has a use for it',
    (part) => {
      const open = files('page.tsx', join(APP_DIR, part)).filter((path) => {
        const code = source(path);
        return (
          !showsNothing(code) &&
          ![code, ...layoutsOf(path)].some((text) => /index: false/.test(text))
        );
      });
      expect(open.map((path) => relative(APP_DIR, path))).toEqual([]);
    },
  );

  it('also where nothing was found', () => {
    const unnamed = files('not-found.tsx').filter(
      (path) => !source(path).startsWith("'use client'") && !DECLARES.test(source(path)),
    );
    expect(unnamed.map((path) => relative(APP_DIR, path))).toEqual([]);
  });

  // A layout that answers it above the page leaves the tab of the not-found page without any title.
  it('as not found where the page answers that, by the page itself', () => {
    const answersIt = (text: string) => /\bnotFound\(\);/u.test(text);
    const titleOf = (text: string) => /function generateMetadata[\s\S]*?^\}/mu.exec(text)?.[0];
    const titleAnswersIt = (text: string) => {
      const readers = [...text.matchAll(/^async function (\w+)[\s\S]*?^\}/gmu)]
        .filter(([body]) => answersIt(body))
        .map(([, name]) => `await ${name}(`);
      const title = titleOf(text) ?? '';
      return answersIt(title) || readers.some((read) => title.includes(read));
    };
    const misnamed = files('page.tsx').filter((path) => {
      const code = source(path);
      const mayMiss = path.includes('[') || titleOf(code) !== undefined;
      if (!mayMiss || !answersIt(code) || /dynamicParams = false/u.test(code)) return false;
      return !titleAnswersIt(code);
    });
    expect(misnamed.map((path) => relative(APP_DIR, path))).toEqual([]);
  });

  it('with the name of the site once', () => {
    const doubled = files('page.tsx').filter((path) => /title: [^\n]*- AGI[`']/.test(source(path)));
    expect(doubled.map((path) => relative(APP_DIR, path))).toEqual([]);
  });

  it('with the name of the site where a layout above already took the pattern away', () => {
    const bare = files('page.tsx').filter(
      (path) =>
        /^ {2}title: ['"`]/mu.test(source(path)) &&
        !source(path).includes('buildMetadata({') &&
        layoutsOf(path).some((layout) => /buildMetadata\(|absolute:/.test(layout)),
    );
    expect(bare.map((path) => relative(APP_DIR, path))).toEqual([]);
  });
});

describe('merged pages', () => {
  it.each([
    ['/ai-skills', '/skills'],
    ['/changelog', '/release-notes'],
    ['/solutions', '/use-cases'],
    ['/business', '/teams'],
    ['/features/plugins', '/plugins'],
    ['/community', '/contact'],
  ])('%s moved for good to %s', (source, destination) => {
    const config = readFileSync(join(APP_DIR, '..', 'next.config.ts'), 'utf8');
    expect(config).toContain(
      `{ source: '${source}', destination: '${destination}', permanent: true }`,
    );
    expect(existsSync(join(APP_DIR, source.slice(1), 'page.tsx'))).toBe(false);
    expect(existsSync(join(APP_DIR, destination.slice(1), 'page.tsx'))).toBe(true);
  });
});
