// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  auditSite,
  isCanonicalCopy,
  linkGraph,
  parsePage,
  parseRobots,
  robotsAllows,
} from '../lib/seo-audit.mjs';

const ORIGIN = 'http://127.0.0.1:3000';
const DESCRIPTION =
  'A description long enough to be worth showing under a search result, written for this one page.';

type Options = {
  path?: string;
  title?: string;
  description?: string;
  canonical?: string;
  robots?: string;
  h1?: string;
  body?: string;
  head?: string;
  status?: number;
};

function page({
  path = '/',
  title = `Title of ${path}`,
  description = `${path} ${DESCRIPTION}`,
  canonical = `https://example.com${path}`,
  robots = 'index, follow',
  h1 = `<h1>Heading of ${path}</h1>`,
  body = '',
  head = '',
  status = 200,
}: Options = {}) {
  const url = `${ORIGIN}${path}`;
  const html = `<!doctype html><html lang="en"><head><title>${title}</title>
    <meta name="description" content="${description}"><meta name="robots" content="${robots}">
    <link rel="canonical" href="${canonical}"><meta property="og:title" content="${title}">
    <meta property="og:image" content="/og.png">${head}</head>
    <body><header><a href="/">Home</a></header><main>${h1}${body}</main></body></html>`;
  return {
    url,
    finalUrl: url,
    status,
    redirects: [] as { from: string; to: string; status: number }[],
    parsed: parsePage({ url, html }),
  };
}

function rules(pages: ReturnType<typeof page>[], sitemap: string[] = pages.map(({ url }) => url)) {
  return auditSite({ pages, sitemap, origin: ORIGIN }).map(
    (finding: { severity: string; rule: string; url: string }) =>
      `${finding.severity} ${finding.rule} ${new URL(finding.url).pathname}`,
  );
}

describe('what one response says about itself', () => {
  it('reads the served HTML and reports a missing or repeated element', () => {
    expect(rules([page({ h1: '' })])).toContain('error h1-missing /');
    expect(rules([page({ h1: '<h1>One</h1><h1>Two</h1>' })])).toContain('warning h1-multiple /');
    expect(rules([page({ description: '' })])).toContain('error description-missing /');
    expect(rules([page({ body: '<img src="/a.png">' })])).toContain('error image-alt-missing /');
    expect(rules([page({ body: '<img src="/a.png" alt="">' })])).not.toContain(
      'error image-alt-missing /',
    );
  });

  it('reports structured data that does not parse, even on a page kept out of search', () => {
    const head = '<script type="application/ld+json">{ "@type": </script>';
    expect(rules([page({ head, robots: 'noindex' })], [])).toContain('error json-ld-invalid /');
  });
});

describe('what a set of responses says about the site', () => {
  it('reports a title two indexable pages share, and not one a filtered view shares', () => {
    const home = page({ body: '<a href="/a">A</a><a href="/b">B</a>' });
    const a = page({ path: '/a', title: 'Shared' });
    expect(rules([home, a, page({ path: '/b', title: 'Shared' })])).toContain(
      'error title-duplicate /b',
    );
    const filtered = page({
      path: '/a?category=x',
      title: 'Shared',
      description: `/a ${DESCRIPTION}`,
      canonical: 'https://example.com/a',
    });
    expect(isCanonicalCopy(filtered)).toBe(true);
    const found = rules([home, a, filtered], [home.url, a.url]);
    expect(found.filter((entry) => entry.includes('duplicate'))).toEqual([]);
    expect(found).not.toContain('warning indexable-not-in-sitemap /a');
  });

  it('reports a link to a missing page, a page nobody links to and a sitemap mismatch', () => {
    const home = page({ body: '<a href="/gone">Gone</a>' });
    const gone = { ...page({ path: '/gone' }), status: 404 };
    const orphan = page({ path: '/orphan' });
    const hidden = page({ path: '/hidden', robots: 'noindex' });
    const found = rules([home, gone, orphan, hidden], [home.url, hidden.url]);
    expect(found).toContain('error link-broken /');
    expect(found).toContain('warning orphan /orphan');
    expect(found).toContain('warning indexable-not-in-sitemap /orphan');
    expect(found).toContain('error sitemap-noindex /hidden');
  });

  it('measures how many clicks a page is from the home page', () => {
    const home = page({ body: '<a href="/a">A</a>' });
    const a = page({ path: '/a', body: '<a href="/b">B</a>' });
    const graph = linkGraph([home, a, page({ path: '/b' })], home.url);
    expect(graph.get(`${ORIGIN}/b`)).toMatchObject({ depth: 2, contentInlinks: 1 });
  });
});

describe('robots.txt', () => {
  const robots = parseRobots(
    [
      'User-agent: *',
      'User-agent: SearchBot',
      'Allow: /',
      'Disallow: /private',
      'Allow: /private/open$',
      '',
      'User-agent: TrainBot',
      'Disallow: /',
    ].join('\n'),
  );

  it('lets the longest rule win and gives a named agent its own group', () => {
    expect(robotsAllows(robots, 'Anything', '/private/x')).toBe(false);
    expect(robotsAllows(robots, 'Anything', '/private/open')).toBe(true);
    expect(robotsAllows(robots, 'SearchBot', '/')).toBe(true);
    expect(robotsAllows(robots, 'TrainBot', '/')).toBe(false);
  });
});
