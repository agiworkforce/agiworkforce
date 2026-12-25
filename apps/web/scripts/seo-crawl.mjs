#!/usr/bin/env node
/**
 * Crawl the public site the way a search or answer engine that does not run
 * JavaScript does, and report what each page and the site as a whole get wrong.
 *
 *   node scripts/seo-crawl.mjs --base http://127.0.0.1:3000 --fail-on error
 *   node scripts/seo-crawl.mjs --base https://agiworkforce.com --out crawl.json --delay 150
 *
 * It starts from the home page, sitemap.xml and any --seed paths, follows every
 * internal anchor robots.txt allows, records redirects without following them
 * blindly, and never sends credentials. External links are checked only with
 * --external, because a third party being slow must not fail our build.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import {
  auditSite,
  isIndexable,
  linkGraph,
  normalizeUrl,
  parsePage,
  parseRobots,
  robotsAllows,
} from './lib/seo-audit.mjs';

const { values: options } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://127.0.0.1:3000' },
    out: { type: 'string' },
    seed: { type: 'string', multiple: true, default: [] },
    seeds: { type: 'string' },
    concurrency: { type: 'string', default: '4' },
    delay: { type: 'string', default: '0' },
    max: { type: 'string', default: '2000' },
    'fail-on': { type: 'string', default: 'none' },
    external: { type: 'boolean', default: false },
    agent: { type: 'string', default: 'agi-seo-crawl' },
    quiet: { type: 'boolean', default: false },
  },
});

const FETCH_TIMEOUT_MS = 45_000;
const MAX_HOPS = 6;
const FETCH_ATTEMPTS = 3;
const NON_PAGE =
  /\.(?:png|jpe?g|gif|svg|webp|avif|ico|pdf|zip|dmg|exe|json|xml|txt|sh|md|css|js|map|webmanifest)$/i;

const base = new URL(options.base);
const origin = base.origin;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(url, method = 'GET') {
  let failure;
  for (let attempt = 1; attempt <= FETCH_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, {
        method,
        redirect: 'manual',
        headers: { 'user-agent': options.agent, accept: 'text/html,application/xhtml+xml,*/*' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (response.status !== 429 && response.status !== 503) return response;
      failure = new Error(`HTTP ${response.status}`);
      if (attempt === FETCH_ATTEMPTS) return response;
    } catch (error) {
      failure = error;
    }
    await sleep(attempt * 1500);
  }
  throw failure;
}

async function visit(url) {
  const redirects = [];
  let current = url;
  const started = performance.now();
  try {
    for (;;) {
      const response = await request(current);
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        const to = normalizeUrl(location, current);
        redirects.push({ from: current, to, status: response.status });
        await response.arrayBuffer();
        if (redirects.length >= MAX_HOPS || redirects.some((hop) => hop.from === to)) {
          return { url, finalUrl: to, status: response.status, redirects, error: 'redirect loop' };
        }
        // A redirect that leaves the site is recorded, not followed.
        if (!to.startsWith(origin)) {
          return { url, finalUrl: to, status: response.status, redirects, parsed: null };
        }
        current = to;
        continue;
      }
      const type = response.headers.get('content-type') ?? '';
      const html = await response.text();
      const headers = Object.fromEntries(response.headers);
      return {
        url,
        finalUrl: current,
        status: response.status,
        redirects,
        contentType: type,
        xRobotsTag: headers['x-robots-tag'] ?? null,
        cacheControl: headers['cache-control'] ?? null,
        ms: Math.round(performance.now() - started),
        parsed:
          type.includes('text/html') && redirects.length === 0
            ? parsePage({ url: current, html, headers })
            : null,
      };
    }
  } catch (error) {
    return { url, finalUrl: current, status: 0, redirects, error: error.message, parsed: null };
  }
}

const robotsText = await (await request(new URL('/robots.txt', origin))).text();
const robots = parseRobots(robotsText);
const blocked = (url) => {
  const { pathname, search } = new URL(url);
  return !robotsAllows(robots, 'Googlebot', `${pathname}${search}`);
};

const sitemapXml = await (await request(new URL('/sitemap.xml', origin))).text();
const sitemapUrls = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) =>
  match[1].replaceAll('&amp;', '&'),
);
// A local build lists its configured origin; read its paths against this host.
const sitemap = [
  ...new Set(
    sitemapUrls.map((url) => {
      const { pathname, search } = new URL(url);
      return normalizeUrl(`${pathname}${search}`, origin);
    }),
  ),
];

