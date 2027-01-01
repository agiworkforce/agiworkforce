import { describe, expect, it, vi } from 'vitest';

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import robots, { SEARCH_CRAWLERS, TRAINING_CRAWLERS, USER_FETCHERS } from '@/app/robots';
import sitemap from '@/app/sitemap';
import { buildMetadata } from '@/lib/seo/metadata';
import { OG_IMAGE, SITE_URL } from '@/lib/seo/site';
import { BILLING_PLAN_PRICING, COMPANY_SITE_NAME, PRODUCT_BRAND } from '@agiworkforce/types';
import {
  AUTH_ROUTE_PREFIXES,
  PRODUCT_ROUTE_PREFIXES,
  SIGN_IN_ENTRY_ROUTES,
} from '@agiworkforce/types/product-routes';
import { SIGN_IN_HREF, WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { BLOG_POSTS, SUBSCRIPTION_GUIDE } from '@/lib/blog-posts';
import { COMPARISONS, COMPARISONS_REVIEWED } from '@/lib/comparisons/comparisons';
import { PUBLIC_MODEL_PRICES_READ } from '@/lib/models/public-models';
import { documentTitle } from '@/lib/seo/metadata';
import {
  articleSchema,
  breadcrumbSchema,
  organizationSchema,
  softwareApplicationSchema,
  pageGraph,
  webSiteSchema,
} from '@/lib/seo/structured-data';
import {
  RELEASED_SURFACES,
  SURFACE_NAMES,
  SURFACE_PLATFORMS,
  UNRELEASED_SURFACES,
  releasedPlatforms,
} from '@/lib/surface-status';

vi.mock('@/features/marketing/components/MarketingLanding', () => ({
  MarketingLanding: () => null,
}));

type RobotsRule = {
  userAgent?: string | string[];
  allow?: string | string[];
  disallow?: string | string[];
};

const asList = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

/** RFC 9309 matching: `$` anchors the end, the longest match wins and allow wins a tie. */
function patternLength(pattern: string, path: string): number {
  if (pattern.endsWith('$')) return path === pattern.slice(0, -1) ? pattern.length : -1;
  return path.startsWith(pattern) ? pattern.length : -1;
}

function crawlable(rules: RobotsRule[], bot: string, path: string): boolean {
  const groups = rules.filter((rule) => asList(rule.userAgent).includes(bot));
  const longest = (patterns: string[]) =>
    Math.max(-1, ...patterns.map((pattern) => patternLength(pattern, path)));
  const allow = longest(groups.flatMap((rule) => asList(rule.allow)));
  const disallow = longest(groups.flatMap((rule) => asList(rule.disallow)));
  return disallow < 0 || allow >= disallow;
}

function og(meta: ReturnType<typeof buildMetadata>) {
  return meta.openGraph as {
    title?: string;
    description?: string;
    url?: string;
    images?: { url: string; width?: number; height?: number }[];
  };
}

describe('buildMetadata', () => {
  const meta = buildMetadata({
    title: 'BYOK: Bring Your Own Keys to the CLI',
    description: 'Bring your own provider API keys to the AGI CLI.',
    path: '/byok',
  });

  it('sets a page-specific canonical', () => {
    expect(meta.alternates?.canonical).toBe(`${SITE_URL}/byok`);
  });

  it('emits a complete, page-specific Open Graph block (not the home card)', () => {
    expect(og(meta).title).toBe('BYOK: Bring Your Own Keys to the CLI');
    expect(og(meta).title).not.toBe('AGI | One AI workspace across models and tools.');
    expect(og(meta).url).toBe(`${SITE_URL}/byok`);
  });

  it('uses the dynamic OG card at standard 1200x630 dimensions', () => {
    const image = og(meta).images?.[0];
    expect(image?.url).toBe(OG_IMAGE.url);
    expect(image?.width).toBe(1200);
    expect(image?.height).toBe(630);
  });

  it('emits a Twitter summary_large_image card mirroring the OG title', () => {
    const twitter = meta.twitter as { card?: string; title?: string };
    expect(twitter.card).toBe('summary_large_image');
    expect(twitter.title).toBe('BYOK: Bring Your Own Keys to the CLI');
  });

  it('names no X account, since none is confirmed as ours', () => {
    const twitter = meta.twitter as Record<string, unknown>;
    expect(twitter).not.toHaveProperty('site');
    expect(twitter).not.toHaveProperty('creator');
  });

  it('honors ogTitle/ogDescription overrides', () => {
    const m = buildMetadata({
      title: 'Getting Started',
      description: 'desc',
      path: '/get-started',
      ogTitle: 'Start with AGI',
      ogDescription: 'Other surfaces are coming soon.',
    });
    expect(og(m).title).toBe('Start with AGI');
    expect(og(m).description).toBe('Other surfaces are coming soon.');
  });

  it('publishes an article update date without inventing a publication date', () => {
    const article = buildMetadata({
      title: 'Pick a model',
      description: 'Choose a model for your conversation.',
      path: '/help/models-and-reasoning',
      ogType: 'article',
      updated: '2026-10-12',
    });
    expect(article.openGraph).toMatchObject({
      type: 'article',
      modifiedTime: '2026-10-12',
    });
    expect(article.openGraph).not.toHaveProperty('publishedTime');
  });

  it('does not attach article dates to website metadata or invent missing dates', () => {
    const website = buildMetadata({
      title: 'Help',
      description: 'Browse product help.',
      path: '/help',
      updated: '2026-10-12',
    });
    expect(website.openGraph).not.toHaveProperty('modifiedTime');
    const undated = buildMetadata({
      title: 'Guide',
      description: 'A guide without a verified update date.',
      path: '/guide',
      ogType: 'article',
    });
    expect(undated.openGraph).not.toHaveProperty('modifiedTime');
    expect(undated.openGraph).not.toHaveProperty('publishedTime');
  });
});

describe('robots', () => {
  const result = robots();
  const rules = Array.isArray(result.rules) ? result.rules : [result.rules];
  const agentNames = rules.flatMap((r) =>
    Array.isArray(r.userAgent) ? r.userAgent : [r.userAgent],
  );

  const NAMED_BOTS = [...SEARCH_CRAWLERS, ...USER_FETCHERS, ...TRAINING_CRAWLERS];

  it('gives every named crawler the same group as everyone else', () => {
    const shared = rules.find((r) => asList(r.userAgent).includes('*'));
    for (const bot of NAMED_BOTS) {
      expect(asList(shared?.userAgent), `${bot} has rules of its own`).toContain(bot);
      expect(rules.filter((r) => asList(r.userAgent).includes(bot))).toHaveLength(1);
    }
  });

  it.each([
    'OAI-SearchBot',
    'Claude-SearchBot',
    'PerplexityBot',
    'Googlebot',
    'bingbot',
    'ChatGPT-User',
    'Claude-User',
  ])('lets %s read public pages', (bot) => {
    for (const path of ['/', '/pricing', '/compare', '/help/chat-basics']) {
      expect(crawlable(rules, bot, path), path).toBe(true);
    }
  });

  it('sends no directive a crawler ignores', () => {
    expect(result).not.toHaveProperty('host');
    for (const rule of rules) expect(rule).not.toHaveProperty('crawlDelay');
  });

  it('blocks CCBot (Common Crawl) entirely', () => {
    const ccbot = rules.find((r) => r.userAgent === 'CCBot');
    expect(ccbot?.disallow).toBe('/');
    expect(agentNames).toContain('CCBot');
  });

  it.each(['*', ...NAMED_BOTS])(
    'keeps %s out of the signed-in product, the sign-in flow behind its entry pages and non-page paths',
    (bot) => {
      const signInFlow = AUTH_ROUTE_PREFIXES.filter(
        (prefix) => !(SIGN_IN_ENTRY_ROUTES as readonly string[]).includes(prefix),
      );
      for (const prefix of [...PRODUCT_ROUTE_PREFIXES, ...signInFlow]) {
        for (const path of [prefix, `${prefix}/`, `${prefix}/x`, `${prefix}?next=%2F`]) {
          expect(crawlable(rules, bot, path), `${bot} may fetch ${path}`).toBe(false);
        }
      }
      for (const path of ['/user', '/dev/', '/qa-artifacts', '/api/me']) {
        expect(crawlable(rules, bot, path), `${bot} may fetch ${path}`).toBe(false);
      }
    },
  );

  it.each(['*', ...NAMED_BOTS])(
    'lets %s fetch the sign-in links on every marketing page, so it reads their noindex',
    (bot) => {
      for (const path of [WEB_ENTRY_HREF, SIGN_IN_HREF, '/login', '/signup']) {
        expect(crawlable(rules, bot, path), `${bot} is blocked from ${path}`).toBe(true);
      }
    },
  );

  it('leaves no sign-in route crawlable unless it serves noindex or redirects', () => {
    const nextConfig = readFileSync(join(process.cwd(), 'next.config.ts'), 'utf8');
    const servesNoindex = (route: string) =>
      ['layout.tsx', 'page.tsx'].some((file) => {
        const path = join(process.cwd(), 'app', route.slice(1), file);
        return existsSync(path) && /robots:\s*\{\s*index:\s*false/.test(readFileSync(path, 'utf8'));
      });
    const redirects = (route: string) => nextConfig.includes(`source: '${route}',`);
    const crawlableSignIn = AUTH_ROUTE_PREFIXES.filter((prefix) =>
      ['*', ...NAMED_BOTS].some((bot) => crawlable(rules, bot, prefix)),
    );
    expect(crawlableSignIn).toContain('/login');
    for (const route of crawlableSignIn) {
      expect(servesNoindex(route) || redirects(route), `${route} is crawlable and indexable`).toBe(
        true,
      );
    }
  });

  it('stops each route prefix at its segment boundary, so public neighbours stay crawlable', () => {
    const neighbours = [
      '/openapi.json',
      ...[...PRODUCT_ROUTE_PREFIXES, ...AUTH_ROUTE_PREFIXES].map((prefix) => `${prefix}-guide`),
    ];
    for (const path of neighbours) {
      expect(crawlable(rules, '*', path), path).toBe(true);
    }
  });

  it('lets every allowed crawler fetch every address the sitemap lists', () => {
    const listed = sitemap().map((entry) => entry.url.replace(SITE_URL, '') || '/');
    expect(listed.length).toBeGreaterThan(100);
    for (const bot of ['*', ...NAMED_BOTS]) {
      const blocked = listed.filter((path) => !crawlable(rules, bot, path));
      expect(blocked, `${bot} is blocked from listed pages`).toEqual([]);
    }
  });

  it('lets every allowed crawler fetch the share image and nothing else under /api/', () => {
    const shareRule = rules.find((r) => asList(r.userAgent).includes('*'));
    const allow = asList(shareRule?.allow).filter((pattern) => pattern !== '/');
    expect(allow).toEqual(['/api/og$', '/api/og?']);

    const longestMatch = (patterns: string[], path: string) =>
      Math.max(
        0,
        ...patterns
          .filter((pattern) =>
            pattern.endsWith('$') ? path === pattern.slice(0, -1) : path.startsWith(pattern),
          )
          .map((pattern) => pattern.length),
      );
    const disallow = asList(shareRule?.disallow);
    const shareUrl = new URL(OG_IMAGE.url, SITE_URL);
    const sharePath = `${shareUrl.pathname}${shareUrl.search}`;
    expect(longestMatch(allow, sharePath)).toBeGreaterThan(longestMatch(disallow, sharePath));
    for (const blocked of ['/api/me', '/api/health', '/api/user/export', '/api/ogre']) {
      expect(longestMatch(allow, blocked), `${blocked} must stay blocked`).toBeLessThan(
        longestMatch(disallow, blocked),
      );
    }
  });

  it('points at the absolute sitemap URL', () => {
    expect(result.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
  });
});

describe('sitemap', () => {
  const entries = sitemap();
  const paths = entries.map((e) => e.url.replace(SITE_URL, '') || '/');

  it.each(['/faq', '/features/agents', '/features/tools', '/ai-models', '/compare', '/skills'])(
    'includes indexable public route %s',
    (route) => {
      expect(paths).toContain(route);
    },
  );

  it('excludes authenticated app and redirect routes', () => {
    for (const excluded of ['/chat', '/settings', '/billing', '/privacy-policy', '/sign-in']) {
      expect(paths).not.toContain(excluded);
    }
  });

  it('lists the populated blog and each published guide', () => {
    expect(BLOG_POSTS.length).toBeGreaterThan(0);
    expect(paths).toContain('/blog');
    for (const post of BLOG_POSTS) expect(paths).toContain(post.path);
  });

  it('lists the homepage first', () => {
    expect(paths[0]).toBe('/');
  });

  it('carries no field that search engines ignore', () => {
    for (const entry of entries) {
      expect(entry).not.toHaveProperty('priority');
      expect(entry).not.toHaveProperty('changeFrequency');
    }
  });

  it('dates only pages whose content owns a date', () => {
    const dated = entries.filter((entry) => entry.lastModified);
    expect(dated.length).toBeGreaterThan(50);
    for (const entry of dated) expect(entry.lastModified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(entries.find((entry) => entry.url === SITE_URL)?.lastModified).toBeUndefined();
  });
});

describe('pages without published content', () => {
  it.each(['app/customers/page.tsx'])(
    '%s stays reachable for people but is marked noindex',
    (relativePath) => {
      const source = readFileSync(join(process.cwd(), relativePath), 'utf8');
      expect(source).toMatch(/robots:\s*\{\s*index:\s*false,\s*follow:\s*true\s*\}/);
    },
  );
});

describe('pages opened from a link that carries a token or a device code', () => {
  it.each([
    'app/invite/page.tsx',
    'app/slack/link/layout.tsx',
    'app/connect/[deviceType]/layout.tsx',
    'app/github/connect/page.tsx',
  ])('%s asks search engines not to index or follow it', (relativePath) => {
    const source = readFileSync(join(process.cwd(), relativePath), 'utf8');
    expect(source).toMatch(/robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/);
  });
});

describe('homepage metadata', () => {
  it('names the company, says what the product is and fits a result', async () => {
    const { metadata } = await import('@/app/page');
    const title = (metadata.title as { absolute: string }).absolute;
    const description = String(metadata.description);
    expect(title).toContain(COMPANY_SITE_NAME);
    expect(title.length).toBeLessThanOrEqual(65);
    expect(description).toMatch(/AI workspace/);
    expect(description.length).toBeLessThanOrEqual(165);
    expect(metadata.alternates?.canonical).toBe(SITE_URL);
  });
});

describe('public pages that name a year', () => {
  it.each([
    { page: () => import('@/app/compare/page'), read: COMPARISONS_REVIEWED },
    { page: () => import('@/app/ai-models/page'), read: PUBLIC_MODEL_PRICES_READ },
    { page: () => import('@/app/ai-models/cost-calculator/page'), read: PUBLIC_MODEL_PRICES_READ },
    {
      page: () => import('@/app/blog/multi-model-ai-vs-separate-subscriptions/page'),
      read: SUBSCRIPTION_GUIDE.updated,
    },
  ])('names the year its facts were read ($read) and fits a result', async ({ page, read }) => {
    const { metadata } = await page();
    const title = (metadata.title as { absolute: string }).absolute;
    expect(title.match(/\b20\d{2}\b/gu)).toEqual([read.slice(0, 4)]);
    expect(title.length).toBeLessThanOrEqual(65);
    expect(String(metadata.description).length).toBeLessThanOrEqual(165);
  });

  it('keeps every comparison within a result', () => {
    for (const comparison of COMPARISONS) {
      expect(documentTitle(comparison.title).length, comparison.slug).toBeLessThanOrEqual(65);
      expect(comparison.description.length, comparison.slug).toBeLessThanOrEqual(165);
    }
  });
});

describe('structured data', () => {
  it('describes a help article without inventing publication, author or rating claims', () => {
    const article = articleSchema({
      title: 'Pick a model',
      path: '/help/models-and-reasoning',
      updated: '2026-10-12',
    });
    expect(article).toMatchObject({
      '@type': 'Article',
      headline: 'Pick a model',
      mainEntityOfPage: `${SITE_URL}/help/models-and-reasoning`,
      dateModified: '2026-10-12',
    });
    expect(article['author']).toMatchObject({ '@type': 'Organization', name: COMPANY_SITE_NAME });
    for (const field of ['datePublished', 'aggregateRating', 'description']) {
      expect(article).not.toHaveProperty(field);
    }
  });

  it('WebSite schema has NO SearchAction (no public site search)', () => {
    const schema = webSiteSchema();
    expect(schema['@type']).toBe('WebSite');
    expect(schema['potentialAction']).toBeUndefined();
    expect(JSON.stringify(schema)).not.toContain('SearchAction');
  });

  it('Organization schema is well-formed', () => {
    const schema = organizationSchema();
    expect(schema['@type']).toBe('Organization');
    expect(schema['url']).toBe(SITE_URL);
  });

  it('Organization schema links only the profiles confirmed as ours', () => {
    expect(organizationSchema()['sameAs']).toEqual(['https://github.com/agiworkforce']);
  });

  it.each([organizationSchema, webSiteSchema])('uses the name people search for', (build) => {
    const schema = build();
    expect(schema['name']).toBe(COMPANY_SITE_NAME);
    expect([schema['alternateName']].flat()).toContain(PRODUCT_BRAND);
  });

  it('does not advertise unreleased connectors in organization structured data', () => {
    expect(organizationSchema()['description']).not.toMatch(/connectors/i);
  });

  it('SoftwareApplication offers only the free plan and claims no rating or download', () => {
    const schema = softwareApplicationSchema();
    for (const key of ['aggregateRating', 'review', 'downloadUrl', 'installUrl']) {
      expect(schema[key], key).toBeUndefined();
    }
    expect(schema['offers']).toMatchObject({
      name: BILLING_PLAN_PRICING.free.label,
      price: 0,
      priceCurrency: 'USD',
    });
  });

  it('SoftwareApplication schema is well-formed', () => {
    const schema = softwareApplicationSchema();
    expect(schema['@type']).toBe('SoftwareApplication');
  });

  it('SoftwareApplication lists only the platforms of released surfaces', () => {
    const operatingSystem = softwareApplicationSchema()['operatingSystem'] as string;
    const listed = operatingSystem.split(', ');

    expect(listed).toEqual(releasedPlatforms());
    expect(listed).toEqual([
      ...new Set(RELEASED_SURFACES.flatMap((surface) => SURFACE_PLATFORMS[surface])),
    ]);
    for (const surface of UNRELEASED_SURFACES) {
      for (const platform of SURFACE_PLATFORMS[surface]) {
        if (releasedPlatforms().includes(platform)) continue;
        expect(listed, `${platform} belongs to unreleased ${surface}`).not.toContain(platform);
      }
    }
  });

  it('SoftwareApplication description names only released surfaces', () => {
    const description = softwareApplicationSchema()['description'] as string;

    for (const surface of RELEASED_SURFACES) {
      expect(description).toContain(SURFACE_NAMES[surface]);
    }
    for (const surface of UNRELEASED_SURFACES) {
      expect(description, `${surface} is not released`).not.toMatch(
        new RegExp(`\\b${SURFACE_NAMES[surface]}\\b`, 'i'),
      );
    }
  });

  it('BreadcrumbList builds ordered, absolute crumbs', () => {
    const schema = breadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Features', path: '/features' },
      { name: 'Agents', path: '/features/agents' },
    ]);
    const items = schema['itemListElement'] as { position: number; item: string }[];
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ position: 1, item: SITE_URL });
    expect(items[2]).toMatchObject({ position: 3, item: `${SITE_URL}/features/agents` });
  });
});

