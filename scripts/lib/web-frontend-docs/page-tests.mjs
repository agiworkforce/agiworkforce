/** Which tests open or name a page: the ones beside it, and the browser specs with its address. */
import path from 'node:path';

const E2E_DIR = 'apps/web/e2e/';
/** A spec that imports this harness needs a signed-in account, and no CI job has one. */
const SIGNED_IN_HARNESS = 'qa-capability-harness';
const ADDRESS = /['"`](\/[^'"`\s?#]*)(?=['"`?#])/g;
/** The address of the first page is also the slash that text is split at, so it counts only where a page is opened or listed. */
const HOME_ADDRESS = /(?:goto\(|\[|,|^)\s*['"`]\/['"`?#]/m;
const SHOWN = 5;

function pattern(route) {
  const words = route
    .split('/')
    .map((part) => {
      if (/^\[\.\.\..+\]$/.test(part)) return '.+';
      if (/^\[.+\]$/.test(part)) return '[^/]+';
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return new RegExp(`^${words}$`);
}

export function addTests(workspace, pages) {
  const fixed = new Map(pages.map((page) => [page.route, page]));
  const open = pages
    .filter(({ route }) => route.includes('['))
    .map((page) => ({ page, matches: pattern(page.route) }));
  for (const page of pages) {
    const folder = path.posix.dirname(page.file);
    page.tests = {
      beside: workspace
        .list(`${folder}/`, /\.test\.tsx?$/)
        .filter((file) => /^(?:__tests__\/)?[^/]+$/.test(file.slice(folder.length + 1)))
        .filter((file) =>
          /from\s+['"][^'"]*\/page['"]|import\(\s*['"][^'"]*\/page['"]/.test(workspace.read(file)),
        )
        .map((file) => file.slice(folder.length + 1)),
      inCi: [],
      byHand: [],
    };
  }
  // An "instrument" spec tries out a measuring tool on made-up pages.
  for (const spec of workspace.list(E2E_DIR, /(?<!-instrument)\.spec\.ts$/)) {
    // A part that is filled in while the test runs stands for one part of the address.
    const source = workspace.read(spec).replace(/\$\{[^{}]*\}/g, 'x');
    const name = spec.slice(E2E_DIR.length);
    const kind =
      source.includes(SIGNED_IN_HARNESS) || name.startsWith('matrix/') ? 'byHand' : 'inCi';
    const named = new Set([...source.matchAll(ADDRESS)].map(([, address]) => address));
    if (!HOME_ADDRESS.test(source)) named.delete('/');
    for (const address of named) {
      const page = fixed.get(address) ?? open.find(({ matches }) => matches.test(address))?.page;
      if (page && !page.tests[kind].includes(name)) page.tests[kind].push(name);
    }
  }
  return pages;
}

function list(names) {
  const more = names.length - SHOWN;
  return `${names
    .slice(0, SHOWN)
    .map((name) => `\`${name}\``)
    .join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
}

export function testWords({ beside, inCi, byHand }) {
  const parts = [
    beside.length > 0 ? `beside the page ${list(beside)}` : null,
    inCi.length > 0 ? `in a browser, signed out, by CI ${list(inCi)}` : null,
    byHand.length > 0 ? `in a browser, started by hand ${list(byHand)}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join('; ') : 'none names it';
}
