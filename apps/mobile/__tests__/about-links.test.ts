import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { API_URL } from '@/lib/constants';
import { isAllowedExternalUrl } from '@/lib/safeOpenURL';
import { webContentPageUrl } from '@/src/platform/webContentPage';

const mobileRoot = join(__dirname, '..');
const aboutSource = readFileSync(join(mobileRoot, 'app', '(app)', 'about.tsx'), 'utf8');
const webAppRoot = join(mobileRoot, '..', 'web', 'app');
const nextConfig = readFileSync(join(mobileRoot, '..', 'web', 'next.config.ts'), 'utf8');

function collectWebRoutes(dir: string, segments: string[] = [], routes = new Set<string>()) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && /^page\.(tsx|ts|jsx|js|mdx)$/.test(entry.name)) {
      routes.add(`/${segments.join('/')}`.replace(/\/+$/, '') || '/');
      continue;
    }
    if (!entry.isDirectory()) continue;
    if (entry.name === 'api' || entry.name === '__tests__' || entry.name.startsWith('_')) continue;
    const isGroup = entry.name.startsWith('(') && entry.name.endsWith(')');
    collectWebRoutes(join(dir, entry.name), isGroup ? segments : [...segments, entry.name], routes);
  }
  return routes;
}

function collectRedirectSources(source: string): Set<string> {
  return new Set(Array.from(source.matchAll(/source:\s*'([^']+)'/g), (match) => match[1] ?? ''));
}

const webRoutes = collectWebRoutes(webAppRoot);
const redirectSources = collectRedirectSources(nextConfig);

const webPaths = Array.from(
  new Set(
    Array.from(aboutSource.matchAll(/openWebPage\('(\/[^']*)'\)/g), (match) => match[1] ?? ''),
  ),
);
const webUrls = webPaths.map((path) => webContentPageUrl(path));
const inAppTargets = Array.from(
  new Set(
    Array.from(aboutSource.matchAll(/router\.push\(\s*'(\/\(app\)\/[^']+)'/g), (m) => m[1] ?? ''),
  ),
);

describe('About screen destinations', () => {
  it('opens at least the privacy and terms pages on the configured origin, never a fixed host', () => {
    expect(webPaths).toEqual(expect.arrayContaining(['/privacy', '/terms']));
    for (const url of webUrls) expect(new URL(url).origin).toBe(new URL(API_URL).origin);
    expect(aboutSource).not.toMatch(/https:\/\//);
  });

  it('opens no homepage, which sells plans', () => {
    expect(webUrls.length).toBeGreaterThan(0);
    for (const url of webUrls) {
      expect({ url, path: new URL(url).pathname }).not.toMatchObject({ path: '/' });
    }
    expect(aboutSource).not.toContain('label="Website"');
  });

  it.each(webUrls)('%s resolves to a real page under apps/web/app', (url) => {
    const path = new URL(url).pathname.replace(/\/+$/, '') || '/';
    expect({ url, path, resolved: webRoutes.has(path) || redirectSources.has(path) }).toMatchObject(
      {
        resolved: true,
      },
    );
  });

  it.each(webUrls)('%s is inside the external-URL allowlist', (url) => {
    expect(isAllowedExternalUrl(url)).toBe(true);
  });

  it('no longer points at the licenses URL that never existed', () => {
    expect(webRoutes.has('/licenses')).toBe(false);
    expect(redirectSources.has('/licenses')).toBe(false);
    expect(aboutSource).not.toContain('agiworkforce.com/licenses');
  });

  it('opens the licenses notice in-app, at a route that exists', () => {
    expect(inAppTargets).toContain('/(app)/legal/licenses');

    for (const target of inAppTargets) {
      const relative = target.replace(/^\//, '');
      const candidates = [
        join(mobileRoot, 'app', `${relative}.tsx`),
        join(mobileRoot, 'app', relative, 'index.tsx'),
      ];
      expect({ target, exists: candidates.some((file) => existsSync(file)) }).toMatchObject({
        exists: true,
      });
    }
  });
});