describe('public token pages are never indexable', () => {
  const TOKEN_PAGES = [
    'app/share/[token]/page.tsx',
    'app/shared-artifact/[token]/page.tsx',
    'app/chat/from-share/[token]/page.tsx',
  ];

  it.each(TOKEN_PAGES)('%s marks every metadata branch noindex', (relativePath) => {
    const source = readFileSync(join(process.cwd(), relativePath), 'utf8');
    const returns = source.split('generateMetadata')[1] ?? source;
    const metadataReturns = returns.match(/return\s*\{/g) ?? [];
    const noindexMarks = returns.match(/robots:\s*\{\s*index:\s*false/g) ?? [];
    expect(
      noindexMarks.length,
      `${relativePath}: ${metadataReturns.length} metadata branches but ${noindexMarks.length} marked noindex, a shared conversation must never reach a search index`,
    ).toBeGreaterThanOrEqual(metadataReturns.length);
  });

  it('describes the product only where a page is about it, and breadcrumbs every deeper page', () => {
    const types = (path: string) =>
      (pageGraph(path)['@graph'] as { '@type': string }[]).map((node) => node['@type']);
    expect(types('/')).toEqual(['Organization', 'WebSite', 'SoftwareApplication']);
    expect(types('/privacy')).toEqual(['Organization', 'WebSite', 'BreadcrumbList']);
    expect(types('/founder')).toContain('ProfilePage');
    expect(types('/login?redirectTo=%2F')).toEqual(['Organization', 'WebSite']);
    const crumbs = (pageGraph('/features/memory')['@graph'] as Record<string, unknown>[]).find(
      (node) => node['@type'] === 'BreadcrumbList',
    );
    expect((crumbs?.['itemListElement'] as { name: string }[]).map((item) => item.name)).toEqual([
      'Home',
      'Features',
      'Memory',
    ]);
  });
});
