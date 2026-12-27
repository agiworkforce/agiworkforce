// @vitest-environment node

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const WEB_DIR = path.resolve(__dirname, '../..');
const APP_DIR = path.join(WEB_DIR, 'app');
const GUARD = 'shared/components/SessionTimeoutGuard.tsx';
/** Who is signed in, as a component asks for it. */
const ACCOUNT_SOURCES = [
  'lib/identity/client.ts',
  'shared/stores/authentication-store.ts',
  GUARD,
].map((file) => path.join(WEB_DIR, file));
const SERVER_IDENTITY = "from '@/lib/server/identity'";

/** Read or act for the account by its cookie alone, so no import tells. */
const COOKIE_ONLY_PAGES = ['app/appeal', 'app/privacy/requests', 'app/trial/cancel'];

const SHOWS_NO_ACCOUNT: Readonly<Record<string, string>> = {
  'app/dev/renderer-probe': 'a page for development, not served in production',
  'app/share/schedules/[token]': 'a public link; adding it happens inside the product',
};

const ALIASES: Readonly<Record<string, string>> = {
  '@/': '',
  '@shared/': 'shared/',
  '@features/': 'features/',
};

function resolveImport(from: string, specifier: string): string | null {
  const alias = Object.keys(ALIASES).find((prefix) => specifier.startsWith(prefix));
  const base = specifier.startsWith('.')
    ? path.resolve(path.dirname(from), specifier)
    : alias
      ? path.join(WEB_DIR, ALIASES[alias] ?? '', specifier.slice(alias.length))
      : null;
  if (base === null) return null;
  return (
    ['', '.ts', '.tsx', '/index.ts', '/index.tsx']
      .map((ending) => base + ending)
      .find((file) => existsSync(file) && statSync(file).isFile()) ?? null
  );
}

const importsOf = new Map<string, string[]>();
function imports(file: string): string[] {
  let found = importsOf.get(file);
  if (found === undefined) {
    const statements = readFileSync(file, 'utf8').matchAll(
      /(?:import|export)\s(?!type\b)[^;'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g,
    );
    found = [...statements].flatMap(
      ([, named, lazy]) => resolveImport(file, named ?? lazy ?? '') ?? [],
    );
    importsOf.set(file, found);
  }
  return found;
}

function reachedFrom(files: readonly string[]): Set<string> {
  const seen = new Set(files);
  for (const file of seen) for (const next of imports(file)) seen.add(next);
  return seen;
}

function pages(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return file === path.join(APP_DIR, 'api') ? [] : pages(file);
    return entry.name === 'page.tsx' ? [file] : [];
  });
}

/** The page and its layouts, without the one of the whole site, which knows nobody. */
function routeFiles(page: string): string[] {
  const files = [page];
  for (let at = path.dirname(page); at !== APP_DIR; at = path.dirname(at)) {
    const layout = path.join(at, 'layout.tsx');
    if (existsSync(layout)) files.push(layout);
  }
  return files;
}

const accountPages = pages(APP_DIR).flatMap((page) => {
  const route = path.relative(WEB_DIR, path.dirname(page));
  if (route in SHOWS_NO_ACCOUNT) return [];
  const reached = reachedFrom(routeFiles(page));
  const knowsTheAccount =
    COOKIE_ONLY_PAGES.includes(route) ||
    readFileSync(page, 'utf8').includes(SERVER_IDENTITY) ||
    ACCOUNT_SOURCES.some((file) => reached.has(file));
  return knowsTheAccount ? [{ route, guarded: reached.has(path.join(WEB_DIR, GUARD)) }] : [];
});

describe('pages that name a signed-in account or act for it', () => {
  it('finds the pages it is meant to watch', () => {
    const routes = accountPages.map(({ route }) => route);
    expect(routes).toEqual(
      expect.arrayContaining([
        'app/auth/device',
        'app/invite',
        'app/pricing',
        ...COOKIE_ONLY_PAGES,
      ]),
    );
  });

  it('are all covered once the inactivity limit is up', () => {
    expect(accountPages.filter(({ guarded }) => !guarded).map(({ route }) => route)).toEqual([]);
  });
});