const seedFile = options.seeds
  ? readFileSync(options.seeds, 'utf8').split(/\r?\n/).filter(Boolean)
  : [];
const queue = [
  ...new Set([
    normalizeUrl('/', origin),
    ...sitemap,
    ...[...options.seed, ...seedFile].map((path) => normalizeUrl(path, origin)),
  ]),
];
const queued = new Set(queue);
const pages = [];
const blockedLinks = new Set();
const external = new Map();

function discover(page) {
  for (const link of page.parsed?.links ?? []) {
    if (!link.href.startsWith(`${origin}/`)) {
      external.set(link.href, [...(external.get(link.href) ?? []), page.url]);
      continue;
    }
    if (queued.has(link.href) || queued.size >= Number(options.max)) continue;
    const { pathname, search } = new URL(link.href);
    if (NON_PAGE.test(pathname)) continue;
    if (blocked(link.href)) {
      blockedLinks.add(`${pathname}${search}`);
      continue;
    }
    queued.add(link.href);
    queue.push(link.href);
  }
}

async function worker() {
  for (;;) {
    const url = queue.shift();
    if (!url) {
      if (active === 0) return;
      await sleep(50);
      continue;
    }
    active += 1;
    const page = await visit(url);
    pages.push(page);
    discover(page);
    active -= 1;
    if (!options.quiet && pages.length % 25 === 0) console.error(`${pages.length} fetched`);
    if (Number(options.delay) > 0) await sleep(Number(options.delay));
  }
}
let active = 0;
await Promise.all(Array.from({ length: Number(options.concurrency) }, worker));
pages.sort((a, b) => a.url.localeCompare(b.url));

const findings = auditSite({ pages, sitemap, origin, isBlocked: blocked });

if (options.external) {
  const targets = [...external.keys()];
  const check = async () => {
    for (let url = targets.shift(); url; url = targets.shift()) {
      let status;
      try {
        const response = await request(url);
        await response.arrayBuffer();
        status = response.status;
      } catch (error) {
        status = error.message;
      }
      // Many sites answer 403 or 429 to any script; only a gone page is a finding.
      if (status === 404 || status === 410) {
        for (const from of new Set(external.get(url))) {
          findings.push({
            url: from,
            severity: 'error',
            rule: 'external-link-broken',
            detail: `${url} (${status})`,
          });
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Number(options.concurrency) }, check));
}

const graph = linkGraph(pages, `${origin}/`);
const report = {
  base: origin,
  crawledAt: new Date().toISOString(),
  sitemapUrls: sitemap.length,
  fetched: pages.length,
  indexable: pages.filter((page) => isIndexable(page) && page.redirects.length === 0).length,
  blockedLinks: [...blockedLinks].sort(),
  externalLinks: Object.fromEntries(
    [...external].map(([url, from]) => [url, [...new Set(from)].length]),
  ),
  findings,
  pages: pages.map((page) => ({
    ...page,
    ...(page.parsed
      ? { parsed: { ...page.parsed, ids: undefined, jsonLd: undefined, links: undefined } }
      : {}),
    inSitemap: sitemap.includes(page.url),
    links: graph.get(page.url),
  })),
};
if (options.out) writeFileSync(options.out, `${JSON.stringify(report, null, 1)}\n`);

const counts = {};
for (const finding of findings) {
  const key = `${finding.severity} ${finding.rule}`;
  counts[key] = (counts[key] ?? 0) + 1;
}
console.log(
  `${report.fetched} fetched, ${report.indexable} indexable, ${report.sitemapUrls} in sitemap`,
);
for (const [key, count] of Object.entries(counts).sort()) console.log(`${count}\t${key}`);
const failing = findings.filter(
  (finding) =>
    (options['fail-on'] === 'error' && finding.severity === 'error') ||
    (options['fail-on'] === 'warning' && finding.severity !== 'note'),
);
if (options['fail-on'] !== 'none') {
  for (const finding of failing) {
    console.log(`${finding.severity}\t${finding.rule}\t${finding.url}\t${finding.detail ?? ''}`);
  }
}
process.exitCode = failing.length > 0 ? 1 : 0;
