/**
 * Pure analysis for the public-site crawl (`scripts/seo-crawl.mjs`): what one
 * HTML response says about itself, and what a set of responses says about the
 * site. No network access, so the rules can be tested on fixtures.
 *
 * The page is read as served, without running its scripts. That is the point:
 * several crawlers fetch HTML and never execute JavaScript, so anything missing
 * here is missing for them.
 */
import { JSDOM } from 'jsdom';

export const SEVERITY = { error: 'error', warning: 'warning', note: 'note' };

const TITLE_MAX = 65;
const DESCRIPTION_MIN = 70;
const DESCRIPTION_MAX = 165;
const THIN_WORDS = 120;
const DEEP_CLICKS = 3;
const SKIPPED_SCHEMES = /^(mailto:|tel:|javascript:|data:|blob:|sms:)/i;

function text(node) {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function robotsTokens(...values) {
  return values
    .filter(Boolean)
    .flatMap((value) => value.toLowerCase().split(','))
    .map((token) => token.trim())
    .filter(Boolean);
}

/** The site's own identity for an address: no fragment, no trailing slash. */
export function normalizeUrl(href, base) {
  let url;
  try {
    url = new URL(href, base);
  } catch {
    return null;
  }
  url.hash = '';
  if (url.pathname !== '/' && url.pathname.endsWith('/')) {
    url.pathname = url.pathname.replace(/\/+$/, '');
  }
  return url.toString();
}

export function parsePage({ url, html, headers = {} }) {
  const { document } = new JSDOM(html, { url }).window;
  const meta = (selector) => document.querySelector(selector)?.getAttribute('content') ?? null;
  const all = (selector) => [...document.querySelectorAll(selector)];

  const jsonLd = [];
  const invalidJsonLd = [];
  for (const script of all('script[type="application/ld+json"]')) {
    try {
      const data = JSON.parse(script.textContent ?? '');
      const nodes = Array.isArray(data) ? data : data['@graph'] ? data['@graph'] : [data];
      jsonLd.push(...nodes);
    } catch (error) {
      invalidJsonLd.push(error.message);
    }
  }

  const links = [];
  for (const anchor of all('a[href]')) {
    const href = anchor.getAttribute('href') ?? '';
    if (!href || href.startsWith('#') || SKIPPED_SCHEMES.test(href)) continue;
    const target = normalizeUrl(href, url);
    if (!target) continue;
    links.push({
      href: target,
      fragment: new URL(href, url).hash.slice(1) || null,
      anchor: text(anchor) || anchor.getAttribute('aria-label') || imageAlt(anchor) || '',
      rel: anchor.getAttribute('rel') ?? '',
      region: anchor.closest('footer')
        ? 'footer'
        : anchor.closest('header, nav')
          ? 'nav'
          : 'content',
    });
  }

  const ids = new Set(all('[id]').map((node) => node.id));
  const headings = all('h1,h2,h3,h4,h5,h6').map((node) => ({
    level: Number(node.tagName[1]),
    text: text(node),
  }));
  const images = all('main img, [role="main"] img').map((image) => ({
    src: image.getAttribute('src') ?? '',
    alt: image.getAttribute('alt'),
    width: image.getAttribute('width'),
    height: image.getAttribute('height'),
    loading: image.getAttribute('loading'),
  }));

  const main = document.querySelector('main, [role="main"]') ?? document.body;
  const clone = main.cloneNode(true);
  for (const node of clone.querySelectorAll('script,style,noscript,template')) node.remove();
  for (const node of clone.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,td,th,dt,dd,div,span,a')) {
    node.append(' ');
  }
  const mainText = text(clone);

  return {
    url,
    title: text(document.querySelector('title')) || null,
    titles: all('title').filter((node) => !node.closest('svg')).length,
    description: meta('meta[name="description"]'),
    descriptions: all('meta[name="description"]').length,
    canonicals: all('link[rel="canonical"]').map((node) => node.getAttribute('href')),
    robots: robotsTokens(meta('meta[name="robots"]'), headers['x-robots-tag']),
    keywords: meta('meta[name="keywords"]'),
    lang: document.documentElement.getAttribute('lang'),
    hreflang: all('link[rel="alternate"][hreflang]').map((node) => ({
      lang: node.getAttribute('hreflang'),
      href: node.getAttribute('href'),
    })),
    og: {
      title: meta('meta[property="og:title"]'),
      description: meta('meta[property="og:description"]'),
      url: meta('meta[property="og:url"]'),
      image: meta('meta[property="og:image"]'),
      type: meta('meta[property="og:type"]'),
    },
    h1: headings.filter((heading) => heading.level === 1).map((heading) => heading.text),
    headings,
    words: mainText ? mainText.split(' ').length : 0,
    intro: mainText.slice(0, 400),
    images,
    links,
    ids: [...ids],
    jsonLdTypes: jsonLd.map((node) => [node['@type']].flat().join('+')),
    jsonLd,
    invalidJsonLd,
    htmlBytes: Buffer.byteLength(html),
  };
}

function imageAlt(anchor) {
  return anchor.querySelector('img')?.getAttribute('alt') ?? '';
}

export function isIndexable(page) {
  return (
    page.status === 200 &&
    page.parsed !== null &&
    !page.parsed.robots.includes('noindex') &&
    !page.parsed.robots.includes('none')
  );
}

/** Origin-free, so a local build that names its production origin still compares equal. */
function address(url, base) {
  const { pathname, search } = new URL(url, base);
  return `${pathname.replace(/\/$/, '') || '/'}${search}`;
}

/** A page whose canonical names another address asks not to be indexed as itself. */
export function isCanonicalCopy(page) {
  const [canonical] = page.parsed?.canonicals ?? [];
  return Boolean(canonical) && address(canonical, page.url) !== address(page.url);
}

/** Findings one page can show on its own. */
export function auditPage(page) {
  const findings = [];
  const add = (severity, rule, detail) =>
    findings.push({ url: page.url, severity, rule, ...(detail ? { detail } : {}) });
  const { parsed } = page;
  if (!parsed || page.status !== 200) return findings;

  for (const message of parsed.invalidJsonLd) add(SEVERITY.error, 'json-ld-invalid', message);
  if (!isIndexable(page)) return findings;

  if (!parsed.title) add(SEVERITY.error, 'title-missing');
  if (parsed.titles > 1) add(SEVERITY.error, 'title-multiple', String(parsed.titles));
  if (parsed.title && parsed.title.length > TITLE_MAX) {
    add(SEVERITY.warning, 'title-long', `${parsed.title.length}: ${parsed.title}`);
  }
  if (!parsed.description) add(SEVERITY.error, 'description-missing');
  else if (parsed.description.length > DESCRIPTION_MAX) {
    add(SEVERITY.warning, 'description-long', String(parsed.description.length));
  } else if (parsed.description.length < DESCRIPTION_MIN) {
    add(SEVERITY.note, 'description-short', String(parsed.description.length));
  }
  if (parsed.canonicals.length === 0) add(SEVERITY.error, 'canonical-missing');
  if (parsed.canonicals.length > 1) add(SEVERITY.error, 'canonical-multiple');
  if (parsed.canonicals.length === 1) {
    const canonical = parsed.canonicals[0];
    if (!/^https?:\/\//.test(canonical)) add(SEVERITY.error, 'canonical-relative', canonical);
    if (isCanonicalCopy(page)) {
      const filtered = new URL(page.url).search !== '';
      add(filtered ? SEVERITY.note : SEVERITY.warning, 'canonical-elsewhere', canonical);
    }
  }
  if (parsed.h1.length === 0) add(SEVERITY.error, 'h1-missing');
  if (parsed.h1.length > 1) add(SEVERITY.warning, 'h1-multiple', parsed.h1.join(' | '));
  let previous = 0;
  for (const heading of parsed.headings) {
    if (previous && heading.level > previous + 1) {
      add(SEVERITY.note, 'heading-skip', `h${previous} to h${heading.level}: ${heading.text}`);
      break;
    }
    previous = heading.level;
  }
  if (parsed.words < THIN_WORDS) add(SEVERITY.note, 'thin-raw-html', String(parsed.words));
  for (const image of parsed.images) {
    if (image.alt === null) add(SEVERITY.error, 'image-alt-missing', image.src.slice(0, 120));
  }
  if (!parsed.og.title || !parsed.og.image) add(SEVERITY.warning, 'open-graph-incomplete');
  const siteTypes = ['Organization', 'WebSite', 'SoftwareApplication'];
  for (const type of siteTypes) {
    const count = parsed.jsonLdTypes.filter((entry) => entry === type).length;
    if (count > 1) add(SEVERITY.error, 'json-ld-duplicate', `${type} x${count}`);
  }
  return findings;
}

/** Findings that need the whole set: duplicates, links, sitemap agreement, depth. */
export function auditSite({ pages, sitemap, origin, isBlocked = () => false }) {
  const findings = [];
  const add = (url, severity, rule, detail) =>
    findings.push({ url, severity, rule, ...(detail ? { detail } : {}) });
  const byUrl = new Map(pages.map((page) => [page.url, page]));

  for (const page of pages) findings.push(...auditPage(page));

  const indexable = pages.filter((page) => isIndexable(page) && !isCanonicalCopy(page));
  for (const field of ['title', 'description']) {
    const groups = new Map();
    for (const page of indexable) {
      const value = page.parsed[field];
      if (!value) continue;
      groups.set(value, [...(groups.get(value) ?? []), page.url]);
    }
    for (const [value, urls] of groups) {
      if (urls.length < 2) continue;
      for (const url of urls) {
        add(url, SEVERITY.error, `${field}-duplicate`, `${urls.length}x: ${value.slice(0, 90)}`);
      }
    }
  }

  for (const page of pages) {
    if (page.redirects.length > 1) {
      add(page.url, SEVERITY.error, 'redirect-chain', page.redirects.map((r) => r.to).join(' > '));
    }
    if (page.error) add(page.url, SEVERITY.error, 'fetch-failed', page.error);
    const seen = new Set();
    for (const link of page.parsed?.links ?? []) {
      const key = `${link.href}#${link.fragment ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const target = byUrl.get(link.href);
      if (!target) continue;
      if (target.status >= 400) {
        add(page.url, SEVERITY.error, 'link-broken', `${link.href} (${target.status})`);
      } else if (target.redirects.length > 0 && !isBlocked(link.href)) {
        add(page.url, SEVERITY.warning, 'link-to-redirect', `${link.href} > ${target.finalUrl}`);
      } else if (link.fragment && target.parsed && !target.parsed.ids.includes(link.fragment)) {
        add(page.url, SEVERITY.warning, 'link-fragment-missing', `${link.href}#${link.fragment}`);
      }
    }
  }

  const listed = new Set(sitemap);
  for (const url of listed) {
    const page = byUrl.get(url);
    if (!page) continue;
    if (page.status !== 200) add(url, SEVERITY.error, 'sitemap-not-200', String(page.status));
    if (page.redirects.length > 0) add(url, SEVERITY.error, 'sitemap-redirects', page.finalUrl);
    if (page.parsed && !isIndexable(page)) add(url, SEVERITY.error, 'sitemap-noindex');
    if (isBlocked(url)) add(url, SEVERITY.error, 'sitemap-blocked-by-robots');
  }
  for (const page of indexable) {
    if (page.redirects.length > 0 || isBlocked(page.url)) continue;
    const { pathname } = new URL(page.url);
    if (!listed.has(page.url) && page.url.startsWith(origin)) {
      add(page.url, SEVERITY.warning, 'indexable-not-in-sitemap', pathname);
    }
  }

  const graph = linkGraph(pages, `${origin}/`);
  for (const page of indexable) {
    if (page.redirects.length > 0) continue;
    const node = graph.get(page.url);
    if (page.url !== `${origin}/` && (!node || node.inlinks === 0)) {
      add(page.url, SEVERITY.warning, 'orphan');
    } else if (node && node.depth !== null && node.depth > DEEP_CLICKS) {
      add(page.url, SEVERITY.note, 'deep', String(node.depth));
    }
  }
  return findings;
}

/** Unique source pages per target, split by region, plus click depth from home. */
export function linkGraph(pages, home) {
  const graph = new Map(
    pages.map((page) => [
      page.url,
      { inlinks: 0, contentInlinks: 0, outlinks: 0, contentOutlinks: 0, depth: null, anchors: {} },
    ]),
  );
  const resolve = new Map(pages.map((page) => [page.url, page.finalUrl ?? page.url]));
  const edges = new Map();
  for (const page of pages) {
    const out = new Map();
    for (const link of page.parsed?.links ?? []) {
      const target = resolve.get(link.href) ?? link.href;
      if (!graph.has(target) || target === page.url) continue;
      const region = out.get(target);
      if (region !== 'content') out.set(target, link.region === 'content' ? 'content' : 'chrome');
      if (link.region === 'content' && link.anchor) {
        const anchors = graph.get(target).anchors;
        anchors[link.anchor] = (anchors[link.anchor] ?? 0) + 1;
      }
    }
    edges.set(page.url, out);
    const node = graph.get(page.url);
    node.outlinks = out.size;
    node.contentOutlinks = [...out.values()].filter((region) => region === 'content').length;
    for (const [target, region] of out) {
      graph.get(target).inlinks += 1;
      if (region === 'content') graph.get(target).contentInlinks += 1;
    }
  }
  if (graph.has(home)) {
    graph.get(home).depth = 0;
    let frontier = [home];
    while (frontier.length > 0) {
      const next = [];
      for (const url of frontier) {
        for (const target of edges.get(url)?.keys() ?? []) {
          const node = graph.get(target);
          if (node.depth !== null) continue;
          node.depth = graph.get(url).depth + 1;
          next.push(target);
        }
      }
      frontier = next;
    }
  }
  return graph;
}

/** robots.txt groups as RFC 9309 reads them: repeated groups for one agent merge. */
export function parseRobots(source) {
  const groups = [];
  let current = null;
  let readingAgents = false;
  const sitemaps = [];
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === 'user-agent') {
      if (!readingAgents) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      readingAgents = true;
    } else if (field === 'allow' || field === 'disallow') {
      readingAgents = false;
      if (current && value) current.rules.push({ allow: field === 'allow', pattern: value });
    } else if (field === 'sitemap') {
      sitemaps.push(value);
    } else {
      readingAgents = false;
    }
  }
  return { groups, sitemaps };
}

function patternMatches(pattern, path) {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const expression = body
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${expression}${anchored ? '$' : ''}`).test(path);
}

export function robotsAllows(robots, agent, path) {
  const name = agent.toLowerCase();
  const own = robots.groups.filter((group) => group.agents.includes(name));
  const rules = (
    own.length > 0 ? own : robots.groups.filter((g) => g.agents.includes('*'))
  ).flatMap((group) => group.rules);
  let best = { length: -1, allow: true };
  for (const rule of rules) {
    if (!patternMatches(rule.pattern, path)) continue;
    const { length } = rule.pattern;
    if (length > best.length || (length === best.length && rule.allow)) {
      best = { length, allow: rule.allow };
    }
  }
  return best.allow;
}
