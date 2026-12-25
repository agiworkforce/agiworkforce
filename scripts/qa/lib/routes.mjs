// Every address the server answers, and who calls it. A route is reached through
// the screens whose code names it, or it is for machines and says why.
import fs from 'node:fs';
import path from 'node:path';

import {
  isTestPath,
  listSourceFiles,
  stripComments,
  toRepoRelative,
} from '../../lib/module-graph.mjs';

const APP = 'apps/web/app';
const REASONS = 'packages/contracts/types/src/route-authentication.json';
/** Routes without a caller, each with its reason, kept true by the test itself. */
const CALLERLESS = 'apps/web/__tests__/api/routes-without-callers.test.ts';
export const OWN_REASONS = 'scripts/qa/machine-routes.json';

const CALLER_FOLDERS = [
  ['web', ['apps/web/app', 'apps/web/features', 'apps/web/shared', 'apps/web/lib', 'packages']],
  ['mobile', ['apps/mobile']],
  ['desktop', ['apps/desktop/electron', 'apps/desktop/src']],
  ['chrome', ['apps/extension/src']],
  ['vscode', ['apps/extension-vscode/src']],
  ['cli', ['apps/cli/src', 'crates']],
];
/** Shared clients and path names. They count only when no app names the address itself. */
const CONTRACTS = /^packages\/contracts\//;

export function routePath(source) {
  const segments = source
    .slice(APP.length + 1)
    .split('/')
    .slice(0, -1)
    .filter((segment) => !/^\(.*\)$/.test(segment));
  return `/${segments.join('/')}`;
}

/** Whether a path written in client code, with `*` for each run-time part, can be this route. */
export function matchesRoute(called, route) {
  const have = called.split('/').filter(Boolean);
  const want = route.split('/').filter(Boolean);
  // `/computer${leaf ? `/${leaf}` : ''}` may or may not have one more part.
  const last = have.at(-1);
  if (last?.length > 1 && last.endsWith('*') && !last.includes('/')) {
    have[have.length - 1] = last.slice(0, -1);
    if (want.length === have.length + 1) have.push('*');
  }
  for (let index = 0; index < want.length; index += 1) {
    if (/^\[\[?\.\.\./.test(want[index])) return have.length >= index || /^\[\[/.test(want[index]);
    if (index >= have.length) return false;
    if (want[index].startsWith('[') || have[index] === '*') continue;
    if (have[index] !== want[index]) return false;
  }
  return have.length === want.length;
}

function sourceFiles(root, folder) {
  const absolute = path.join(root, folder);
  if (!fs.existsSync(absolute)) return [];
  if (!/^(apps\/cli|crates)/.test(folder)) return listSourceFiles(absolute);
  const found = [];
  const walk = (directory) => {
    for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, item.name);
      if (item.isDirectory()) {
        if (item.name !== 'target') walk(full);
      } else if (item.name.endsWith('.rs')) found.push(full);
    }
  };
  walk(absolute);
  return found;
}

const HOLE = /\$\{(?:[^{}]|\{[^{}]*\})*\}/g;
const PATH_CONSTANT =
  /(?:const|let|static)\s+([A-Za-z_]\w*)(?::\s*&?(?:'static )?\w+)?\s*=\s*['"`](\/[^'"`]*)['"`]/g;

const PATH_HELPER =
  /(?:function\s+(\w+)\([^)]*\)(?::\s*string)?\s*\{\s*return|const\s+(\w+)\s*=\s*\([^)]*\)(?::\s*string)?\s*=>)\s*\(?\s*([`'"])((?:(?!\3)[\s\S])*)\3/g;

/** Every named path a file defines: `const X_PATH = '/api/x'` and `function xPath(id) { return `/api/x/${id}` }`. */
export function namedPaths(text) {
  const found = new Map();
  for (const [, name, value] of text.matchAll(PATH_CONSTANT)) found.set(name, value);
  for (const [, declared, arrow, , value] of text.matchAll(PATH_HELPER)) {
    if (/^(\/|\$\{)/.test(value)) found.set(declared ?? arrow, value);
  }
  return found;
}

const NAMED_HOLE = /\$\{\s*([A-Za-z_]\w*)\s*(?:\((?:[^(){}]|\([^()]*\))*\))?\s*\}/g;

function fillNames(text, names) {
  let filled = text;
  for (let pass = 0; pass < 8; pass += 1) {
    const next = filled.replace(NAMED_HOLE, (whole, name) => names.get(name) ?? whole);
    if (next === filled) break;
    filled = next;
  }
  return filled;
}

/** Paths written in one file, with its own and imported path names filled in. */
export function calledPaths(text, constants = new Map()) {
  const names = new Map([...constants, ...namedPaths(text)]);
  const imported = [
    ...new Set(
      text.match(/\b[A-Za-z_]\w*(?:Path|_PATH|_ROUTE|_ENDPOINT|_URL|Url|Endpoint)\b/g) ?? [],
    ),
  ]
    .map((name) => constants.get(name))
    .filter(Boolean)
    .map((value) => `'${value}'`);
  const filled = fillNames([text, ...imported].join('\n'), names)
    .replace(HOLE, '*')
    .replace(/(?<=\/)\{\w*\}/g, '*');
  const found = new Set();
  for (const [match] of filled.matchAll(
    /(?<=['"`*\w}.:])\/(?:api|\.well-known|auth\/callback|r|docs)\/[^\s'"`?#\\<>()]*|(?<=['"`])\/api\/[^\s'"`?#\\<>()]*/g,
  )) {
    const clean = match.replace(/[,;.]+$/, '');
    found.add(clean.endsWith('/') ? `${clean}*` : clean);
  }
  return found;
}

/**
 * A caller that builds the front of the path in a helper (`${ticketPath(id)}/takeover`)
 * shows the route only by its ending. That counts when the same file also names
 * an address above it.
 */
export function matchesByEnding(caller, route) {
  const want = route.split('/').filter(Boolean);
  const lastStatic = want.findLastIndex((segment) => !segment.startsWith('['));
  const ending = want[lastStatic];
  if (lastStatic < 2 || !ending) return false;
  const named = new RegExp(
    `[/'"\`]${ending.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=['"\`/?$])`,
  ).test(caller.text);
  if (!named) return false;
  return [...caller.paths].some((called) => {
    const have = called.split('/').filter(Boolean);
    if (have.length < 2 || have.length >= want.length + 1) return false;
    return have.every(
      (segment, index) =>
        segment === want[index] || segment === '*' || want[index]?.startsWith('['),
    );
  });
}

export function collectRoutes(root, screenOf) {
  const files = listSourceFiles(path.join(root, APP)).filter((file) =>
    /^route\.tsx?$/.test(path.basename(file)),
  );
  const routes = files.map((file) => ({
    source: toRepoRelative(root, file),
    route: routePath(toRepoRelative(root, file)),
  }));

  const callers = [];
  const exported = new Map();
  for (const [surface, folders] of CALLER_FOLDERS) {
    for (const file of folders.flatMap((folder) => sourceFiles(root, folder))) {
      const source = toRepoRelative(root, file);
      if (isTestPath(source) || /(^|\/)(e2e|scripts|test)\//.test(source)) continue;
      if (/\/route\.tsx?$/.test(source) || source.startsWith(`${APP}/api/`)) continue;
      const raw = fs.readFileSync(file, 'utf8');
      if (
        !/\/(api|r|auth|\.well-known)\//.test(raw) &&
        !/(_(PATH|ROUTE|URL|ENDPOINT|BASE)|Path|Url|Endpoint)\b/.test(raw)
      )
        continue;
      const text = source.endsWith('.rs')
        ? raw.replace(/^\s*\/\/.*$/gm, '').split('#[cfg(test)]')[0]
        : stripComments(raw);
      callers.push({
        surface: CONTRACTS.test(source) ? 'shared client' : surface,
        file,
        source,
        text,
      });
      for (const [name, value] of namedPaths(text))
        if (/^[A-Z]|(Path|Url|Endpoint)$/.test(name)) exported.set(name, value);
    }
  }
  for (const caller of callers) caller.paths = calledPaths(caller.text, exported);

  const declared = JSON.parse(fs.readFileSync(path.join(root, REASONS), 'utf8'));
  const { routes: own, reachedFrom } = JSON.parse(
    fs.readFileSync(path.join(root, OWN_REASONS), 'utf8'),
  );
  const callerless = new Map(
    [
      ...fs
        .readFileSync(path.join(root, CALLERLESS), 'utf8')
        .matchAll(/url: '([^']+)',\s*why: '([^']+)'/g),
    ].map(([, url, why]) => [url, why]),
  );
  if (callerless.size === 0)
    throw new Error(`${CALLERLESS}: the list of routes without a caller was not found`);
  const entries = [];
  for (const { source, route } of routes) {
    const exact = callers.filter((caller) =>
      [...caller.paths].some((called) => matchesRoute(called, route)),
    );
    const near =
      exact.length > 0 ? exact : callers.filter((caller) => matchesByEnding(caller, route));
    const apps = near.filter((caller) => caller.surface !== 'shared client');
    const reached = apps.length > 0 ? apps : near;
    const machine = declared.machine[source] ?? callerless.get(route) ?? own[route];
    entries.push({
      id: `api:${route}`,
      surface: 'server',
      kind: 'route',
      source,
      calledFrom: [...new Set(reached.map(({ surface }) => surface))],
      callers:
        reached.length > 0
          ? reached.map(({ source: caller }) => caller)
          : (reachedFrom[route] ?? []),
      via: [...new Set(reached.flatMap(({ file, surface }) => screenOf(file, surface)))].slice(
        0,
        6,
      ),
      ...(machine && (reached.length === 0 || declared.machine[source]) ? { machine } : {}),
    });
  }
  const stale = [...Object.keys(own), ...Object.keys(reachedFrom)].filter((route) => {
    const entry = entries.find((item) => item.id === `api:${route}`);
    return !entry || (route in own && entry.calledFrom.length > 0);
  });
  return { entries, stale };
}
